#!/usr/bin/env node
/* Retake the panel screenshots used on the home page from the current demo build.
   Usage:  npm i puppeteer-core && node tools/shots.js [outDir]      (default outDir: assets)
   Needs Chrome; set CHROME=/path/to/chrome if it is not at /usr/bin/google-chrome.          */
const puppeteer = require('puppeteer-core'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, 'assets'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
(async () => {
  const srv = http.createServer((q, s) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  }).listen(0);
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1.25 });   // 1600 x 1000 images
  p.on('pageerror', e => console.log('page error:', e.message));
  await p.evaluateOnNewDocument(() => { try { localStorage.setItem('blu.homeMode', 'live'); } catch (e) {} window.__DEMO_NO_START = true; });   // the script picks its own looks
  await p.goto(`http://127.0.0.1:${srv.address().port}/demo/index.html`, { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  await p.addStyleTag({ content: '.stagehint,.autowarn{visibility:hidden}.exitdemo{display:none!important}' });   // drag hint and capture frame rate
  const tap = async t => {
    const ok = await p.evaluate(t => { const e = [...document.querySelectorAll('button,.tile,[role=button],div,span')]
      .filter(b => b.offsetParent !== null).find(b => b.textContent.trim() === t); if (e) e.click(); return !!e; }, t);
    if (!ok) console.log('could not find "' + t + '" (the panel layout may have changed)'); await sleep(900);
  };
  const sec = async s => { await p.evaluate(s => document.querySelector(`button[data-sec="${s}"]`).click(), s); await sleep(1500); };
  const look = async n => { await sec('looks'); await tap('Full'); await tap(n); await tap('Simple'); };
  /* close-ups are taken at twice the pixel density, so they stay sharp when a page shows them large */
  const sharp = async (file, clip) => { await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2.5 }); await sleep(900); await p.screenshot({ path: path.join(out, file), type: 'webp', quality: 86, clip }); await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1.25 }); await sleep(600); };
  const crop = n => sharp(`room-${n}.webp`, { x: 190, y: 268, width: 1018, height: 380 });   // the 3D picture alone, for the feature cards
  const shot = n => p.screenshot({ path: path.join(out, `screen-${n}.webp`), type: 'webp', quality: 86 });
  await tap('Peak Hour'); await tap('Figure 8'); await tap('Simple'); await sleep(4000); await shot('home');
  await sharp('theory-color.webp', { x: 429, y: 138, width: 418, height: 178 }); await sharp('theory-sound.webp', { x: 853, y: 230, width: 413, height: 268 });   // the two panel close-ups on the What it does page
  await sec('stage'); await tap('Main room'); await tap('Show crowd'); await sleep(9000); await shot('stage-inside'); await crop('inside');
  await look('Afterglow'); await sec('stage'); await tap('Sky lounge'); await sleep(7000); await shot('stage-tent'); await crop('tent');
  await look('Peak Hour');
    const press = async t => { await p.evaluate(t => { const e = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => b.textContent.trim().startsWith(t)); if (e) e.click(); }, t); await sleep(1000); };
  /* Overrides is shown in use: one group held at white and the strobes locked off, then everything is released again */
  const ov = (g, what) => p.evaluate((g, what) => { const c = [...document.querySelectorAll('#main .ovcard')].find(e => e.textContent.trim().startsWith(g)); const bt = c && [...c.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(what)); if (bt) bt.click(); return !!bt; }, g, what);
  /* v1.75: the Groups page, with a few faders pulled down; they are handed back to the show afterwards */
  await sec('groups');
  for (const [g, v] of [['Wash lights', .8], ['Spots', .65], ['Dance floor', .9], ['Strobes', .3], ['Wall washes', .55], ['Bars', .7], ['Lounge', .4]]) {
    const at = await p.evaluate(g => { const n = [...document.querySelectorAll('.gfn')].find(e => e.querySelector('b').textContent.trim() === g); if (!n) return null; const a = n.parentElement.getBoundingClientRect(), b = n.getBoundingClientRect(); return { x: a.left + a.width / 2, top: a.top, h: b.top - a.top }; }, g);
    if (!at) throw new Error('Groups: no fader for ' + g);
    await p.mouse.click(at.x, at.top + at.h * (1 - v)); await sleep(500); }
  await sleep(800); await shot('groups'); await p.evaluate(() => document.querySelector('[data-grp=all]').click()); await sleep(700);
  if (await p.evaluate(() => !document.querySelector('[data-grp=all]').disabled)) throw new Error('Groups: a fader is still held');
  for (const s of ['design', 'sound', 'overrides', 'oneone', 'lab']) { await sec(s); await sleep(1500);
    if (s === 'overrides') { for (const [g, w] of [['Auras', 'White'], ['Strobes', 'Off'], ['Strobes', 'Lock']]) { if (!(await ov(g, w))) throw new Error('Overrides: no ' + w + ' on ' + g); await sleep(700); } }
    await shot(s);
    if (s === 'overrides') { await ov('Strobes', 'Unlock'); await sleep(500); await ov('Strobes', 'Show'); await sleep(400); await ov('Auras', 'Show'); await sleep(700);
      if (await p.evaluate(() => !!document.querySelector('#main .ovcard.on'))) throw new Error('Overrides: a group is still held'); } }
  /* the Lab's other two tabs, for the schedule walk-through on the What it does page */
  const part = n => sharp(`${n}.webp`, { x: 168, y: 84, width: 1112, height: 624 });
  /* v1.54: an idea opens in the Lab's editor with the preview; the picture is taken there, then the editor is closed again */
  const pick = async q => { const ok = await p.evaluate(q => { const e = [...document.querySelectorAll(q)].find(b => b.offsetParent !== null); if (e) e.click(); return !!e; }, q); if (!ok) console.log('could not find ' + q + ' (the panel layout may have changed)'); await sleep(900); };
  await p.evaluate(() => { const e = [...document.querySelectorAll('.recipes .tile')].find(b => b.textContent.trim().startsWith('Ocean wave')); if (e) e.click(); }); await sleep(1200); await pick('[data-lab=addlayer]'); /* v1.60: with a second layer */ await sleep(3000); await part('lab-effects');
  await pick('[data-lab=back]'); await pick('.dlgchoice:nth-child(2)');
  /* v1.83: the Movement page of an effect that moves the heads */
  await p.evaluate(() => { const e = [...document.querySelectorAll('.recipes .tile')].find(b => b.textContent.trim().startsWith('Opening fan')); if (e) e.click(); }); await sleep(1200); await pick('[data-lab=move]'); await sleep(2500); await part('lab-move');
  await pick('[data-lab=back]'); await pick('.dlgchoice:nth-child(2)');
  if (await p.evaluate(() => [...document.querySelectorAll('.dlgchoice')].some(e => e.offsetParent !== null))) throw new Error('Lab: a question is still open over the panel');
  await tap('Sequences'); await sleep(800); await part('lab-sequences'); await tap('Schedule'); await sleep(1200);
  /* scrolled at the size the picture is taken at, because the panel goes back to the top when its size changes */
  const from = async (n, t) => { await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2.5 }); await sleep(900);
    const ok = await p.evaluate(t => { const h = [...document.querySelectorAll('#main *')].find(e => e.offsetParent && !e.children.length && e.textContent.trim().toLowerCase() === t); if (!h) return false;
      let m = h.parentElement; while (m && !(m.scrollHeight > m.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(m).overflowY))) m = m.parentElement;
      if (m) m.scrollTop += h.getBoundingClientRect().top - 116; return !!m; }, t); if (!ok) console.log('could not scroll to ' + t); await sleep(600);
    await p.screenshot({ path: path.join(out, n + '.webp'), type: 'webp', quality: 86, clip: { x: 168, y: 84, width: 1112, height: 624 } }); await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1.25 }); await sleep(900); };
  await from('lab-schedule', 'schedules');
  await tap('+ Countdown'); await sleep(900);
  await p.evaluate(() => { const e = [...document.querySelectorAll('.cdedit button')].find(b => b.textContent.trim() === 'Peak Hour'); if (e) e.click(); }); await sleep(600);
  await from('lab-countdown', 'countdowns'); await tap('Schedule');
  /* v1.67: a cue list running, with the Go bar over Home; it is stopped again afterwards */
  await tap('Sequences'); await sleep(600); await press('Headline set'); await press('Start at cue 1'); await sleep(1200); await press('GO'); await sleep(2500); await sec('looks'); await sleep(2500);
  const gobar = () => p.evaluate(() => { const go = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.trim() === 'GO'); return go ? go.parentElement.textContent.replace(/\s+/g, ' ').trim() : ''; });
  if (!/Cue 2 of 5/i.test(await gobar())) throw new Error('Cue list: the Go bar is not showing cue 2 of 5');
  await part('lab-cues');
  await pick('[data-cue=stop]');   /* the bar asks before it stops */
  await p.evaluate(() => { const d = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && b.textContent.trim() === 'Stop').pop(); if (d) d.click(); }); await sleep(900);
  if (await gobar()) throw new Error('Cue list: still running after stop');
  /* the patch tutorial on the Getting started page: the four steps of Setup > Patch > Add a light (setup PIN 1234 in the demo show) */
    const step = async n => { await p.evaluate(() => document.querySelectorAll('#setup *').forEach(e => { if (e.scrollTop) e.scrollTop = 0; })); await sleep(300);
    /* v1.68: Setup is a size smaller, so the frame is placed from the wizard's own heading */
    const at = await p.evaluate(() => { const e = document.querySelector('#setup .stepno'); const r = e && e.getBoundingClientRect(); return r ? { x: r.left, y: r.top } : null; });
    if (!at) throw new Error('Patch tutorial: the Add a light heading was not found');
    await sharp(`patch-${n}.webp`, { x: Math.max(0, Math.min(270, Math.round(at.x) - 18)), y: Math.max(0, Math.round(at.y) - 16), width: 1010, height: 590 }); };
  await p.evaluate(() => (document.querySelector('#gearBtn') || document.querySelector('button.gear')).click()); await sleep(800);
  for (const d of ['1', '2', '3', '4']) await tap(d);
  await press('+ Add a light'); await p.type('#setup input[placeholder^="Search brand"]', 'sharpy'); await sleep(900);
  await p.evaluate(() => document.querySelectorAll('#setup button.fx')[1].click()); await sleep(1500); await step(1);
  await press('Next:'); await step(2); await press('Next:'); await step(3); await press('Next:'); await step(4);
  await b.close(); srv.close(); console.log('wrote the images to', out);
})();
