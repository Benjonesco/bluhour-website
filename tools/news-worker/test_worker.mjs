// node tools/news-worker/test_worker.mjs   (no network: Brevo is replaced by a stub)
import assert from "node:assert/strict";
import worker, { topicLists, validEmail } from "./worker.js";

const env = { LISTS: "products:3,sales:4,updates:5", DOI_TEMPLATE: "7", CONFIRMED_URL: "https://bluhourdmx.com/subscribe.html?confirmed=1",
  SENDER_NAME: "BluHour", SENDER_EMAIL: "info@bluhourdmx.com", ORIGINS: "https://bluhourdmx.com", BREVO_KEY: "k", ADMIN_KEY: "x".repeat(32) };
const calls = [];
let answer = () => new Response("{}", { status: 201 });
globalThis.fetch = async (url, init) => { calls.push({ url, method: init.method, key: init.headers["api-key"], body: init.body && JSON.parse(init.body) }); return answer(url, init); };
const call = (path, { method = "POST", body, origin = "https://bluhourdmx.com", key } = {}) =>
  worker.fetch(new Request("https://w.example" + path, { method, body: body && JSON.stringify(body),
    headers: { ...(origin ? { origin } : {}), ...(key ? { authorization: "Bearer " + key } : {}) } }), env);
const admin = (path, o = {}) => call(path, { key: env.ADMIN_KEY, ...o });
const html = "<html>" + "x".repeat(300) + "{{ unsubscribe }}</html>";

assert.deepEqual(topicLists(env), { products: 3, sales: 4, updates: 5 });
assert.ok(validEmail("a@b.co")); assert.ok(!validEmail("a@b")); assert.ok(!validEmail("a b@c.com")); assert.ok(!validEmail("a@b.co,c@d.co"));

let r = await call("/subscribe", { body: { email: " A@B.co ", topics: ["sales", "updates", "nope", "sales"] } });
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
answer = () => new Response(JSON.stringify({ lists: [{ id: 3, name: "New products", uniqueSubscribers: 12 }, { id: 4, name: "Sales", uniqueSubscribers: 9 }] }));
r = await (await admin("/admin/lists", { method: "GET" })).json();
assert.deepEqual(r.lists[0], { topic: "products", id: 3, name: "New products", subscribers: 12 });
assert.equal(r.lists[2].subscribers, null); calls.length = 0;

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
