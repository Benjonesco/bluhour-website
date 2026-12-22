// node tools/news-worker/test_worker.mjs   (no network: Brevo is replaced by a stub)
import assert from "node:assert/strict";
import worker, { topicLists, validEmail } from "./worker.js";

const env = { LISTS: "products:3,sales:4,updates:5", DOI_TEMPLATE: "0", CONFIRMED_URL: "https://bluhourdmx.com/subscribe.html?confirmed=1",
  SENDER_NAME: "BluHour", SENDER_EMAIL: "info@bluhourdmx.com", ORIGINS: "https://bluhourdmx.com", BREVO_KEY: "k", SEND_PASSWORD: "x".repeat(32) };
const calls = [];
let answer = () => new Response("{}", { status: 201 });
globalThis.fetch = async (url, init) => { calls.push({ url, method: init.method, key: init.headers["api-key"], body: init.body && JSON.parse(init.body) }); return answer(url, init); };
const call = (path, { method = "POST", body, origin = "https://bluhourdmx.com", key } = {}) =>
  worker.fetch(new Request("https://w.example" + path, { method, body: body && JSON.stringify(body),
    headers: { ...(origin ? { origin } : {}), ...(key ? { authorization: "Bearer " + key } : {}) } }), env);
const admin = (path, o = {}) => call(path, { key: env.SEND_PASSWORD, ...o });
const html = "<html>" + "x".repeat(300) + "{{ unsubscribe }}</html>";

assert.deepEqual(topicLists(env), { products: 3, sales: 4, updates: 5 });
assert.ok(validEmail("a@b.co")); assert.ok(!validEmail("a@b")); assert.ok(!validEmail("a b@c.com")); assert.ok(!validEmail("a@b.co,c@d.co"));

// Before the composer has saved a confirmation email, sign-up says it is not ready and adds nobody.
answer = () => new Response('{"templates":[{"id":2,"name":"Something else"}]}');
let r = await call("/subscribe", { body: { email: "a@b.co", topics: ["sales"] } });
assert.equal(r.status, 503); assert.equal(calls.length, 1); calls.length = 0;
assert.equal((await admin("/admin/confirm", { body: { subject: "Confirm", html: "<html>no button</html>" } })).status, 400);
answer = (url, init) => init.method === "GET" ? new Response('{"templates":[]}') : new Response('{"id":7}', { status: 201 });
assert.deepEqual(await (await admin("/admin/confirm", { body: { subject: "Confirm", html: '<a href="{{ params.DOIurl }}">yes</a>' } })).json(), { ok: true, id: 7 });
let made = calls.pop(); assert.equal(made.url, "https://api.brevo.com/v3/smtp/templates"); assert.equal(made.body.tag, "optin"); assert.equal(made.body.isActive, true);
assert.equal(made.body.templateName, "BluHour confirmation"); calls.length = 0;
answer = (url, init) => init.method === "GET" ? new Response('{"templates":[{"id":7,"name":"BluHour confirmation"}]}') : new Response(null, { status: 204 });
assert.deepEqual(await (await admin("/admin/confirm", { body: { subject: "Confirm 2", html: '<a href="{{params.DOIurl}}">yes</a>' } })).json(), { ok: true, id: 7 });
made = calls.pop(); assert.equal(made.method, "PUT"); assert.ok(made.url.endsWith("/smtp/templates/7")); calls.length = 0;
answer = () => new Response("{}", { status: 201 });

r = await call("/subscribe", { body: { email: " A@B.co ", topics: ["sales", "updates", "nope", "sales"] } });
assert.equal(r.status, 200); assert.equal(r.headers.get("access-control-allow-origin"), "https://bluhourdmx.com");
assert.deepEqual(calls.pop(), { url: "https://api.brevo.com/v3/contacts/doubleOptinConfirmation", method: "POST", key: "k",
  body: { email: "a@b.co", includeListIds: [4, 5], templateId: 7, redirectionUrl: env.CONFIRMED_URL } });

