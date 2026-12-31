/* Which units are there right now, and how their connections are.

   One connection to the live status service (tools/live-status in the source repository). The service says when a unit
   comes and goes; what a unit says about itself is encrypted to the owner's key and is opened here. Off while the
   "bluhour-live" line in index.html is empty, and then the page goes by the units' hourly reports as before.

     start({seed, key, pub, changed})   changed(name): this unit's facts changed; name "" when the connection itself did
     stop()                             on Lock: nothing is kept
     of(name)      null when nothing is known live, otherwise {online, seen, since, state, at, gaps, reports}
     look(name)    a command was left for this unit: ask it to look now
     open(name)    this unit is on the screen: ask it to report every few seconds; "" when none is
     card(h, name, clock, ago)          the Connection card */
(function () {
  "use strict";
  var ORDER = { bad: 0, warn: 1, unknown: 2, ok: 3 }, GRACE_MS = 12000, DAY = 86400000;
  var meta = document.querySelector('meta[name="bluhour-live"]'), URL_ = (meta && meta.content || "").trim().replace(/\/$/, "");
  var L = fresh();
  function fresh() { return { ctx: null, ws: null, ready: false, lost: 0, heard: 0, wait: 0, retry: 0, beat: 0, units: {}, open: "", all: false }; }

  function text(v, n) { return typeof v === "string" ? v.slice(0, n) : typeof v === "number" ? String(v) : ""; }
  function tidy(s) {                            // only what the card shows, whatever arrived
    var items = (Array.isArray(s && s.items) ? s.items : []).filter(function (x) { return x && typeof x === "object"; }).slice(0, 30).map(function (x) {
      return { id: text(x.id, 30), state: ORDER[x.state] === undefined ? "unknown" : x.state, title: text(x.title, 60) || text(x.id, 30), text: text(x.text, 300), tip: text(x.tip, 400), since: x.since, data: x.data && typeof x.data === "object" ? x.data : {} };
    });
    var head = items.filter(function (x) { return x.id === s.headline; })[0];
    return { items: items, headline: head && head.state !== "ok" ? head : null, source: s.source, up: Number(s.up_s) || 0, time: text(s.time, 40) };
  }
  function took(u) {
    var ctx = L.ctx, name = u && u.serial;
    if (typeof name !== "string") return Promise.resolve();
    var o = L.units[name] = L.units[name] || { state: null, at: 0, got: {} };
    o.online = !!u.online; o.seen = Number(u.seen) || 0; o.since = Number(u.since) || 0;
    o.gaps = (Array.isArray(u.gaps) ? u.gaps : []).filter(function (g) { return Array.isArray(g) && g[0] > 0 && g[1] >= g[0]; });
    var jobs = [];
    if (u.box && u.boxAt > o.at) jobs.push(openLive(ctx.seed, unb64(ctx.pub), name, u.box).then(function (s) { if (u.boxAt > o.at) { o.state = tidy(s); o.at = u.boxAt; } }, function () { o.unread = true; }));
    o.reports = o.reports || [];
    (Array.isArray(u.reports) ? u.reports : []).forEach(function (r) {
      if (!r || o.got[r.at]) return;
      o.got[r.at] = 1;
      jobs.push(openLive(ctx.seed, unb64(ctx.pub), name, r.report, "bluhour-report-v1").then(function (s) { o.reports.push({ at: r.at, ok: r.ok === true, state: tidy(s) }); o.reports.sort(function (a, b) { return b.at - a.at; }); }, function () { /* not sealed for this key: junk */ }));
    });
    return Promise.all(jobs);
  }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function say(o) { if (L.ready && L.ws && L.ws.readyState === 1) L.ws.send(typeof o === "string" ? o : JSON.stringify(o)); }

  function connect() {
    var me = L, ctx = me.ctx, ws;
    if (!ctx || !URL_) return;
    clearTimeout(me.retry);
    try { ws = me.ws = new WebSocket(URL_.replace(/^http/, "ws") + "/v1/watch"); } catch (e) { return; }
    me.heard = Date.now();
    ws.onmessage = function (e) {
      if (L !== me || me.ws !== ws) return;
      me.heard = Date.now();
      if (e.data === "pong") return;
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === "prove" && /^[0-9a-f]{48}$/.test(m.c)) {
        crypto.subtle.sign({ name: "Ed25519" }, ctx.key, new TextEncoder().encode("bluhour-watch-v1\n" + m.c)).then(function (sig) {
          if (me.ws === ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "hello", sig: btoa(String.fromCharCode.apply(null, new Uint8Array(sig))) }));
        });
      } else if (m.t === "units" && Array.isArray(m.units)) {
        Promise.all(m.units.map(took)).then(function () {
          if (L !== me || me.ws !== ws) return;
          me.ready = true; me.lost = 0; me.wait = 0;
          if (me.open) say({ t: "fast", serial: me.open });
          ctx.changed("");
        });
      } else if (m.t === "unit" && m.unit) took(m.unit).then(function () { if (L === me) ctx.changed(m.unit.serial); });
    };
    ws.onclose = function () {
      if (L !== me || me.ws !== ws) return;
      me.ws = null;
      if (me.ready) { me.lost = Date.now(); setTimeout(function () { if (L === me && !me.ready) ctx.changed(""); }, GRACE_MS + 200); }
      me.ready = false;
      me.wait = Math.min(60000, me.wait ? me.wait * 2 : 1500);
      me.retry = setTimeout(connect, me.wait);
    };
  }
  function beat() {
    if (!L.ws) return;
    if (Date.now() - L.heard > 50000) { var ws = L.ws; try { ws.close(); } catch (e) { /* gone */ } if (ws.onclose) ws.onclose(); return; }
    if (L.ready) { say("ping"); if (L.open && !document.hidden && Date.now() - (L.asked || 0) > 55000) { L.asked = Date.now(); say({ t: "fast", serial: L.open }); } }
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && L.ctx) { if (!L.ws) { L.wait = 0; connect(); } else beat(); } });

  function of(name) {                           // nothing is said about a unit while this page itself is cut off
    var o = L.units[name];
    return o && (L.ready || Date.now() - L.lost < GRACE_MS) ? o : null;
  }
  function away(o, days) {                      // [times gone, ms gone] lately, the present one included
    var from = Date.now() - days * DAY, list = o.gaps.concat(o.online || !o.seen ? [] : [[o.seen, Date.now()]]).filter(function (g) { return g[1] > from; });
    return [list.length, list.reduce(function (n, g) { return n + g[1] - Math.max(from, g[0]); }, 0), list];
  }
  function lasted(ms) { var s = Math.round(ms / 1000); return s < 90 ? s + " seconds" : s < 5400 ? Math.round(s / 60) + " minutes" : s < 172800 ? Math.round(s / 3600) + " hours" : Math.round(s / 86400) + " days"; }

  function rows(h, st, clock, old) {                   // old: how it was, so no green lights
    var list = st.items.slice().sort(function (a, b) { return ORDER[a.state] - ORDER[b.state]; });
    return h("ul", { class: "list checks" }, list.map(function (x) {
      return h("li", { "data-check": x.id, "data-state": x.state }, h("span", { class: "state " + (x.state === "unknown" || old && x.state === "ok" ? "" : x.state) }, x.title), h("span", null, x.text || "-", Number(x.since) > 1e9 && (x.state === "bad" || x.state === "warn") ? h("span", { class: "sub" }, " since " + clock(new Date(x.since * 1000))) : null, x.tip && x.state !== "ok" ? h("div", { class: "sub" }, x.tip) : null));
    }));
  }
  function card(h, name, clock, ago) {
    if (!URL_) return null;
    var o = of(name);
    if (!o) return h("section", { class: "card", id: "connection" }, h("h2", null, "Connection"), h("p", { class: "sub" }, L.ready ? "Live status is not set up on this unit yet, so this page goes by its hourly reports." : "This page is not connected to live status right now, so it goes by the unit's hourly reports."));
    var st = o.state, lost = away(o, 1), week = away(o, 7), rep = (o.reports || []).filter(function (r) { return !o.online ? r.at > o.seen : r.at > Date.now() - DAY; })[0];
    var out = [h("div", { class: "row" }, h("h2", null, "Connection"), h("span", { class: "grow" }),
      h("span", { class: "pill " + (o.online ? "ok" : "bad"), id: "livepill" }, o.online ? "Online now" : "Offline"))];
    if (o.online) out.push(h("p", { class: "sub", id: "livesince" }, "Connected since " + clock(new Date(o.since)) + (st && st.up && st.up < 600 ? ". The unit started " + lasted(st.up * 1000) + " ago" : "") + "."));
    else out.push(h("p", { id: "livesince" }, "It dropped off at " + clock(new Date(o.seen)) + ", " + ago(new Date(o.seen)) + ". It has no power or no internet: that cannot be told from here. The lights may still be running."));
    if (rep) out.push(h("div", { class: "banner" + (rep.ok ? " info" : ""), id: "carried" }, h("p", null, h("b", null, "Sent from a phone at " + clock(new Date(rep.at)) + ". "), rep.ok ? "" : "It could not be confirmed that this came from the unit. ", rep.state.headline ? rep.state.headline.title + ": " + rep.state.headline.text : "Nothing wrong was found."), rows(h, rep.state, clock)));
    if (st) {
      if (o.online && st.headline) out.push(h("div", { class: "banner " + (st.headline.state === "bad" ? "bad" : ""), id: "headline" }, h("b", null, st.headline.title + ": " + st.headline.text + ". "), st.headline.tip));
      if (!o.online) out.push(h("p", { class: "sub" }, "How it was just before, at " + clock(new Date(o.at)) + ":"));
      out.push(rows(h, st, clock, !o.online));
      if (st.source === "unit") out.push(h("p", { class: "sub" }, "The lighting app is not answering, so this list is from the unit's network service."));
      if (st.source === "service") out.push(h("p", { class: "sub" }, "This list is from the unit's remote service. Newer builds of the app send a fuller one."));
    } else out.push(h("p", { class: "sub" }, o.unread ? "Its status could not be opened with this owner key." : "It has not said how it is yet."));
    out.push(h("p", { class: "sub", id: "drops" }, lost[0] ? "Dropped off " + lost[0] + (lost[0] === 1 ? " time" : " times") + " in the last day, for " + lasted(lost[1]) + " in all" + (week[0] > lost[0] ? ", and " + week[0] + " times in the last week" : "") + "." : week[0] ? "No drops in the last day, " + week[0] + " in the last week." : "No drops in the last week."));
    if (week[0]) out.push(h("details", null, h("summary", null, "When it dropped off"), h("ul", { class: "list" }, week[2].slice(-15).reverse().map(function (g) { return h("li", null, h("span", null, clock(new Date(g[0]))), h("span", { class: "sub" }, g[1] > Date.now() - 1000 && !o.online ? "still off" : "for " + lasted(g[1] - g[0]))); }))));
    return h("section", { class: "card", id: "connection" }, out);
  }

  window.BluHourLive = {
    on: !!URL_, of: of, card: card, look: function (name) { say({ t: "look", serial: name }); },
    start: function (ctx) { this.stop(); L.ctx = ctx; if (URL_) { L.beat = setInterval(beat, 15000); connect(); } },
    stop: function () { var ws = L.ws; clearTimeout(L.retry); clearInterval(L.beat); L = fresh(); if (ws) try { ws.close(); } catch (e) { /* gone */ } if (window.openLive) window.openLive.forget(); },
    open: function (name) { if (L.open === name) return; L.open = name; L.asked = 0; if (name && L.ready) { L.asked = Date.now(); say({ t: "fast", serial: name }); } },
    counts: function (names) { var known = names.map(of).filter(Boolean); return { known: known.length, online: known.filter(function (o) { return o.online; }).length }; }
  };
})();
