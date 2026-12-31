/* BluHour units page: the Business view: an overview of the path from a post to a download, then website visits,
   newsletter subscribers, how the social posts did, and App Store downloads, each over 7 or 30 days and beside the
   same number of days before.

   It shows business/website.json, newsletter.json and social.json from the private reports repository, which the
   "Business numbers" job there writes a few times a day, and appstore.json from the branch business-numbers of the
   source repository, which the "App Store numbers" job there writes. Units can write to those repositories too, so nothing in them is trusted: numbers are checked,
   and words only ever reach the page as text. No customer names, emails or sales belong in those files. */
window.BluHourBusiness = (function () {
  "use strict";
  var STALE_H = 15, POSTS = 10, STORE_EVERY = 10 * 60000;
  var TABS = [["overview", "Overview"], ["website", "Website"], ["newsletter", "Newsletter"], ["social", "Social"], ["appstore", "App Store"]], open = "overview";
  var range = 7;                               // days added up: 7 or 30. The time before it, of the same length, is what it is compared with
  var picked = "";                             // the day tapped in the chart: kept while the page redraws itself
  var store = { at: 0, text: null }, snap = null;      // Apple's numbers come from another repository: asked for at most every ten minutes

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
  function readNews(text) {
    var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.days)) return null;
    var at = new Date(String(d.updated)), t = d.topics && typeof d.topics === "object" && !Array.isArray(d.topics) ? d.topics : {};
    if (isNaN(at)) return null;
    return { updated: at, total: num(d.total), topics: Object.keys(t).slice(0, 20).map(function (k) { return [k, num(t[k])]; }), days: d.days.slice(-60).map(function (x) { return { date: x && /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : "", n: num(x && x.new) }; }) };
  }
  function readSocial(text) {
    var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.posts)) return null;
    var at = new Date(String(d.updated));
    if (isNaN(at)) return null;
    return { updated: at, posts: d.posts.slice(0, 100).filter(function (p) { return p && !isNaN(new Date(String(p.at))); }).map(function (p) {
      return { at: new Date(String(p.at)), service: String(p.service || ""), text: String(p.text || "").slice(0, 200), counted: "views" in p, views: num(p.views), likes: num(p.reactions), comments: num(p.comments), shares: num(p.shares), follows: num(p.follows) };
    }).sort(function (a, b) { return b.at - a.at; }) };
  }
  function readStore(text) {
    var d = null; try { d = JSON.parse(text || ""); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.days)) return null;
    var at = new Date(String(d.updated)), got = {}, days = [], isDay = function (s) { return /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s)); };
    if (isNaN(at) || !isDay(d.since)) return null;
    d.days.slice(-100).forEach(function (x) { if (x && isDay(x.date)) got[x.date] = { date: x.date, downloads: num(x.downloads), again: num(x.again), countries: counts(x.countries), devices: counts(x.devices) }; });
    var names = Object.keys(got).sort(), last = names[names.length - 1];
    // Apple sends nothing for a day without downloads, so a day missing between two reported ones is a zero.
    for (var t = names.length ? Date.parse(last) - 34 * 864e5 : Infinity; names.length && t <= Date.parse(last); t += 864e5) {
      var k = new Date(t).toISOString().slice(0, 10);
      if (k >= d.since) days.push(got[k] || { date: k, downloads: 0, again: 0, countries: {}, devices: {} });
    }
    return { updated: at, since: d.since, total: num(d.total), again: num(d.again), days: days };
  }
  function counts(o) {                         // {name: downloads}, in the shape top() adds up
    var r = {};
    if (o && typeof o === "object" && !Array.isArray(o)) Object.keys(o).slice(0, 300).forEach(function (k) { r["$" + k] = [num(o[k]), 0]; });
    return r;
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

  // ---------------------------------------------------------------- reading it all, and adding up a stretch of days
  function load(ctx) {                         // {web, news, soc, store, text: [the four files as read]}
    var apple = Date.now() - store.at < STORE_EVERY ? Promise.resolve(store.text)
      : ctx.srcFile("appstore.json", "business-numbers").then(function (t) { store = { at: Date.now(), text: t }; return t; }, function () { return store.text; });
    return Promise.all([ctx.blob("business/website.json"), ctx.blob("business/newsletter.json"), ctx.blob("business/social.json"), apple]).then(function (text) {
      return { web: read(text[0]), news: readNews(text[1]), soc: readSocial(text[2]), store: readStore(text[3]), text: text };
    });
  }
  function sums(days, key, n) {                // the last n days, and the n before them
    var cur = days.slice(-n), prev = days.slice(-2 * n, -n);
    return { cur: total(cur, key), prev: total(prev, key), full: prev.length === n, series: days.slice(-2 * n).map(function (d) { return d[key]; }) };
  }
  function figures(D, n) {                     // the four numbers the business turns on, each with what it was before
    var out = [], now = Date.now();
    if (D.soc) {
      var cur = 0, prev = 0, series = []; for (var i = 0; i < 2 * n; i++) series.push(0);
      D.soc.posts.forEach(function (p) {
        var age = Math.floor((now - p.at.getTime()) / 864e5);
        if (age < 0 || age >= 2 * n) return;
        series[2 * n - 1 - age] += p.views;
        if (age < n) cur += p.views; else prev += p.views;
      });
      out.push({ tab: "social", id: "k-social", label: "Post views", cur: cur, prev: prev, full: D.soc.posts.some(function (p) { return now - p.at.getTime() >= n * 864e5; }), series: series, on: "posts from these days" });
    }
    if (D.web) {
      var w = sums(D.web.days, "visits", n);
      w.full = w.full && !!D.web.since && D.web.since < D.web.days.slice(-2 * n)[0].date;      // the first day counted was only an evening
      out.push({ tab: "website", id: "k-website", label: "Website visits", cur: w.cur, prev: w.prev, full: w.full, series: w.series });
    }
    if (D.news) { var s = sums(D.news.days, "n", n); out.push({ tab: "newsletter", id: "k-newsletter", label: "New subscribers", cur: s.cur, prev: s.prev, full: s.full, series: s.series, on: D.news.total.toLocaleString() + " in all" }); }
    if (D.store) { var a = sums(D.store.days, "downloads", n); out.push({ tab: "appstore", id: "k-appstore", label: "App downloads", cur: a.cur, prev: a.prev, full: a.full, series: a.series, on: D.store.total.toLocaleString() + " in all" }); }
    return out;
  }
  function change(cur, prev) { return prev ? Math.round((cur - prev) / prev * 100) : null; }
  function delta(ctx, cur, prev, full) {       // "▲ 40%" beside a number: how it compares with the same number of days before
    if (!full) return null;
    var c = change(cur, prev), cls = cur > prev ? "up" : cur < prev ? "down" : "flat";
    var words = c === null ? (cur ? "new" : "same") : c === 0 ? "same" : (c > 0 ? "▲ " : "▼ ") + Math.abs(c).toLocaleString() + "%";
    return ctx.h("span", { class: "delta " + cls, title: prev.toLocaleString() + " in the " + range + " days before" }, words);
  }
  function spark(values, split) {              // a small line of one number a day; the days before the range are fainter
    var NS = "http://www.w3.org/2000/svg", W = 120, H = 32, svg = document.createElementNS(NS, "svg"), max = Math.max.apply(null, values.concat(1));
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "spark"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("preserveAspectRatio", "none");
    if (values.length < 2) return svg;
    var pts = values.map(function (v, i) { return [i / (values.length - 1) * W, H - 3 - v / max * (H - 6)]; });
    function line(list, cls) {
      if (list.length < 2) return;
      var p = document.createElementNS(NS, "polyline");
      p.setAttribute("points", list.map(function (x) { return x[0].toFixed(1) + "," + x[1].toFixed(1); }).join(" ")); p.setAttribute("class", cls); svg.appendChild(p);
    }
    split = Math.max(0, Math.min(values.length - 1, split));
    line(pts.slice(0, split + 1), "was"); line(pts.slice(split), "now");
    return svg;
  }
  function kpis(ctx, list, n, go) {            // the four numbers as tiles: tap one for its page
    var h = ctx.h;
    return h("div", { class: "kpis", id: "kpis" }, list.map(function (k) {
      var was = range; range = n; var d = delta(ctx, k.cur, k.prev, k.full); range = was;
      return h("button", { class: "kpi", id: k.id, "data-tab": k.tab, on: { click: function () { go(k.tab); } } },
        h("span", { class: "kpilabel" }, k.label), h("span", { class: "kpiline" }, h("b", null, k.cur.toLocaleString()), d),
        spark(k.series, k.series.length - n), h("span", { class: "sub" }, k.full ? "was " + k.prev.toLocaleString() : k.on || "last " + n + " days"));
    }));
  }
  // For the first screen: the same four tiles, always over 7 days. It draws what it knew last time at once.
  function snapshot(ctx, go) {
    var h = ctx.h, box = h("div"), sec = h("section", { class: "card", id: "bizsnap" }, h("div", { class: "row" }, h("h2", null, "Business, last 7 days"), h("span", { class: "grow" }),
      h("button", { class: "btn small quiet", id: "bizmore", on: { click: function () { go("overview"); } } }, "More")), box);
    function draw(D) {
      var list = figures(D, 7);
      box.replaceChildren(list.length ? kpis(ctx, list, 7, go) : h("p", { class: "sub" }, "No numbers yet. They appear after the first run of the jobs that collect them."));
    }
    if (snap) draw(snap); else box.appendChild(h("p", { class: "sub" }, "Reading…"));
    load(ctx).then(function (D) {
      var same = snap && snap.text.join("\u0000") === D.text.join("\u0000");
      snap = D;
      if (sec.isConnected && !same) draw(D);
    }, function () { if (sec.isConnected && !snap) box.replaceChildren(h("p", { class: "sub" }, "The business numbers could not be read.")); });
    return sec;
  }

  // ---------------------------------------------------------------- the view
  function view(ctx) {
    var h = ctx.h;
    var head = h("div", { class: "row" }, h("h1", null, "Business"), h("span", { class: "grow" }),
      h("div", { class: "seg", id: "range", role: "group", "aria-label": "Days added up" }, [7, 30].map(function (n) {
        return h("button", { "data-range": n, "aria-pressed": n === range ? "true" : "false", on: { click: function () { range = n; picked = ""; view(ctx); } } }, n + " days");
      })),
      h("button", { class: "btn small quiet", on: { click: function () { store.at = 0; ctx.refresh(); } } }, "Refresh"));      // asked for: Apple's numbers are read again too
    var back = h("div", { class: "row" }, h("button", { class: "btn small quiet", id: "back", on: { click: ctx.back } }, "← Home"));
    var tabs = h("div", { class: "tabs", role: "tablist", id: "biztabs" }, TABS.map(function (t) {
      return h("button", { role: "tab", "data-tab": t[0], "aria-selected": t[0] === open ? "true" : "false", on: { click: function () { open = t[0]; picked = ""; view(ctx); } } }, t[1]);
    }));
    var tab = open, days = range;
    load(ctx).then(function (D) {
      if (!ctx.current() || tab !== open || days !== range) return;
      snap = D;
      if (open === "overview") return ctx.show(back, head, tabs, overview(ctx, D));
      var n = { website: 0, newsletter: 1, social: 2, appstore: 3 }[open], d = [D.web, D.news, D.soc, D.store][n];
      ctx.show(back, head, tabs, !d ? h("section", { class: "card", id: "nonumbers" }, h("h2", null, TABS[n + 1][1]),
          h("p", null, D.text[n] ? "These numbers could not be read. The next update should replace them." : "No numbers here yet. They appear after the first run of the job that collects them."))
        : [Date.now() - d.updated.getTime() > STALE_H * 3600000 ? h("div", { class: "banner", id: "stale" }, "These numbers are from " + ctx.ago(d.updated) + ". The job that collects them may have stopped.") : null,
          n === 0 ? website(ctx, D.web) : n === 1 ? newsletter(ctx, D.news) : n === 2 ? social(ctx, D.soc, D.web) : appstore(ctx, D.store)]);
    }).catch(ctx.oops);
  }
  function title(ctx, words, d) {
    var h = ctx.h;
    return h("div", { class: "row" }, h("h2", null, words), h("span", { class: "grow" }), h("span", { class: "sub", id: "updated" }, "Updated " + ctx.ago(d.updated)));
  }
  function tile(ctx, id, n, words, extra) { return ctx.h("div", { class: "tile" }, ctx.h("div", { class: "tileline" }, ctx.h("b", { id: id }, n.toLocaleString()), extra || null), ctx.h("span", null, words)); }
  function list(ctx, title, rows, id, none) {
    var h = ctx.h, max = rows.reduce(function (m, r) { return Math.max(m, r[1]); }, 1);
    return h("section", { class: "card" }, h("h2", null, title), rows.length ? h("ul", { class: "ranks", id: id }, rows.slice(0, 8).map(function (r) {
      return h("li", null, h("span", { class: "line" }, h("span", { class: "name" }, r[0]), h("b", null, r[1].toLocaleString())), h("div", { class: "bar" }, h("i", { width: (r[1] ? Math.max(2, Math.round(r[1] / max * 100)) : 0) + "%" })),
        r[2] ? h("div", { class: "sub" }, r[2]) : null);
    })) : h("p", { class: "sub" }, none));
  }
  function share(part, whole) { if (!whole) return ""; var p = part / whole * 100; return (p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1)) + "%"; }

  // ---------------------------------------------------------------- overview: the path from a post to a download, and what stands out
  function overview(ctx, D) {
    var h = ctx.h, f = figures(D, range), by = {};
    if (!f.length) return h("section", { class: "card", id: "nonumbers" }, h("h2", null, "Overview"), h("p", null, "No numbers here yet. They appear after the first run of the jobs that collect them."));
    f.forEach(function (k) { by[k.tab] = k; });
    var web = D.web ? D.web.days.slice(-range) : [], fromSocial = 0, refs = D.web ? merge(top(web, "referrers", 0), site) : [];
    refs.forEach(function (r) { if (r[0] === "Instagram" || r[0] === "Facebook") fromSocial += r[1]; });
    var v = by.website ? by.website.cur : 0, rows = [];
    if (by.social) rows.push(["Views of your posts", by.social.cur, D.web ? fromSocial.toLocaleString() + (fromSocial === 1 ? " visit" : " visits") + " to the website came from Instagram or Facebook" : ""]);
    if (by.website) rows.push(["Visits to the website", v, ""]);
    if (by.newsletter) rows.push(["New newsletter subscribers", by.newsletter.cur, v ? share(by.newsletter.cur, v) + " of visits" : ""]);
    if (by.appstore) rows.push(["New app downloads", by.appstore.cur, v ? share(by.appstore.cur, v) + " of visits" : ""]);
    var notes = insights(D, by, refs, web), old = [["Website", D.web], ["Newsletter", D.news], ["Social", D.soc], ["App Store", D.store]].filter(function (x) { return x[1]; });
    var stale = old.filter(function (x) { return Date.now() - x[1].updated.getTime() > STALE_H * 3600000; });
    return [stale.length ? h("div", { class: "banner", id: "stale" }, stale.map(function (x) { return x[0]; }).join(", ") + (stale.length === 1 ? " numbers are" : " numbers are") + " more than " + STALE_H + " hours old. The job that collects them may have stopped.") : null,
      h("div", { class: "row" }, h("h2", null, "Last " + range + " days"), h("span", { class: "grow" }), h("span", { class: "sub" }, "beside the " + range + " days before")),
      kpis(ctx, f, range, function (t) { open = t; picked = ""; view(ctx); }),
      h("div", { class: "grid" },
        list(ctx, "From a post to a download", rows, "funnel", ""),
        h("section", { class: "card" }, h("h2", null, "What stands out"), notes.length ? h("ul", { class: "notes", id: "insights" }, notes.map(function (n) { return h("li", { class: n[0] }, n[1]); })) : h("p", { class: "sub" }, "Nothing yet. This fills in as the numbers come."))),
      h("p", { class: "sub", id: "sources" }, old.map(function (x) { return x[0] + " updated " + ctx.ago(x[1].updated); }).join(" · ") + ". Each number is explained on its own page.")];
  }
  function insights(D, by, refs, web) {        // [["up" | "down" | "", sentence]]: the few things worth a look, worked out from the same numbers
    var out = [], n = range;
    function moved(k, what) {
      if (!k || !k.full) return;
      var c = change(k.cur, k.prev);
      if (c === null) { if (k.cur) out.push(["up", what + ": " + k.cur.toLocaleString() + ", from none in the " + n + " days before."]); return; }
      if (Math.abs(c) >= 10) out.push([c > 0 ? "up" : "down", what + (c > 0 ? " are up " : " are down ") + Math.abs(c) + "% on the " + n + " days before (" + k.cur.toLocaleString() + ", was " + k.prev.toLocaleString() + ")."]);
    }
    moved(by.website, "Website visits"); moved(by.social, "Views of your posts"); moved(by.newsletter, "New subscribers"); moved(by.appstore, "App downloads");
    if (web.length) {
      var best = web.reduce(function (a, b) { return b.visits > a.visits ? b : a; });
      if (best.visits) out.push(["", "The busiest day was " + dayName(best.date, true) + ", with " + many(best.visits, "visit") + "."]);
      var named = refs.filter(function (r) { return r[0] !== "Direct, or not said"; })[0], all = total(web, "visits");
      if (named) out.push(["", named[0] + " sent the most visitors that said where they came from: " + many(named[1], "visit") + ", " + share(named[1], all) + " of all."]);
      else if (all) out.push(["", "No visitor said where they came from. Links in posts and emails are what change that."]);
      var page = merge(top(web, "pages", 1), pageName).filter(function (p) { return p[0] !== "Home"; })[0];
      if (page) out.push(["", "After the home page, people looked most at " + page[0] + " (" + many(page[1], "view") + ")."]);
    }
    if (D.soc) {
      var from = Date.now() - n * 864e5, post = D.soc.posts.filter(function (p) { return p.at.getTime() >= from && p.views; }).sort(function (a, b) { return b.views - a.views; })[0];
      if (post) out.push(["", "The post most seen: “" + (post.text || "a picture without words").slice(0, 70) + (post.text.length > 70 ? "…" : "") + "”, " + many(post.views, "view") + "."]);
    }
    if (by.newsletter && by.website && by.website.cur && by.newsletter.cur) out.push(["", "About 1 visit in " + Math.max(1, Math.round(by.website.cur / by.newsletter.cur)) + " ended in a newsletter signup."]);
    return out.slice(0, 7);
  }

  function newsletter(ctx, d) {
    var h = ctx.h, s = sums(d.days, "n", range), shown = d.days.slice(-2 * range);
    return [title(ctx, "Newsletter, last " + range + " days", d),
      h("div", { class: "tiles" }, tile(ctx, "n-total", d.total, d.total === 1 ? "subscriber" : "subscribers"), tile(ctx, "n-new", s.cur, "new in the last " + range + " days", delta(ctx, s.cur, s.prev, s.full)), tile(ctx, "n-before", s.prev, "new in the " + range + " before")),
      shown.length && shown.every(function (x) { return x.date; }) ? chart(ctx, shown, "n", "New subscribers a day", function (x) { return many(x.n, "new subscriber"); }) : null,
      h("div", { class: "grid" }, list(ctx, "What they signed up for", d.topics, "topics", "No topics yet.")),
      h("p", { class: "sub" }, "People who confirmed and haven't unsubscribed. One person can pick more than one topic. Your own test signups count too. Names and addresses stay in Brevo.")];
  }

  function social(ctx, d, web) {
    var h = ctx.h, NAMES = { instagram: "Instagram", facebook: "Facebook" }, from = Date.now() - range * 86400000;
    var visits = web ? merge(top(web.days.slice(-range), "referrers", 0), site) : null;
    function card(service) {
      var mine = d.posts.filter(function (p) { return p.service === service && p.at.getTime() >= from; }), hit = (visits || []).filter(function (v) { return v[0] === NAMES[service]; })[0];
      function sum(k) { return mine.reduce(function (n, p) { return n + p[k]; }, 0); }
      function fact(k, v) { return [h("dt", null, k), h("dd", null, h("b", null, v.toLocaleString()))]; }
      return h("section", { class: "card", id: "s-" + service }, h("h2", null, NAMES[service]),
        h("dl", null, fact("Posts", mine.length), fact("Views", sum("views")), fact("Likes", sum("likes")), fact("Comments", sum("comments")), fact("Shares", sum("shares")),
          service === "instagram" ? fact("New followers from them", sum("follows")) : null, visits ? fact("Visits to the website", hit ? hit[1] : 0) : null));
    }
    return [title(ctx, "Social, last " + range + " days", d),
      h("div", { class: "grid" }, card("instagram"), card("facebook")),
      h("section", { class: "card" }, h("h2", null, "Latest posts"), d.posts.length ? h("ul", { class: "ranks", id: "posts" }, d.posts.slice(0, POSTS).map(function (p) {
        return h("li", null, h("div", { class: "sub" }, (NAMES[p.service] || p.service) + ", " + p.at.toLocaleDateString([], { month: "short", day: "numeric" })), h("div", { class: "name" }, p.text || "Picture without words"),
          h("div", { class: "sub" }, p.counted ? [many(p.views, "view"), many(p.likes, "like"), many(p.comments, "comment"), many(p.shares, "share")].join(" · ") : "Not counted yet"));
      })) : h("p", { class: "sub" }, "Nothing posted yet.")),
      h("p", { class: "sub" }, "Buffer refreshes post numbers about once a day, so a new post can take a day to show any. Website visits count only when Instagram or Facebook passes on where the visitor came from.")];
  }

  function appstore(ctx, d) {
    var h = ctx.h, note = h("p", { class: "sub" }, "Counted by Apple, by Apple's days. New downloads are first downloads of the BluHour app by an Apple account. Updates, TestFlight and the Fleet app aren't counted.");
    if (!d.days.length) {
      var long = Date.now() - Date.parse(d.since) > 8 * 864e5;
      return [title(ctx, "App Store", d), h("section", { class: "card", id: "waiting" }, h("h2", null, "Nothing from Apple yet"),
        h("p", null, "The app is in the App Store, but Apple hasn't reported any downloads. It reports each day's downloads the next day, usually by 11 AM Eastern, and the first report can take longer. They will show here by themselves."),
        long ? h("p", { id: "toolong" }, "It has been more than a week. Compare with Trends in App Store Connect: if downloads show there, something is wrong here.") : null), note];
    }
    var last = d.days[d.days.length - 1], week = d.days.slice(-range), before = d.days.slice(-2 * range, -range), n = total(week, "downloads"), full = before.length === range;
    var quiet = Date.now() - Date.parse(last.date) > 4 * 864e5;
    return [
      title(ctx, "App Store", d),
      h("div", { class: "tiles" }, tile(ctx, "a-week", n, "new downloads, " + range + " days to " + dayName(last.date), delta(ctx, n, total(before, "downloads"), full)), tile(ctx, "a-day", last.downloads, "on " + dayName(last.date) + ", the newest day"), tile(ctx, "a-total", d.total, "since " + dayName(d.since))),
      quiet ? h("p", { class: "sub", id: "quiet" }, "Apple's newest report is for " + dayName(last.date) + ". Either nobody has downloaded the app since then, or Apple is late.") : null,
      full ? h("p", { class: "sub", id: "a-before" }, "The " + range + " days before: " + many(total(before, "downloads"), "new download") + ".") : null,
      chart(ctx, d.days.slice(-Math.max(14, range)), "downloads", "Downloads a day", function (x) { return many(x.downloads, "new download") + (x.again ? ", " + x.again.toLocaleString() + " by people who had it before" : ""); }),
      h("div", { class: "grid" },
        list(ctx, "Countries, last " + range + " days", merge(top(week, "countries", 0), country), "a-countries", "No downloads in these " + range + " days."),
        list(ctx, "Devices, last " + range + " days", merge(top(week, "devices", 0), function (x) { return x === "Desktop" ? "Mac" : x || "Unknown"; }), "a-devices", "No downloads in these " + range + " days.")),
      note];
  }

  function website(ctx, d) {
    var h = ctx.h, today = d.days[d.days.length - 1], week = d.days.slice(-range), before = d.days.slice(-2 * range, -range), shown = d.days.slice(-2 * range);
    var partial = !d.since || !before.length || before.length < range || d.since >= before[0].date;     // the first day counted was only an evening
    return [
      title(ctx, "Website, last " + range + " days", d),
      h("div", { class: "tiles" }, tile(ctx, "w-visits", total(week, "visits"), "visits", delta(ctx, total(week, "visits"), total(before, "visits"), !partial)), tile(ctx, "w-views", total(week, "views"), "page views", delta(ctx, total(week, "views"), total(before, "views"), !partial)), tile(ctx, "w-today", today.visits, "visits on " + dayName(today.date))),
      h("p", { class: "sub", id: "before" }, partial ? "Counting began " + (d.since ? dayName(d.since) : "recently") + ", so there is no full " + (range === 7 ? "week" : range + " days") + " before this to compare with yet."
        : "The " + range + " days before: " + many(total(before, "visits"), "visit") + ", " + many(total(before, "views"), "page view") + ". The last day here isn't over yet."),
      chart(ctx, shown, "visits", "Visits a day", function (x) { return many(x.visits, "visit") + ", " + many(x.views, "page view"); }),
      h("div", { class: "grid" },
        list(ctx, "Top pages, by views", merge(top(week, "pages", 1), pageName), "pages", "No page views in these " + range + " days."),
        list(ctx, "Where visits came from", merge(top(week, "referrers", 0), site), "referrers", "No visits in these " + range + " days."),
        list(ctx, "Countries", merge(top(week, "countries", 0), country), "countries", "No visits in these " + range + " days."),
        list(ctx, "Devices", merge(top(week, "devices", 0), function (x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : "Unknown"; }), "devices", "No visits in these " + range + " days.")),
      h("p", { class: "sub" }, "Counted by Cloudflare, in Eastern time. Browsers that block counters aren't included, and your own visits may be.")
    ];
  }

  function chart(ctx, days, key, name, words) {      // one number a day: tap, point at or tab to a day to read it
    var h = ctx.h, max = Math.max.apply(null, days.map(function (d) { return d[key]; }).concat(1));
    var say = h("p", { class: "sub", id: "dayread", role: "status" }), cols = [], was = days.length > range ? days.length - range : 0;
    if (!days.some(function (d) { return d.date === picked; })) picked = days[days.length - 1].date;
    function pick(date) {
      picked = date;
      days.forEach(function (d, i) {
        cols[i].setAttribute("aria-pressed", d.date === date ? "true" : "false");
        if (d.date === date) say.textContent = dayName(d.date, true) + ": " + words(d);
      });
    }
    days.forEach(function (d) {
      var fill = h("i"), go = function () { pick(d.date); };
      fill.style.height = d[key] ? Math.max(3, d[key] / max * 100) + "%" : "0";
      cols.push(h("button", { class: "col" + (cols.length < was ? " before" : ""), "data-day": d.date, "aria-label": dayName(d.date, true) + ", " + words(d), on: { click: go, mouseenter: go, focus: go } }, fill));
    });
    pick(picked);
    return h("section", { class: "card", id: key + "chart" }, h("div", { class: "row" }, h("h2", null, name), h("span", { class: "grow" }), h("span", { class: "sub" }, "most in a day: " + max.toLocaleString())),
      h("div", { class: "cols" }, cols),
      h("div", { class: "colaxis" }, h("span", null, dayName(days[0].date)), days.length > 1 ? h("span", null, dayName(days[days.length - 1].date)) : null), say);
  }

  function lock() { store = { at: 0, text: null }; snap = null; }

  return { view: view, snapshot: snapshot, lock: lock, tab: function (t) { if (TABS.some(function (x) { return x[0] === t; })) open = t; } };
})();
