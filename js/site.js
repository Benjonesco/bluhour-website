/* BluHour site: the Flip 3D style screen stack, and the click-to-load live demo. */
(function () {
  'use strict';

  /* ── Flip 3D stack ── */
  var flip = document.getElementById('flip');
  if (flip) {
    var wins = Array.prototype.slice.call(flip.querySelectorAll('.win'));
    var n = wins.length;
    var order = wins.slice();          // order[0] is the front window
    var VISIBLE = 5;                   // windows drawn in the stack
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var playing = !reduce;
    var hover = false, busy = false, timer = null;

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
    }
    /* Jump: rotate the order with no fly-out, so any window can be picked. */
    function goTo(i) {
      var k = order.indexOf(wins[i]);
      if (k <= 0 || busy) return;
      if (k === 1) { next(); return; }
      order = order.slice(k).concat(order.slice(0, k));
      layout();
    }

    function tick() { if (playing && !hover && !document.hidden) next(); }
    function startAuto() { clearInterval(timer); timer = setInterval(tick, 6500); }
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
    flip.addEventListener('pointerenter', function () { hover = true; });
    flip.addEventListener('pointerleave', function () { hover = false; });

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
  var load = document.getElementById('demoLoad');
  if (load) {
    load.addEventListener('click', function () {
      var frame = document.getElementById('demoFrame');
      var f = document.createElement('iframe');
      f.src = 'demo/index.html';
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
          f.contentWindow.__demoMic().then(function (on) {
            mic.disabled = false;
            mic.setAttribute('aria-pressed', on ? 'true' : 'false');
            mic.textContent = on ? 'Stop listening' : 'Let it hear your music';
            if (on) note.textContent = 'Listening. Turn the music up, then try the genres on the Sound screen. Nothing is recorded or sent anywhere.';
          }, function () { mic.disabled = false; });
        });
      });
      load.textContent = 'Loading…';
      load.disabled = true;
    });
  }
})();
