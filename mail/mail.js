/* BluHour Mail: write an email from one of the BluHour layouts, see it as it will arrive, then send
   it through the news service (tools/news-worker). Nothing secret is in this file. The mail password
   is typed in once and kept in this browser only. */
(function () {
  'use strict';
  var SERVICE = 'https://bluhour-news.ben-4b5.workers.dev';   /* the news service's address, the same one as NEWS_URL in js/site.js */
  var M = window.BluHourMail, $ = function (id) { return document.getElementById(id); };
  var FIELDS = ['subject', 'preview', 'eyebrow', 'headline', 'body', 'offerBig', 'offerSmall', 'offerCode', 'offerEnds', 'bulletsTitle', 'bullets', 'btnLabel', 'btnUrl', 'note'];
  var TOPIC_NAMES = { products: 'New products', sales: 'Sales and offers', updates: 'Software updates' };
  var store = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };

  /* One saved draft per kind of email, plus the address, which is shared by all of them. */
  var saved = {};
  try { saved = JSON.parse(store('bh-mail') || '{}') || {}; } catch (e) { saved = {}; }
  var state = { type: saved.type && M.TYPES[saved.type] ? saved.type : 'product', drafts: saved.drafts || {}, address: saved.address || '', testTo: saved.testTo || '' };
  var counts = {}, campaign = null, confirmSaved = null, key = store('bh-mail-key') || '';

  function fresh(type) { var t = M.TYPES[type], d = { type: type, topics: t.topics.slice(), hero: t.hero }; FIELDS.forEach(function (f) { d[f] = t[f] || ''; }); return d; }
  function draft() { if (!state.drafts[state.type]) state.drafts[state.type] = fresh(state.type); return state.drafts[state.type]; }
  function data() { var d = Object.assign({}, draft(), { address: state.address }); if (d.type === 'confirm') d.btnUrl = M.TYPES.confirm.btnUrl; return d; }
  function keep() { store('bh-mail', JSON.stringify({ type: state.type, drafts: state.drafts, address: state.address, testTo: state.testTo })); }
  function say(text, kind) { var s = $('status'); s.textContent = text || ''; s.className = 'status' + (kind ? ' ' + kind : ''); }

  /* ── the form ── */
  Object.keys(M.TYPES).forEach(function (t) {
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.type = t; b.textContent = M.TYPES[t].label;
    if (t === 'confirm') b.className = 'setup';
    b.addEventListener('click', function () { state.type = t; campaign = null; fill(); });
    $('kinds').appendChild(b);
  });
  [{ id: '', name: 'None' }].concat(M.HEROES).forEach(function (h) {
    var b = document.createElement('button');
    b.type = 'button'; b.dataset.hero = h.id; b.title = h.name;
    if (h.id) { var im = document.createElement('img'); im.src = '../assets/email/' + h.id + '.jpg'; im.alt = h.name; im.loading = 'lazy'; b.appendChild(im); } else b.textContent = 'None';
    b.addEventListener('click', function () { draft().hero = h.id; $('heroUrl').value = ''; changed(); marks(); });
    $('heroes').appendChild(b);
  });
  FIELDS.forEach(function (f) { $(f).addEventListener('input', function () { draft()[f] = $(f).value; changed(); }); });
  $('heroUrl').addEventListener('input', function () { var v = $('heroUrl').value.trim(); draft().hero = v; changed(); marks(); });
  $('address').addEventListener('input', function () { state.address = $('address').value; changed(); });
  $('testTo').addEventListener('input', function () { state.testTo = $('testTo').value.trim(); keep(); });
  $('reset').addEventListener('click', function () { state.drafts[state.type] = fresh(state.type); campaign = null; fill(); });

  function marks() {
    var d = draft(), builtin = M.HEROES.some(function (h) { return h.id === d.hero; });
    Array.prototype.forEach.call($('kinds').children, function (b) { b.setAttribute('aria-selected', b.dataset.type === state.type ? 'true' : 'false'); });
    Array.prototype.forEach.call($('heroes').children, function (b) { b.setAttribute('aria-pressed', (b.dataset.hero === d.hero || (!b.dataset.hero && !d.hero)) ? 'true' : 'false'); });
    if (!builtin && d.hero && $('heroUrl').value.trim() !== d.hero) $('heroUrl').value = d.hero;
    if (builtin || !d.hero) $('heroUrl').value = '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-for]'), function (el) { el.hidden = el.dataset.for.split(' ').indexOf(state.type) < 0; });
  }
  function fill() {
    var d = draft();
    FIELDS.forEach(function (f) { $(f).value = d[f] || ''; });
    $('address').value = state.address; $('testTo').value = state.testTo;
    marks(); topics(); changed();
  }

  /* ── the preview ── */
  var timer = null;
  function changed() { keep(); clearTimeout(timer); timer = setTimeout(render, 120); }
  function html() { return M.buildEmail(data()); }
  function render() {
    var d = data(), todo = M.problems(d);
    /* The pictures are on the live site. Until a new one is published, the preview reads the copy beside this page. */
    var local = location.protocol === 'file:' || location.hostname !== 'bluhourdmx.com';
    $('frame').srcdoc = local ? html().split(M.ART).join(new URL('../assets/email/', location.href).href) : html();
    $('todo').innerHTML = '';
    todo.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; $('todo').appendChild(li); });
    var isConfirm = state.type === 'confirm';
    $('confirmHelp').hidden = !isConfirm; $('blast').hidden = isConfirm;
    ['draft', 'test', 'go', 'confirmSave'].forEach(function (id) { $(id).disabled = todo.length > 0; });
    $('confirmState').textContent = confirmSaved === null ? '' : confirmSaved ? 'One is saved now.' : 'None is saved yet, so the sign-up form cannot work until you save this.';
  }
  $('vDesk').addEventListener('click', function () { size(false); });
  $('vPhone').addEventListener('click', function () { size(true); });
  function size(phone) { $('stage').classList.toggle('phone', phone); $('vPhone').setAttribute('aria-pressed', phone ? 'true' : 'false'); $('vDesk').setAttribute('aria-pressed', phone ? 'false' : 'true'); }

  $('copy').addEventListener('click', function () {
    var text = html();
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { say('The HTML is copied.', 'ok'); }, function () {
      var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} t.remove();
      say(ok ? 'The HTML is copied.' : 'Copying is blocked here. Use Download instead.', ok ? 'ok' : 'bad');
    });
  });
  $('save').addEventListener('click', function () {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html()], { type: 'text/html' }));
    a.download = 'bluhour-' + state.type + '-email.html'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });

  /* ── sending, through the news service ── */
  function call(path, body) {
    return fetch(SERVICE + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ authorization: 'Bearer ' + key }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'The mail service gave an answer this page could not read.' }; }); })
      .then(function (j) { if (!j.ok) throw new Error(j.error === 'key' ? 'That password is not right.' : (j.error || 'Something went wrong.')); return j; });
  }
  function topics() {
    var d = draft(), box = $('topics'); box.innerHTML = '';
    Object.keys(TOPIC_NAMES).forEach(function (t) {
      var l = document.createElement('label'), c = document.createElement('input'), n = document.createElement('small');
      c.type = 'checkbox'; c.checked = (d.topics || []).indexOf(t) >= 0;
      c.addEventListener('change', function () { d.topics = Object.keys(TOPIC_NAMES).filter(function (x) { return x === t ? c.checked : (d.topics || []).indexOf(x) >= 0; }); campaign = null; keep(); });
      n.textContent = counts[t] == null ? '' : '(' + counts[t] + ')';
      l.appendChild(c); l.appendChild(document.createTextNode(TOPIC_NAMES[t])); l.appendChild(n); box.appendChild(l);
    });
  }
  function unlock(quiet) {
    if (!SERVICE) { if (!quiet) say('Sending from here is not set up yet. Copy the HTML into Brevo instead.', 'bad'); return; }
    if (!key) return;
    call('/admin/lists').then(function (j) {
      store('bh-mail-key', key); counts = {};
      j.lists.forEach(function (l) { counts[l.topic] = l.subscribers; });
      confirmSaved = !!j.confirm; render();
      $('locked').hidden = true; $('open').hidden = false; topics(); if (!quiet) say('Unlocked.', 'ok');
    }, function (e) { if (!quiet) say(e.message, 'bad'); });
  }
  $('unlock').addEventListener('click', function () { key = $('key').value.trim(); unlock(false); });
  $('keyForm').addEventListener('submit', function (e) { e.preventDefault(); });
  $('key').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('unlock').click(); });
  $('lock').addEventListener('click', function () { key = ''; store('bh-mail-key', null); $('key').value = ''; $('open').hidden = true; $('locked').hidden = false; say('Locked. The password is forgotten on this device.'); });

  /* Saving always sends the email as it is on screen, so a test and the real send can never differ from the preview. */
  function saveDraft() {
    var d = data();
    return call('/admin/draft', { id: campaign || undefined, name: M.TYPES[d.type].label + ': ' + d.subject, subject: d.subject, previewText: d.preview, html: html(), topics: d.topics })
      .then(function (j) { campaign = j.id; return j.id; });
  }
  function busy(on) { ['draft', 'test', 'go', 'confirmSave'].forEach(function (id) { $(id).disabled = on || M.problems(data()).length > 0; }); }
  function run(work, done) { busy(true); say('Working…'); work().then(function (x) { busy(false); say(done(x), 'ok'); }, function (e) { busy(false); say(e.message, 'bad'); }); }
  $('confirmSave').addEventListener('click', function () {
    var d = data();
    run(function () { return call('/admin/confirm', { subject: d.subject, html: html() }); }, function () { confirmSaved = true; render(); return 'Saved. New sign-ups get this email.'; });
  });
  $('lock2').addEventListener('click', function () { $('lock').click(); });
  $('draft').addEventListener('click', function () { run(saveDraft, function () { return 'Saved in Brevo as a draft. Nothing has been sent.'; }); });
  $('test').addEventListener('click', function () {
    var to = $('testTo').value.trim();
    if (!to) { say('Type the address to send the test to.', 'bad'); $('testTo').focus(); return; }
    run(function () { return saveDraft().then(function (id) { return call('/admin/test', { id: id, to: [to] }); }); }, function () { return 'Test sent to ' + to + '.'; });
  });
  $('go').addEventListener('click', function () {
    var d = draft(), names = (d.topics || []).map(function (t) { return TOPIC_NAMES[t]; });
    if (!names.length) { say('Choose who to send to.', 'bad'); return; }
    var known = (d.topics || []).every(function (t) { return counts[t] != null; });
    var most = known ? (d.topics || []).reduce(function (n, t) { return n + counts[t]; }, 0) : null;
    $('mText').textContent = '"' + d.subject + '" goes to everyone who chose ' + names.join(', ') + (most == null ? '' : ' (up to ' + most + (most === 1 ? ' person' : ' people') + ')') + '. This cannot be undone.';
    var rem = M.reminders(data()); $('mRemind').textContent = rem.join(' '); $('mRemind').hidden = !rem.length;
    $('mWord').value = ''; $('mYes').disabled = true; $('modal').hidden = false; $('mWord').focus();
  });
  $('mWord').addEventListener('input', function () { $('mYes').disabled = $('mWord').value.trim() !== 'SEND'; });
  $('mNo').addEventListener('click', function () { $('modal').hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('modal').hidden = true; });
  $('mYes').addEventListener('click', function () {
    $('modal').hidden = true;
    run(function () { return saveDraft().then(function (id) { return call('/admin/send', { id: id, confirm: 'SEND' }); }); },
      function () { campaign = null; return 'Sent. Brevo is delivering it now.'; });
  });

  fill();
  unlock(true);
})();
