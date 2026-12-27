#!/usr/bin/env node
/* Record the short looping clips the home page plays on its screens, from the current demo build.
   Usage:  node tools/clips.js [name ...]      (no names: all of them)   Needs Chrome and ffmpeg.
   The panel's clock is slowed while recording and the clip is sped back up, so the 3D picture
   comes out smooth even on a machine with no graphics card. */
const puppeteer = require('puppeteer-core'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(root, 'assets');
const SLOW = 4;                                // how much the panel's clock is slowed while recording (a clip can ask for more)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };

/* each clip: steps are [seconds into the finished clip, what to tap]; len is the clip's length in seconds */
const CLIPS = {
  home:  { len: 6, before: [], steps: [[1.5, 'Neon'], [3, 'Inferno'], [4.5, 'Peak Hour']] },
  stage: { len: 6, slow: 12, fps: 24, before: ['sec:stage', 'Main room', 'Show crowd'], steps: [] },
  /* the highlights tile on the home page: the 3D picture alone, close to the crowd. view: turn (pixels dragged) and zoom (wheel clicks) from the Front view */
  room:  { len: 6, slow: 12, fps: 24, crf: 25, size: [960, 540], scale: '800:450', bare: true, view: { x: -67, y: -6, wheel: 4 }, before: ['Afterglow', 'sec:stage', 'Main room', 'Show crowd', 'Front'], steps: [] },
  lab:   { len: 9, before: ['sec:lab'], steps: [[1, 'Ocean wave'], [3.2, '+ Layer'], [4.8, 'Center out'], [6.8, 'Send to the lights']] },   /* v1.60: an idea opens in the preview, gets a second layer, then goes to the lights */
};

(async () => {
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CLIPS);
  const srv = http.createServer((q, s) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  }).listen(0);
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  for (const name of want) {
    const C = CLIPS[name]; if (!C) { console.log('no clip called', name); continue; }
    const S = C.slow || SLOW;
    const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
    p.on('pageerror', e => console.log('page error:', e.message));
    await p.evaluateOnNewDocument(S => {
      const pn = performance.now.bind(performance), p0 = pn(); performance.now = () => p0 + (pn() - p0) / S;
      const dn = Date.now, d0 = dn(); Date.now = () => d0 + (dn() - d0) / S;
      const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
    }, S);
    await p.goto(`http://127.0.0.1:${srv.address().port}/demo/index.html`, { waitUntil: 'domcontentloaded' });
    await sleep(3500);
    await p.addStyleTag({ content: '.stagehint,.autowarn,.toast,#toast{visibility:hidden!important}.exitdemo{display:none!important}' });
    const tap = async t => {
      if (t.startsWith('sec:')) return p.evaluate(s => document.querySelector(`button[data-sec="${s}"]`).click(), t.slice(4));
      const ok = await p.evaluate(t => { const e = [...document.querySelectorAll('button,.tile')].filter(b => b.offsetParent !== null)
        .find(b => b.textContent.trim() === t || (b.firstChild && b.textContent.trim().startsWith(t) && b.classList.contains('tile'))); if (e) e.click(); return !!e; }, t);
      if (!ok) console.log(name + ': could not find "' + t + '" (the panel layout may have changed)');
    };
    for (const t of C.before) { await tap(t); await sleep(1200); }
    if (C.bare) {
      const [w, h] = C.size; await p.setViewport({ width: w, height: h });
      await p.addStyleTag({ content: '.stagebar,.stagedock{display:none!important}.stage{position:fixed!important;inset:0!important;z-index:99999;width:100vw!important;height:100vh!important;border:0!important;border-radius:0!important}' });
      await sleep(1500);
      await p.mouse.move(w / 2, h / 2);
      for (let i = 0; i < C.view.wheel; i++) { await p.mouse.wheel({ deltaY: -100 }); await sleep(120); }
      await p.mouse.down(); await p.mouse.move(w / 2 + C.view.x, h / 2 + C.view.y, { steps: 6 }); await p.mouse.up();
      await sleep(6000);
    }
    await sleep(2500);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-')); const frames = [];
    const cdp = await p.target().createCDPSession();
    cdp.on('Page.screencastFrame', f => { const n = path.join(dir, `f${String(frames.length).padStart(5, '0')}.jpg`); fs.writeFileSync(n, Buffer.from(f.data, 'base64')); frames.push([n, f.metadata.timestamp]); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
    const t0 = Date.now();
    for (const [at, t] of C.steps) { await sleep(Math.max(0, at * S * 1000 - (Date.now() - t0))); await tap(t); }
    await sleep(Math.max(0, C.len * S * 1000 - (Date.now() - t0)));
    await cdp.send('Page.stopScreencast'); await sleep(300); await p.close();
    const list = frames.map(([n, ts], i) => `file '${n}'\nduration ${(((frames[i + 1] || [0, ts + 0.1 * S])[1] - ts) / S).toFixed(4)}`).join('\n') + `\nfile '${frames[frames.length - 1][0]}'\n`;
    fs.writeFileSync(path.join(dir, 'list.txt'), list);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-t', String(C.len),
      '-vf', `fps=${C.fps || 15},scale=${C.scale || '960:600'}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(C.crf || 29), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(out, `clip-${name}.mp4`)]);
    console.log(name, frames.length, 'frames,', Math.round(fs.statSync(path.join(out, `clip-${name}.mp4`)).size / 1024), 'KB');
  }
  if (want.includes('room'))                   // the still shown before the clip plays, and to visitors who ask for less motion
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', path.join(out, 'clip-room.mp4'), '-frames:v', '1', '-quality', '86', path.join(out, 'clip-room.webp')]);
  await b.close(); srv.close();
})();