r = await call("/subscribe", { body: { email: "a@b.co", topics: ["sales"], trap: "robot" } });
assert.equal(r.status, 200); assert.equal(calls.length, 0, "a robot never reaches Brevo");
assert.equal((await call("/subscribe", { body: { email: "nope", topics: ["sales"] } })).status, 400);
assert.equal((await call("/subscribe", { body: { email: "a@b.co", topics: [] } })).status, 400);
assert.equal((await call("/subscribe", { body: { email: "a@b.co", topics: ["sales"] }, origin: "https://evil.example" })).status, 403);
assert.equal((await call("/subscribe", { body: { email: "a@b.co", topics: ["sales"] }, origin: null })).status, 403);
assert.equal(calls.length, 0);
answer = () => new Response('{"message":"boom"}', { status: 500 });
assert.equal((await call("/subscribe", { body: { email: "a@b.co", topics: ["sales"] } })).status, 502); calls.length = 0;
assert.equal((await call("/", { method: "OPTIONS" })).status, 204);
assert.equal(await (await call("/", { method: "GET", origin: null })).text(), "ok");

assert.equal((await call("/admin/lists", { method: "GET" })).status, 401);
assert.equal((await call("/admin/draft", { key: "wrong", body: {} })).status, 401);
assert.equal(calls.length, 0);
answer = (url) => url.includes("/smtp/") ? new Response('{"templates":[{"id":7,"name":"BluHour confirmation"}]}') : new Response(JSON.stringify({ lists: [{ id: 3, name: "New products", uniqueSubscribers: 12 }, { id: 4, name: "Sales", uniqueSubscribers: 9 }] }));
r = await (await admin("/admin/lists", { method: "GET" })).json();
assert.deepEqual(r.lists[0], { topic: "products", id: 3, name: "New products", subscribers: 12 });
assert.equal(r.lists[2].subscribers, null); assert.equal(r.confirm, 7); calls.length = 0;

answer = () => new Response('{"id":41}', { status: 201 });
assert.equal((await admin("/admin/draft", { body: { subject: "Hi", topics: ["sales"], html: "<html>" + "x".repeat(300) + "</html>" } })).status, 400, "no unsubscribe link");
assert.equal((await admin("/admin/draft", { body: { subject: "", topics: ["sales"], html } })).status, 400);
assert.equal((await admin("/admin/draft", { body: { subject: "Hi", topics: [], html } })).status, 400);
assert.equal(calls.length, 0);
r = await (await admin("/admin/draft", { body: { subject: "Hi", previewText: "pv", topics: ["sales", "products"], html } })).json();
assert.deepEqual(r, { ok: true, id: 41 });
let c = calls.pop();
assert.equal(c.url, "https://api.brevo.com/v3/emailCampaigns"); assert.deepEqual(c.body.recipients, { listIds: [4, 3] });
assert.deepEqual(c.body.sender, { name: "BluHour", email: "info@bluhourdmx.com" }); assert.equal(c.body.htmlContent, html);
answer = () => new Response(null, { status: 204 });
r = await (await admin("/admin/draft", { body: { id: 41, subject: "Hi 2", topics: ["sales"], html } })).json();
assert.deepEqual(r, { ok: true, id: 41 }); c = calls.pop(); assert.equal(c.method, "PUT"); assert.ok(c.url.endsWith("/emailCampaigns/41"));
assert.equal((await admin("/admin/test", { body: { id: 41, to: ["me@b.co", "junk"] } })).status, 200);
c = calls.pop(); assert.ok(c.url.endsWith("/emailCampaigns/41/sendTest")); assert.deepEqual(c.body, { emailTo: ["me@b.co"] });
assert.equal((await admin("/admin/send", { body: { id: 41 } })).status, 400); assert.equal(calls.length, 0, "nothing is sent without the confirmation word");
assert.equal((await admin("/admin/send", { body: { id: 41, confirm: "SEND" } })).status, 200);
assert.ok(calls.pop().url.endsWith("/emailCampaigns/41/sendNow"));
console.log("news worker: all checks passed");
