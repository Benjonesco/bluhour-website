/* BluHour units page: the Business view. Website visits for now.

   It shows business/website.json from the private reports repository, which the "Website numbers" job there writes a
   few times a day. Units can write to that repository too, so nothing in the file is trusted: numbers are checked,
   and words only ever reach the page as text. No customer names, emails or sales belong in that file. */
window.BluHourBusiness = (function () {
  "use strict";
  var PATH = "business/website.json", SHOWN = 14, STALE_H = 15;
  var picked = "";                             // the day tapped in the chart: kept while the page redraws itself

  function num(v) { v = Number(v); return isFinite(v) && v > 0 ? Math.round(v) : 0; }
  function many(n, one) { return n.toLocaleString() + " " + one + (n === 1 ? "" : "s"); }
  function groups(o) {                         // {name: [visits, views]}
    var r = {};
    if (o && typeof o === "object" && !Array.isArray(o)) Object.keys(o).slice(0, 500).forEach(function (k) {
      if (Array.isArray(o[k])) r["$" + k] = [num(o[k][0]), num(o[k][1])];
    });
    return r;
  }
  function read(text) {
    var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.days)) return null;
    var at = new Date(String(d.updated));
    var days = d.days.filter(function (x) { return x && /^\d{4}-\d\d-\d\d$/.test(x.date); }).slice(-60).map(function (x) {
      return { date: x.date, visits: num(x.visits), views: num(x.views), pages: groups(x.pages), referrers: groups(x.referrers), countries: groups(x.countries), devices: groups(x.devices) };
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (!days.length || isNaN(at)) return null;
    return { updated: at, since: /^\d{4}-\d\d-\d\d$/.test(d.since) ? d.since : "", days: days };
  }
  function dayName(s, long) {                  // the day as counted, whatever time zone this device is in
    return new Date(s + "T12:00:00Z").toLocaleDateString([], long ? { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" } : { timeZone: "UTC", month: "short", day: "numeric" });
  }
  function total(days, k) { return days.reduce(function (n, d) { return n + d[k]; }, 0); }
  function top(days, kind, which) {            // [[name, count]], most first. which: 0 visits, 1 page views
    var sum = {};
    days.forEach(function (d) { Object.keys(d[kind]).forEach(function (k) { sum[k] = (sum[k] || 0) + d[kind][k][which]; }); });
    return Object.keys(sum).filter(function (k) { return sum[k]; }).map(function (k) { return [k.slice(1), sum[k]]; })
      .sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
  }
  var PAGES = { "/": "Home", "/index": "Home", "/features": "What it does", "/live-demo": "Live demo", "/demo/": "Live demo, full screen", "/demo/index": "Live demo, full screen", "/blubuilder": "BluBuilder",
                "/getting-started": "Getting started", "/support": "Support", "/contact": "Contact", "/subscribe": "Newsletter signup", "/privacy": "Privacy" };
  function pageName(p) { p = p.replace(/\.html$/, ""); return Object.prototype.hasOwnProperty.call(PAGES, p) ? PAGES[p] : p; }      // each page answers with and without .html
  function site(r) {                           // "l.instagram.com" and "www.instagram.com" are both Instagram
    var m = /(?:^|\.)(instagram|facebook|google|bing|youtube|linkedin)\.com$/.exec(r);
    return m ? { instagram: "Instagram", facebook: "Facebook", google: "Google", bing: "Bing", youtube: "YouTube", linkedin: "LinkedIn" }[m[1]] : r || "Direct, or not said";
  }
  function country(c) {
    if (!/^[A-Z]{2}$/.test(c)) return c || "Unknown";
    try { return new Intl.DisplayNames(["en"], { type: "region" }).of(c) || c; } catch (e) { return c; }
  }
  function merge(list, name) {                 // two addresses for one page are one line
    var at = {}, out = [];
    list.forEach(function (x) { var n = name(x[0]); if (at["$" + n]) at["$" + n][1] += x[1]; else out.push(at["$" + n] = [n, x[1]]); });
    return out.sort(function (a, b) { return b[1] - a[1]; });
  }

  function view(ctx) {
    var h = ctx.h;
    var head = h("div", { class: "row" }, h("h1", null, "Business"), h("span", { class: "grow" }), h("button", { class: "btn small quiet", on: { click: ctx.refresh } }, "Refresh"));
    var back = h("div", { class: "row" }, h("button", { class: "btn small quiet", id: "back", on: { click: ctx.back } }, "← All units"));
    ctx.blob(PATH).then(function (text) {
      if (!ctx.current()) return;
      var d = read(text);
      ctx.show(back, head, d ? website(ctx, d) : h("section", { class: "card", id: "nowebsite" }, h("h2", null, "Website"),
        h("p", null, text ? "The website numbers could not be read. The next update should replace them." : "No website numbers yet. They appear here after the first run of the Website numbers job.")));
    }).catch(ctx.oops);
  }

  function website(ctx, d) {
    var h = ctx.h, today = d.days[d.days.length - 1], week = d.days.slice(-7), before = d.days.slice(-14, -7), shown = d.days.slice(-SHOWN);
    var partial = !d.since || !before.length || before.length < 7 || d.since >= before[0].date;     // the first day counted was only an evening
    var stale = Date.now() - d.updated.getTime() > STALE_H * 3600000;
    function tile(id, n, words) { return h("div", { class: "tile" }, h("b", { id: id }, n.toLocaleString()), h("span", null, words)); }
    function list(title, rows, id, none) {
      var max = rows.length ? rows[0][1] : 1;
      return h("section", { class: "card" }, h("h2", null, title), rows.length ? h("ul", { class: "ranks", id: id }, rows.slice(0, 8).map(function (r) {
        return h("li", null, h("span", { class: "line" }, h("span", { class: "name" }, r[0]), h("b", null, r[1].toLocaleString())), h("div", { class: "bar" }, h("i", { width: Math.max(2, Math.round(r[1] / max * 100)) + "%" })));
      })) : h("p", { class: "sub" }, none));
    }
    return [
      stale ? h("div", { class: "banner", id: "stale" }, "These numbers are from " + ctx.ago(d.updated) + ". The job that collects them may have stopped.") : null,
      h("div", { class: "row" }, h("h2", null, "Website, last 7 days"), h("span", { class: "grow" }), h("span", { class: "sub", id: "updated" }, "Updated " + ctx.ago(d.updated))),
      h("div", { class: "tiles" }, tile("w-visits", total(week, "visits"), "visits"), tile("w-views", total(week, "views"), "page views"), tile("w-today", today.visits, "visits on " + dayName(today.date))),
      h("p", { class: "sub", id: "before" }, partial ? "Counting began " + (d.since ? dayName(d.since) : "recently") + ", so there is no full week before this to compare with yet."
        : "The 7 days before: " + many(total(before, "visits"), "visit") + ", " + many(total(before, "views"), "page view") + ". The last day here isn't over yet."),
      chart(ctx, shown),
      h("div", { class: "grid" },
        list("Top pages, by views", merge(top(week, "pages", 1), pageName), "pages", "No page views in these 7 days."),
        list("Where visits came from", merge(top(week, "referrers", 0), site), "referrers", "No visits in these 7 days."),
        list("Countries", merge(top(week, "countries", 0), country), "countries", "No visits in these 7 days."),
        list("Devices", merge(top(week, "devices", 0), function (x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : "Unknown"; }), "devices", "No visits in these 7 days.")),
      h("p", { class: "sub" }, "Counted by Cloudflare, in Eastern time. Browsers that block counters aren't included, and your own visits may be.")
    ];
  }

  function chart(ctx, days) {                  // visits a day: tap, point at or tab to a day to read it
    var h = ctx.h, max = Math.max.apply(null, days.map(function (d) { return d.visits; }).concat(1));
    var say = h("p", { class: "sub", id: "dayread", role: "status" }), cols = [];
    if (!days.some(function (d) { return d.date === picked; })) picked = days[days.length - 1].date;
    function pick(date) {
      picked = date;
      days.forEach(function (d, i) {
        cols[i].setAttribute("aria-pressed", d.date === date ? "true" : "false");
        if (d.date === date) say.textContent = dayName(d.date, true) + ": " + many(d.visits, "visit") + ", " + many(d.views, "page view");
      });
    }
    days.forEach(function (d) {
      var fill = h("i"), go = function () { pick(d.date); };
      fill.style.height = d.visits ? Math.max(3, d.visits / max * 100) + "%" : "0";
      cols.push(h("button", { class: "col", "data-day": d.date, "aria-label": dayName(d.date, true) + ", " + many(d.visits, "visit"), on: { click: go, mouseenter: go, focus: go } }, fill));
    });
    pick(picked);
    return h("section", { class: "card", id: "visitchart" }, h("div", { class: "row" }, h("h2", null, "Visits a day"), h("span", { class: "grow" }), h("span", { class: "sub" }, "most in a day: " + max.toLocaleString())),
      h("div", { class: "cols" }, cols),
      h("div", { class: "colaxis" }, h("span", null, dayName(days[0].date)), days.length > 1 ? h("span", null, dayName(days[days.length - 1].date)) : null), say);
  }

  return { view: view };
})();
