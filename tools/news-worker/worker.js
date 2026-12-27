// BluHour news service (Cloudflare Worker).
//
// The website has no server, and the mail service's own form addresses are on common ad-block
// lists. So the sign-up form and the email composer (/mail/ on the site) talk to this Worker, and
// the Worker talks to Brevo. The Brevo key lives here as a Worker secret and never reaches a browser.
//
//   POST /subscribe     {email, topics:["products","sales","updates"], trap}   -> {ok}
//        Brevo sends its confirmation email; the address joins the lists once the link is clicked.
//   GET  /              -> "ok"
//
// For the composer, with the header  authorization: Bearer <SEND_PASSWORD>:
//   GET  /admin/lists   -> {ok, lists:[{topic, id, name, subscribers}]}
//   POST /admin/draft   {id?, name, subject, previewText, html, topics}        -> {ok, id}
//   POST /admin/test    {id, to:["me@example.com"]}                            -> {ok}
//   POST /admin/send    {id, confirm:"SEND"}                                   -> {ok}
//   POST /admin/confirm {subject, html}     saves the confirmation email       -> {ok, id}
//
// Settings (wrangler.toml [vars] and secrets):
//   LISTS           topic:list id pairs, such as  products:3,sales:4,updates:5
//   DOI_TEMPLATE    optional: id of the confirmation email template in Brevo. Left at 0, the
//                   Worker uses the template the composer saved, which is named "BluHour confirmation".
//   CONFIRMED_URL   where the confirmation link lands
//   SENDER_NAME, SENDER_EMAIL   who the campaigns come from (a sender verified in Brevo)
//   ORIGINS         comma-separated sites allowed to call this from a browser
//   BREVO_KEY, SEND_PASSWORD        (secrets)
//   LIMIT           optional rate limit binding, see wrangler.toml

const BREVO = "https://api.brevo.com/v3";

