/* BluHour units page: each unit's service record: its warranty, how many problems it has had, and their history.

   The record belongs to the serial number, not to the venue: a unit that is swapped out keeps its past.
   It is kept in the private reports repository:
     boards/<serial>/service.json   written only by this page: when the warranty starts, its length when it differs
                                    from the usual one, and the entries the owner adds by hand (repairs, replacements...)
     service/settings.json          written only by this page: the usual warranty length, in months
   Problems the unit itself left a trace of are added to the count and the history without being stored again: the
   problem reports sent from a panel, the times the lighting app stopped answering, and the gaps in its reports.
   Units can write to that repository too, so nothing in these files is trusted: dates and numbers are checked, and
   words only ever reach the page as text. */
window.BluHourService = (function () {
  "use strict";
  var MONTHS = 12, KINDS = [["repair", "Repair"], ["replacement", "Replacement"], ["claim", "Warranty claim"], ["visit", "Site visit"], ["other", "Other"]];
  var SETTINGS = "service/settings.json";
  var form = {}, last = {};                    // the open form on a unit, and what was last drawn, so a redraw neither closes nor flickers

  function isDay(s) { return typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z")); }
  function months(v) { v = Math.round(Number(v)); return v >= 1 && v <= 240 ? v : 0; }
  function doc(text) {
    var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; }
    if (!d || typeof d !== "object" || Array.isArray(d)) d = {};
    return { v: 1, start: isDay(d.start) ? d.start : "", months: months(d.months), void: typeof d.void === "string" ? d.void.slice(0, 300) : "",
      entries: (Array.isArray(d.entries) ? d.entries : []).filter(function (e) { return e && typeof e.id === "string" && isDay(e.date) && typeof e.text === "string"; }).slice(-300).map(function (e) {
        return { id: e.id.slice(0, 40), date: e.date, kind: KINDS.some(function (k) { return k[0] === e.kind; }) ? e.kind : "other", text: e.text.slice(0, 2000), added: typeof e.added === "string" ? e.added.slice(0, 30) : "" };
      }) };
  }
  function usual(text) { var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; } return months((d || {}).months) || MONTHS; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function dayName(s) { return new Date(s + "T12:00:00Z").toLocaleDateString([], { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" }); }
  function addMonths(s, n) {                   // Jan 31 plus one month is the last day of February
    var p = s.split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1 + n, 1, 12)), end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)).getUTCDate();
    d.setUTCDate(Math.min(p[2], end));
    return d.toISOString().slice(0, 10);
  }
  function warranty(rec, usualMonths, first) { // first: the day of the unit's first report, "" when it has none
    var start = rec.start || first, n = rec.months || usualMonths;
    if (rec.void) return { state: "void", cls: "bad", short: "Warranty void", text: "Void: " + rec.void, start: start, months: n };
    if (!start) return { state: "none", cls: "", short: "Warranty not started", text: "Not started. It starts with the unit's first report, or on the day you set.", start: "", months: n };
    var until = addMonths(start, n), left = Math.round((Date.parse(until) - Date.parse(today())) / 864e5);
    if (left < 0) return { state: "out", cls: "bad", short: "Out of warranty", text: "Ended " + dayName(until), start: start, until: until, months: n };
    return { state: "in", cls: left <= 30 ? "warn" : "ok", short: "In warranty to " + dayName(until), start: start, until: until, months: n,
      text: "Until " + dayName(until) + " (" + (left === 0 ? "ends today" : left < 60 ? left + (left === 1 ? " day left" : " days left") : Math.round(left / 30.44) + " months left") + ")" };
  }

  function write(ctx, path, change, message) { // read the file as it is now, change it, write it back; once more if someone else wrote meanwhile
    function attempt(again) {
      return ctx.gh("GET", ctx.repoPath(path) + "?ref=" + encodeURIComponent(ctx.branch()), { missing: null }).then(function (cur) {
        var text = change(cur && cur.content ? new TextDecoder().decode(ctx.unb64(cur.content)) : "");
        var body = { message: message, content: ctx.b64(new TextEncoder().encode(text)), branch: ctx.branch() };
        if (cur && cur.sha) body.sha = cur.sha;
        return ctx.gh("PUT", ctx.repoPath(path), { body: body }).catch(function (e) { if (again && (e.status === 409 || e.status === 422)) return attempt(false); throw e; });
      });
    }
    return attempt(true).then(ctx.reload);
  }
  function save(ctx, name, change, message) {
    return write(ctx, "boards/" + name + "/service.json", function (text) { var d = doc(text); change(d); return JSON.stringify(d, null, 1) + "\n"; }, name + ": " + message);
  }

  // everything known about one unit, from the files already fetched
  function gather(ctx, b) {
    return Promise.all([ctx.blob("boards/" + b.name + "/service.json"), ctx.blob(SETTINGS), ctx.blob("boards/" + b.name + "/updates.log"), ctx.reports(b)]).then(function (r) {
      var U = window.BluHourUptime, evs = U.events(r[2], (/([+-]\d{4})$/.exec(b.st.time || "") || [])[1]), rec = doc(r[0]);
      var first = evs.length ? evs[0].at : null, firstDay = first ? first.getFullYear() + "-" + ("0" + (first.getMonth() + 1)).slice(-2) + "-" + ("0" + first.getDate()).slice(-2) : "";
      var stops = U.stops(evs, Date.now());
      var items = rec.entries.map(function (e) { return { at: Date.parse(e.date + "T12:00:00"), day: true, kind: e.kind, label: (KINDS.filter(function (k) { return k[0] === e.kind; })[0] || KINDS[4])[1], text: e.text, id: e.id }; })
        .concat(r[3].map(function (p) { return { at: p.at ? p.at.getTime() : 0, kind: "report", label: p.open ? "Problem reported at a panel, open" : "Problem reported at a panel", text: p.text, bad: p.open }; }))
        .concat(stops.map(function (s) { return { at: s.a, kind: "stop", label: "Lighting app stopped answering", text: s.open ? "It has not come back." : "Back within " + Math.max(1, Math.round((s.b - s.a) / 60000)) + " min.", bad: s.open }; }))
        .sort(function (x, y) { return y.at - x.at; });
      var by = function (k) { return items.filter(function (i) { return k.indexOf(i.kind) >= 0; }).length; };
      return { rec: rec, usual: usual(r[1]), w: warranty(rec, usual(r[1]), firstDay), first: firstDay, items: items,
        counts: { reports: by(["report"]), stops: by(["stop"]), repairs: by(["repair", "replacement", "claim"]), total: by(["report", "stop", "repair", "replacement", "claim"]) } };
    });
  }

  // ---------------------------------------------------------------- one unit's card
  function card(ctx, b) {
    var h = ctx.h, box = h("div", { class: "upbody" }), sec = h("section", { class: "card", id: "service" }, h("h2", null, "Service record"), box);
    function field(label, el) { return h("label", null, label, el); }
    function draw(g) {
      var f = form[b.name], c = g.counts, kids = [];
      function fact(n, id, words) { return h("div", null, h("b", { id: id }, n), h("span", null, words)); }
      kids.push(h("div", { class: "row" }, h("span", { class: "pill " + g.w.cls, id: "warranty" }, g.w.short), h("span", { class: "sub", id: "warrantytext" }, g.w.state === "in" ? g.w.text.replace(/^Until [^(]+/, "").replace(/[()]/g, "") : g.w.text),
        h("span", { class: "grow" }), h("button", { class: "btn small quiet", id: "warrantyedit", on: { click: function () { form[b.name] = f && f.is === "warranty" ? null : { is: "warranty" }; draw(g); } } }, "Warranty")));
      kids.push(h("div", { class: "upfacts" }, fact(c.total, "sv-total", c.total === 1 ? "problem in all" : "problems in all"), fact(c.reports, "sv-reports", "reported at a panel"), fact(c.stops, "sv-stops", c.stops === 1 ? "app stop" : "app stops"), fact(c.repairs, "sv-repairs", "repairs, replacements and claims")));
      if (f && f.is === "warranty") {
        var start = h("input", { type: "date", id: "w-start", value: g.rec.start || "", max: "2100-01-01" }), len = h("input", { type: "text", inputmode: "numeric", id: "w-months", value: g.rec.months || "", placeholder: String(g.usual) }), why = h("input", { type: "text", id: "w-void", value: g.rec.void, maxlength: "300", placeholder: "Leave empty while the warranty stands" });
        kids.push(h("div", { class: "entry", id: "warrantyform" },
          field("Warranty starts (empty: the day of its first report" + (g.first ? ", " + dayName(g.first) : "") + ")", start),
          field("Length in months (empty: the usual " + g.usual + ")", len),
          field("Void, and why", why),
          h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn quiet", on: { click: function () { form[b.name] = null; draw(g); } } }, "Cancel"),
            h("button", { class: "btn gold", id: "w-save", on: { click: function () {
              if (start.value && !isDay(start.value)) return ctx.toast("That start date isn't a date.");
              if (len.value.trim() && !months(len.value)) return ctx.toast("The length is a number of months, 1 to 240.");
              var sv = start.value, mv = months(len.value), vv = why.value.trim();
              form[b.name] = null;
              save(ctx, b.name, function (d) { d.start = sv; d.months = mv; d.void = vv; }, "warranty").then(function () { ctx.toast("Warranty saved."); }, ctx.oops);
            } } }, "Save"))));
      }
      if (f && f.is === "entry") {
        var kind = h("select", { id: "e-kind" }, KINDS.map(function (k) { return h("option", { value: k[0], selected: k[0] === f.kind }, k[1]); })), date = h("input", { type: "date", id: "e-date", value: f.date || today(), max: "2100-01-01" });
        var text = h("textarea", { id: "e-text", maxlength: "2000", placeholder: "What was wrong and what was done. Parts, the serial number of a replacement, who did it." });
        text.value = f.text || "";
        [kind, date, text].forEach(function (el) { el.addEventListener("input", function () { f.kind = kind.value; f.date = date.value; f.text = text.value; }); });
        kids.push(h("div", { class: "entry", id: "entryform" }, field("What", kind), field("When", date), field("Details", text),
          h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn quiet", on: { click: function () { form[b.name] = null; draw(g); } } }, "Cancel"),
            h("button", { class: "btn gold", id: "e-save", on: { click: function () {
              var t = text.value.trim(), dv = date.value, kv = kind.value;
              if (!t) return ctx.toast("Say what was done.");
              if (!isDay(dv)) return ctx.toast("That date isn't a date.");
              form[b.name] = null;
              save(ctx, b.name, function (d) { d.entries.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), date: dv, kind: kv, text: t, added: new Date().toISOString().slice(0, 19) + "Z" }); }, "service record, " + kv)
                .then(function () { ctx.toast("Added to the service record."); }, ctx.oops);
            } } }, "Add"))));
      } else kids.push(h("div", { class: "row" }, h("button", { class: "btn", id: "addentry", on: { click: function () { form[b.name] = { is: "entry", kind: "repair" }; draw(g); } } }, "Add a repair, replacement or note")));
      kids.push(g.items.length ? h("ul", { class: "list", id: "svlist" }, g.items.slice(0, 40).map(function (i) {
        return h("li", { class: "svitem", "data-kind": i.kind }, h("span", null, h("span", { class: "state " + (i.bad ? "bad" : i.id ? "ok" : "warn") }, i.label), i.text ? h("div", { class: "body" }, i.text.slice(0, 600)) : null),
          h("span", { class: "sub" }, i.at ? new Date(i.at).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" }) : "",
            i.id ? [" ", h("button", { class: "btn small quiet", "data-remove": i.id, on: { click: function () {
              ctx.confirm("Remove this entry?", i.label + ", " + dayName(new Date(i.at).toISOString().slice(0, 10)) + ". It is taken out of this unit's service record.", "Remove", function () {
                save(ctx, b.name, function (d) { d.entries = d.entries.filter(function (e) { return e.id !== i.id; }); }, "service record, entry removed").catch(ctx.oops);
              });
            } } }, "Remove")] : null));
      }), g.items.length > 40 ? h("li", null, h("span", { class: "sub" }, "and " + (g.items.length - 40) + " earlier")) : null) : h("p", { class: "sub", id: "svnone" }, "Nothing on record: no problems reported, no app stops, no repairs."));
      kids.push(h("p", { class: "sub" }, "This record stays with serial " + b.name + " wherever the unit goes. Problems reported at a panel and app stops are counted by themselves; add repairs, replacements and warranty claims by hand."));
      var keep = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : "";
      box.replaceChildren.apply(box, kids);
      if (keep && document.getElementById(keep)) document.getElementById(keep).focus();
    }
    if (last[b.name]) draw(last[b.name]); else box.appendChild(h("p", { class: "sub" }, "Reading…"));
    gather(ctx, b).then(function (g) {
      var same = last[b.name] && JSON.stringify([last[b.name].rec, last[b.name].usual, last[b.name].items, last[b.name].w]) === JSON.stringify([g.rec, g.usual, g.items, g.w]);
      last[b.name] = g;
      if (sec.isConnected && !same) draw(g);
    }, function (e) { if (sec.isConnected && !last[b.name]) box.replaceChildren(h("p", { class: "sub" }, "The service record could not be read (" + (e.message || e) + ").")); });
    return sec;
  }

  // ---------------------------------------------------------------- every unit, one line each, for the first screen
  function each(ctx, boards) {                 // {serial: {w, counts}}
    return Promise.all(boards.map(function (b) { return gather(ctx, b).then(function (g) { last[b.name] = g; return [b.name, { w: g.w, counts: g.counts }]; }, function () { return null; }); }))
      .then(function (l) { var o = {}; l.forEach(function (x) { if (x) o[x[0]] = x[1]; }); return o; });
  }

  // ---------------------------------------------------------------- the usual warranty length, on the Settings screen
  function settingsCard(ctx) {
    var h = ctx.h, inp = h("input", { type: "text", inputmode: "numeric", id: "usualmonths", "aria-label": "Usual warranty length in months" }), sec;
    ctx.blob(SETTINGS).then(function (t) { if (!inp.value) inp.value = usual(t); }, function () { inp.value = MONTHS; });
    sec = h("section", { class: "card", id: "warrantycard" }, h("h2", null, "Warranty"),
      h("p", { class: "sub" }, "How long a unit's warranty lasts, in months. It starts on the day of the unit's first report unless you set another day on the unit. One unit can be given its own length in its service record."),
      h("div", { class: "row" }, h("span", { class: "short" }, inp), h("span", null, "months"), h("span", { class: "grow" }), h("button", { class: "btn", id: "usualsave", on: { click: function () {
        var n = months(inp.value);
        if (!n) return ctx.toast("A number of months, 1 to 240.");
        write(ctx, SETTINGS, function () { return JSON.stringify({ v: 1, months: n }, null, 1) + "\n"; }, "Usual warranty length: " + n + " months").then(function () { ctx.toast("Saved: " + n + " months."); }, ctx.oops);
      } } }, "Save")));
    return sec;
  }
  function lock() { form = {}; last = {}; }

  return { card: card, each: each, settingsCard: settingsCard, warranty: warranty, doc: doc, lock: lock };
})();
