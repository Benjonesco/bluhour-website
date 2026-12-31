/* BluHour units page.

   This page holds no data and no secrets. Everything it shows is read, in the browser, from a private GitHub
   repository with a token that only the owner has, and that token is kept on this device encrypted with the
   owner's passphrase. Commands to a unit are signed here with a key made from the same passphrase; a unit
   carries out only commands with that signature. Nothing is sent anywhere except api.github.com and, once it is set
   up, the live status service (live.js), which hears only which unit is open here and that a command was left. */
(function () {
  "use strict";
  var API = "https://api.github.com";
  var VAULT = "bluhour.units.vault", SESSION = "bluhour.units.session";
  var BUSY = { channel: "Changing", "service-update": "Updating the service", install: "Installing", restart: "Restarting the app", reboot: "Restarting the board", check: "Checking", undo: "Going back", diag: "Running diagnostics",
               "show-export": "Exporting", "password-reset": "Making a new password", "pin-reset": "Resetting the PIN", "factory-reset": "Resetting the unit", net: "Changing the network", "net-scan": "Looking", lights: "Checking the lights", session: "Logging on", logoff: "Logging off", report: "Fetching" };
  var LABEL = { channel: "Change which updates it gets", "service-update": "Update the remote service", install: "Install", restart: "Restart the app", reboot: "Restart the board", check: "Check for update", undo: "Go back a build", diag: "Run diagnostics",
                "show-export": "Export the show", "show-load": "Send the show", "password-reset": "Reset password", "pin-reset": "Reset the PIN", "factory-reset": "Factory reset", net: "Change the network", "net-scan": "Look for Wi-Fi networks", lights: "Check the lights", session: "Log on", logoff: "Log off", report: "Report now" };
  var LOOK = ["session", "logoff", "report", "check", "diag", "net-scan", "lights"];
  var ROUNDS = 600000, IDLE_LOCK_MIN = 30, PIN_SHOW_S = 30;
  // How old a report may be. A logged-on unit reports every two minutes and any other about once an hour.
  var FRESH_S = 300, MISSED_S = 5400, ANSWER_S = 45, SLOW_S = 150, SLOW = ["check", "install", "undo", "diag", "show-export", "show-load", "password-reset", "restart", "reboot", "service-update", "pin-reset", "factory-reset", "net", "net-scan", "lights"];
  var NET_LIFE_S = 300;                       // the same for a network change
  var RESET_LIFE_S = 300;                     // a factory reset or a password reset the unit has not picked up in five minutes is void: it must never come as a surprise later
  var S = { token: "", logs: "", src: "", seed: null, key: null, pub: "", login: "", branch: "",
            tree: [], blobs: {}, boards: [], view: "fleet", unit: "", tab: "health", timer: 0, lastTouch: Date.now(),
            ownerKey: null, releases: null, bio: null, bioPass: "", bioTried: false, bioAsked: false, push: "", pushTok: "", pushBusy: false, pushErr: "", relAt: 0, relErr: "", offered: {}, flight: {}, autoUntil: 0, text: {}, busy: {}, archived: {}, live: {}, quick: 0,
            off: {}, gone: {}, askedAt: {}, line: {}, lit: {},
            netpw: "", netAsk: null,            // a Wi-Fi password being typed, and the change last sent, for "Do it anyway": only ever in memory
            pin: null, pinTimer: 0 };   // off: logged off from here, whatever the unit says; gone: unanswered requests put away; askedAt: the report that was newest when a unit was last asked for a fresh one
  var TOPICS = { lights: "Lights not responding", color: "Wrong colors or levels", panel: "Screen slow or stuck", connect: "Cannot connect a phone or tablet", sound: "Sound reactive not working", other: "Something else" };
  var app = document.getElementById("app");
  // An iPad on its side (or a 13-inch one either way) and a computer's window: the ways around and the units stay listed on
  // the left and what is open is on the right. Narrower, a bar along the bottom does the same. Keep the same words in fleet.css.
  var WIDE = window.matchMedia("(min-width: 1000px)");

  // ---------------------------------------------------------------- small helpers
  function h(tag, attrs) {
    var e = document.createElement(tag), i, k;
    for (k in attrs || {}) {
      if (k === "on") { for (i in attrs.on) e.addEventListener(i, attrs.on[i]); }
      else if (k === "class") e.className = attrs[k];
      else if (k === "width") e.style.width = attrs[k];
      else if (attrs[k] === true) e.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    for (i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(e, x); });
    else e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function show() {
    var f = document.createDocumentFragment(), was = document.getElementById("side"), top = was ? was.scrollTop : 0, side = S.token && S.branch && WIDE.matches ? sideList() : null;
    var bar = S.token && S.branch && !side ? tabBar() : null;
    add(f, Array.prototype.slice.call(arguments));
    app.classList.toggle("split", !!side);
    document.body.classList.toggle("tabbed", !!bar);
    if (!side) { add(f, bar); return app.replaceChildren(f); }
    app.replaceChildren(side, h("div", { class: "pane", id: "pane" }, f));
    side.scrollTop = top;                      // the page redraws itself every few seconds: the list stays where it was
  }
  function b64(bytes) { var s = ""; new Uint8Array(bytes).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "")), function (c) { return c.charCodeAt(0); }); }
  function utf8(s) { return new TextEncoder().encode(s); }
  function hex(bytes) { return Array.prototype.map.call(new Uint8Array(bytes), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 5000);
  }
  function when(s) {                         // "2026-12-22 20:00:00 +0000", the board's clock
    var m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/.exec(s || "");
    return m ? new Date(m[1] + "T" + m[2] + m[3] + ":" + m[4]) : null;
  }
  function ago(d) {
    if (!d) return "never";
    var s = Math.max(0, (Date.now() - d.getTime()) / 1000);
    if (s < 90) return "just now";
    if (s < 5400) return Math.round(s / 60) + " min ago";
    if (s < 172800) return Math.round(s / 3600) + " hours ago";
    return Math.round(s / 86400) + " days ago";
  }
  function span(n) {
    n = Number(n) || 0;
    if (n < 120) return Math.round(n) + " s";
    if (n < 7200) return Math.round(n / 60) + " min";
    if (n < 172800) return (n / 3600).toFixed(1) + " hours";
    return (n / 86400).toFixed(1) + " days";
  }
  function ver(s) { return (String(s || "").match(/\d+/g) || []).slice(0, 4).map(Number); }
  function verCmp(a, b) { a = ver(a); b = ver(b); for (var i = 0; i < 4; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); } return 0; }

  // ---------------------------------------------------------------- GitHub
  function gh(method, path, opt) {
    opt = opt || {};
    return fetch(API + path, {
      method: method, cache: "no-store",
      headers: Object.assign({ "Accept": opt.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "Authorization": "Bearer " + (opt.token || S.token), "X-GitHub-Api-Version": "2022-11-28" }, opt.body ? { "Content-Type": "application/json" } : {}),
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).then(function (r) {
      if (r.status === 404 && opt.missing !== undefined) return opt.missing;
      if (!r.ok) return r.text().then(function (t) {
        var m = ""; try { m = JSON.parse(t).message; } catch (e) { /* not JSON */ }
        var err = new Error(r.status === 401 ? "GitHub did not accept the token. It may have expired." : "GitHub: " + r.status + " " + (m || r.statusText));
        err.status = r.status; throw err;
      });
      return opt.raw ? r.text() : (r.status === 204 ? {} : r.json());
    }, function () { throw new Error("Could not reach GitHub. Check the connection and try again."); });
  }
  function repoPath(p) { return "/repos/" + S.logs + "/contents/" + p.split("/").map(encodeURIComponent).join("/"); }
  function blob(path) {                       // text of a file in the logs repository, kept while its content is unchanged
    var f = S.tree.find(function (t) { return t.path === path; });
    if (!f) return Promise.resolve(null);
    if (S.blobs[f.sha] !== undefined) return Promise.resolve(S.blobs[f.sha]);
    return gh("GET", "/repos/" + S.logs + "/git/blobs/" + f.sha, { raw: true }).then(function (t) {
      if (Object.keys(S.blobs).length > 400) S.blobs = {};
      return (S.blobs[f.sha] = t);
    });
  }
  function srcFile(path, ref) {               // text of a file on a branch of the source repository, null when it isn't there
    if (!S.src) return Promise.resolve(null);
    return gh("GET", "/repos/" + S.src + "/contents/" + path + "?ref=" + ref, { raw: true, missing: null });
  }
  function putFile(path, text, message) {
    return gh("GET", repoPath(path), { missing: null }).then(function (cur) {
      var body = { message: message, content: b64(utf8(text)), branch: S.branch };
      if (cur && cur.sha) body.sha = cur.sha;
      return gh("PUT", repoPath(path), { body: body });
    });
  }
  // ---------------------------------------------------------------- alerts on this phone (only inside the BluHour Fleet app)
  // The app sets window.bluhourApp.push = { token, device } and fires "bluhourapp-push" when the token arrives or changes.
  // The page files the token in push.json in the private reports repository, where the alert sender reads it.
  var PUSHOFF = "bluhour.units.pushoff", PUSH_MAX = 5;
  function appPush() {
    var p = (window.bluhourApp || {}).push;
    if (!p || typeof p.token !== "string" || !/^[0-9a-f]{64,200}$/i.test(p.token)) return null;
    return { token: p.token.toLowerCase(), device: String(p.device || "iPhone").replace(/[^\w .'()-]/g, "").slice(0, 40) || "iPhone" };
  }
  function onPC() { return (window.bluhourApp || {}).platform === "windows"; }      // inside BluHour Fleet for Windows
  function dev() { return onPC() ? "PC" : /iPad/.test(((window.bluhourApp || {}).push || {}).device || navigator.userAgent) ? "iPad" : "phone"; }
  function pushDevices(text) {
    var d = []; try { d = JSON.parse(text || "{}").devices; } catch (e) { d = []; }
    return (Array.isArray(d) ? d : []).filter(function (x) { return x && typeof x.token === "string" && /^[0-9a-f]{64,200}$/.test(x.token); });
  }
  function pushStamp() { return new Date().toISOString().slice(0, 19).replace("T", " ") + " +0000"; }
  function pushWrite(change, message) {       // read, change, write: other phones' entries are kept
    return gh("GET", repoPath("push.json"), { raw: true, missing: null }).then(function (t) {
      var before = pushDevices(t), after = change(before.slice());
      if (JSON.stringify(after) === JSON.stringify(before) && t) return after;
      return putFile("push.json", JSON.stringify({ devices: after }, null, 1) + "\n", message).then(function () { return after; });
    });
  }
  function pushSync(turnOn) {
    var p = appPush();
    if (!p || !S.token || S.pushBusy) return;
    if (turnOn) { try { localStorage.removeItem(PUSHOFF); } catch (e) { /* nothing kept */ } }
    else if (S.pushTok === p.token) return;
    var off = ""; try { off = localStorage.getItem(PUSHOFF) || ""; } catch (e) { off = ""; }
    S.pushTok = p.token;
    if (off === p.token) { S.push = "off"; return; }
    S.pushBusy = true; S.push = "saving";
    pushWrite(function (d) {
      if (d.some(function (x) { return x.token === p.token; })) return d;
      d.push({ token: p.token, device: p.device, added: pushStamp() });
      return d.slice(-PUSH_MAX);
    }, "Alerts: add " + p.device).then(function () { S.push = "on"; }, function (e) { S.push = "error"; S.pushErr = e.message || ""; })
      .then(function () { S.pushBusy = false; if (S.token && S.view === "settings" && !typing()) render(); });
  }
  function pushRemove() {
    var p = appPush();
    if (!p || S.pushBusy) return;
    S.pushBusy = true;
    pushWrite(function (d) { return d.filter(function (x) { return x.token !== p.token; }); }, "Alerts: remove " + p.device).then(function () {
      try { localStorage.setItem(PUSHOFF, p.token); } catch (e) { /* comes back on at the next unlock */ }
      S.push = "off"; toast("Alerts are off for this " + dev() + ".");
    }, oops).then(function () { S.pushBusy = false; render(); });
  }
  function pushCard() {
    var p = appPush();
    if (!p || !S.push) return null;
    var line = { on: "on", off: "off", saving: "turning on…", error: "could not be turned on" }[S.push];
    return h("section", { class: "card", id: "pushcard" }, h("h2", null, "Alerts"),
      h("div", { class: "row" }, h("span", { id: "pushline" }, "Alerts on this " + dev() + ": ", h("b", null, line)), h("span", { class: "grow" }),
        S.push === "on" ? h("button", { class: "btn small quiet", id: "pushremove", disabled: S.pushBusy, on: { click: pushRemove } }, "Remove") :
        S.push === "saving" ? null : h("button", { class: "btn small", id: "pushon", disabled: S.pushBusy, on: { click: function () { pushSync(true); render(); } } }, S.push === "error" ? "Try again" : "Turn on")),
      h("p", { class: "sub" }, S.push === "error" ? "GitHub said: " + S.pushErr + ". The token needs Contents: Read and write on the reports repository."
        : "This " + dev() + (p.device === dev() ? "" : " (" + p.device + ")") + " is told when a unit goes down, loses its DMX link, fails an update or goes silent. Every phone and iPad with alerts on is told. Its address for alerts is kept in your private reports repository."));
  }
  window.addEventListener("bluhourapp-push", function () { pushSync(); });

  function loadTree() {
    return gh("GET", "/repos/" + S.logs + "/git/trees/" + encodeURIComponent(S.branch) + "?recursive=1").then(function (t) {
      S.tree = (t.tree || []).filter(function (x) { return x.type === "blob"; });
      var names = {};
      S.tree.forEach(function (x) { var m = /^boards\/([^/]+)\//.exec(x.path); if (m) names[m[1]] = 1; });
      return Promise.all(Object.keys(names).sort().map(function (n) {
        return Promise.all([blob("boards/" + n + "/status.json"), blob("boards/" + n + "/notes.json"), blob("boards/" + n + "/commands.json"), blob("boards/" + n + "/factory-pin.json"), blob("boards/" + n + "/netkey.json"), blob("boards/" + n + "/login.json")]).then(function (r) {
          var st = {}; try { st = JSON.parse(r[0] || "{}"); } catch (e) { /* a half-written file: treated as no report */ }
          var live = S.live[n];               // read straight from the unit's file a moment ago: the list can lag behind it
          if (live && (when(live.time) || 0) > (when(st.time) || 0)) st = live; else delete S.live[n];
          var cmds = []; try { cmds = (JSON.parse(r[2] || "{}").commands || []).filter(function (c) { return c && c.id && c.cmd; }); } catch (e) { cmds = []; }
          var pin = null; try { pin = JSON.parse(r[3] || "null"); } catch (e) { /* half-written: as if there were none */ }
          var nk = null; try { nk = JSON.parse(r[4] || "null"); } catch (e) { /* as if there were none */ }
          var lg = null; try { lg = JSON.parse(r[5] || "null"); } catch (e) { /* as if there were none */ }
          return { name: n, st: st, netkey: nk, login: lg && lg.v === 1 ? lg : null, notes: notesDoc(r[1]), cmds: cmds, pin: pin && pin.v === 1 ? pin : null };      // the sealed sticker PIN; v 0: the unit has none any more
        });
      }));
    }).then(function (boards) { S.boards = boards; });
  }

  // ---------------------------------------------------------------- notes and problem reports
  // boards/<serial>/notes.json is written only by this page: the owner's running notes on a unit, which problem
  // reports are dealt with (closed), and which are put away out of the list (archived; an archived report is always
  // closed too, so it never counts as open). boards/<serial>/reports/<time>-<id>.json is written only by the unit, one file for each
  // problem someone reported at a panel. Both stay in the private repository.
  function notesDoc(txt) {
    var d = null; try { d = JSON.parse(txt || "{}"); } catch (e) { d = null; }
    if (!d || typeof d !== "object" || Array.isArray(d)) d = {};
    return { notes: Array.isArray(d.notes) ? d.notes.filter(function (n) { return n && typeof n.text === "string"; }) : [],
             closed: d.closed && typeof d.closed === "object" && !Array.isArray(d.closed) ? d.closed : {},
             archived: d.archived && typeof d.archived === "object" && !Array.isArray(d.archived) ? d.archived : {} };
  }
  function reportFiles(name) {                 // [{id, path}], newest first
    var p = "boards/" + name + "/reports/";
    return S.tree.filter(function (t) { return t.path.indexOf(p) === 0; }).map(function (t) {
      var m = /-([0-9a-f]{12})\.json$/.exec(t.path);
      return m ? { id: m[1], path: t.path } : null;
    }).filter(Boolean).sort(function (a, b) { return a.path < b.path ? 1 : -1; });
  }
  function openReports(b) { return reportFiles(b.name).filter(function (f) { return !b.notes.closed[f.id]; }); }
  function loadReports(list) {
    return Promise.all(list.map(function (f) {
      return blob(f.path).then(function (t) {
        var d = null; try { d = JSON.parse(t || ""); } catch (e) { d = null; }
        if (!d || typeof d !== "object") d = { text: "(this report could not be read)" };
        return { id: f.id, path: f.path, time: String(d.time || ""), topic: String(d.topic || ""), text: String(d.text || ""), name: String(d.name || ""), contact: String(d.contact || ""),
                 screen: String(d.screen || ""), device: String(d.device || ""), build: String(d.build || ""), health: d.health && typeof d.health === "object" ? d.health : {} };
      });
    }));
  }
  function saveNotes(b, change, message) {     // read the file as it is now, change it, write it back; once more if someone else wrote meanwhile
    var path = "boards/" + b.name + "/notes.json";
    function attempt(again) {
      return gh("GET", repoPath(path) + "?ref=" + encodeURIComponent(S.branch), { missing: null }).then(function (cur) {
        var doc = notesDoc(cur && cur.content ? new TextDecoder().decode(unb64(cur.content)) : "");
        change(doc);
        doc.notes = doc.notes.slice(-500);
        var body = { message: message, content: b64(utf8(JSON.stringify(doc, null, 1) + "\n")), branch: S.branch };
        if (cur && cur.sha) body.sha = cur.sha;
        return gh("PUT", repoPath(path), { body: body }).then(function () { b.notes = doc; }, function (e) {
          if (again && (e.status === 409 || e.status === 422)) return attempt(false);
          throw e;
        });
      });
    }
    return attempt(true).then(function () { return loadTree(); }).then(function () { render(); });
  }
  function stamp(d) { return d && !isNaN(d) ? d.toLocaleString([], { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  function summary(r) { return r.text || TOPICS[r.topic] || "Problem reported"; }
  function notesCard(b) {
    var key = "note:" + b.name, box = h("textarea", { id: "notetext", rows: "3", maxlength: "4000", placeholder: "Add a note: what you found, what you changed, who you spoke to…", "aria-label": "New note" });
    var addBtn = h("button", { class: "btn gold", id: "noteadd", on: { click: function () {
      var text = box.value.trim();
      if (!text) return;
      addBtn.disabled = true; addBtn.textContent = "Saving…";
      saveNotes(b, function (doc) { doc.notes.push({ id: crypto.randomUUID(), time: new Date().toISOString(), text: text.slice(0, 4000) }); }, b.name + ": note added")
        .then(function () { S.text[key] = ""; toast("Note saved."); render(); }, function (e) { addBtn.disabled = false; addBtn.textContent = "Add note"; oops(e); });
    } } }, "Add note");
    box.value = S.text[key] || "";
    box.addEventListener("input", function () { S.text[key] = box.value; });
    var list = h("div", { class: "tl", id: "timeline" }, h("p", { class: "sub" }, "Loading…"));
    var every = reportFiles(b.name), put = every.filter(function (f) { return b.notes.archived[f.id]; }), showing = !!S.archived[b.name];
    var files = showing ? every : every.filter(function (f) { return !b.notes.archived[f.id]; });
    var toggle = put.length ? h("button", { class: "btn small quiet", id: "archtoggle", "aria-pressed": showing ? "true" : "false", on: { click: function () { S.archived[b.name] = !showing; render(); } } },
      showing ? "Hide archived reports" : "Show archived reports (" + put.length + ")") : null;
    loadReports(files.slice(0, 60)).then(function (reps) {
      var items = b.notes.notes.map(function (n) { return { at: new Date(n.time).getTime() || 0, note: n }; })
        .concat(reps.map(function (r) { return { at: (when(r.time) || new Date(0)).getTime(), rep: r }; }))
        .sort(function (x, y) { return y.at - x.at; });
      list.replaceChildren();
      if (!items.length) add(list, h("p", { class: "sub" }, put.length ? "Nothing here now. Every report from this unit is archived." : "Nothing yet. Notes you add here stay with this unit, newest first, alongside any problem reported from its panel."));
      items.forEach(function (it) { add(list, it.note ? noteItem(b, it.note) : reportItem(b, it.rep)); });
      if (files.length > 60) add(list, h("p", { class: "sub" }, "Showing the newest 60 of " + files.length + " reports."));
      if (toggle) add(list, h("div", { class: "row" }, toggle));
    }).catch(oops);
    return h("section", { class: "card", id: "notes" }, h("h2", null, "Notes and reports"),
      h("p", { class: "sub" }, "Your running notes on this unit, with every problem reported from its panel. Kept in your private repository; the unit never reads them."),
      box, h("div", { class: "row" }, addBtn), list);
  }
  function noteItem(b, n) {
    return h("article", { class: "entry", "data-note": n.id || "" },
      h("div", { class: "row" }, h("span", { class: "pill" }, "Note"), h("span", { class: "sub" }, stamp(new Date(n.time))), h("span", { class: "grow" }),
        h("button", { class: "btn small quiet", "data-del": "1", on: { click: function () {
          confirmBox("Delete this note?", n.text.slice(0, 160), "Delete", function () {
            saveNotes(b, function (doc) { doc.notes = doc.notes.filter(function (x) { return x.id !== n.id; }); }, b.name + ": note deleted").catch(oops);
          });
        } } }, "Delete")),
      h("p", { class: "body" }, n.text));
  }
  function reportItem(b, r) {
    var closed = b.notes.closed[r.id], arch = b.notes.archived[r.id], hl = r.health || {}, alerts = Array.isArray(hl.alerts) ? hl.alerts.map(String) : [];
    return h("article", { class: "entry report" + (closed ? " done" : "") + (arch ? " archived" : ""), "data-report": r.id },
      h("div", { class: "row" }, h("span", { class: "pill " + (arch ? "" : closed ? "ok" : "bad") }, arch ? "Problem report, archived" : closed ? "Problem report, resolved" : "Problem report"),
        h("span", { class: "sub" }, stamp(when(r.time)) || r.time), h("span", { class: "grow" }),
        h("button", { class: "btn small" + (closed ? " quiet" : ""), "data-resolve": r.id, on: { click: function () {
          saveNotes(b, function (doc) { if (closed) { delete doc.closed[r.id]; delete doc.archived[r.id]; } else doc.closed[r.id] = new Date().toISOString(); }, b.name + ": problem report " + (closed ? "reopened" : "resolved")).catch(oops);
        } } }, closed ? "Reopen" : "Mark resolved"),
        h("button", { class: "btn small quiet", "data-archive": r.id, on: { click: function () {
          saveNotes(b, function (doc) {
            if (arch) delete doc.archived[r.id];
            else { var now = new Date().toISOString(); doc.archived[r.id] = now; if (!doc.closed[r.id]) doc.closed[r.id] = now; }
          }, b.name + ": problem report " + (arch ? "brought back from the archive" : "archived")).then(function () { toast(arch ? "Brought back." : "Archived. It stays under “Show archived reports”."); }, oops);
        } } }, arch ? "Bring back" : "Archive")),
      TOPICS[r.topic] ? h("p", { class: "topic" }, TOPICS[r.topic]) : null,
      r.text ? h("p", { class: "body" }, r.text) : null,
      dl([["From", [r.name, r.contact].filter(Boolean).join(" · ") || "no name left"], ["Build", r.build], ["Screen", [r.screen, r.device].filter(Boolean).join(" · ")],
          ["Unit at the time", alerts.length ? alerts.join(", ") : (hl.app_answering === false ? "lighting app not answering" : "no faults")],
          closed ? ["Resolved", stamp(new Date(closed))] : null, arch ? ["Archived", stamp(new Date(arch))] : null]));
  }
  function openReportsCard() {                 // on the first screen: every report nobody has dealt with yet
    var all = [];
    S.boards.forEach(function (b) { openReports(b).forEach(function (f) { all.push({ b: b, f: f }); }); });
    if (!all.length) return null;
    all.sort(function (x, y) { return x.f.path.slice(x.f.path.lastIndexOf("/")) < y.f.path.slice(y.f.path.lastIndexOf("/")) ? 1 : -1; });
    var ul = h("ul", { class: "list", id: "openreports" });
    loadReports(all.slice(0, 20).map(function (x) { return x.f; })).then(function (reps) {
      reps.forEach(function (r, i) {
        var b = all[i].b;
        add(ul, h("li", { class: "unit", tabindex: "0", "data-unit": b.name, on: { click: function () { openUnit(b.name, "notes"); }, keydown: function (e) { if (e.key === "Enter") openUnit(b.name, "notes"); } } },
          h("span", null, h("b", { class: "mono" }, b.name), " ", h("span", { class: "sub" }, b.st.venue || ""), h("div", null, summary(r).slice(0, 220))),
          h("span", { class: "sub" }, ago(when(r.time)))));
      });
      if (all.length > 20) add(ul, h("li", null, h("span", { class: "sub" }, "and " + (all.length - 20) + " more")));
    }).catch(oops);
    return h("section", { class: "card alertcard" }, h("h2", null, all.length === 1 ? "1 open problem report" : all.length + " open problem reports"), ul);
  }

  // ---------------------------------------------------------------- keys
  function pbkdf(pass, salt) {
    return crypto.subtle.importKey("raw", utf8(pass), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: ROUNDS, hash: "SHA-256" }, k, 256);
    });
  }
  function signer(seed) {                     // an Ed25519 key from 32 bytes
    var pk = new Uint8Array(48);
    pk.set([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);
    pk.set(new Uint8Array(seed), 16);
    return crypto.subtle.importKey("pkcs8", pk, { name: "Ed25519" }, true, ["sign"]).then(function (key) {
      return crypto.subtle.exportKey("jwk", key).then(function (j) { return { key: key, pub: b64(unb64(j.x)) }; });
    });
  }
  function signSeed(pass, logs) { return pbkdf(pass, utf8("bluhour-units-sign-v1:" + logs.toLowerCase())); }
  function open(d, pass) {                    // {token, logs, src} unlocked: make the signing key and go
    return signSeed(pass, d.logs).then(function (seed) { return start(d, new Uint8Array(seed)); });
  }
  function start(d, seed) {
    return signer(seed).then(function (k) {
      S.token = d.token; S.logs = d.logs; S.src = d.src || ""; S.seed = seed; S.key = k.key; S.pub = k.pub;
      sessionStorage.setItem(SESSION, JSON.stringify({ token: d.token, logs: d.logs, src: S.src, seed: b64(seed), at: Date.now() }));
      return gh("GET", "/repos/" + S.logs);
    }).then(function (r) {
      if (!r.private) throw new Error("That repository is public. The units' reports must go to a private one.");
      S.branch = r.default_branch || "main";
      S.login = (r.owner || {}).login || "";
      return gh("GET", repoPath("owner.json"), { raw: true, missing: null });
    }).then(function (t) {
      try { S.ownerKey = t ? JSON.parse(t).key : null; } catch (e) { S.ownerKey = null; }
      if (!S.ownerKey) { S.ownerKey = S.pub; return putFile("owner.json", JSON.stringify({ key: S.pub, note: "The owner's public key for commands from the units page. Put ADMIN_KEY=<key> in each unit's /etc/bluhour/remote.conf." }, null, 1) + "\n", "Owner key for the units page"); }
    }).then(function () {
      document.getElementById("who").textContent = S.logs;
      document.getElementById("lock").hidden = false;
      window.BluHourLive.start({ seed: S.seed, key: S.key, pub: S.pub, changed: liveChanged });
      S.view = "fleet";
      // Unlocked with Enter, the cursor is still in the passphrase box, and the page does not redraw under someone typing:
      // it would wait on "Unlocking…" for good. The box is done with, so let go of it.
      var el = document.activeElement;
      if (el && app.contains(el) && typeof el.blur === "function") el.blur();
      return refresh();
    }).then(function () {                      // a link from a problem report email: straight to that unit's notes
      var want = S.wantUnit; S.wantUnit = "";
      if (want && unitOf(want)) openUnit(want, "notes");
    });
  }
  // ---------------------------------------------------------------- Face ID (only inside the BluHour Fleet app)
  // The app keeps the passphrase in the phone's keychain, readable only after Face ID, and answers these four messages.
  // The page never stores the passphrase itself: it is asked for at unlock and handed over only on a tap.
  function bio(msg) {
    var hnd = ((window.webkit || {}).messageHandlers || {}).bluhourUnlock, pc = window.bluhourApp || {};
    if ((!hnd || typeof hnd.postMessage !== "function") && onPC() && typeof pc.unlock === "function") {      // the Windows app answers the same four messages
      try { return Promise.resolve(pc.unlock(msg)).then(function (r) { return r || {}; }); } catch (e) { return Promise.reject(e); }
    }
    if (!hnd || typeof hnd.postMessage !== "function") return Promise.reject(new Error("not in the app"));
    try { return Promise.resolve(hnd.postMessage(msg)).then(function (r) { return r || {}; }); } catch (e) { return Promise.reject(e); }
  }
  function bioName() { var k = (S.bio || {}).biometry; return k === "hello" ? "Windows Hello" : k === "touchid" ? "Touch ID" : "Face ID"; }
  function bioKept() {                         // where the passphrase is then kept, in words
    var n = bioName();
    return onPC() ? "The passphrase is then kept on this PC, encrypted with a key that only " + n + " can use."
      : "The passphrase is then kept in this " + dev() + "'s keychain, on this " + dev() + " only, and released only after " + n + ".";
  }
  function bioForget() { S.bioPass = ""; if (S.bio) S.bio.saved = false; return bio({ op: "forget" }).catch(function () { /* not in the app, or nothing saved */ }); }
  function unlockWith(p) {                    // the saved setup, opened with this passphrase; err.wrong when it is not the one
    var v = JSON.parse(localStorage.getItem(VAULT));
    return pbkdf(p, unb64(v.salt)).then(function (bits) {
      return crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
    }).then(function (k) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(v.iv) }, k, unb64(v.data)).catch(function () { var e = new Error("That passphrase is not right."); e.wrong = true; throw e; });
    }).then(function (plain) { return open(JSON.parse(new TextDecoder().decode(plain)), p); });
  }
  function bioWhy(why) {                       // the app's reason when Face ID cannot be used, in words
    var n = bioName();
    if (onPC()) return { cancelled: n + " was cancelled.", notEnrolled: "Set it up in Windows Settings, Accounts, Sign-in options.",
      lockedOut: n + " is locked. Sign in to Windows with your password or PIN, then try again.", timeout: n + " was not answered in time." }[why] || "";
    return { denied: n + " is turned off for BluHour Fleet. Turn it on in Settings, BluHour Fleet, " + n + ".",
      notEnrolled: n + " is not set up on this " + dev() + ". Set it up in Settings, then unlock here by typing once.",
      lockedOut: n + " is locked after too many tries. Unlock the " + dev() + " with its passcode, then try again." }[why] || "";
  }
  function bioState(r) { return { saved: !!r.saved, biometry: r.biometry || "none", why: typeof r.why === "string" ? r.why : "" }; }
  function bioSave() {                         // only ever called from a tap
    var p = S.bioPass, n = bioName(); S.bioPass = "";
    if (!p) return;
    bio({ op: "save", passphrase: p }).then(function (r) {
      S.bio.saved = !!r.saved;
      toast(r.saved ? n + " will unlock this page next time." : n + " could not be turned on. " + bioWhy(r.why));
    }, function () { toast(n + " could not be turned on."); }).then(render);
  }
  function bioOffer() {                        // straight after a typed unlock, over whatever the page shows; the card is the second chance
    var n = bioName();
    if (!document.getElementById("modal").hidden) return;      // another question is up: the card on the units screen still offers it
    confirmBox("Use " + n + " next time?", "Open this page with " + n + " in place of typing the passphrase. " + bioKept() + " Typing it always still works.",
      "Use " + n, bioSave, "Not now");
  }
  // The saved passphrase, for an owner who has forgotten it. The app asks for Face ID and gives it to this page, which keeps it
  // in memory for half a minute: gone on leaving the page or the screen, on locking and on opening a unit. No Copy button, on
  // purpose: iPhone and iPad share what is copied with other devices.
  function passHide() { clearTimeout(S.passTimer); S.passShown = ""; S.passAsk = 0; }
  function passShow() {
    passHide();
    var mine = S.passAsk = Date.now() + Math.random();
    bio({ op: "get" }).then(function (r) {
      if (S.passAsk !== mine || !S.token) return;
      if (document.hidden) throw new Error("not on screen");
      if (!r.passphrase) throw new Error("nothing saved");
      S.passShown = String(r.passphrase);
      S.passTimer = setTimeout(function () { passHide(); render(); }, PIN_SHOW_S * 1000);
      render();
    }).catch(function () { if (S.passAsk === mine) toast("The passphrase was not shown. Try again, and confirm with " + bioName() + "."); });
  }
  function bioCard() {
    if (!S.bioAsked) {                         // the page was reopened already unlocked: ask once whether Face ID is in use
      S.bioAsked = true;
      if (!S.bio) bio({ op: "has" }).then(function (r) { S.bio = bioState(r); if (S.token && S.view === "settings" && !typing()) render(); }, function () { /* not in the app */ });
    }
    if (!S.bio || !S.bio.biometry || S.bio.biometry === "none") return null;
    var n = bioName();
    if (S.bioPass && !S.bio.saved) return h("section", { class: "card", id: "biocard" }, h("h2", null, n),
      h("p", { class: "sub" }, "Open this page with " + n + " in place of typing the passphrase. " + bioKept() + " Typing it always still works."),
      h("div", { class: "row" }, h("button", { class: "btn gold", id: "biosave", on: { click: bioSave } }, "Use " + n + " next time"), h("button", { class: "btn quiet", id: "biolater", on: { click: function () { S.bioPass = ""; render(); } } }, "Not now")));
    if (S.bio.saved) return h("section", { class: "card", id: "biocard" }, h("h2", null, n),
      h("div", { class: "row" }, h("span", null, n + " unlocks this page on this " + dev() + "."), h("span", { class: "grow" }),
        h("button", { class: "btn small", id: "passshow", on: { click: function () { if (S.passShown) { passHide(); render(); } else passShow(); } } }, S.passShown ? "Hide passphrase" : "Show passphrase"),
        h("button", { class: "btn small quiet", id: "biostop", on: { click: function () {
          confirmBox("Stop using " + n + "?", "The saved passphrase is removed from this " + dev() + ". Be sure you know it: it cannot be recovered, and your units' key is made from it.", "Stop using " + n, function () {
            passHide(); bioForget().then(function () { toast(onPC() ? "The passphrase has been removed from this PC." : "The passphrase has been removed from this " + dev() + "'s keychain."); render(); });
          });
        } } }, "Stop using " + n)),
      S.passShown ? h("p", { class: "mono loginvalue", id: "passvalue" }, S.passShown) : null,
      S.passShown ? h("p", { class: "sub" }, "Hidden again after " + PIN_SHOW_S + " seconds. Capitals and spaces count. Keep it in a password manager: your units' key is made from it.") : null);
    return null;
  }
  function lock() {
    window.BluHourLive.stop();
    S.bioPass = ""; S.bioTried = true;        // after a lock Face ID waits for its button
    sessionStorage.removeItem(SESSION);
    clearTimeout(S.timer); clearTimeout(S.quick); S.live = {}; pinHide(); loginHide(); passHide(); S.netpw = ""; S.netAsk = null; S.lit = {};
    S.pushTok = ""; S.push = ""; S.releases = null; S.svc = null; S.svcAt = 0; S.relAt = 0; S.relErr = ""; S.token = ""; S.seed = null; S.key = null; S.tree = []; S.blobs = {}; S.boards = []; S.text = {}; S.wantUnit = "";
    S.extra = {}; window.BluHourUptime.lock(); window.BluHourService.lock(); window.BluHourBusiness.lock();      // nothing that was on the screen is kept
    document.body.classList.remove("tabbed"); setTag("");
    document.getElementById("who").textContent = "";
    document.getElementById("lock").hidden = true;
    loginView();
  }

  // ---------------------------------------------------------------- the setup, as a file or a link
  // The saved setup is already encrypted with the passphrase, so it can be carried to another browser as it is.
  function setupText() {
    var v = JSON.parse(localStorage.getItem(VAULT));
    return JSON.stringify({ bluhour: "units-setup", salt: v.salt, iv: v.iv, data: v.data });
  }
  function takeSetup(t) {
    var v = null; try { v = JSON.parse(t); } catch (e) { v = null; }
    if (!v || v.bluhour !== "units-setup" || [v.salt, v.iv, v.data].some(function (x) { return typeof x !== "string" || !/^[A-Za-z0-9+/=]+$/.test(x); })) return false;
    localStorage.setItem(VAULT, JSON.stringify({ salt: v.salt, iv: v.iv, data: v.data }));
    return true;
  }
  function setupLink() { return location.origin + location.pathname + "#setup=" + b64(utf8(setupText())).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function takePasted(t) {                    // the whole link, or only what follows #setup=
    var m = /(?:#setup=|^)([A-Za-z0-9_-]{40,})\s*$/.exec(String(t || "").trim());
    try { return !!m && takeSetup(new TextDecoder().decode(unb64(m[1]))); } catch (e) { return false; }
  }
  function takeLink() {                        // a setup link: the part after # never leaves the browser
    var m = /^#setup=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return "";
    history.replaceState(null, "", location.pathname);
    var ok = false; try { ok = takeSetup(new TextDecoder().decode(unb64(m[1]))); } catch (e) { ok = false; }
    if (ok) sessionStorage.removeItem(SESSION);
    return ok ? "Setup loaded from the link. Type your passphrase to open the page." : "That setup link is damaged. Copy it again from the page.";
  }

  // ---------------------------------------------------------------- log in
  function loginView(msg) {
    var has = !!localStorage.getItem(VAULT), err = h("p", { class: "err", role: "alert" }, msg || "");
    var pass = h("input", { type: "password", autocomplete: "current-password", id: "pass" });
    var go = h("button", { class: "btn gold", type: "submit" }, has ? "Unlock" : "Save and open");
    function fail(e) { err.textContent = e.message || String(e); go.disabled = false; go.textContent = has ? "Unlock" : "Save and open"; }
    if (!window.isSecureContext || !crypto.subtle) return show(h("section", { class: "card login" }, h("h1", null, "Units"), h("p", { class: "err" }, "This page only works over https.")));
    if (has) {
      var face = h("button", { class: "btn", type: "button", id: "biounlock", hidden: true, on: { click: function () { withFace(); } } }, "Unlock with Face ID");
      var withFace = function () {            // ask the app for the passphrase (it shows Face ID) and open with it
        face.disabled = true; err.textContent = "";
        bio({ op: "get" }).then(function (r) {
          if (!r.passphrase) throw new Error("nothing saved");
          go.disabled = true; go.textContent = "Unlocking…";
          return unlockWith(String(r.passphrase)).catch(function (e) {
            if (!e.wrong) throw e;
            return bioForget().then(function () { face.hidden = true; var x = new Error("The passphrase saved for " + bioName() + " no longer opens this device, so it has been removed. Type the passphrase."); x.shown = true; throw x; });
          });
        }).catch(function (e) {                // cancelled or not recognised: typing still works, and so does another try
          face.disabled = false; go.disabled = false; go.textContent = "Unlock";
          if (e && (e.shown || e.status)) err.textContent = e.message;
        });
      };
      var why = h("p", { class: "sub", id: "biowhy", hidden: true });
      var ready = bio({ op: "has" }).then(function (r) {
        S.bio = bioState(r);
        if (!document.body.contains(face)) return;
        if (bioWhy(S.bio.why)) { why.textContent = bioWhy(S.bio.why); why.hidden = false; }
        if (!S.bio.saved || S.bio.biometry === "none") return;
        face.textContent = "Unlock with " + bioName(); face.hidden = false;
        if (!S.bioTried) { S.bioTried = true; withFace(); }      // once per load of the page; after a lock it waits for the button
      }, function () { S.bio = null; });
      return show(h("form", { class: "card login", on: { submit: function (ev) {
        ev.preventDefault(); go.disabled = true; go.textContent = "Unlocking…"; err.textContent = "";
        var p = pass.value;
        unlockWith(p).then(function () {
          return ready.then(function () {       // a slow answer from the app cannot skip the offer
            if (!S.token || !S.bio || S.bio.biometry === "none" || S.bio.saved) return;
            S.bioPass = p; render(); bioOffer();      // kept in memory only, until the offer is answered or the page locks
          });
        }).catch(fail);
      } } },
        h("h1", null, "Units"),
        h("label", null, "Passphrase", pass), err, face, why,
        h("div", { class: "row" }, go, h("span", { class: "grow" }),
          h("button", { class: "btn quiet", type: "button", on: { click: function () {
            confirmBox("Forget this device?", "The saved token is removed from this browser. You will need the GitHub token and your passphrase to set it up again.", "Forget", function () { localStorage.removeItem(VAULT); window.BluHourUptime.forget(); bioForget(); loginView(); });
          } } }, "Forget this device"))));
    }
    var token = h("input", { type: "password", autocomplete: "off", placeholder: "github_pat_…" });
    var logs = h("input", { type: "text", autocomplete: "off", placeholder: "yourname/bluhour-logs", spellcheck: "false" });
    var src = h("input", { type: "text", autocomplete: "off", placeholder: "yourname/bluhour (optional)", spellcheck: "false" });
    var pass2 = h("input", { type: "password", autocomplete: "new-password" });
    pass.setAttribute("autocomplete", "new-password");
    show(h("form", { class: "card login", on: { submit: function (ev) {
      ev.preventDefault(); err.textContent = "";
      var d = { token: token.value.trim(), logs: logs.value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/+$/, ""), src: src.value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/+$/, "") };
      if (!d.token || !/^[\w.-]+\/[\w.-]+$/.test(d.logs)) return fail(new Error("Fill in the token and the repository as owner/name."));
      if (pass.value.length < 12) return fail(new Error("Use a passphrase of at least 12 characters. It is what stands between a stolen unit and your other units."));
      if (pass.value !== pass2.value) return fail(new Error("The two passphrases are not the same."));
      go.disabled = true; go.textContent = "Checking…";
      var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), p = pass.value;
      open(d, p).then(function () {
        if (S.ownerKey !== S.pub) return;       // shown as a warning on the page; the token is still saved
      }).then(function () { return pbkdf(p, salt); }).then(function (bits) {
        return crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["encrypt"]);
      }).then(function (k) { return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, utf8(JSON.stringify(d))); }).then(function (ct) {
        localStorage.setItem(VAULT, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(ct) }));
        bioForget();                            // a new setup may have a new passphrase: a saved one is not carried over
      }).catch(function (e) { sessionStorage.removeItem(SESSION); S.token = ""; loginView(e.message || String(e)); });
    } } },
      h("h1", null, "Set up this device"),
      h("p", null, "Shown once per browser. After this, the passphrase alone opens the page."),
      h("label", null, "GitHub token", token, h("span", { class: "hint" }, "A fine-grained token of your own that can read and write the units' private reports repository, and read the source repository if you want releases listed. Not the units' token.")),
      h("label", null, "Reports repository", logs),
      h("label", null, "Source repository", src),
      h("label", null, "Passphrase", pass, h("span", { class: "hint" }, "Use the same passphrase on every device: it also makes the key that signs commands to your units. It is never stored or sent.")),
      h("label", null, "Passphrase again", pass2), err,
      h("div", { class: "row" }, go),
      h("label", null, "Or paste a setup link copied from another device", h("input", { type: "text", id: "setuppaste", autocomplete: "off", spellcheck: "false", placeholder: "https://bluhourdmx.com/fleet/#setup=…", on: { input: function (ev) {
        var t = ev.target.value;
        if (t.length < 40) return;
        if (takePasted(t)) loginView("Setup loaded from the link. Type your passphrase to open the page.");
        else err.textContent = "That is not a whole setup link. Copy it again from the other device.";
      } } }), h("span", { class: "hint" }, "On the other device: open this page, find Setup file at the bottom, Copy setup link.")),
      h("label", null, "Or use a setup file saved from another browser", h("input", { type: "file", id: "setupfile", accept: ".json,application/json", on: { change: function (ev) {
        var f = ev.target.files[0];
        if (!f) return;
        f.text().then(function (t) {
          if (!takeSetup(t)) throw new Error("That is not a BluHour setup file.");
          loginView();
        }).catch(function (e) { err.textContent = e.message || String(e); });
      } } }), h("span", { class: "hint" }, "Then only the passphrase is asked for."))));
  }

  // ---------------------------------------------------------------- what state is a unit in
  function latestBuild() {
    var best = "";
    S.boards.forEach(function (b) { var u = b.st.update || {}; [u.latest_release, u.on_disk].forEach(function (v) { if (v && verCmp(v, best) > 0) best = ver(v).join("."); }); });
    return best;
  }
  function loadReleases() {                   // the source repository's releases, read at most every ten minutes
    if (!S.src || !S.token || Date.now() - S.relAt < 600000) return;
    S.relAt = Date.now();
    gh("GET", "/repos/" + S.src + "/releases?per_page=15").then(function (r) { S.releases = Array.isArray(r) ? r : []; S.relErr = ""; }, function (e) { S.relErr = e.message || "could not be read"; })
      .then(function () { if (S.token && !typing() && document.getElementById("modal").hidden) render(); });
  }
  function zipBuild(r) {                       // the build a release carries, from its BluHour-app-vX.zip
    var a = (r.assets || []).filter(function (x) { return /^BluHour-app-v[0-9][0-9.]*\.zip$/i.test(x.name || ""); })[0];
    return a ? ver(a.name).join(".") : "";
  }
  function forBeta(r) { return /^channel: beta\s*$/m.test(r.body || ""); }      // the line "Send build to venues" writes when a build goes to beta
  function released(st) {                      // the build this unit would fetch: the latest release, or on a test unit the newest pre-release too
    var rels = (S.releases || []).filter(function (r) { return !r.draft && zipBuild(r); });
    if (st.channel === "test") return rels.map(zipBuild).sort(verCmp).pop() || "";
    if (st.channel === "beta") return rels.filter(function (r) { return !r.prerelease || forBeta(r); }).map(zipBuild).sort(verCmp).pop() || "";
    rels = rels.filter(function (r) { return !r.prerelease; });
    return rels.length ? zipBuild(rels[0]) : "";
  }
  function newer(st) {                         // a released build this unit has neither installed nor downloaded
    var u = st.update || {}, have = [u.on_disk || (st.app || {}).build].concat((u.staged || []).map(function (x) { return x.build; })), r = released(st);
    return r && have[0] && have.every(function (v) { return !v || verCmp(v, r) < 0; }) ? r : "";
  }
  // A report says how a unit was when it wrote it, not how it is now. So a unit is only called well when it has just been
  // heard; a request it never took, or a report that is overdue, says that it is not there.
  function age(b) { var t = when(b.st.time); return t ? Math.max(0, (Date.now() - t.getTime()) / 1000) : Infinity; }
  function clock(d) {
    var today = Math.abs(Date.now() - d.getTime()) < 12 * 3600000;
    return d.toLocaleString([], today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }
  function live(b) { return window.BluHourLive.of(b.name); }      // what the live status service knows, or null: then the reports decide
  function liveChanged(name) {                 // the card alone when only its numbers moved; the whole page when a unit came or went
    if (!S.token || !S.boards.length || typing() || !document.getElementById("modal").hidden) return;
    var now = JSON.stringify(S.boards.map(function (b) { var l = live(b); return [l && l.online, stateOf(b)]; })), old = document.getElementById("connection"), b = S.view === "unit" && unitOf(S.unit);
    if (now !== S.liveWas) { S.liveWas = now; return S.view === "unit" || S.view === "fleet" || WIDE.matches ? render() : setTag(); }
    if (b && old && (!name || name === b.name)) {
      var open = old.querySelector("details[open]"), n = liveCard(b);
      if (open && n.querySelector("details")) n.querySelector("details").open = true;
      old.replaceWith(n);
    }
  }
  function liveCard(b) { return window.BluHourLive.card(h, b.name, clock, ago); }
  function heard(b) { var t = when(b.st.time); return !t ? "never heard from" : age(b) < 90 ? "heard just now" : "last heard " + ago(t); }
  function reach(b) {                          // "online", "quiet" (last heard a while ago, and that is normal), "missing", or "none"
    var l = live(b);
    if (l) return l.online ? "online" : "missing";
    if (!when(b.st.time)) return "none";
    if (ignored(b).some(function (c) { return c.seen !== undefined ? c.seen === b.st.time : when(b.st.time).getTime() < c.issued * 1000; })) return "missing";
    if (age(b) < FRESH_S) return "online";
    return (b.st.session || {}).open && !S.off[b.name] || age(b) > MISSED_S ? "missing" : "quiet";
  }
  function stateOf(b) {
    var st = b.st, a = st.app || {}, u = st.update || {}, r = reach(b), n, late;
    if (r === "none") return ["bad", "No report yet"];
    var l = live(b), top = l && l.online && l.state && l.state.headline;
    if (l && !l.online) return ["bad", "Offline since " + clock(new Date(l.seen))];
    if (r === "missing") return ["bad", "Not answering, " + heard(b)];
    if (top && top.state === "bad") return ["bad", top.title + ": " + top.text];
    if (l && l.state && l.at > when(b.st.time)) a = Object.assign({}, a, { answering: true });      // the newer word on it
    if (!a.answering) return ["bad", "Lighting app not answering"];
    if ((st.alerts || []).length) return ["bad", st.alerts.join(", ")];
    if (u.problem) return ["bad", u.problem];
    late = r === "quiet" ? ", " + heard(b) : "";
    if (u.restart_needed) return ["warn", "Build " + u.on_disk + " installed, restart needed" + late];
    var staged = (u.staged || []).filter(function (x) { return verCmp(x.build, u.on_disk) > 0; });
    if (staged.length) return ["warn", "Build " + staged[0].build + " downloaded, waiting to be installed" + late];
    if (top) return ["warn", top.title + ": " + top.text];
    // only builds this unit can get: what its own channel offers, or what it found itself. Never what another unit has.
    n = newer(st) || (u.latest_release && verCmp(u.on_disk || a.build, u.latest_release) < 0 ? ver(u.latest_release).join(".") : "");
    if (n) return ["warn", "Build " + n + " is available, not downloaded yet" + late];
    return r === "online" ? ["ok", "Running well", ""] : ["ok", "Fine when " + heard(b), " old"];      // " old": a gray dot, because it is not known to be well now
  }
  function every(st) {                        // how often this unit looks for commands: check_s on newer units, check_min on older ones
    var c = st.commands || {}, sec = Number(c.check_s) || (Number(c.check_min) || 2) * 60;
    if (sec < 90) return Math.round(sec) + " seconds";
    var m = Math.round(sec / 60);
    return m + (m === 1 ? " minute" : " minutes");
  }
  function keyState(st) {
    var c = st.commands || {};
    if (!c.enabled) return "off";
    return S.pub.slice(0, 8) === c.key ? "on" : "other";
  }

  // ---------------------------------------------------------------- getting around: Home, Business, Settings
  // On a phone and an upright iPad a bar along the bottom; on a wide screen the same three lead the list on the left.
  var PLACES = [["fleet", "Home"], ["business", "Business"], ["settings", "Settings"]];
  function go(view) { S.view = view; window.scrollTo(0, 0); var p = document.getElementById("pane"); if (p) p.scrollTop = 0; render(); schedule(); }
  function setTag(t) {
    var tag = document.querySelector(".top .tag");
    if (tag) tag.textContent = t !== undefined ? t || "Units" : S.view === "unit" ? S.unit : (PLACES.filter(function (p) { return p[0] === S.view; })[0] || PLACES[0])[1];
  }
  function icon(name) {                        // drawn here, so nothing is fetched and the security policy needs no exception
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    var d = { fleet: "M3 11.5 12 4l9 7.5M5.5 10v9.5h5v-6h3v6h5V10", business: "M4 20V11m5.5 9V5M15 20v-6m5.5 6V8.5M2.5 20h19",
      settings: "M4 7h8m4 0h4M4 17h4m4 0h8M14 5v4m-4 6v4" }[name];
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true");
    var p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.appendChild(p);
    return svg;
  }
  function trouble() {                         // how many things on the units want a look: units not well, and open problem reports
    return S.boards.reduce(function (n, b) { return n + (stateOf(b)[0] === "bad" ? 1 : 0) + openReports(b).length; }, 0);
  }
  function place(p, cls) {
    var here = S.view === p[0] || (p[0] === "fleet" && S.view === "unit" && !WIDE.matches), n = p[0] === "fleet" ? trouble() : 0;
    return h("button", { class: cls, id: (WIDE.matches ? "side" : "nav-") + (p[0] === "fleet" ? "home" : p[0]), "aria-current": here ? "page" : null, on: { click: function () { go(p[0]); } } },
      icon(p[0]), h("span", null, p[1]), n ? h("span", { class: "badge", id: "navbadge" }, n) : null);
  }
  function tabBar() { return h("nav", { class: "tabbar", id: "tabbar", "aria-label": "Sections" }, PLACES.map(function (p) { return place(p, "tabitem"); })); }
  function kit() {                             // what uptime.js, service.js and business.js are given to work with
    return { h: h, gh: gh, blob: blob, srcFile: srcFile, repoPath: repoPath, b64: b64, unb64: unb64, ago: ago, toast: toast, oops: oops, confirm: confirmBox,
      logs: function () { return S.logs; }, branch: function () { return S.branch; },
      reload: function () { return loadTree().then(function () { if (S.token) render(); }); },
      reports: function (b) {                  // this unit's problem reports from a panel, newest first
        var list = reportFiles(b.name).slice(0, 60);
        return loadReports(list).then(function (reps) { return reps.map(function (r, i) { return { at: when(r.time), text: summary(r).slice(0, 300), open: !b.notes.closed[list[i].id] }; }); });
      } };
  }
  // Numbers that take a moment (report history, service records, the latest events): what was known last time is drawn
  // at once and replaced when the new answer differs, so the screen neither waits nor flickers at each refresh.
  function later(key, promise, draw) {
    var x = S.extra || (S.extra = {});
    if (x[key] !== undefined) draw(x[key]);
    promise.then(function (v) { var same = JSON.stringify(v) === JSON.stringify(x[key]); x[key] = v; if (!same && S.token) draw(v); }, function () { /* the place stays as it was */ });
  }

  // ---------------------------------------------------------------- home: how the units are, and how the business is
  function fleetView() {
    var latest = latestBuild(), counts = { ok: 0, warn: 0, bad: 0 }, openN = 0, U = window.BluHourUptime, V = window.BluHourService, k = kit(), svc = {}, newest = null;
    var rows = S.boards.map(function (b) {
      var s = stateOf(b), a = b.st.app || {}, t = when(b.st.time);
      var open = openReports(b).length, nn = b.notes.notes.length;
      counts[s[0]]++; openN += open;
      if (t && (!newest || t > newest)) newest = t;
      svc[b.name] = h("div", { class: "sub", "data-service": b.name });
      return h("tr", { class: "unit", tabindex: "0", "data-unit": b.name, on: { click: function () { openUnit(b.name); }, keydown: function (e) { if (e.key === "Enter") openUnit(b.name); } } },
        h("td", { class: "serial" }, b.name),
        h("td", null, b.st.venue || "-", svc[b.name]),
        h("td", null, a.build || (b.st.update || {}).on_disk || "-"),
        h("td", null, h("span", { class: "pill " + s[0] + (s[2] || "") }, s[1])),
        h("td", null, ago(t), (b.st.session || {}).open ? h("div", { class: "sub" }, "logged on") : null),
        h("td", null, open ? h("span", { class: "pill bad", "data-open": String(open) }, open + " open") : null, nn ? h("div", { class: "sub" }, nn + (nn === 1 ? " note" : " notes")) : (open ? null : "-")),
        h("td", null, { on: "Ready", off: "Not set up", other: "Other key" }[keyState(b.st)]));
    });
    // the one line that says whether anything needs doing
    var n = S.boards.length, bad = S.boards.filter(function (b) { return stateOf(b)[0] === "bad"; }), cls = bad.length || openN ? "bad" : counts.warn ? "warn" : "ok";
    var liveN = window.BluHourLive.counts(S.boards.map(function (b) { return b.name; }));
    var words = !n ? "No units yet" : bad.length ? (bad.length === 1 ? "1 unit needs a look" : bad.length + " units need a look")
      : openN ? (openN === 1 ? "1 problem report is open" : openN + " problem reports are open")
      : counts.warn ? (n === 1 ? "Your unit has an update waiting" : "No unit has a problem, " + counts.warn + (counts.warn === 1 ? " has" : " have") + " an update waiting")
      : S.boards.every(function (b) { return reach(b) === "online"; }) ? (n === 1 ? "Your unit is running well" : "All " + n + " units are running well")
      : n === 1 ? "Your unit was fine when last heard" : "All " + n + " units were fine when last heard";
    var hero = h("section", { class: "hero " + cls, id: "hero" }, h("div", { class: "row" }, h("span", { class: "dot" }), h("h1", { id: "herowords" }, words), h("span", { class: "grow" }),
        h("button", { class: "btn small quiet", on: { click: function () { refresh(true); } } }, "Refresh")),
      bad.length ? h("ul", { class: "list" }, bad.map(function (b) {
        return h("li", { class: "unit", tabindex: "0", "data-unit": b.name, on: { click: function () { openUnit(b.name); }, keydown: function (e) { if (e.key === "Enter") openUnit(b.name); } } },
          h("span", null, h("b", { class: "mono" }, b.name), " ", h("span", { class: "sub" }, b.st.venue || "")), h("span", { class: "state bad" }, stateOf(b)[1]));
      })) : null,
      h("p", { class: "sub" }, n ? liveN.known ? liveN.online + " of " + n + (n === 1 ? " unit is" : " units are") + " connected right now." + (liveN.known < n ? " The others report about once an hour." : "") : "Newest report " + ago(newest) + ". Each unit reports about once an hour. Open one to ask how it is right now." : "A unit appears here after its first report."));

    var tRep = h("b", { id: "t-reporting" }, "…"), tWar = h("b", { id: "t-warranty" }, "…"), act = h("ul", { class: "list", id: "activity" }, h("li", null, h("span", { class: "sub" }, "Reading…")));
    later("up", U.each(k, S.boards), function (up) {
      var v = Object.keys(up).map(function (x) { return up[x].pct; });
      tRep.textContent = v.length ? U.pct(v.reduce(function (a, b) { return a + b; }, 0) / v.length) : "-";
    });
    later("svc", V.each(k, S.boards), function (all) {
      var inW = 0;
      Object.keys(all).forEach(function (x) {
        if (all[x].w.state === "in") inW++;
        if (svc[x]) svc[x].textContent = all[x].w.short + (all[x].counts.total ? " · " + all[x].counts.total + (all[x].counts.total === 1 ? " problem on record" : " problems on record") : "");
      });
      tWar.textContent = inW;
    });
    later("recent", U.recent(k, S.boards, 8), function (list) {
      act.replaceChildren.apply(act, list.length ? list.map(function (e) {
        return h("li", { class: "unit", tabindex: "0", "data-unit": e.unit, on: { click: function () { openUnit(e.unit, "history"); } } },
          h("span", null, h("span", { class: "state " + (e.bad ? "bad" : "ok") }, e.text), h("div", { class: "sub" }, e.unit + (e.venue ? " · " + e.venue : ""))), h("span", { class: "sub" }, ago(new Date(e.at))));
      }) : [h("li", null, h("span", { class: "sub" }, "Nothing has happened yet."))]);
    });

    show(ownerWarning(), hero,
      openReportsCard(),
      h("div", { class: "tiles" },
        h("div", { class: "tile" }, h("b", null, S.boards.length), h("span", null, S.boards.length === 1 ? "unit" : "units")),
        h("div", { class: "tile" }, h("b", null, counts.ok), h("span", null, "no problem seen")),
        h("div", { class: "tile" }, h("b", null, counts.warn), h("span", null, "update waiting")),
        h("div", { class: "tile" + (counts.bad ? " hot" : "") }, h("b", null, counts.bad), h("span", null, "need a look")),
        h("div", { class: "tile" + (openN ? " hot" : "") }, h("b", { id: "opencount" }, openN), h("span", null, "open problem reports")),
        h("div", { class: "tile" }, tRep, h("span", null, "of the time reporting, 30 days")),
        h("div", { class: "tile" }, tWar, h("span", null, "in warranty")),
        h("div", { class: "tile" }, h("b", null, latest || "-"), h("span", null, "latest build seen"))),
      S.boards.length ? WIDE.matches ? null : h("section", { class: "card scroll", id: "units" }, h("h2", null, "Units"), h("table", null,
        h("thead", null, h("tr", null, ["Serial", "Venue", "Build", "State", "Last report", "Notes and reports", "Remote control"].map(function (t) { return h("th", null, t); }))),
        h("tbody", null, rows)))
        : h("section", { class: "card" }, h("p", null, "No unit has reported yet. A unit appears here after its first report: on the unit, run ", h("span", { class: "mono" }, "sudo bluhour-remote report"), ".")),
      window.BluHourBusiness.snapshot(k, openBusiness),
      h("div", { class: "grid" },
        h("section", { class: "card" }, h("h2", null, "Lately on the units"), act),
        releasesCard()));
  }

  // ---------------------------------------------------------------- settings: this device, and the rules for every unit
  function settingsView() {
    show(ownerWarning(),
      h("div", { class: "row" }, h("h1", null, "Settings")),
      pushCard(),
      bioCard(),
      window.BluHourService.settingsCard(kit()),
      h("section", { class: "card" }, h("h2", null, "Owner key"),
        h("p", { class: "sub" }, "A unit takes commands from this page only when this line is in its settings file, /etc/bluhour/remote.conf. Until then the page can only show what the unit reports."),
        keyBox("ownerkey")),
      localStorage.getItem(VAULT) ? h("section", { class: "card" }, h("h2", null, "Setup file"),
        h("p", { class: "sub" }, "Saves this browser's setup (the token and repository names) as one file, encrypted with your passphrase. On a new browser, or after this one's data is cleared, choose the file on the setup screen and type the passphrase. Without the passphrase the file is no use to anyone; keep it somewhere private all the same."),
        h("div", { class: "row" }, h("button", { class: "btn", id: "savesetup", on: { click: function () {
          var a = h("a", { href: URL.createObjectURL(new Blob([setupText() + "\n"], { type: "application/json" })), download: "bluhour-units-setup.json" });
          document.body.appendChild(a); a.click(); a.remove();
        } } }, "Save setup file"),
          h("button", { class: "btn", id: "copysetup", on: { click: function () {
            var link = setupLink(), box = document.getElementById("setuplink");
            box.hidden = false; box.value = link; box.select();
            (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast("Setup link copied. Open it on the other device."); }, function () { toast("Copy the link from the box."); });
          } } }, "Copy setup link")),
        h("input", { type: "text", id: "setuplink", readonly: true, hidden: true, "aria-label": "Setup link" }),
        h("p", { class: "sub" }, "For the BluHour Fleet app on another phone, iPad or PC: copy the link here and paste it on that device's setup screen. In a browser, open the link itself. Or save the file to iCloud Drive and choose it there.")) : null,
      h("section", { class: "card", id: "thisdevice" }, h("h2", null, "This device"),
        dl([["Reports repository", S.logs], ["Source repository", S.src || "not set"], ["Locks by itself", "after " + IDLE_LOCK_MIN + " minutes without a touch"]]),
        h("div", { class: "row" }, h("button", { class: "btn", id: "locknow", on: { click: lock } }, "Lock now"))));
  }
  function sideList() {                        // the ways around and every unit, always in reach, beside whatever is open
    return h("nav", { class: "side", id: "side", "aria-label": "Sections and units" },
      PLACES.map(function (p) { return place(p, "sideitem home"); }),
      h("div", { class: "sidehead" }, S.boards.length === 1 ? "1 unit" : S.boards.length + " units"),
      S.boards.map(function (b) {
        var s = stateOf(b), a = b.st.app || {}, open = openReports(b).length, build = a.build || (b.st.update || {}).on_disk;
        return h("button", { class: "sideitem", "data-unit": b.name, "aria-current": S.view === "unit" && S.unit === b.name ? "page" : null, on: { click: function () { openUnit(b.name); } } },
          h("span", { class: "line" }, h("b", { class: "mono" }, b.name), h("span", { class: "sub" }, ago(when(b.st.time)))),
          h("span", { class: "line" }, h("span", { class: "venue" }, b.st.venue || "No venue"), h("span", { class: "sub" }, build ? "Build " + build : "")),
          h("span", { class: "state " + s[0] + (s[2] || "") }, s[1]),
          open ? h("span", { class: "state bad" }, open + (open === 1 ? " open problem report" : " open problem reports")) : null);
      }));
  }
  function keyBox(id) {                        // the whole ADMIN_KEY line, with a button that copies it
    var line = "ADMIN_KEY=" + S.pub, pre = h("pre", { id: id || null }, line);
    var btn = h("button", { class: "btn small", "data-copy": "ownerkey", on: { click: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(line) : Promise.reject()).then(function () {
        btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 2000);
      }, function () {                         // no clipboard access: select the line so one key press copies it
        var r = document.createRange(); r.selectNodeContents(pre); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        toast("Press Ctrl+C (or Copy) to copy the selected line.");
      });
    } } }, "Copy");
    return h("div", { class: "row" }, h("div", { class: "grow" }, pre), btn);
  }
  function ownerWarning() {
    if (!S.ownerKey || S.ownerKey === S.pub) return null;
    return h("div", { class: "banner bad" }, "The passphrase on this device is not the one your units were set up with, so they will refuse commands sent from here. Lock, choose Forget this device, and set it up again with the original passphrase. ",
      h("button", { class: "btn small quiet", on: { click: function () {
        confirmBox("Use this passphrase from now on?", "Every unit will then need the new ADMIN_KEY line in its settings before it takes commands again.", "Use this one", function () {
          putFile("owner.json", JSON.stringify({ key: S.pub }, null, 1) + "\n", "Owner key changed").then(function () { S.ownerKey = S.pub; render(); }).catch(oops);
        });
      } } }, "Or make this the owner key"));
  }
  function releasesCard() {
    if (!S.src) return null;
    loadReleases();
    if (S.relErr) return h("section", { class: "card" }, h("h2", null, "Releases"), h("p", { class: "sub", id: "relerr" }, "Could not read releases from " + S.src + " (" + S.relErr +
      "). The token needs Contents: Read-only on that repository. Until then units are asked to look for themselves when you open them."));
    if (!S.releases) return h("section", { class: "card" }, h("h2", null, "Releases"), h("p", { class: "sub" }, "Loading…"));
    return h("section", { class: "card" }, h("h2", null, "Releases"),
      S.releases.length ? h("ul", { class: "list" }, S.releases.slice(0, 5).map(function (r) {
        return h("li", null, h("span", null, r.name || r.tag_name || "", h("span", { class: "sub" }, r.draft ? " draft" : !zipBuild(r) ? "" : !r.prerelease ? " all venues" : forBeta(r) ? " beta" : " test only")), h("span", { class: "sub" }, r.published_at ? ago(new Date(r.published_at)) : ""));
      })) : h("p", { class: "sub" }, "None yet."));
  }

  // ---------------------------------------------------------------- one unit
  function unitOf(name) { return S.boards.find(function (b) { return b.name === name; }); }
  function openUnit(name, tab) { delete S.askedAt[name]; S.netpw = ""; S.netAsk = null; S.view = "unit"; S.unit = name; S.tab = tab || "health"; S.autoUntil = 0; window.scrollTo(0, 0); render(); schedule(); }
  function files(name, dir) {
    var p = "boards/" + name + "/" + dir + "/";
    return S.tree.filter(function (t) { return t.path.indexOf(p) === 0; }).map(function (t) { return t.path.slice(p.length); }).sort().reverse();
  }
  function patience(b, cmd) {                 // how long a unit gets to answer: a slow job longer, and one that looks less often too
    var c = b.st.commands || {}, look = Number(c.check_s) || (Number(c.check_min) || 2) * 60;
    return (SLOW.indexOf(cmd) >= 0 ? SLOW_S : ANSWER_S) + (look > 10 ? look : 0);
  }
  function asks(b) {                          // requests the unit has not answered: those sent from this browser, and any
    var done = {}, seen = {};                 // still waiting in the repository (so a reload, or another device, sees them too)
    (((b.st.commands || {}).results) || []).forEach(function (r) { done[r.id] = r; });
    return (S.busy[b.name] || []).concat((b.cmds || []).filter(function (c) { return c.expires * 1000 > Date.now(); })).filter(function (c) {
      if (seen[c.id] || done[c.id] || S.gone[c.id]) return false;
      return (seen[c.id] = true);
    });
  }
  function overdue(b, c) { var l = live(b); if (l && !l.online && Date.now() / 1000 - c.issued > 5) return true; return Date.now() / 1000 - c.issued >= patience(b, c.cmd); }
  function pending(b) { return asks(b).filter(function (c) { return !overdue(b, c); }); }       // still worth waiting for
  function ignored(b) { return asks(b).filter(function (c) { return overdue(b, c); }); }        // the unit never took these
  function withdraw(b, ids) {                 // take requests back out of the unit's file, so it cannot carry them out later
    var path = "boards/" + b.name + "/commands.json";
    return inTurn(b.name, function () { return gh("GET", repoPath(path), { missing: null }).then(function (cur) {
      var old = []; try { old = JSON.parse(new TextDecoder().decode(unb64(cur.content))).commands || []; } catch (e) { /* none */ }
      var keep = old.filter(function (o) { return o && ids.indexOf(o.id) < 0; });
      if (!cur || keep.length === old.length) return;
      return gh("PUT", repoPath(path), { body: { message: b.name + ": a request was withdrawn on the units page", content: b64(utf8(JSON.stringify({ commands: keep }, null, 1) + "\n")), branch: S.branch, sha: cur.sha } });
    }); }).then(function () { ids.forEach(function (i) { S.gone[i] = 1; }); });
  }
  function askFresh(b) {                      // a quiet "how are you now?", once for each report we have
    if (live(b) && !live(b).online) return;     // it is not there: nothing to ask
    if (keyState(b.st) !== "on" || document.hidden || S.askedAt[b.name] === (b.st.time || "-") || asks(b).some(function (c) { return c.cmd === "report" && !overdue(b, c); })) return;
    S.askedAt[b.name] = b.st.time || "-";
    setTimeout(function () { var n = unitOf(b.name); if (S.token && n) send(n, "report", "", RESET_LIFE_S, true).catch(function () { /* the line still says when it was last heard */ }); }, 0);
  }
  function unanswered(b) {                    // what to say, and do, about requests the unit never took
    var list = ignored(b).filter(function (c) { return !c.auto && c.cmd !== "report"; });
    return list.map(function (c) {
      var name = LABEL[c.cmd] || c.cmd, open = c.expires * 1000 > Date.now();
      var away = function () { S.gone[c.id] = 1; render(); };
      if (c.cmd === "logoff") return h("div", { class: "banner", "data-unanswered": c.cmd }, h("p", null, "You are logged off here. " + b.name + " did not answer, so its own log-on ends by itself" + (when((b.st.session || {}).until) ? " at " + clock(when(b.st.session.until)) : "") + "."),
        h("div", { class: "row" }, h("button", { class: "btn small", on: { click: away } }, "OK")));
      return h("div", { class: "banner bad", "data-unanswered": c.cmd },
        h("p", null, h("b", null, name + ": " + b.name + " did not answer."), (c.seen !== undefined && c.seen !== b.st.time ? " It has reported since then, but said nothing about this." : "") +
          (open ? " If it comes back before " + clock(new Date(c.expires * 1000)) + " it will still do this, unless you cancel." : " The request has run out, so it will not be done later.")),
        h("div", { class: "row" }, h("button", { class: "btn small", "data-again": c.cmd, on: { click: function (ev) {
          ev.target.disabled = true;
          withdraw(b, [c.id]).then(function () { return send(b, c.cmd, c.arg, c.expires - c.issued); }).then(function () { toast(name + " sent again. Waiting for the unit."); }).catch(function (e) { ev.target.disabled = false; oops(e); });
        } } }, "Try again"), h("button", { class: "btn small quiet", "data-cancel": c.cmd, on: { click: function (ev) {
          if (!open) return away();
          ev.target.disabled = true;
          withdraw(b, [c.id]).then(function () { toast("Cancelled. " + b.name + " will not do it later."); render(); }).catch(function (e) { ev.target.disabled = false; oops(e); });
        } } }, open ? "Cancel" : "OK")));
    });
  }
  function send(b, cmd, arg, life, auto) {
    var fkey = b.name + ":" + cmd;
    if (S.flight[fkey] || (cmd !== "session" && pending(b).some(function (c) { return c.cmd === cmd; }))) return Promise.reject(new Error("That is already on its way to " + b.name + "."));
    S.flight[fkey] = 1;
    render();                                 // its button goes grey now, not when GitHub has answered
    return sendNow(b, cmd, arg, life, auto).then(function (c) { delete S.flight[fkey]; return c; }, function (e) { delete S.flight[fkey]; throw e; });
  }
  function inTurn(name, fn) {                  // one change to a unit's file at a time: two at once would refuse each other
    var p = (S.line[name] || Promise.resolve()).then(fn);
    S.line[name] = p.catch(function () { /* told to whoever asked */ });
    return p;
  }
  function sendNow(b, cmd, arg, life, auto) { return inTurn(b.name, function () { return sendIt(b, cmd, arg, life, auto); }); }
  function sendIt(b, cmd, arg, life, auto) {
    var now = Math.floor(Date.now() / 1000), path = "boards/" + b.name + "/commands.json";
    var c = { id: crypto.randomUUID(), serial: b.name, cmd: cmd, arg: arg || "", issued: now, expires: now + (life || 900) };
    var text = "bluhour-command-v1\n" + [c.serial, c.id, c.cmd, c.arg, c.issued, c.expires].join("\n");
    return crypto.subtle.sign({ name: "Ed25519" }, S.key, utf8(text)).then(function (sig) {
      c.sig = b64(sig);
      return gh("GET", repoPath(path), { missing: null });
    }).then(function (cur) {
      var old = []; try { old = JSON.parse(new TextDecoder().decode(unb64(cur.content))).commands || []; } catch (e) { /* none yet */ }
      var done = {}; (((b.st.commands || {}).results) || []).forEach(function (r) { done[r.id] = 1; });
      old = old.filter(function (o) { return o && !done[o.id] && !S.gone[o.id] && o.expires > now; }).slice(-8);
      var body = { message: b.name + ": " + cmd + " asked from the units page", content: b64(utf8(JSON.stringify({ commands: old.concat([c]) }, null, 1) + "\n")), branch: S.branch };
      if (cur && cur.sha) body.sha = cur.sha;
      return gh("PUT", repoPath(path), { body: body });
    }).then(function () {
      c.auto = !!auto; c.seen = b.st.time || "";      // for this page only: neither is in what was sent
      if (cmd === "session") delete S.off[b.name];
      (S.busy[b.name] = S.busy[b.name] || []).push(c);
      if (!auto || !typing()) render();
      schedule(5000);
      setTimeout(function () { if (S.token && !typing() && document.getElementById("modal").hidden) render(); }, patience(b, cmd) * 1000 + 1500);      // time to say it did not answer
      window.BluHourLive.look(b.name);
      watch(b.name, c);
      return c;
    });
  }
  function oops(e) { toast(e.message || String(e)); if (e.status === 401) lock(); }
  function ask(b, label, cmd, arg, opt) {
    opt = opt || {};
    var go = function () { send(b, cmd, arg).then(function () { if (opt.then) return opt.then(); toast(label + " sent to " + b.name + ". Waiting for the unit."); }).catch(oops); };
    var lookOnly = (b.st.commands || {}).controls === "view" && LOOK.indexOf(cmd) < 0;
    var onItsWay = S.flight[b.name + ":" + cmd] || pending(b).some(function (c) { return c.cmd === cmd; });      // never the same thing twice while the first is on its way
    if (onItsWay) { opt = Object.assign({}, opt, { disabled: true }); label = (BUSY[cmd] || label) + "…"; }
    return h("button", { class: "btn" + (opt.danger ? " danger" : "") + (opt.gold ? " gold" : ""), "data-cmd": cmd, disabled: opt.disabled || lookOnly || false,
      title: lookOnly ? "This unit is set to look-only (REMOTE_CONTROLS=view)" : null, on: { click: function () {
      if (opt.confirm) confirmBox(label + " on " + b.name + "?", opt.confirm, label, go); else go();
    } } }, label);
  }
  function confirmBox(title, text, yes, fn, no) {
    var m = document.getElementById("modal");
    function close() { m.hidden = true; m.replaceChildren(); }
    m.replaceChildren(h("div", { class: "card", role: "dialog", "aria-modal": "true" }, h("h1", null, title), h("p", null, text),
      h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn quiet", id: "confirm-no", on: { click: close } }, no || "Cancel"),
        h("button", { class: "btn gold", id: "confirm-yes", on: { click: function () { close(); fn(); } } }, yes))));
    m.hidden = false;
    m.querySelector("#confirm-yes").focus();
  }
  function serialBox(b, title, text, yes, fn) {   // a confirmation that needs the unit's serial typed in
    var m = document.getElementById("modal");
    function close() { m.hidden = true; m.replaceChildren(); }
    function right() { return box.value.trim().toUpperCase() === b.name.toUpperCase(); }
    var box = h("input", { type: "text", id: "confirm-serial", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", on: { input: function () { go.disabled = !right(); } } });
    var go = h("button", { class: "btn danger", id: "confirm-yes", type: "submit", disabled: true }, yes);
    m.replaceChildren(h("form", { class: "card", role: "dialog", "aria-modal": "true", on: { submit: function (ev) { ev.preventDefault(); if (right()) { close(); fn(); } } } },
      h("h1", null, title), text.map(function (t) { return h("p", null, t); }), h("label", null, "Type " + b.name + " to go on", box),
      h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn quiet", id: "confirm-no", type: "button", on: { click: close } }, "Cancel"), go)));
    m.hidden = false;
    box.focus();
  }
  function dl(pairs) {
    return h("dl", null, pairs.filter(function (p) { return p && p[1] != null && p[1] !== ""; }).map(function (p) { return [h("dt", null, p[0]), h("dd", null, p[1])]; }));
  }
  function meter(used, total, unit) {
    if (!total) return "-";
    var f = Math.max(0, Math.min(1, used / total));
    return h("div", null, Math.round(used) + " of " + Math.round(total) + " " + unit + " used", h("div", { class: "bar" + (f > 0.92 ? " bad" : f > 0.8 ? " warn" : "") }, h("i", { width: Math.round(f * 100) + "%" })));
  }

  function unitView() {
    var b = unitOf(S.unit);
    if (!b) { S.view = "fleet"; return fleetView(); }
    var st = b.st, s = stateOf(b), ks = keyState(st), sess = st.session || {}, r = reach(b);
    if (!sess.open) delete S.off[b.name];      // the unit has caught up
    var on = !!sess.open && st.detail === "full" && !S.off[b.name];
    var wait = pending(b), until = when(sess.until), asking = wait.some(function (c) { return c.cmd === "report"; });
    if (until && until.getTime() < Date.now()) on = false;      // it ran out, whether or not the unit could say so
    if (r !== "online" || age(b) > (on ? FRESH_S / 2 + 30 : FRESH_S)) askFresh(b);
    var head = [
      h("div", { class: "row" }, h("button", { class: "btn small quiet", id: "back", on: { click: function () { S.view = "fleet"; render(); schedule(); } } }, "← Home")),
      h("div", { class: "row" }, h("h1", null, b.name), h("span", { class: "sub" }, st.venue || ""), h("span", { class: "pill " + s[0] + (s[2] || "") }, s[1]), h("span", { class: "grow" }),
        h("span", { class: "sub", id: "heard" }, asking && age(b) > 90 ? "Asking it now…" : when(st.time) ? (live(b) ? "Last full report " : "Last heard ") + (age(b) < 90 ? "just now" : clock(when(st.time)) + ", " + ago(when(st.time))) : ""),
        ks === "on" && !asking && age(b) > 90 && !(live(b) && !live(b).online) ? h("button", { class: "btn small quiet", id: "asknow", on: { click: function () { delete S.askedAt[b.name]; ignored(b).forEach(function (c) { if (c.cmd === "report") S.gone[c.id] = 1; }); askFresh(b); } } }, "Ask again") : null),
      ownerWarning()];
    if (r === "missing" && !live(b) && (!asking || ignored(b).length)) head.push(h("div", { class: "banner bad", id: "notthere" }, h("b", null, b.name + " is not answering. "), "It may have no power or no internet: that cannot be told from here. What is shown below is how it was at " + clock(when(st.time)) + "."));
    head = head.concat(unanswered(b));
    if (window.BluHourLive.on) head.push(liveCard(b));
    var nRep = openReports(b).length;
    if (nRep && S.tab !== "notes") head.push(h("div", { class: "banner bad", id: "openbanner" }, (nRep === 1 ? "1 problem report from this unit is open. " : nRep + " problem reports from this unit are open. "),
      h("button", { class: "btn small", on: { click: function () { S.tab = "notes"; render(); var n = document.getElementById("notes"); if (n) n.scrollIntoView(); } } }, "Show")));
    var shown = wait.filter(function (c) { return !c.auto && !(c.cmd === "logoff" && S.off[b.name]); });
    var trying = (st.network || {}).change;
    if (trying) head.push(h("div", { class: "banner info", id: "nettrying" }, "The unit is trying a network change (" + trying.what + "). It keeps it once it has checked in over the new setup. If it cannot, it puts the old setting back by itself, by about " +
      new Date(trying.until * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ". It may go quiet until then."));
    else if (shown.length) head.push(h("div", { class: "banner info", id: "waiting" }, "Waiting for the unit: " + shown.map(function (c) { return LABEL[c.cmd] || c.cmd; }).join(", ") +
      ". A unit that is not logged on looks for commands every " + every(st) + "; a logged on unit, every few seconds."));
    var last = (((st.commands || {}).results) || []).slice(-1)[0];
    var stale = last && !last.ok && last.cmd === "install" && (st.update || {}).restart_needed;      // the build is in place: nothing failed that matters
    if (last && !stale && (S.busy[b.name] || []).some(function (c) { return c.id === last.id && !c.auto; })) {
      var inUse = !last.ok && last.cmd === "factory-reset" && /^in use: /.test(last.msg || "");
      var netUse = !last.ok && last.cmd === "net" && /^in use: /.test(last.msg || ""), again = netUse && S.netAsk && S.netAsk.id === last.id ? S.netAsk : null;
      head.push(h("div", { class: "banner " + (last.ok ? "info" : "bad"), id: "lastresult" }, inUse || netUse ? (inUse ? "Not reset. " : "Not changed. ") + last.msg.replace(/^in use: /, "") + " " : last.cmd === "net" ? (last.ok ? "Done: " : "Did not work: ") + last.msg : (last.ok ? "Done: " : "Did not work: ") + last.cmd + ". " + last.msg,
        inUse ? h("button", { class: "btn small danger", id: "resetanyway", disabled: resetting(b), on: { click: function () { factoryReset(b, "anyway"); } } }, "Reset anyway") : null,
        again ? h("button", { class: "btn small danger", id: "netanyway", disabled: netBusy(b), on: { click: function () { netSend(b, Object.assign({}, again.change, { anyway: true })); } } }, "Do it anyway") : null));
    }

    loadReleases();
    if (ks === "on" && r !== "missing") { autoCheck(b); offer(b); }                 // the install and restart prompts, logged on or not
    if (!on) {
      var body;
      if (ks === "off") body = h("section", { class: "card" }, h("h2", null, "Remote control is not set up on this unit"),
        h("p", null, "Add this line to /etc/bluhour/remote.conf on the unit (over SSH, or at the venue). It takes effect within a couple of minutes, with no restart."),
        keyBox(),
        h("p", { class: "sub" }, "Until then this page shows what the unit reports and nothing can be sent to it."));
      else if (ks === "other") body = h("section", { class: "card" }, h("h2", null, "This unit answers to a different owner key"),
        h("p", null, "Its settings hold an ADMIN_KEY made from another passphrase. Replace that line on the unit with this one:"), keyBox());
      else body = h("section", { class: "card" }, h("h2", null, "Not logged on"),
        h("p", null, "Until you log on, this unit sends only its build, whether it is well and whether an update is waiting. Logging on asks it for the full picture: hardware, numbers, logs, and the controls."),
        h("div", { class: "row" }, ask(b, "Log on", "session", "30", { gold: true, disabled: wait.some(function (c) { return c.cmd === "session"; }) }),
          h("span", { class: "sub" }, "The unit picks this up within about " + every(st) + " and stays logged on for 30 minutes.")));
      return show(head, S.tab === "notes" ? [notesCard(b), body] : [body, notesCard(b)], h("div", { class: "grid" }, pinCard(b)), st.detail === "full" && when(st.time) ? [h("p", { class: "sub" }, "As of its last report:"), healthTab(b)] : smallCard(st), historyCard(b));
    }
    // logged on: keep it open while this page is being used, for at most two hours without a click
    if (!S.autoUntil) S.autoUntil = Date.now() + 2 * 3600000;
    if (until && until.getTime() - Date.now() < 8 * 60000 && Date.now() < S.autoUntil && !document.hidden && r === "online" && !wait.some(function (c) { return c.cmd === "session"; }))
      send(b, "session", "30", 0, true).catch(oops);
    var nOpen = openReports(b).length;
    var tabs = [["health", "Health"], ["notes", "Notes" + (nOpen ? " (" + nOpen + " open)" : "")], ["network", "Network"], ["control", "Update and restart"], ["diag", "Diagnostics"], ["logs", "Logs"], ["shows", "Shows"], ["history", "History"]];
    show(head,
      h("div", { class: "row" }, h("span", { class: "pill " + (r === "online" ? "ok" : "warn"), id: "loggedon" }, "Logged on" + (until ? " until " + until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "")),
        h("span", { class: "grow" }), ask(b, "Log off", "logoff", "", { then: function () { S.off[b.name] = 1; render(); } })),
      h("div", { class: "tabs", role: "tablist" }, tabs.map(function (t) {
        return h("button", { role: "tab", "aria-selected": String(S.tab === t[0]), "data-tab": t[0], on: { click: function () { S.tab = t[0]; render(); } } }, t[1]);
      })),
      { health: healthTab, notes: notesCard, control: controlTab, network: networkTab, diag: diagTab, logs: logsTab, shows: showsTab, history: historyCard }[S.tab](b));
  }
  // After a Check for update sent from this browser comes back with a newer build downloaded, offer to install it; after
  // that install comes back, offer the restart that starts it. Each offer is made once.
  function asked(key, set) {                   // restart prompts already shown in this browser: once per install, reloads included
    var list = [];
    try { list = JSON.parse(localStorage.getItem("bluhour.units.asked") || "[]"); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];
    if (!set) return list.indexOf(key) >= 0;
    if (list.indexOf(key) < 0) list.push(key);
    try { localStorage.setItem("bluhour.units.asked", JSON.stringify(list.slice(-60))); } catch (e) { /* private browsing: asked again after a reload */ }
  }
  function autoCheck(b) {                      // ask the unit to fetch a new build by itself: once per build, never on every refresh
    var u = b.st.update || {}, n = newer(b.st), key;
    if (!S.src) return;
    if (S.relErr) key = "check:" + b.name + ":h" + Math.floor(Date.now() / 3600000);      // releases unreadable here: at most once an hour
    else if (S.releases && n) key = "check:" + b.name + ":" + n;
    else return;
    if (u.restart_needed || asked(key) || S.flight[b.name + ":check"] || pending(b).some(function (c) { return c.cmd === "check" || c.cmd === "install"; })) return;
    asked(key, true);
    setTimeout(function () {
      send(b, "check", "").then(function () { toast(n ? "Build " + n + " is out. " + b.name + " has been asked to download it." : b.name + " has been asked to look for an update."); }).catch(function () { /* the button is still there */ });
    }, 0);
  }
  function offer(b) {
    var u = b.st.update || {}, mine = {}, modal = document.getElementById("modal");
    if (!modal.hidden) return;
    (S.busy[b.name] || []).forEach(function (c) { mine[c.id] = 1; });
    var res = (((b.st.commands || {}).results) || []).filter(function (r) { return mine[r.id] && r.ok && !S.offered[r.id]; });
    var staged = (u.staged || []).filter(function (x) { return verCmp(x.build, u.on_disk) > 0; });
    var checked = res.filter(function (r) { return r.cmd === "check"; }).pop(), installed = res.filter(function (r) { return r.cmd === "install"; }).pop();
    var rkey = "restart:" + b.name + ":" + u.on_disk;
    if (u.restart_needed && u.on_disk && (b.st.commands || {}).controls !== "view" && !S.offered[rkey] && !asked(rkey) && !pending(b).some(function (c) { return c.cmd === "restart" || c.cmd === "install"; })) {
      S.offered[rkey] = 1; asked(rkey, true);
      if (installed) S.offered[installed.id] = 1;
      confirmBox("Restart the app on " + b.name + " now?", "Build " + u.on_disk + " is installed and starts running when the lighting app restarts. The lights may blip for a moment while it restarts, then what was playing comes back. Best not during a show. Nothing restarts unless you choose it: Later leaves it for the Restart the app button.", "Restart the app",
        function () { send(b, "restart", "").then(function () { toast("Restart sent to " + b.name + ". Waiting for the unit."); }).catch(oops); }, "Later");
    } else if (staged.length && (b.st.commands || {}).controls !== "view" && (checked || !asked("install:" + b.name + ":" + staged[0].build)) && !pending(b).some(function (c) { return c.cmd === "install"; })) {
      asked("install:" + b.name + ":" + staged[0].build, true);
      res.forEach(function (r) { if (r.cmd === "check") S.offered[r.id] = 1; });
      confirmBox("Install build " + staged[0].build + " on " + b.name + "?", "Build " + staged[0].build + " is downloaded and waiting (the unit has " + (u.on_disk || "?") + "). Installing puts it in place without interrupting the lights; it starts running at the next restart of the app, which you will be offered next.", "Install build " + staged[0].build,
        function () { send(b, "install", "").then(function () { toast("Install sent to " + b.name + ". Waiting for the unit."); }).catch(oops); }, "Not now");
    }
  }
  function smallCard(st) {
    var u = st.update || {}, a = st.app || {};
    return h("section", { class: "card" }, h("h2", null, "What the unit last reported"), dl([
      ["Build running", a.build], ["Lighting app", a.answering ? "answering" : "not answering"], ["Faults", (st.alerts || []).join(", ") || "none"],
      ["Build installed", u.on_disk], ["Waiting to install", (u.staged || []).map(function (x) { return x.build; }).join(", ")], ["Latest release", u.latest_release],
      ["Last update event", u.last], ["Reported", st.time]]));
  }
  function engineLoad(t) {                     // 100% is where the lights drop below 40 updates a second
    var e = t.engine || {}, pct = t.load_pct != null ? Number(t.load_pct) : (t.frame_ms != null ? Math.round(t.frame_ms / 18.75 * 100) : null);
    if (pct == null || isNaN(pct)) return null;
    var parts = [pct + "%"], once = e.at_once || {};
    if (e.lights != null) parts.push(Number(e.lights).toLocaleString() + " lights" + (e.channels != null ? ", " + Number(e.channels).toLocaleString() + " channels" : "") + (e.universes != null ? " on " + e.universes + " universes" : ""));
    if (e.fps != null) parts.push(e.fps + " updates a second");
    var warn = [];
    if (pct > 100) warn.push("over 100%: the lights still run, at fewer than 40 updates a second");
    if (once.errors > 0) warn.push("fast path errors: " + once.errors + (once.last_error ? " (" + once.last_error + ")" : ""));
    if (once.off === true) warn.push("fast path is off");
    return h("div", { id: "engineload" }, parts.join(" · "), h("div", { class: "bar" + (pct > 100 ? " bad" : pct > 80 ? " warn" : "") }, h("i", { width: Math.min(100, pct) + "%" })),
      warn.length ? h("div", { class: "err" }, warn.join("; ")) : null);
  }
  // ---------------------------------------------------------------- why are the lights dark?
  // A unit with remote service 5.2 looks for itself and says it per universe. An older one is asked for a report, and this
  // page compares it with the one before: less exact, but it needs nothing new on the unit.
  function lightsAsk(b) {
    if (able(b, "lights")) return send(b, "lights", "");
    var a = b.st.app || {}, mark = { time: b.st.time, packets: ((a.info || {}).artnet || {}).packets, errors: ((a.info || {}).artnet || {}).errors, up: (a.info || {}).uptime_s, asked: Date.now() };
    if (S.flight[b.name + ":report"] || pending(b).some(function (c) { return c.cmd === "report"; })) { S.lit[b.name] = mark; render(); return Promise.resolve(); }      // one is on its way already: that one will do
    return send(b, "report", "").then(function (c) { S.lit[b.name] = mark; render(); return c; });
  }
  function lightsFrom(b, was) {
    var st = b.st, a = st.app || {}, i = a.info || {}, t = a.timing || {}, art = i.artnet || {}, out = [], own = (st.addresses || []).map(function (x) { return String(x.addr); });
    var say = function (id, state, title, text, tip) { out.push({ id: id, state: state, title: title, text: text, tip: tip || "" }); };
    if (!a.answering) say("engine", "bad", "Lighting app", "The lighting app is not answering", "Restart the app.");
    else {
      say("engine", i.link || i.mcu === false ? "warn" : t.fps != null && t.fps < 20 ? "warn" : "ok", "Lighting app", i.link || (i.mcu === false ? "Running, but the unit's own DMX plug does not answer" : "Running" + (t.fps != null ? ", " + t.fps + " frames a second" : "")));
      if (a.lights != null) say("show", a.lights ? "ok" : "bad", "Show", a.lights ? a.lights + " lights" : "There are no lights in the show", a.lights ? "" : "Import the show again.");
      if (a.lights && a.lights_on != null) say("lit", a.lights_on ? "ok" : "warn", "Playing", a.lights_on ? a.lights_on + " of " + a.lights + " lights are on" : "Every light is off in the show", a.lights_on ? "" : "Blackout is on, the master is down, or nothing is playing. Look at the panel.");
      var outs = (a.outputs || []).filter(function (u) { return (u.artnet || {}).on; }), to = [], again = i.uptime_s != null && was.up != null && i.uptime_s < was.up;
      outs.forEach(function (u) { if (to.indexOf(u.artnet.target) < 0) to.push(u.artnet.target); });
      if (outs.length) {
        var where = to.join(", "), secs = when(st.time) && when(was.time) ? (when(st.time) - when(was.time)) / 1000 : 0, n = art.packets != null && was.packets != null && !again && secs > 0 ? art.packets - was.packets : null;
        if (to.some(function (x) { return /^2\./.test(x); }) && !own.some(function (x) { return /^2\./.test(x); })) say("sending", "bad", "Sending", "To " + where + ", but the unit has no address on the lights' network", "Check the cable to the lights' switch, and that no other router is on it.");
        else if (n === null) say("sending", "unknown", "Sending", "Set to send to " + where + ". Whether it does could not be measured this time", "Check once more.");
        else if (n <= 0) say("sending", "bad", "Sending", "Nothing is going out to " + where, "Restart the app.");
        else say("sending", "ok", "Sending", "To " + where + ", about " + Math.max(1, Math.round(n / secs)) + " packets a second", "This unit's remote service cannot say whether the nodes answer. That needs version 5.2. If lights stay dark, check each node's power, cable and universe number.");
      }
      if (i.send_errors) say("errors", "warn", "DMX plug", i.send_errors + " errors since the app started" + (i.last_send_error ? " (" + i.last_send_error + ")" : ""));
      if (was.errors != null && art.errors > was.errors) say("errors2", "warn", "Network", "The network refused " + (art.errors - was.errors) + " packets" + (art.last_error ? ": " + art.last_error : ""), "Usually the cable, or the unit's address.");
    }
    return out;
  }
  function lightsCard(b) {
    var mine = able(b, "lights"), was = S.lit[b.name], got = null, at = "";
    if (mine && b.st.lights_check) { got = b.st.lights_check.items || []; at = b.st.lights_check.time; }
    else if (!mine && was && b.st.time !== was.time) { got = was.got || (was.got = lightsFrom(b, was)); at = was.at || (was.at = b.st.time); }
    var coming = pending(b).some(function (c) { return c.cmd === (mine ? "lights" : "report"); }) || S.flight[b.name + (mine ? ":lights" : ":report")];
    var wait = coming && (mine || (was && b.st.time === was.time));
    var wrong = (got || []).filter(function (x) { return x.state === "bad" || x.state === "warn"; }).length;
    return h("section", { class: "card", id: "lightscheck" }, h("h2", null, "Are the lights getting their signal?"),
      h("p", { class: "sub" }, "Follows the signal from the show to the lights and says where it stops. Nothing is changed and no light is touched."),
      h("div", { class: "row" }, h("button", { class: "btn gold", id: "checklights", disabled: !!wait, on: { click: function () { lightsAsk(b).catch(oops); } } }, wait ? "Checking…" : got ? "Check again" : "Check the lights"),
        got && when(at) ? h("span", { class: "sub" }, "Checked " + ago(when(at))) : null),
      got ? h("p", null, h("span", { class: "state " + (wrong ? "bad" : "ok") }, wrong ? (wrong === 1 ? "1 thing to look at" : wrong + " things to look at") : "Nothing wrong found on the unit's side")) : null,
      got ? h("ul", { class: "list checks" }, got.map(function (x) {
        return h("li", null, h("span", null, h("span", { class: "state " + ({ ok: "ok", warn: "warn", bad: "bad" }[x.state] || "") }, String(x.title || x.id))),
          h("span", null, String(x.text || ""), x.tip ? h("div", { class: "sub" }, String(x.tip)) : null,
            x.state === "bad" && x.id === "engine" && !(b.st.app || {}).answering ? h("div", { class: "row" }, ask(b, "Restart the app", "restart", "", { confirm: "The lighting app stops for a few seconds. Lights hold their last look and what was playing comes back." })) : null,
            x.state === "bad" && x.id === "addresses" ? h("div", { class: "row" }, h("button", { class: "btn small", on: { click: function () { S.tab = "network"; render(); } } }, "Open Network")) : null));
      })) : null);
  }
  function healthTab(b) {
    var st = b.st, a = st.app || {}, i = a.info || {}, t = a.timing || {}, y = st.system || {}, hw = st.hardware || {}, d = y.disk || {}, ip = st.remote_login;
    var scheme = i.tls ? "https" : "http";
    return h("div", { class: "grid" }, lightsCard(b),
      h("section", { class: "card" }, h("h2", null, "Lighting"), dl([
        ["Build", a.build], ["App", a.answering ? "answering, up " + span(i.uptime_s) : "NOT ANSWERING"], ["Lights patched", a.lights],
        ["DMX", i.link ? i.link : (i.mcu === false ? "DMX chip not answering" : "connected")], ["DMX chip", i.mcu_uptime != null ? "up " + span(i.mcu_uptime) + ", restarted " + (i.mcu_restarts || 0) + " times" : null],
        ["Engine load", engineLoad(t)],
        ["Frame rate", t.fps != null ? t.fps + " per second, " + t.frame_ms + " ms a frame" : null], ["Late frames", t.late_frames], ["Send errors", i.send_errors ? i.send_errors + " (" + (i.last_send_error || "") + ")" : 0],
        ["Engine restarts", i.watchdog_restarts], ["Screens connected", i.panels], ["Universes", (i.universes || []).map(function (u) { return u.name || u.id; }).join(", ")],
        ["Secure mode", i.tls ? "on" : "off"], ["Certificate", i.cert ? [i.cert.state, i.cert.name, i.cert.expires, i.cert.error].filter(Boolean).join(", ") : null]])),
      h("section", { class: "card" }, h("h2", null, "Board"), dl([
        ["Up for", span(y.uptime_s)], ["Load", (y.load || []).join("  ")], ["Temperature", y.temp_c != null ? y.temp_c.toFixed(1) + " °C" : null],
        ["Memory", meter((y.mem_total_mb || 0) - (y.mem_free_mb || 0), y.mem_total_mb, "MB")], ["Storage", meter(((d.total_mb || 0) - (d.free_mb || 0)) / 1024, (d.total_mb || 0) / 1024, "GB")],
        ["Programs", (st.containers || []).map(function (c) { return c.name + ": " + c.status; }).join("; ")], ["Board's clock", st.time]])),
      h("section", { class: "card" }, h("h2", null, "Network"), dl([
        ["Addresses", (st.addresses || []).map(function (x) { return x["if"] + " " + x.addr; }).join(", ")], ["Host name", st.host],
        ["Remote login", ip ? h("span", null, h("span", { class: "mono" }, ip), " ", h("a", { href: scheme + "://" + ip + ":7000", target: "_blank", rel: "noopener noreferrer" }, "open the panel")) : "Tailscale is not set up on this unit"]]),
        h("p", { class: "sub" }, "The panel link and SSH work from a device signed in to your Tailscale.")),
      h("section", { class: "card" }, h("h2", null, "Hardware"), dl([
        ["Serial", st.serial || b.name], ["Model", hw.model], ["Processor serial", hw.processor_serial], ["System id", hw.system_id],
        ["Network cards", Object.keys(hw.network_cards || {}).map(function (k) { return k + " " + hw.network_cards[k]; }).join(", ")], ["Service version", st.service]])));
  }
  function controlTab(b) {
    var u = b.st.update || {}, a = b.st.app || {}, staged = (u.staged || []).filter(function (x) { return verCmp(x.build, u.on_disk) > 0; });
    return h("div", { class: "grid" },
      h("section", { class: "card" }, h("h2", null, "Update"), dl([
        ["Running", a.build], ["Installed", u.on_disk], ["Downloaded, waiting", staged.map(function (x) { return x.build; }).join(", ") || "nothing"], ["Latest release", released(b.st) || u.latest_release],
        ["Earlier build kept", u.previous], ["Problem", u.problem]]),
        u.restart_needed ? h("div", { class: "banner" }, "Build " + u.on_disk + " is installed and starts when the app is restarted.") : null,
        newer(b.st) ? h("div", { class: "banner info", id: "available" }, "Build " + newer(b.st) + " is available. " + (pending(b).some(function (c) { return c.cmd === "check"; }) ? "The unit has been asked to download it." : "Check for update downloads it.")) : null,
        h("div", { class: "row" }, ask(b, "Check for update", "check"),
          ask(b, "Install waiting build", "install", "", { gold: true, disabled: !staged.length, confirm: "The build is put in place now and starts running at the next restart of the app. The lights are not interrupted by the install itself." }),
          ask(b, "Go back a build", "undo", "", { disabled: !u.previous, confirm: "The earlier build is put back. It starts running at the next restart of the app." }))),
      h("section", { class: "card" }, h("h2", null, "Restart"),
        h("p", { class: "sub" }, "Restarting the app takes a few seconds; the DMX chip holds the last look meanwhile. Restarting the whole board takes about a minute, and what the lights do during it has not been measured yet."),
        h("div", { class: "row" },
          ask(b, "Restart the app", "restart", "", { confirm: "The lighting app stops for a few seconds. Lights hold their last look and what was playing comes back." }),
          ask(b, "Restart the board", "reboot", "", { danger: true, confirm: "The whole unit restarts. Expect it to be away for about a minute. Do not do this during a show." }),
          ask(b, "Report now", "report"))),
      pinCard(b, true), loginCard(b), channelCard(b), serviceCard(b), resetCard(b));
  }
  var CHANNELS = [["test", "Test", "Every build, as soon as it is made. For your bench unit."], ["beta", "Beta", "Builds you have sent to beta, before the venues get them."], ["stable", "Venues", "Only builds you have sent to all venues."]];
  function able(b, what) { return ((b.st.commands || {}).can || []).indexOf(what) >= 0; }
  function channelCard(b) {
    var now = b.st.channel || "", cur = CHANNELS.filter(function (c) { return c[0] === now; })[0], can = able(b, "channel"), view = (b.st.commands || {}).controls === "view";
    var busy = S.flight[b.name + ":channel"] || pending(b).some(function (c) { return c.cmd === "channel"; });
    return h("section", { class: "card", id: "channel" }, h("h2", null, "Which updates it gets"),
      h("p", null, cur ? h("b", null, cur[1]) : "This unit does not say.", cur ? ". " + cur[2] : ""),
      can ? h("div", { class: "row" }, CHANNELS.filter(function (c) { return c[0] !== now; }).map(function (c) {
        return h("button", { class: "btn", "data-channel": c[0], disabled: !!busy || view, on: { click: function () {
          confirmBox("Put " + b.name + " on " + c[1] + "?", c[2] + " The build it has now stays. Nothing is installed by this.", "Put on " + c[1], function () {
            send(b, "channel", c[0]).then(function () { toast("Sent to " + b.name + ". Waiting for the unit."); }).catch(oops);
          });
        } } }, "Put on " + c[1]);
      })) : h("p", { class: "sub" }, "To change this from here the unit needs remote service 3.4."));
  }
  function loadService() {                     // the newest remote service in the source repository, read at most every ten minutes
    if (!S.src || Date.now() - (S.svcAt || 0) < 600000) return;
    S.svcAt = Date.now();
    srcFile("board/remote/bluhour-remote.py", "main").then(function (t) {
      var m = /^VERSION = "([0-9.]+)"/m.exec(t || "");
      S.svc = m && t.indexOf('"trial-check"') > 0 ? { text: t, ver: m[1] } : null;      // only one that can be taken back by itself
      if (S.svc && S.token && !typing() && document.getElementById("modal").hidden) render();
    }).catch(function () { S.svc = null; });
  }
  function serviceCard(b) {
    loadService();
    var st = b.st, t = st.service_update || {}, svc = S.svc, can = able(b, "service-update"), n = svc && can && verCmp(st.service, svc.ver) < 0 ? svc.ver : "", view = (st.commands || {}).controls === "view";
    var busy = t.state === "trying" || S.flight[b.name + ":service-update"] || pending(b).some(function (c) { return c.cmd === "service-update"; });
    return h("section", { class: "card", id: "service" }, h("h2", null, "Remote service"),
      h("p", null, "Version " + (st.service || "?") + (n ? ". Version " + n + " is ready." : can && svc ? ", the newest." : ".")),
      t.state === "failed" ? h("div", { class: "banner bad" }, "Version " + t.version + " did not report within ten minutes, so the unit went back to " + st.service + " by itself.") : null,
      t.state === "trying" ? h("div", { class: "banner info" }, "Version " + t.version + " is being tried. If it does not report within ten minutes the earlier one comes back.") : null,
      can ? null : h("p", { class: "sub" }, "This is the part that talks to Fleet. From version 3.4 it can be updated from here; before that it takes a computer connected to the unit."),
      n ? h("div", { class: "row" }, h("button", { class: "btn gold", id: "serviceupdate", disabled: !!busy || view, on: { click: function () {
        confirmBox("Update the remote service on " + b.name + "?", "Version " + n + " replaces " + st.service + ". The lights and the panel are not touched. If the new one does not report within ten minutes, the unit goes back by itself.", "Update", function () {
          var data = utf8(svc.text);
          crypto.subtle.digest("SHA-256", data).then(function (dg) {
            var name = hex(dg), path = repoPath("boards/" + b.name + "/load/" + name + ".py");
            return gh("GET", path, { missing: null }).then(function (cur) {
              return cur ? null : gh("PUT", path, { body: { message: b.name + ": remote service " + n, content: b64(data), branch: S.branch } });
            }).then(function () { return send(b, "service-update", name); });
          }).then(function () { toast("Sent to " + b.name + ". Waiting for the unit."); }).catch(oops);
        });
      } } }, busy ? "Updating…" : "Update to " + n)) : null);
  }
  // ---------------------------------------------------------------- the sticker PIN, and factory reset
  // Each unit files its sticker PIN in the private reports repository, encrypted to the owner key, so only the passphrase
  // opens it and it can be read while the unit is offline. It is opened on a tap and shown for half a minute. The PIN is
  // never stored, copied, logged or put in an address.
  function pinHide() { clearTimeout(S.pinTimer); S.pin = null; }
  function pinShow(b) {
    pinHide();
    var mine = S.pin = { unit: b.name, value: "", err: "" };
    render();
    window.openPin(S.seed, unb64(S.pub), b.name, b.pin).then(function (pin) {
      if (S.pin !== mine) return;             // locked, hidden or another unit opened meanwhile
      mine.value = pin;
    }).catch(function () { mine.err = "This PIN could not be opened. The unit may have filed it for a different owner key."; }).then(function () {
      if (S.pin !== mine) return;
      S.pinTimer = setTimeout(function () { pinHide(); render(); }, PIN_SHOW_S * 1000);
      render();
    });
  }
  function pinCard(b, withReset) {
    var has = !!b.pin, p = S.pin && S.pin.unit === b.name ? S.pin : null;
    return h("section", { class: "card", id: "pincard" }, h("h2", null, "Sticker PIN"),
      !has ? h("p", { class: "sub", id: "nopin" }, "This unit has no sticker PIN.") : [
        h("p", { class: "sub" }, "The 6-digit PIN printed on the unit's sticker, for when the sticker is lost or cannot be read. It is what a PIN reset or a factory reset goes back to, not necessarily the PIN in use now."),
        p && p.value ? h("p", { class: "mono", id: "pinvalue" }, p.value.slice(0, 3) + " " + p.value.slice(3)) : null,
        p && p.err ? h("p", { class: "err", id: "pinerr" }, p.err) : null,
        h("div", { class: "row" }, p && p.value
          ? [h("button", { class: "btn", id: "pinhide", on: { click: function () { pinHide(); render(); } } }, "Hide"), h("span", { class: "sub" }, "Hides by itself after " + PIN_SHOW_S + " seconds.")]
          : h("button", { class: "btn", id: "pinshow", disabled: !!(p && !p.err), on: { click: function () { pinShow(b); } } }, "Show PIN"))],
      withReset ? [h("p", { class: "sub" }, has ? "Forgotten PIN: this puts the PIN back to the one on the sticker." : "Forgotten PIN: this puts the Setup PIN back to 1234."),
        h("div", { class: "row" }, ask(b, has ? "Reset to the sticker PIN" : "Reset the PIN to 1234", "pin-reset", "", { confirm: has
          ? "The PIN for connecting and the Setup PIN both go back to the one on the unit's sticker. The lights are not touched."
          : "The Setup PIN goes back to 1234, and the panel asks for a new one at the next visit to Setup. The lights are not touched." }))] : null);
  }
  // ---------------------------------------------------------------- the unit's login password
  // The unit makes a new password itself and files it as boards/<serial>/login.json, encrypted to the owner key. It is read
  // fresh from GitHub on a tap, opened here, and kept in memory for half a minute. It is never stored or put in an address.
  // It is copied only with the Copy button.
  function loginHide() { clearTimeout(S.loginTimer); S.loginPw = null; }
  function loginShow(b) {
    loginHide();
    var mine = S.loginPw = { unit: b.name, list: null, err: "" };
    render();
    gh("GET", repoPath("boards/" + b.name + "/login.json"), { raw: true }).then(function (t) {
      return window.openLogin(S.seed, unb64(S.pub), b.name, JSON.parse(t)).then(function (list) { mine.list = list; }, function () {
        mine.err = "This password could not be opened. The unit may have filed it for a different owner key."; });
    }, function (e) { mine.err = e.message; }).catch(function () { mine.err = "The filed password could not be read."; }).then(function () {
      if (S.loginPw !== mine) return;         // locked, hidden or another unit opened meanwhile
      S.loginTimer = setTimeout(function () { loginHide(); render(); }, PIN_SHOW_S * 1000);
      render();
    });
  }
  function loginCard(b) {
    var knows = !!(b.st.commands || {}).login, view = (b.st.commands || {}).controls === "view", has = !!b.login, p = S.loginPw && S.loginPw.unit === b.name ? S.loginPw : null;
    var busy = !!S.flight[b.name + ":password-reset"] || pending(b).some(function (c) { return c.cmd === "password-reset"; });
    return h("section", { class: "card", id: "logincard" }, h("h2", null, "Login password"),
      h("p", { class: "sub" }, "For service work on the unit itself" + (has ? ", as " + String(b.login.user) : "") + ". It is not the PIN, and the panel never asks for it."),
      has ? h("p", { class: "sub", id: "loginat" }, "Filed " + String(b.login.at || "").slice(0, 16) + ".") : h("p", { class: "sub", id: "nologin" }, "No password is filed here for this unit. It may be in the list in BluHour Setup."),
      p && p.list && p.list.length > 1 ? h("p", { class: "err", id: "logintwo" }, "The last change was cut short. One of these works.") : null,
      p && p.list ? p.list.map(function (x) {
        return h("div", { class: "row" }, h("span", { class: "mono loginvalue" }, x.password), h("button", { class: "btn", "data-copy": "login", on: { click: function () {
          (navigator.clipboard ? navigator.clipboard.writeText(x.password) : Promise.reject()).then(function () { toast("Password copied."); }, function () { toast("Could not copy it. Select the password instead."); });
        } } }, "Copy"));
      }) : null,
      p && p.err ? h("p", { class: "err", id: "loginerr" }, p.err) : null,
      knows ? null : h("p", { class: "sub", id: "loginold" }, "This unit's service is too old to change it from here. It needs service version 3.1, or 5 and later."),
      h("div", { class: "row" },
        !has ? null : p && p.list ? h("button", { class: "btn", id: "loginhide", on: { click: function () { loginHide(); render(); } } }, "Hide")
          : h("button", { class: "btn", id: "loginshow", disabled: !!(p && !p.err), on: { click: function () { loginShow(b); } } }, "Show password"),
        h("button", { class: "btn", id: "loginreset", disabled: !knows || view || busy, title: view ? "This unit is set to look-only (REMOTE_CONTROLS=view)" : null, on: { click: function () {
          confirmBox("New login password for " + b.name + "?", "The unit makes a new password, and the old one stops working. The lights are not touched. Afterwards, use Show password here, and put the new one in BluHour Setup's list.", "Reset password", function () {
            loginHide();
            send(b, "password-reset", "", RESET_LIFE_S).then(function () { toast("Password reset sent to " + b.name + ". Waiting for the unit."); }).catch(oops);
          });
        } } }, busy ? BUSY["password-reset"] + "…" : "Reset password")));
  }
  // ---------------------------------------------------------------- the unit's network
  // A change is encrypted for that one unit before it leaves this page, because the commands file keeps its history for
  // ever and a Wi-Fi password may be in it. The unit's key comes from its own report. The first time it is used the owner
  // signs it, and a unit that later shows another key (reflashed, replaced, or somebody else's) is not used without asking.
  function netKeyText(b, key) { return utf8("bluhour-netkey-v1\n" + b.name.toUpperCase() + "\n" + key); }
  function netKey(b) {                        // -> true, or "new" / "changed" when the owner has not signed for the key the unit shows now
    var key = b.st.network.key, k = b.netkey;
    if (!k) return Promise.resolve("new");
    if (k.key !== key) return Promise.resolve("changed");
    return crypto.subtle.importKey("raw", unb64(S.pub), { name: "Ed25519" }, false, ["verify"]).then(function (pub) {
      return crypto.subtle.verify({ name: "Ed25519" }, pub, unb64(String(k.sig || "")), netKeyText(b, key));
    }).then(function (ok) { return ok || "changed"; }, function () { return "changed"; });
  }
  function netSign(b) {
    var key = b.st.network.key;
    return crypto.subtle.sign({ name: "Ed25519" }, S.key, netKeyText(b, key)).then(function (sig) {
      var doc = { key: key, sig: b64(sig) };
      return putFile("boards/" + b.name + "/netkey.json", JSON.stringify(doc, null, 1) + "\n", b.name + ": its network key is trusted").then(function () { b.netkey = doc; });
    });
  }
  function netBusy(b) { return !!S.flight[b.name + ":net"] || !!(b.st.network || {}).change || pending(b).some(function (c) { return c.cmd === "net"; }); }
  function netSend(b, change) {
    if (netBusy(b)) return toast("A network change is already on its way to " + b.name + ".");
    var go = function () {
      window.sealNet(unb64(b.st.network.key), b.name, change).then(function (arg) { return send(b, "net", arg, NET_LIFE_S); }).then(function (c) {
        S.netpw = ""; S.netAsk = { id: c.id, change: change };
        toast("Sent to " + b.name + ". Waiting for the unit."); render();
      }).catch(oops);
    };
    netKey(b).then(function (known) {
      if (known === true) return go();
      if (known === "new") return netSign(b).then(go);
      confirmBox("This unit's key has changed", b.name + " shows another encryption key than before. That is expected after it was reflashed or replaced. If neither happened, cancel: somebody else may be trying to read what you send.", "It was reflashed or replaced", function () { netSign(b).then(go).catch(oops); });
    }).catch(oops);
  }
  var ROLES = { auto: ["Automatic", "Gives out addresses only when nothing else on the cable does."], server: ["Always", "Always gives out addresses. Wrong on a network that has a router."], device: ["Never", "An ordinary device: something else gives out addresses."] };
  var UNDO = "The unit tries it, and puts the old setting back by itself if it cannot check in within about five minutes.";
  function netField(b, name, first) {         // what is typed survives the page redrawing itself
    var key = "net:" + b.name + ":" + name;
    return { value: S.text[key] === undefined ? first : S.text[key], set: function (v) { S.text[key] = v; }, clear: function () { delete S.text[key]; } };
  }
  function networkTab(b) {
    var n = b.st.network, view = (b.st.commands || {}).controls === "view", outs = (b.st.app || {}).outputs;
    if (!n) return h("section", { class: "card", id: "netold" }, h("h2", null, "Network"), h("p", null, "This unit's remote service is too old for this. It needs service version 5 or later."));
    var busy = view || netBusy(b), stuck = busy || !n.can_try, w = n.wired || {}, f = n.wifi || {}, hot = n.hotspot || {}, cards = [];
    var why = !n.answers ? "The network service on this unit does not answer, or is not installed." : !n.can_try ? "This unit's network service is too old to try a change and undo it by itself, so Wi-Fi and cable changes are off until it is updated." : "";
    cards.push(h("section", { class: "card" }, h("h2", null, "Now"), why ? h("div", { class: "banner", id: "netwhy" }, why) : null, n.answers ? dl([
      ["Wi-Fi", f.present === false ? "none on this unit" : f.connected ? f.network + (f.signal != null ? ", signal " + f.signal + "%" : "") : "not connected"], ["Wi-Fi address", f.address],
      ["Hotspot", hot.active ? "on, as " + hot.name : hot.enabled ? "ready, when no known Wi-Fi is in reach" : "not set up"],
      ["Cable", w.serving ? "gives out addresses, as " + w.address + (w.devices ? ", to " + w.devices + (w.devices === 1 ? " device" : " devices") : "") : "does not give out addresses"]]) : null,
      h("p", { class: "sub" }, "Addresses are on the Health tab."), h("div", { class: "row" }, ask(b, "Look again", "net-scan"))));
    if (n.answers) {
      var ssid = netField(b, "ssid", ""), err = h("p", { class: "err" });
      var list = (n.networks || []).filter(function (x) { return !x.inuse; });
      var name = h("input", { type: "text", id: "netssid", list: "netlist", autocomplete: "off", autocapitalize: "none", spellcheck: "false", value: ssid.value, on: { input: function () { ssid.set(name.value); } } });
      var pass = h("input", { type: "password", id: "netpass", autocomplete: "new-password", value: S.netpw, on: { input: function () { S.netpw = pass.value; } } });
      var wifi = function (op) {
        var s = name.value, p = pass.value;
        if (!s || utf8(s).length > 32) { err.textContent = "Choose a network, or type its name."; return; }
        if (p && (p.length < 8 || p.length > 63)) { err.textContent = "A Wi-Fi password is 8 to 63 characters."; return; }
        var fn = function () { ssid.clear(); netSend(b, { op: op, ssid: s, password: p }); };
        if (op === "save") return fn();
        confirmBox("Move " + b.name + " to " + s + "?", UNDO + " Anything that reaches the unit over its present Wi-Fi loses it." + (p ? "" : " No password was typed, so this is for an open network."), "Try it", fn);
      };
      cards.push(h("section", { class: "card" }, h("h2", null, "Wi-Fi"),
        h("label", null, "Network", name), h("datalist", { id: "netlist" }, list.map(function (x) { return h("option", { value: x.ssid }, x.ssid + (x.signal != null ? " (" + x.signal + "%)" : "")); })),
        h("label", null, "Password", pass), err,
        h("div", { class: "row" }, h("button", { class: "btn gold", id: "netjoin", disabled: stuck, on: { click: function () { wifi("join"); } } }, "Join now"),
          h("button", { class: "btn", id: "netsave", disabled: stuck, on: { click: function () { wifi("save"); } } }, "Save for later")),
        h("p", { class: "sub" }, "Save for later is for a router that is about to be swapped: the unit joins the new network when the present one is gone. The password is encrypted for this unit before it leaves this page."),
        (n.saved || []).length ? h("ul", { class: "list", id: "netsaved" }, n.saved.map(function (s) {
          return h("li", null, h("span", null, s, f.network === s ? h("span", { class: "sub" }, " in use") : null), f.network === s ? null : h("button", { class: "btn small quiet", disabled: busy, "data-forget": s, on: { click: function () {
            confirmBox("Forget " + s + "?", b.name + " will not join it by itself any more.", "Forget", function () { netSend(b, { op: "forget", ssid: s }); });
          } } }, "Forget"));
        })) : null));
      cards.push(h("section", { class: "card", id: "netrole" }, h("h2", null, "Cable"), h("p", { class: "sub" }, "Whether the unit gives out addresses to what is plugged in with it, such as an iPad or an Art-Net node."),
        Object.keys(ROLES).map(function (r) {
          return h("div", { class: "row" }, h("button", { class: "btn small" + (w.role === r ? " gold" : ""), "data-role": r, "aria-pressed": String(w.role === r), disabled: stuck, on: { click: function () {
            if (w.role === r) return;
            confirmBox("Set the cable to " + ROLES[r][0] + "?", ROLES[r][1] + " " + UNDO + " Art-Net on the cable can stop for a moment.", "Try it", function () { netSend(b, { op: "role", role: r }); });
          } } }, ROLES[r][0]), h("span", { class: "sub" }, ROLES[r][1]));
        })));
    }
    if (outs && outs.length) cards.push(h("section", { class: "card", id: "netart" }, h("h2", null, "Art-Net"), h("p", { class: "sub" }, "Where each universe is sent. The number is the one set on the node, counted from 0. This takes effect at once and is not undone by itself."),
      outs.map(function (u) {
        var a = u.artnet || {}, on = netField(b, "on" + u.id, !!a.on), ip = netField(b, "ip" + u.id, a.target || ""), no = netField(b, "no" + u.id, String(a.universe == null ? "" : a.universe)), bad = h("p", { class: "err" });
        var tick = h("input", { type: "checkbox", checked: on.value, on: { change: function () { on.set(tick.checked); } } });
        var addr = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", value: ip.value, on: { input: function () { ip.set(addr.value); } } });
        var num = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", value: no.value, on: { input: function () { no.set(num.value); } } });
        return h("div", { "data-universe": String(u.id) }, h("div", { class: "netrow" }, h("label", { class: "tick" }, tick, u.name), h("label", null, "Address", addr), h("label", null, "Universe", num),
          h("button", { class: "btn small", disabled: busy, on: { click: function () {
            var t = addr.value.trim(), v = num.value.trim();
            if (!/^(\d{1,3})(\.\d{1,3}){3}$/.test(t) || t.split(".").some(function (x) { return +x > 255; }) || !/^\d{1,5}$/.test(v) || +v > 32767) { bad.textContent = "That address or universe number is not valid."; return; }
            var change = { op: "artnet", id: u.id, on: tick.checked, target: t, universe: +v };
            confirmBox("Change Art-Net of " + u.name + "?", change.on ? "It is sent to " + t + ", universe " + v + "." : "It is no longer sent on the network.", "Change", function () { on.clear(); ip.clear(); no.clear(); netSend(b, change); });
          } } }, "Set")), bad);
      })));
    return h("div", { class: "grid" }, cards);
  }
  function resetting(b) { return !!S.flight[b.name + ":factory-reset"] || pending(b).some(function (c) { return c.cmd === "factory-reset"; }); }
  function factoryReset(b, arg) {
    serialBox(b, (arg ? "Reset " + b.name + " anyway?" : "Factory reset " + b.name + "?"), [
      arg ? "Its lights are on. They will stop, and everything set up on the unit is erased." : "The show, the saved shows, the schedule, the lights set up on it and the PINs its owner chose are erased.",
      "The unit keeps its software, serial number, Wi-Fi and sticker PIN, and a copy of the shows for 30 days."], "Factory reset", function () {
      send(b, "factory-reset", arg, RESET_LIFE_S).then(function () { toast("Factory reset sent to " + b.name + ". Waiting for the unit."); }).catch(oops);
    });
  }
  function resetCard(b) {
    var knows = Number(b.st.service) >= 4, view = (b.st.commands || {}).controls === "view", kept = files(b.name, "shows")[0], busy = resetting(b);
    return h("section", { class: "card", id: "resetcard" }, h("h2", null, "Factory reset"),
      h("p", { class: "sub" }, "Puts the unit back to how it was when it was new. It keeps its software, serial number, Wi-Fi and sticker PIN, and a copy of the show for 30 days."),
      knows ? null : h("p", { class: "sub", id: "resetold" }, "This unit's service is too old for this. It needs service version 4 or later."),
      h("p", { class: "sub" }, kept ? "Newest exported show: " + kept : "Its show has not been exported yet. Export it first to keep a copy here."),
      h("div", { class: "row" }, ask(b, "Export the show first", "show-export"),
        h("button", { class: "btn danger", id: "factoryreset", disabled: !knows || view || busy, title: view ? "This unit is set to look-only (REMOTE_CONTROLS=view)" : null, on: { click: function () { factoryReset(b, ""); } } }, busy ? BUSY["factory-reset"] + "…" : "Factory reset")));
  }
  function viewer(key, path, empty) {          // a text file from the repository, with a filter box
    var pre = h("pre", { id: "viewer" }, "Loading…"), box = h("input", { type: "search", placeholder: "Show only lines containing…", "aria-label": "Filter lines" });
    function paint(t) {
      var q = box.value.toLowerCase(), lines = (t || "").split("\n");
      if (q) lines = lines.filter(function (l) { return l.toLowerCase().indexOf(q) >= 0; });
      pre.textContent = lines.slice(-3000).join("\n") || empty || "Nothing.";
      pre.scrollTop = pre.scrollHeight;
    }
    box.value = S.text[key] || "";
    box.addEventListener("input", function () { S.text[key] = box.value; blob(path).then(paint); });
    blob(path).then(paint).catch(oops);
    return [box, pre];
  }
  function saveFile(name, text, type) {        // a browser puts it in Downloads; in the Fleet app iOS asks where to
    var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: type || "text/plain" })), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  function download(b, dir, name) {            // the whole file as the unit sent it, whatever the filter shows
    return h("button", { class: "btn", "data-download": dir, on: { click: function () {
      blob("boards/" + b.name + "/" + dir + "/" + name).then(function (t) { saveFile(b.name + "-" + (dir === "diag" ? "diagnostics" : "log") + "-" + name.replace(/\.[a-z]+$/, "") + ".txt", t || ""); }).catch(oops);
    } } }, "Download");
  }
  function findings(t) {                       // [{bad, text, tip}]: what a diagnostics report shows that matters, in plain words
    var out = [], part = function (n) { var m = new RegExp("^== " + n + ".*\\n([^]*?)(?=^== |$(?![^]))", "m").exec(t); return m ? m[1] : ""; };
    var at = function (l) { var m = /T(\d\d):(\d\d)/.exec(l), hr = m && Number(m[1]); return m ? (hr % 12 || 12) + ":" + m[2] + (hr < 12 ? " AM" : " PM") : ""; };
    var log = part("the box's log"), other = log.split("\n").filter(function (l) { return /qnet.*another address server appeared/.test(l); }), who = other.length && /appeared: ([\d.]+)/.exec(other[other.length - 1]);
    if (other.length) out.push({ bad: other.length > 1, text: "Another router" + (who ? " (" + who[1] + ")" : "") + " is on the lights' cable. The unit gave up its own address " + (other.length === 1 ? "once, at " + at(other[0]) : other.length + " times between " + at(other[0]) + " and " + at(other[other.length - 1])) + " because of it.",
      tip: "Unplug that router from the lights' switch, or turn off DHCP in it. The lights can drop out each time this happens." });
    part("addresses").split("\n").forEach(function (l) {
      var m = /^(e(?:n|th)\S*)\s+(UP|DOWN)\s*(.*)$/.exec(l); if (!m) return;
      if (m[2] === "DOWN") out.push({ text: "Network port " + m[1] + " has no cable, or its cable is dead.", tip: "Fine if nothing is meant to be plugged in there." });
      else if (!/\d+\.\d+\.\d+\.\d+/.test(m[3])) out.push({ text: "Network port " + m[1] + " has a cable but no address.", tip: "Whatever is at the other end is not handing out addresses. If it is a router, check that it is on and which of its ports the cable is in." });
    });
    if (part("addresses") && !/^default /m.test(part("routes"))) out.push({ bad: true, text: "It had no way out to the internet.", tip: "Check its Wi-Fi or the cable to the router." });
    var svc = part("services that failed").trim(); if (svc && svc !== "(nothing)") out.push({ bad: true, text: "Services that failed: " + svc.split("\n").map(function (l) { return (l.match(/[\w@.-]+\.(service|socket|timer|mount)/) || [""])[0]; }).filter(Boolean).join(", ") + "." });
    part("storage").split("\n").forEach(function (l) { var m = /\s(\d+)%\s+(\/|\/home\S*)$/.exec(l.trim()); if (m && Number(m[1]) >= 90) out.push({ bad: true, text: "Storage is " + m[1] + "% full (" + m[2] + ")." }); });
    if (t.indexOf("== containers") >= 0 && !/\sUp .*bluhour-main/.test(part("containers"))) out.push({ bad: true, text: "The lighting app was not running." });
    return out;
  }
  function findingsBox(path) {
    var box = h("div", { id: "findings" });
    blob(path).then(function (t) {
      var list = findings(t || "");
      add(box, h("b", null, list.length ? "What stands out in this report" : "Nothing known stands out in this report"));
      add(box, h("ul", { class: "list" }, list.map(function (f) { return h("li", null, h("span", null, h("span", { class: "state " + (f.bad ? "bad" : "warn") }, f.text), f.tip ? h("div", { class: "sub" }, f.tip) : null)); })));
    }).catch(function () { /* the viewer says why */ });
    return box;
  }
  function picker(b, dir, key, label) {
    var list = files(b.name, dir);
    if (!list.length) return { name: "", el: null };
    if (list.indexOf(S.text[key]) < 0) S.text[key] = list[0];
    var sel = h("select", { "aria-label": label, on: { change: function () { S.text[key] = sel.value; render(); } } }, list.map(function (n) { return h("option", { value: n, selected: n === S.text[key] }, n); }));
    return { name: S.text[key], el: sel };
  }
  function diagTab(b) {
    var p = picker(b, "diag", "diag:" + b.name, "Diagnostics run");
    return h("section", { class: "card" }, h("h2", null, "Diagnostics"),
      h("p", { class: "sub" }, "One run collects the board's recent log at every level, its network, storage, memory, services and the last lines of each program. Passwords, PINs and keys are masked on the unit before anything is sent."),
      h("div", { class: "row" }, ask(b, "Run diagnostics", "diag", "", { gold: true }), p.el, p.name ? download(b, "diag", p.name) : null),
      p.name ? findingsBox("boards/" + b.name + "/diag/" + p.name) : null,
      p.name ? viewer("f:diag", "boards/" + b.name + "/diag/" + p.name) : h("p", { class: "sub" }, "No run yet."));
  }
  function logsTab(b) {
    var p = picker(b, "logs", "logs:" + b.name, "Day");
    return h("section", { class: "card" }, h("h2", null, "Logs"),
      h("p", { class: "sub" }, "The lighting app's output and the board's warnings, by day. They are sent only while you are logged on, and the unit keeps two weeks."),
      h("div", { class: "row" }, p.el, ask(b, "Fetch newest lines", "report"), p.name ? download(b, "logs", p.name) : null),
      p.name ? viewer("f:logs", "boards/" + b.name + "/logs/" + p.name) : h("p", { class: "sub" }, "No log has arrived yet. It follows within a minute or two of logging on."));
  }
  function showsTab(b) {
    var list = files(b.name, "shows"), file = h("input", { type: "file", accept: ".json,application/json", id: "showfile" }), err = h("p", { class: "err" });
    function load(run) {
      var f = file.files[0];
      if (!f) { err.textContent = "Choose a show file first."; return; }
      if (f.size > 4 * 1024 * 1024) { err.textContent = "That file is too large to be a show."; return; }
      f.arrayBuffer().then(function (buf) {
        var d; try { d = JSON.parse(new TextDecoder().decode(buf)); } catch (e) { d = null; }
        if (!d || !d.version || Array.isArray(d)) throw new Error("That file is not a BluHour show.");
        return crypto.subtle.digest("SHA-256", buf).then(function (dg) {
          var name = hex(dg);
          return gh("GET", repoPath("boards/" + b.name + "/load/" + name + ".json"), { missing: null }).then(function (cur) {
            if (cur) return;
            return gh("PUT", repoPath("boards/" + b.name + "/load/" + name + ".json"), { body: { message: b.name + ": show to load", content: b64(buf), branch: S.branch } });
          }).then(function () { return send(b, "show-load", name + (run ? "-run" : "")); });
        });
      }).then(function () { toast("Show sent to " + b.name + ". Waiting for the unit."); }).catch(function (e) { err.textContent = e.message || String(e); });
    }
    return h("div", { class: "grid" },
      h("section", { class: "card" }, h("h2", null, "Export"),
        h("p", { class: "sub" }, "Copies the running show from the unit to your private repository, without its PIN."),
        h("div", { class: "row" }, ask(b, "Export the running show", "show-export", "", { gold: true })),
        list.length ? h("ul", { class: "list", id: "exports" }, list.slice(0, 12).map(function (n) {
          return h("li", null, h("span", { class: "mono" }, n), h("button", { class: "btn small", on: { click: function () {
            blob("boards/" + b.name + "/shows/" + n).then(function (t) {
              var a = h("a", { href: URL.createObjectURL(new Blob([t], { type: "application/json" })), download: b.name + "-show-" + n });
              document.body.appendChild(a); a.click(); a.remove();
            }).catch(oops);
          } } }, "Download"));
        })) : h("p", { class: "sub" }, "Nothing exported yet.")),
      h("section", { class: "card" }, h("h2", null, "Load"),
        h("p", { class: "sub" }, "Sends a show file to the unit. Adding it to the saved shows changes nothing that is running: it appears in the panel's show list, ready to open. Loading and running replaces the running show and restarts the app; the show it replaces is kept as \"Before remote load\". The unit's PIN is never changed."),
        file, err,
        h("div", { class: "row" }, h("button", { class: "btn gold", id: "load-save", on: { click: function () { load(false); } } }, "Add to saved shows"),
          h("button", { class: "btn danger", id: "load-run", on: { click: function () { if (!file.files[0]) { err.textContent = "Choose a show file first."; return; } confirmBox("Load and run on " + b.name + "?", "The running show is replaced and the app restarts. Do not do this during a show.", "Load and run", function () { load(true); }); } } }, "Load and run now"))));
  }
  function historyCard(b) {
    var res = (((b.st.commands || {}).results) || []).slice().reverse();
    return [h("div", { class: "grid", id: "record" }, window.BluHourService.card(kit(), b), window.BluHourUptime.card(kit(), b)), h("div", { class: "grid" },
      h("section", { class: "card" }, h("h2", null, "Update history"), viewer("f:hist", "boards/" + b.name + "/updates.log", "No events yet.")),
      h("section", { class: "card" }, h("h2", null, "Commands from this page"),
        res.length ? h("ul", { class: "list", id: "results" }, res.map(function (r) {
          return h("li", null, h("span", null, h("b", null, r.cmd), " ", r.ok ? "" : "did not work: ", r.msg), h("span", { class: "sub" }, r.time));
        })) : h("p", { class: "sub" }, "None yet.")))];
  }

  // ---------------------------------------------------------------- business (business.js)
  function openBusiness(tab) { if (typeof tab === "string") window.BluHourBusiness.tab(tab); go("business"); }
  function businessView() {
    window.BluHourBusiness.view({ h: h, show: show, blob: blob, srcFile: srcFile, ago: ago, oops: oops, refresh: function () { refresh(true); },
      current: function () { return S.token && S.view === "business"; }, back: function () { go("fleet"); } });
  }

  // ---------------------------------------------------------------- refresh loop
  function render() { if (!S.token) return; window.BluHourLive.open(S.view === "unit" ? S.unit : ""); if (S.passShown && S.view !== "settings") passHide(); if (S.pin && (S.view !== "unit" || S.unit !== S.pin.unit)) pinHide(); if (S.loginPw && (S.view !== "unit" || S.unit !== S.loginPw.unit)) loginHide(); setTag(); if (S.view === "unit") unitView(); else if (S.view === "business") businessView(); else if (S.view === "settings") settingsView(); else fleetView(); }
  function typing() { var a = document.activeElement; return a && (a.tagName === "INPUT" || a.tagName === "SELECT" || a.tagName === "TEXTAREA") && app.contains(a) && (a.type !== "file" ? a.value : a.files.length); }
  function refresh(manual) {
    loadReleases();
    pushSync();
    return loadTree().then(function () { if (manual || !typing()) render(); schedule(); }).catch(function (e) { oops(e); if (S.token) schedule(60000); });
  }
  // While a command is on its way, the unit's own report is looked at every two seconds, so the answer shows as soon as
  // the unit has written it. GitHub does not count an "unchanged" answer against the hourly limit. Once the unit has
  // had its time, or if a look fails, the ordinary refresh below carries on alone.
  function watch(name, c) {
    var until = Date.now() + 1000 * Math.max(90, (unitOf(name) ? patience(unitOf(name), c.cmd) : 0) + 10), tag = "", path = repoPath("boards/" + name + "/status.json");
    clearTimeout(S.quick);
    function next() { S.quick = setTimeout(look, 2000); }
    function look() {
      if (!S.token || Date.now() > until || !(S.busy[name] || []).some(function (x) { return x.id === c.id; })) return;
      if (document.hidden) return next();
      var h = { "Accept": "application/vnd.github.raw+json", "Authorization": "Bearer " + S.token, "X-GitHub-Api-Version": "2022-11-28" };
      if (tag) h["If-None-Match"] = tag;
      fetch(API + path, { cache: "no-store", headers: h }).then(function (r) {
        if (r.status === 304) return next();
        if (!r.ok) return;                      // the ordinary refresh says what is wrong
        tag = r.headers.get("ETag") || "";
        return r.json().then(function (st) {
          var b = unitOf(name);
          if (!S.token || !b) return;
          if (!(((st.commands || {}).results) || []).some(function (x) { return x.id === c.id; })) return next();
          S.live[name] = b.st = st;
          if (!typing()) render();
          schedule(3000);                       // the logs follow the report by a second or two
        });
      }).catch(function () { /* the ordinary refresh carries on */ });
    }
    next();
  }
  function schedule(ms) {
    clearTimeout(S.timer);
    if (!S.token) return;
    var b = S.view === "unit" && unitOf(S.unit), fast = b && ((b.st.session || {}).open || pending(b).length);
    S.timer = setTimeout(function () {
      if (Date.now() - S.lastTouch > IDLE_LOCK_MIN * 60000) return lock();
      if (document.hidden) return schedule(30000);
      refresh();
    }, ms || (fast ? 10000 : 60000));
  }
  WIDE.addEventListener("change", function () { if (!typing()) render(); });      // turned on its side; while typing, the next refresh does it
  ["pointerdown", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { S.lastTouch = Date.now(); }, true); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && (S.pin || S.loginPw || S.passShown)) { pinHide(); loginHide(); passHide(); render(); } });
  document.getElementById("lock").addEventListener("click", lock);

  // #unit=BH-0001 opens that unit's notes once the page is unlocked. The part after # never leaves the browser.
  (function () {
    var m = /^#unit=([A-Za-z0-9._-]{1,40})$/.exec(location.hash);
    if (!m) return;
    S.wantUnit = m[1];
    history.replaceState(null, "", location.pathname);
  })();
  var fromLink = takeLink();
  var saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SESSION)); } catch (e) { saved = null; }
  if (fromLink) loginView(fromLink);
  else if (saved && saved.token && Date.now() - saved.at < IDLE_LOCK_MIN * 60000) {
    show(h("p", { class: "sub" }, "Opening…"));
    start(saved, unb64(saved.seed)).catch(function (e) { sessionStorage.removeItem(SESSION); S.token = ""; loginView(e.message); });
  } else loginView();
})();