function cors(request, env) {
  const origin = request.headers.get("origin") || "";
  const allowed = (env.ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function topicLists(env) {
  const out = {};
  for (const pair of (env.LISTS || "").split(",")) {
    const [topic, id] = pair.split(":").map((s) => s.trim());
    if (topic && /^\d+$/.test(id || "")) out[topic] = Number(id);
  }
  return out;
}

export function validEmail(s) {
  return typeof s === "string" && s.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i.test(s);
}

async function brevo(env, method, path, body) {
  const r = await fetch(BREVO + path, {
    method,
    headers: { "api-key": env.BREVO_KEY, accept: "application/json", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { message: text.slice(0, 200) }; }
  return { ok: r.ok, status: r.status, data };
}

// The confirmation email is a Brevo template. The composer saves it under this name, and the
// Worker finds it by that name, so nobody has to copy a template number into the settings.
const CONFIRM_NAME = "BluHour confirmation";
let confirmId = 0;
async function confirmTemplate(env, again) {
  const fixed = Number(env.DOI_TEMPLATE || 0);
  if (fixed) return fixed;
  if (confirmId && !again) return confirmId;
  const r = await brevo(env, "GET", "/smtp/templates?templateStatus=true&limit=100&offset=0");
  const t = r.ok && (r.data.templates || []).find((x) => x.name === CONFIRM_NAME);
  confirmId = t ? t.id : 0;
  return confirmId;
}

async function limited(env, key) {
  if (!env.LIMIT) return false;
  try { return !(await env.LIMIT.limit({ key })).success; } catch (e) { return false; }
}

async function subscribe(request, env) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return [400, { ok: false, error: "bad request" }];
  // The hidden field is left empty by people and filled in by form-filling robots. Tell a robot it worked.
  if (b.trap) return [200, { ok: true }];
  const email = String(b.email || "").trim().toLowerCase();
  if (!validEmail(email)) return [400, { ok: false, error: "email" }];
  const lists = topicLists(env);
  const ids = [...new Set((Array.isArray(b.topics) ? b.topics : []).map((t) => lists[t]).filter(Boolean))];
  if (!ids.length) return [400, { ok: false, error: "topics" }];
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (await limited(env, "sub:" + ip)) return [429, { ok: false, error: "slow down" }];
  const templateId = await confirmTemplate(env);
  if (!templateId) return [503, { ok: false, error: "not ready" }];
  const r = await brevo(env, "POST", "/contacts/doubleOptinConfirmation", {
    email,
    includeListIds: ids,
    templateId,
    redirectionUrl: env.CONFIRMED_URL,
  });
  if (r.ok) return [200, { ok: true }];
  if (r.status === 400 && /email/i.test(r.data.message || "") && /invalid/i.test(r.data.message || "")) return [400, { ok: false, error: "email" }];
  console.log("brevo subscribe", r.status, JSON.stringify(r.data).slice(0, 300));
  return [502, { ok: false, error: "mail service" }];
}

async function admin(request, env, path) {
  const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (!env.SEND_PASSWORD || env.SEND_PASSWORD.length < 24 || !sameString(given, env.SEND_PASSWORD)) {
    await limited(env, "adm:" + ip);
    return [401, { ok: false, error: "key" }];
  }
  const lists = topicLists(env);
  const pass = (r, extra) => (r.ok ? [200, { ok: true, ...extra }] : [502, { ok: false, error: r.data.message || "mail service answered " + r.status, detail: r.data }]);

  if (path === "/admin/lists" && request.method === "GET") {
    const r = await brevo(env, "GET", "/contacts/lists?limit=50&offset=0");
    if (!r.ok) return pass(r);
    const byId = new Map((r.data.lists || []).map((l) => [l.id, l]));
    return [200, {
      ok: true,
      sender: { name: env.SENDER_NAME, email: env.SENDER_EMAIL },
      confirm: (await confirmTemplate(env, true)) || null,
      lists: Object.entries(lists).map(([topic, id]) => {
        const l = byId.get(id) || {};
        return { topic, id, name: l.name || null, subscribers: l.uniqueSubscribers ?? l.totalSubscribers ?? null };
      }),
    }];
  }
  if (request.method !== "POST") return [405, { ok: false, error: "method" }];
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return [400, { ok: false, error: "bad request" }];

  if (path === "/admin/draft") {
    const html = String(b.html || "");
    const subject = String(b.subject || "").trim();
    const ids = [...new Set((Array.isArray(b.topics) ? b.topics : []).map((t) => lists[t]).filter(Boolean))];
    if (!subject) return [400, { ok: false, error: "The email needs a subject line." }];
    if (!ids.length) return [400, { ok: false, error: "Choose at least one topic to send to." }];
    if (html.length < 200 || html.length > 900000) return [400, { ok: false, error: "The email is empty or too large." }];
    // Every marketing email must let the reader leave the list.
    if (!/\{\{\s*unsubscribe\s*\}\}/.test(html)) return [400, { ok: false, error: "The email has no unsubscribe link." }];
    const campaign = {
      name: String(b.name || subject).slice(0, 120),
      subject,
      previewText: String(b.previewText || "").slice(0, 200),
      sender: { name: env.SENDER_NAME, email: env.SENDER_EMAIL },
      replyTo: env.SENDER_EMAIL,
      htmlContent: html,
      recipients: { listIds: ids },
      // Off: Brevo's own "If you are not able to see this mail, click here" strip above the email. The email's footer
      // has its own View in browser link ({{ mirror }}), which Brevo fills in at sending either way.
      mirrorActive: false,
    };
    if (b.id) return pass(await brevo(env, "PUT", "/emailCampaigns/" + Number(b.id), campaign), { id: Number(b.id) });
    const r = await brevo(env, "POST", "/emailCampaigns", campaign);
    return pass(r, { id: r.data.id });
  }
  if (path === "/admin/confirm") {
    const html = String(b.html || ""), subject = String(b.subject || "").trim();
    if (!subject) return [400, { ok: false, error: "The email needs a subject line." }];
    if (!/\{\{\s*params\.DOIurl\s*\}\}/.test(html)) return [400, { ok: false, error: "The confirmation email has no confirm button." }];
    const template = { templateName: CONFIRM_NAME, subject, htmlContent: html, sender: { name: env.SENDER_NAME, email: env.SENDER_EMAIL }, replyTo: env.SENDER_EMAIL, tag: "optin", isActive: true };
    const id = await confirmTemplate(env, true);
    if (id) return pass(await brevo(env, "PUT", "/smtp/templates/" + id, template), { id });
    const r = await brevo(env, "POST", "/smtp/templates", template);
    if (r.ok) confirmId = r.data.id;
    return pass(r, { id: r.data.id });
  }
  if (path === "/admin/test") {
    const to = (Array.isArray(b.to) ? b.to : []).map((s) => String(s).trim()).filter(validEmail).slice(0, 5);
    if (!b.id || !to.length) return [400, { ok: false, error: "Give the draft and an address to test with." }];
    return pass(await brevo(env, "POST", "/emailCampaigns/" + Number(b.id) + "/sendTest", { emailTo: to }));
  }
  if (path === "/admin/send") {
    if (!b.id || b.confirm !== "SEND") return [400, { ok: false, error: "Not confirmed." }];
    return pass(await brevo(env, "POST", "/emailCampaigns/" + Number(b.id) + "/sendNow"));
  }
  return [404, { ok: false, error: "not found" }];
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: headers ? 204 : 403, headers: headers || {} });
    if (url.pathname === "/" && request.method === "GET") return new Response("ok");
    // Browsers always send an Origin on these calls. Anything else is not the website.
    if (!headers) return new Response(JSON.stringify({ ok: false, error: "origin" }), { status: 403, headers: { "content-type": "application/json" } });
    let status, body;
    try {
      if (url.pathname === "/subscribe" && request.method === "POST") [status, body] = await subscribe(request, env);
      else if (url.pathname.startsWith("/admin/")) [status, body] = await admin(request, env, url.pathname);
      else [status, body] = [404, { ok: false, error: "not found" }];
    } catch (e) {
      console.log("error", e && e.stack || e);
      [status, body] = [500, { ok: false, error: "server" }];
    }
    return new Response(JSON.stringify(body), { status, headers: { ...headers, "content-type": "application/json", "cache-control": "no-store" } });
  },
};
