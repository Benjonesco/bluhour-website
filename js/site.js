/* BluHour site: the Flip 3D style screen stack, and the click-to-load live demo. */
(function () {
  'use strict';

  /* ── Flip 3D stack ── */
  var flip = document.getElementById('flip');
  if (flip) {
    var wins = Array.prototype.slice.call(flip.querySelectorAll('.win'));
    var n = wins.length;
    var order = wins.slice();          // order[0] is the front window
    var VISIBLE = 7;                   // windows drawn in the stack
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var playing = !reduce;
    var hover = false, busy = false, timer = null; var since = Date.now();

    var elNum = document.getElementById('flipNum');
    var elTotal = document.getElementById('flipTotal');
    var elTitle = document.getElementById('flipTitle');
    var elBlurb = document.getElementById('flipBlurb');
    var pipsBox = document.getElementById('flipPips');
    var btnPlay = document.getElementById('flipPlay');
    var pad = function (v) { return (v < 10 ? '0' : '') + v; };
    elTotal.textContent = pad(n);

    var pips = wins.map(function (w, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.textContent = w.dataset.title;
      b.addEventListener('click', function () { goTo(i); stopAuto(); });
      pipsBox.appendChild(b);
      return b;
    });

    function place(w, i) {
      w.style.setProperty('--i', i);
      w.style.zIndex = String(100 - i);
      w.style.opacity = i < VISIBLE ? '1' : '0';
      w.style.filter = i === 0 ? 'none' : 'brightness(' + Math.max(0.62, 1 - i * 0.06) + ')';
      w.style.pointerEvents = i < VISIBLE ? 'auto' : 'none';
      w.classList.toggle('front', i === 0);
      w.setAttribute('aria-hidden', i === 0 ? 'false' : 'true');
    }
    function layout() {
      order.forEach(place);
      var front = order[0], idx = wins.indexOf(front);
      elNum.textContent = pad(idx + 1);
      elTitle.textContent = front.dataset.title;
      elBlurb.textContent = front.dataset.blurb;
      pips.forEach(function (p, i) { p.setAttribute('aria-selected', i === idx ? 'true' : 'false'); });
    }

    /* Front window flies toward you and out, then rejoins at the back. */
    function next() {
      if (busy) return; busy = true;
      var w = order.shift();
      w.classList.add('leaving');
      order.push(w);
      order.forEach(function (o, i) { if (o !== w) place(o, i); });
      updateCaption();
      setTimeout(function () {
        w.classList.add('noanim');
        w.classList.remove('leaving');
        place(w, n - 1);
        void w.offsetWidth;
        w.classList.remove('noanim');
        busy = false;
      }, reduce ? 0 : 420);
    }
    /* Back window comes round to the front. */
    function prev() {
      if (busy) return; busy = true;
      var w = order.pop();
      w.classList.add('noanim', 'leaving');
      w.style.zIndex = '200';
      void w.offsetWidth;
      w.classList.remove('noanim');
      order.unshift(w);
      requestAnimationFrame(function () {
        w.classList.remove('leaving');
        layout();
        setTimeout(function () { busy = false; }, reduce ? 0 : 300);
      });
    }
    function updateCaption() {
      var front = order[0], idx = wins.indexOf(front);
      elNum.textContent = pad(idx + 1);
      elTitle.textContent = front.dataset.title;
      elBlurb.textContent = front.dataset.blurb;
      pips.forEach(function (p, i) { p.setAttribute('aria-selected', i === idx ? 'true' : 'false'); });
      front.classList.add('front');
      since = Date.now();
      playClip(front);
    }
    /* Some screens have a short clip of the panel in motion. It is fetched the first time its screen comes to the front. */
    function playClip(front) {
      wins.forEach(function (w) { var v = w.querySelector('video'); if (v && w !== front) { v.pause(); v.classList.remove('on'); } });
      if (reduce || !front.dataset.clip) return;
      var v = front.querySelector('video');
      if (!v) {
        v = document.createElement('video');
        v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
        v.preload = 'auto'; v.src = front.dataset.clip;
        v.addEventListener('playing', function () { if (order[0] === front) v.classList.add('on'); });
        front.appendChild(v);
      }
      try { v.currentTime = 0; } catch (e) {}
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      if (!v.paused && v.readyState > 2) v.classList.add('on');
    }
    /* Jump: rotate the order with no fly-out, so any window can be picked. */
    function goTo(i) {
      var k = order.indexOf(wins[i]);
      if (k <= 0 || busy) return;
      if (k === 1) { next(); return; }
      order = order.slice(k).concat(order.slice(0, k));
      layout();
    }

    /* Each screen stays for 6.5 seconds, or for the length of its clip when that is longer. */
    function dwell() { var f = order[0]; return Math.max(6500, (parseFloat(f.dataset.len) || 0) * 1000 + 400); }
    function tick() { if (playing && !hover && !document.hidden && Date.now() - since >= dwell()) next(); }
    function startAuto() { clearInterval(timer); since = Date.now(); timer = setInterval(tick, 250); }
    function stopAuto() { playing = false; btnPlay.setAttribute('aria-pressed', 'false'); btnPlay.setAttribute('aria-label', 'Play the slideshow'); }
    btnPlay.addEventListener('click', function () {
      playing = !playing;
      btnPlay.setAttribute('aria-pressed', playing ? 'true' : 'false');
      btnPlay.setAttribute('aria-label', playing ? 'Pause the slideshow' : 'Play the slideshow');
    });
    if (!playing) stopAuto();

    document.getElementById('flipNext').addEventListener('click', function () { next(); stopAuto(); });
    document.getElementById('flipPrev').addEventListener('click', function () { prev(); stopAuto(); });
    wins.forEach(function (w, i) {
      w.addEventListener('click', function () { if (order[0] !== w) { goTo(i); stopAuto(); } });
    });
    flip.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { next(); stopAuto(); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { prev(); stopAuto(); e.preventDefault(); }
    });
    /* The stack keeps turning under the pointer; the pause button is the way to stop it. */

    /* Swipe on touch screens. */
    var sx = null;
    flip.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    flip.addEventListener('touchend', function (e) {
      if (sx === null) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) { (dx < 0 ? next : prev)(); stopAuto(); }
    }, { passive: true });

    wins.forEach(function (w) { w.classList.add('noanim'); });
    layout();
    void flip.offsetWidth;
    wins.forEach(function (w) { w.classList.remove('noanim'); });
    startAuto();
  }

  /* ── Live demo: only fetch the panel when asked ── */
  var DEMO_V = '188';   /* raise this with every new demo build, so browsers never pair a new remote with an old cached panel */
  var load = document.getElementById('demoLoad');
  if (load) {
    load.addEventListener('click', function () {
      var frame = document.getElementById('demoFrame');
      var f = document.createElement('iframe');
      var pair = Math.random().toString(36).slice(2, 10);   /* this page's panel and remote talk only to each other */
      f.src = 'demo/index.html?v=' + DEMO_V + '&s=' + pair;
      f.title = 'BluHour live panel demo';
      f.setAttribute('allow', 'fullscreen; microphone');
      frame.appendChild(f);
      /* Scale the 1280x800 panel to whatever width the page gives it. */
      var fit = function () { f.style.transform = 'scale(' + (frame.clientWidth / 1280) + ')'; };
      fit();
      if (window.ResizeObserver) new ResizeObserver(fit).observe(frame); else window.addEventListener('resize', fit);
      var poster = document.getElementById('demoPoster');
      f.addEventListener('load', function () {
        poster.remove();
        /* The panel can listen through this device's microphone. Browsers only allow that on https. */
        var row = document.getElementById('demoMicRow'), mic = document.getElementById('demoMic'), note = document.getElementById('demoMicNote');
        if (!row || !f.contentWindow || !f.contentWindow.__demoMic || !window.isSecureContext) return;
        row.hidden = false;
        mic.addEventListener('click', function () {
          mic.disabled = true;
          f.contentWindow.__demoMic(mic.getAttribute('aria-pressed') !== 'true').then(function (on) {
            mic.disabled = false;
            mic.setAttribute('aria-pressed', on ? 'true' : 'false');
            mic.textContent = on ? 'Stop listening' : 'Let it hear your music';
            if (on) note.textContent = 'Listening. Turn the music up, then try the genres on the Sound screen. Nothing is recorded or sent anywhere.';
          }, function () { mic.disabled = false; });
        });
      });
      /* The phone remote beside it is the real remote page; it finds the panel by itself and drives it. */
      var screen = document.getElementById('phoneScreen');
      if (screen) {
        var ph = document.createElement('iframe');
        ph.src = 'demo/phone.html?preview=1&v=' + DEMO_V + '&s=' + pair;
        ph.title = 'BluHour phone remote, connected to the demo panel';
        var fitPh = function () { ph.style.transform = 'scale(' + (screen.clientWidth / 390) + ')'; };
        ph.addEventListener('load', function () { var im = screen.querySelector('img'); if (im) im.style.visibility = 'hidden'; var n = document.getElementById('phoneNote'); if (n) n.hidden = false; });
        screen.appendChild(ph); fitPh();
        if (window.ResizeObserver) new ResizeObserver(fitPh).observe(screen); else window.addEventListener('resize', fitPh);
      }
      load.textContent = 'Loading…';
      load.disabled = true;
    });
  }
  /* ── Newsletter sign-up ──
     The list lives at Brevo, but the form never talks to Brevo: its form addresses are on common
     ad-block lists. It posts to the BluHour news service instead (tools/news-worker), which holds the
     Brevo key. Put the service's address here once it is deployed. While it is empty the band stays hidden. */
  var NEWS_URL = 'https://bluhour-news.ben-4b5.workers.dev';
  var MAILTO = '<a href="mailto:info@bluhourdmx.com?subject=Subscribe">info@bluhourdmx.com</a>';
  Array.prototype.forEach.call(document.querySelectorAll('form[data-subscribe]'), function (form) {
    var band = form.closest('.news');
    var page = band && band.classList.contains('news-page');
    var msg = form.querySelector('.news-msg');
    var btn = form.querySelector('button[type=submit]');
    var email = form.querySelector('input[type=email]');
    var say = function (text, kind) { msg.textContent = text; msg.className = 'news-msg' + (kind ? ' ' + kind : ''); };
    /* The link in the confirmation email lands on subscribe.html?confirmed=1. */
    if (page && /[?&]confirmed=1/.test(location.search)) {
      form.classList.add('done');
      document.getElementById('newsTitle').textContent = 'You are subscribed.';
      say('Thanks for confirming. Every email has a link to change your topics or unsubscribe.', 'ok');
      return;
    }
    if (!NEWS_URL) {
      if (page) { form.classList.add('done'); msg.innerHTML = 'Sign-up opens soon. Until then, email ' + MAILTO + ' and we will add you.'; }
      return;
    }
    if (band) band.hidden = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var addr = email.value.trim();
      var topics = Array.prototype.filter.call(form.querySelectorAll('input[name=topic]'), function (c) { return c.checked; })
        .map(function (c) { return c.value; });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(addr)) { say('Please enter a valid email address.', 'bad'); email.focus(); return; }
      if (!topics.length) { say('Choose at least one topic.', 'bad'); return; }
      btn.disabled = true; say('Subscribing…');
      var fail = function () {
        btn.disabled = false;
        msg.className = 'news-msg bad';
        msg.innerHTML = 'That did not go through. Please try again, or email ' + MAILTO + '.';
      };
      fetch(NEWS_URL + '/subscribe', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: addr, topics: topics, trap: form.querySelector('.news-trap').value })
      }).then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          if (j.ok) { form.classList.add('done'); say('Almost done. Check your inbox and click the link in our email to confirm.', 'ok'); }
          else if (j.error === 'email') { btn.disabled = false; say('Please enter a valid email address.', 'bad'); }
          else if (j.error === 'slow down') { btn.disabled = false; say('Too many tries. Please wait a minute and try again.', 'bad'); }
          else fail();
        }, fail);
    });
  });
})();

/* the 3D room in the home page highlights plays only while it is on screen */
(function () {
  var v = document.querySelector('.pic-room video');
  if (!v || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { var p = v.play(); if (p) p.catch(function () {}); } else v.pause(); }); }, { threshold: .2 }).observe(v);
})();

/* the full write-up: mark the topic being read in the contents list */
(function () {
  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
  if (!links.length) return;
  var parts = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); }), busy = false;
  function mark() {
    busy = false;
    var at = 0;
    parts.forEach(function (p, i) { if (p && p.getBoundingClientRect().top < window.innerHeight * .35) at = i; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) at = parts.length - 1;
    links.forEach(function (a, i) { if (i === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  window.addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(mark); } }, { passive: true });
  mark();
})();
