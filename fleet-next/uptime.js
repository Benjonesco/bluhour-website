/* BluHour units page: how steadily each unit has reported, and what happened on the units lately.

   Nothing new is asked of a unit. Two things it already leaves in the private reports repository are read:
     - the times of the commits to boards/<serial>/status.json. A unit writes that file at least about once an hour,
       so a long stretch without a commit is a stretch in which no report reached GitHub: the unit was off, had no
       internet, or GitHub could not be reached. The lights may have been fine all the while, so this is called
       "reporting", never "uptime".
     - boards/<serial>/updates.log, the unit's own list of events, for the times the lighting app stopped answering.
       The unit looks at the app only when a report is due (every 15 minutes), so a stop's length is "up to".
   Only the report times are kept on this device (localStorage), so the next look fetches just what is new. */
window.BluHourUptime = (function () {
  "use strict";
  var KEY = "bluhour.units.reports.v1", DAYS = 30, DAY = 864e5, GAP = 2 * 3600e3, EVERY = 3600e3, PAGES = 8, AGAIN = 10 * 60e3, PLANNED = 4 * 60e3;
  var mem = {}, flight = {}, shown = {}, picked = {};

  function stored() { try { var d = JSON.parse(localStorage.getItem(KEY) || "{}"); return d && typeof d === "object" && !Array.isArray(d) ? d : {}; } catch (e) { return {}; } }
  function keep(id, rec) {
    mem[id] = rec;
    try { var d = stored(); d[id] = { t: rec.t, from: rec.from, at: rec.at }; localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* kept for this visit only */ }
  }
  function valid(r) { return r && Array.isArray(r.t) && r.t.every(function (x) { return typeof x === "number" && isFinite(x); }) && typeof r.from === "number" && typeof r.at === "number" ? r : null; }
  function lock() { mem = {}; flight = {}; shown = {}; picked = {}; }      // what is on the screen goes; the bare times stay on the device
  function forget() { lock(); try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } }

  // ---------------------------------------------------------------- report times
  function load(ctx, name) {                   // {t: [minutes since 1970, oldest first], from: minutes, at: ms}
    var id = ctx.logs() + "/" + name, now = Date.now(), rec = mem[id] || valid(stored()[id]);
    if (mem[id] && now - mem[id].at < AGAIN) return Promise.resolve(mem[id]);
    if (flight[id]) return flight[id];
    var start = now - (DAYS + 1) * DAY, last = rec && rec.t.length ? rec.t[rec.t.length - 1] * 60000 : 0;
    var whole = !(rec && last > start), since = whole ? start : last, got = [];
    var path = "/repos/" + ctx.logs() + "/commits?path=" + encodeURIComponent("boards/" + name + "/status.json");
    function page(n) {
      return ctx.gh("GET", path + "&since=" + new Date(since).toISOString() + "&per_page=100&page=" + n).then(function (list) {
        list = Array.isArray(list) ? list : [];
        list.forEach(function (c) { var t = Date.parse((((c || {}).commit || {}).committer || {}).date); if (isFinite(t)) got.push(t); });
        return list.length === 100 ? (n < PAGES ? page(n + 1) : true) : false;
      });
    }
    flight[id] = page(1).then(function (cut) {   // cut: there were more commits than are worth fetching, so the oldest fetched is where knowledge begins
      got.sort(function (a, b) { return a - b; });
      if (cut) return { t: got, from: got[0] };
      if (!whole) return { t: rec.t.map(function (m) { return m * 60000; }).concat(got), from: rec.from * 60000 };
      // was the unit already reporting before these 30 days? Then a quiet start of the window is a gap, not "new".
      return ctx.gh("GET", path + "&until=" + new Date(start).toISOString() + "&per_page=1").then(function (older) {
        return { t: got, from: Array.isArray(older) && older.length ? start : got.length ? got[0] : now };
      });
    }).then(function (r) {
      var seen = {}, t = [];
      r.t.forEach(function (ms) { var m = Math.round(ms / 60000); if (ms >= start && !seen[m]) { seen[m] = 1; t.push(m); } });
      t.sort(function (a, b) { return a - b; });
      var out = { t: t, from: Math.round(Math.max(r.from, start) / 60000), at: Date.now() };
      delete flight[id]; keep(id, out); return out;
    }, function (e) { delete flight[id]; if (rec) return rec; throw e; });
    return flight[id];
  }

  // ---------------------------------------------------------------- the unit's own events
  function events(text, zone) {                // [{at: Date, text}], oldest first. zone: "+0000", from the unit's last report
    zone = /^[+-]\d{4}$/.test(zone || "") ? zone : "+0000";
    return String(text || "").split("\n").map(function (l) {
      var m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)\s+(.+)$/.exec(l);
      var at = m ? new Date(m[1] + "T" + m[2] + zone.slice(0, 3) + ":" + zone.slice(3)) : null;
      return at && !isNaN(at) ? { at: at, text: m[3].slice(0, 300) } : null;
    }).filter(Boolean);
  }
  function zoneOf(st) { var m = /([+-]\d{4})$/.exec((st || {}).time || ""); return m ? m[1] : "+0000"; }
  function stops(evs, now) {                   // [{a, b, open}]: the lighting app not answering, restarts someone asked for left out
    var out = [], cur = null;
    evs.forEach(function (e, i) {
      var t = e.at.getTime();
      if (/STOPPED ANSWERING/.test(e.text)) {
        var asked = !/did not come back/.test(e.text) && evs.slice(Math.max(0, i - 6), i).some(function (p) { return /restarted from the fleet page/.test(p.text) && t - p.at.getTime() >= 0 && t - p.at.getTime() <= PLANNED; });
        if (!cur) cur = { a: t, b: 0, asked: asked };
      } else if (cur && /answering again|is back after the restart|now running build/.test(e.text)) {
        cur.b = t; if (!cur.asked) out.push(cur); cur = null;
      }
    });
    if (cur) { cur.b = now; cur.open = true; out.push(cur); }      // still down is worth showing however it began
    return out;
  }

  // ---------------------------------------------------------------- adding it up
  function dayStart(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function compute(rec, evs, now) {
    var first = dayStart(now) - (DAYS - 1) * DAY, from = Math.max(rec.from * 60000, first), gaps = [], prev = from;
    rec.t.forEach(function (m) {
      var t = m * 60000;
      if (t < from) { prev = Math.max(prev, from); return; }
      if (t - prev > GAP) gaps.push({ a: prev + EVERY, b: t });
      prev = t;
    });
    if (now - prev > GAP) gaps.push({ a: prev + EVERY, b: now, open: true });
    var app = stops(evs || [], now).filter(function (s) { return s.b > from; });
    var silent = gaps.reduce(function (n, g) { return n + g.b - g.a; }, 0), known = Math.max(1, now - from), days = [];
    for (var i = 0; i < DAYS; i++) {
      var a = new Date(first); a.setDate(a.getDate() + i); a = a.getTime();
      var b = new Date(a); b.setDate(b.getDate() + 1); b = Math.min(b.getTime(), now);
      var inDay = function (list) { return list.reduce(function (n, g) { return n + Math.max(0, Math.min(g.b, b) - Math.max(g.a, a)); }, 0); };
      var q = inDay(gaps), s = app.filter(function (x) { return x.a < b && x.b > a; }).length;
      days.push({ at: a, known: b > from, silent: q, stops: s, state: b <= from ? "none" : q > 0 ? "bad" : s ? "warn" : "ok" });
    }
    return { from: from, whole: from <= first, pct: 100 * (1 - silent / known), silent: silent, gaps: gaps, stops: app, days: days,
      longest: gaps.reduce(function (n, g) { return Math.max(n, g.b - g.a); }, 0) };
  }
  function long(ms) {
    var m = Math.round(ms / 60000);
    if (m < 90) return m + " min";
    if (m < 48 * 60) return (Math.round(m / 6) / 10).toString().replace(/\.0$/, "") + " hours";
    return (Math.round(m / 144) / 10).toString().replace(/\.0$/, "") + " days";
  }
  function pct(p) { return p >= 99.995 ? "100%" : p >= 99 ? p.toFixed(2).replace(/0$/, "") + "%" : p.toFixed(1) + "%"; }
  function day(ms, opt) { return new Date(ms).toLocaleDateString([], opt || { month: "short", day: "numeric" }); }
  function clock(ms) { return new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

  // ---------------------------------------------------------------- one unit's card
  function card(ctx, b) {
    var h = ctx.h, id = ctx.logs() + "/" + b.name, box = h("div", { class: "upbody", id: "upbody" });
    var sec = h("section", { class: "card", id: "uptime" }, h("h2", null, "Reporting, last 30 days"), box);
    function draw(rec, text) {
      var now = Date.now(), c = compute(rec, events(text, zoneOf(b.st)), now), say = h("p", { class: "sub", id: "upread", role: "status" }), cells = [];
      function read(d) {
        return day(d.at, { weekday: "long", month: "short", day: "numeric" }) + ": " + (!d.known ? "before this unit's first report here" :
          (d.silent ? "no reports for " + long(d.silent) : "reported all day") + (d.stops ? ", the lighting app stopped answering " + (d.stops === 1 ? "once" : d.stops + " times") : ""));
      }
      function pick(at) { picked[id] = at; c.days.forEach(function (d, i) { cells[i].setAttribute("aria-pressed", d.at === at ? "true" : "false"); if (d.at === at) say.textContent = read(d); }); }
      c.days.forEach(function (d) {
        var go = function () { pick(d.at); };
        cells.push(h("button", { class: "upday " + d.state, "data-day": new Date(d.at + 12 * 3600e3).toISOString().slice(0, 10), "aria-label": read(d), on: { click: go, mouseenter: go, focus: go } }));
      });
      var list = c.gaps.map(function (g) { return { a: g.a, cls: "bad", text: (g.open ? "Not reporting since then, " : "No reports for ") + long(g.b - g.a) + (g.open ? " so far" : "") }; })
        .concat(c.stops.map(function (s) { return { a: s.a, cls: "warn", text: s.open ? "The lighting app stopped answering and has not come back" : "The lighting app stopped answering, for up to " + long(s.b - s.a) }; }))
        .sort(function (x, y) { return y.a - x.a; });
      box.replaceChildren(
        h("div", { class: "upfacts" },
          h("div", null, h("b", { id: "uppct" }, pct(c.pct)), h("span", null, "of the time, reports arrived")),
          h("div", null, h("b", { id: "upgaps" }, c.gaps.length), h("span", null, c.gaps.length === 1 ? "gap" : "gaps", c.longest ? ", longest " + long(c.longest) : "")),
          h("div", null, h("b", { id: "upstops" }, c.stops.length), h("span", null, c.stops.length === 1 ? "app stop" : "app stops"))),
        h("div", { class: "updays", id: "updays" }, cells),
        h("div", { class: "colaxis" }, h("span", null, day(c.days[0].at)), h("span", null, "Today")),
        say,
        list.length ? h("ul", { class: "list", id: "uplist" }, list.slice(0, 8).map(function (x) {
          return h("li", null, h("span", { class: "state " + x.cls }, x.text), h("span", { class: "sub" }, clock(x.a)));
        }), list.length > 8 ? h("li", null, h("span", { class: "sub" }, "and " + (list.length - 8) + " earlier")) : null) : h("p", { id: "upnone" }, "No gaps and no app stops in this time."),
        h("p", { class: "sub" }, (c.whole ? "" : "Counted from " + clock(c.from) + ". ") + "A gap is a stretch of more than two hours in which no report reached GitHub: the unit was off, had no internet, or GitHub could not be reached. The lights may have worked all the while. " +
          "A unit looks at its lighting app every 15 minutes, so a stop may have been much shorter than shown. Restarts you asked for aren't counted."));
      pick(c.days.some(function (d) { return d.at === picked[id]; }) ? picked[id] : c.days[c.days.length - 1].at);
    }
    if (shown[id]) draw(shown[id].rec, shown[id].text); else box.appendChild(h("p", { class: "sub" }, "Reading the report history…"));
    Promise.all([load(ctx, b.name), ctx.blob("boards/" + b.name + "/updates.log")]).then(function (r) {
      var was = shown[id];
      shown[id] = { rec: r[0], text: r[1] || "" };
      if (sec.isConnected && !(was && was.rec === r[0] && was.text === shown[id].text)) draw(r[0], shown[id].text);
    }, function (e) { if (sec.isConnected && !shown[id]) box.replaceChildren(h("p", { class: "sub", id: "uperr" }, "The report history could not be read (" + (e.message || e) + ").")); });
    return sec;
  }

  // ---------------------------------------------------------------- all units: one number each, for the first screen
  function each(ctx, boards) {                 // {serial: {pct, gaps, open}}, units that could not be read left out
    return Promise.all(boards.map(function (b) {
      return Promise.all([load(ctx, b.name), ctx.blob("boards/" + b.name + "/updates.log")]).then(function (r) {
        var c = compute(r[0], events(r[1], zoneOf(b.st)), Date.now());
        return [b.name, { pct: c.pct, gaps: c.gaps.length, stops: c.stops.length, days: c.days.map(function (d) { return d.state; }) }];
      }, function () { return null; });
    })).then(function (list) { var o = {}; list.forEach(function (x) { if (x) o[x[0]] = x[1]; }); return o; });
  }
  // What happened lately on every unit, newest first. The owner's own log-ons are left out: they are not news.
  function recent(ctx, boards, n) {
    return Promise.all(boards.map(function (b) {
      return ctx.blob("boards/" + b.name + "/updates.log").then(function (t) {
        return events(t, zoneOf(b.st)).slice(-60).filter(function (e) { return !/log-on ran out|logged on from/.test(e.text); }).map(function (e) {
          return { unit: b.name, venue: b.st.venue || "", at: e.at, bad: /STOPPED ANSWERING|failed|could not|problem was reported/i.test(e.text),
            text: /STOPPED ANSWERING/.test(e.text) ? "The lighting app stopped answering" + (/did not come back/.test(e.text) ? " and did not come back after a restart" : "") : e.text.charAt(0).toUpperCase() + e.text.slice(1) };
        });
      }, function () { return []; });
    })).then(function (lists) {
      return [].concat.apply([], lists).sort(function (a, b) { return b.at - a.at; }).slice(0, n || 8);
    });
  }

  return { card: card, each: each, recent: recent, compute: compute, events: events, stops: stops, pct: pct, lock: lock, forget: forget };
})();
