// node tools/test_unit_page.mjs [shots dir]
// The label's QR page (u/index.html) in Chrome at phone size, against stand-ins for the BluHour name service and
// for a unit's panel. Needs Playwright (npm i playwright, or NODE_PATH pointing at one).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let ok = 0, n = 0;
const check = (name, c, extra = '') => { n++; if (c) ok++; console.log((c ? 'PASS ' : 'FAIL ') + name + (c ? '' : '  ' + String(extra).slice(0, 400))); };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));

// ---- the name service: serial -> {url, ip}; `down` drops every call, like a phone with no internet
const units = {}; const svc = { down: false, calls: 0 };
const service = http.createServer((req, res) => {
  svc.calls++;
  if (svc.down) return req.socket.destroy();
  const u = new URL(req.url, 'http://x'); const s = (u.searchParams.get('s') || '').toUpperCase(); const hit = units[s];
  res.writeHead(hit ? 200 : 404, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify(hit ? { ok: true, serial: s, ...hit } : { ok: false, error: 'no unit by that serial' }));
});
// ---- the website
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const site = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(fs.readFileSync(f));
});
// ---- a unit's panel: the browser's calls to its address are answered here while it is "up", refused while it is not
let panelOn = false;
const panelUp = async () => { panelOn = true; }, panelDown = async () => { panelOn = false; };

const SVC = await listen(service), SITE = await listen(site);
const U = `http://127.0.0.1:${SITE}/u/`;
const HOST = 'abc234.panel.bluhourdmx.com', PANEL = `https://${HOST}:7000`;
const browser = await chromium.launch();
const errs = [];
async function phone(opts = {}) {
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, ...(opts.ua ? { userAgent: opts.ua } : {}), permissions: ['clipboard-read', 'clipboard-write'] });
  await cx.addInitScript((t) => { window.__UNIT_TEST = t; }, { service: `http://127.0.0.1:${SVC}`, lookMs: 400, lateMs: 1500, giveUpMs: opts.giveUpMs || 600000, noWorker: !opts.worker, appLive: !!opts.appLive });
  await cx.route(PANEL + '/**', (r) => panelOn ? r.fulfill({ status: 200, contentType: 'text/html', body: r.request().url().endsWith('/version') ? '{"name":"BluHour"}' : '<title>BluHour panel</title>panel here' }) : r.abort('connectionrefused'));
  const pg = await cx.newPage(); pg.on('pageerror', (e) => errs.push(String(e)));
  return { cx, pg };
}
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const text = (pg) => pg.innerText('main');
const vis = (pg, sel) => pg.locator(sel).isVisible();
const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const stepNow = (pg) => pg.evaluate(() => { const li = document.querySelector('#steps li.now'); return li ? +li.dataset.step : 0; });

try {
  // ---- 1. a unit the name service has never heard of: no claim about the unit, one question
  let { cx, pg } = await phone();
  await pg.goto(U + '?BH-0555'); await pg.waitForSelector('#choose:not([hidden])');
  let t = await text(pg);
  check('unknown unit: asks which one it is, and does not claim it was never online', t.includes('Which one is it?') && t.includes('Unit BH-0555') && !/not been online/i.test(t), t);
  check('unknown unit: both ways are offered and "new here" leads', await vis(pg, '#pickSetup') && await vis(pg, '#pickAlready') && await pg.getAttribute('#pickSetup', 'class') === 'lead');
  check('the steps stay out of the way until asked for', !(await vis(pg, '#setup')) && !(await vis(pg, '#already')));
  check('fits a phone screen (the question)', await fits(pg)); await shot(pg, '1-which-one');

  // ---- 2. "already running" on a unit with no address: the ways in, and why the code did not jump straight in
  await pg.click('#pickAlready'); t = await text(pg);
  check('already running, unknown unit: the same Wi-Fi, the local name and why the code could not open it', await vis(pg, '#already') && t.includes('same Wi-Fi') && await pg.getAttribute('#waysAlready a', 'href') === 'https://bh-0555.local:7000/' && await vis(pg, '#whyNot') && /Secure mode/.test(t), t);
  check('fits a phone screen (already running)', await fits(pg)); await shot(pg, '2-already-running-unknown-unit');
  await pg.click('#toSetup'); check('from there, one tap to the walk-through', await stepNow(pg) === 1 && !(await vis(pg, '#already')));

  // ---- 3. the walk-through by Wi-Fi, one step at a time
  check('step 1 is the only one open', await vis(pg, '#byWifi') && !(await vis(pg, '#joined')) && !(await vis(pg, '#hot'))); await shot(pg, '3-step-1-plug-in');
  await pg.click('#byWifi'); t = await text(pg);
  check('step 2: join BluHour-Setup, and it will say no internet', await stepNow(pg) === 2 && t.includes('BluHour-Setup') && /no internet/.test(t) && !(await vis(pg, '#byWifi'))); await shot(pg, '4-step-2-join-its-wifi');
  await pg.click('#joined');
  check('step 3: the button opens the unit\'s own page, in a new tab, and tells it the serial', await stepNow(pg) === 3 && await pg.getAttribute('#hot', 'href') === 'http://192.168.50.1:7080/?unit=BH-0555' && await pg.getAttribute('#hot', 'target') === '_blank'); await shot(pg, '5-step-3-give-it-your-wifi');
  await pg.click('#gave'); t = await text(pg);
  check('step 4: back to your own Wi-Fi, the page opens the panel by itself, and what the panel asks first', await stepNow(pg) === 4 && /opens its lighting panel by itself/.test(t) && /Waiting for the unit to come online/.test(t) && /PIN is 1234/.test(t), t);
  check('step 4: no late advice straight away', !(await vis(pg, '#late')) && !(await vis(pg, '#waysWait'))); await shot(pg, '6-step-4-waiting');
  check('finished steps show as done and the numbers are not part of the text', await pg.locator('#steps li.done').count() === 3 && !/^\s*\d\s*$/m.test(await pg.innerText('#steps')), await pg.innerText('#steps'));
  await pg.waitForSelector('#late:not([hidden])');
  check('step 4 after a while: the wrong-password way back and the local name', /BluHour-Setup back/.test(await text(pg)) && await pg.getAttribute('#waysWait a', 'href') === 'https://bh-0555.local:7000/'); await shot(pg, '7-step-4-taking-long');
  await pg.reload(); await pg.waitForSelector('#setup:not([hidden])');
  check('a reload in the middle comes back to the same step', await stepNow(pg) === 4);
  await pg.click('#retry'); check('"go back to step 2" does', await stepNow(pg) === 2);
  await pg.click('#steps li[data-step="1"] .head'); check('a finished step opens again when tapped', await stepNow(pg) === 1);
  await pg.click('#byCable'); t = await text(pg);
  check('by cable: straight to the last step, the Wi-Fi steps are gone', await stepNow(pg) === 4 && !(await vis(pg, '#steps li[data-step="2"]')) && !(await vis(pg, '#steps li[data-step="3"]')) && /same router as the cable/.test(t), t); await shot(pg, '8-by-cable');

  // ---- 4. the unit comes online on another network: its address shows, with the way in that warns once
  units['BH-0555'] = { url: PANEL, ip: '192.168.4.20' };
  await pg.waitForFunction(() => /on your network at 192\.168\.4\.20/.test(document.querySelector('#waitText').textContent));
  check('step 4: says the unit is on the network and offers its address while the secure one is on its way', await pg.getAttribute('#waysWait a', 'href') === 'https://192.168.4.20:7000/'); await shot(pg, '9-step-4-unit-online');
  // ---- 5. the panel answers: the page goes there by itself and remembers
  await panelUp();
  await pg.waitForURL(PANEL + '/', { timeout: 15000 }); check('once the panel answers, the page goes to it by itself', (await pg.content()).includes('panel here'));
  await pg.goto(U + '?s=bh-0555'); await pg.waitForURL(PANEL + '/', { timeout: 15000 }); check('a unit in reach opens at once; lower case and ?s= work too', true);
  await panelDown();
  await pg.goto(U + '?BH-0555'); await pg.waitForSelector('#choose:not([hidden])'); t = await text(pg);
  check('a phone that has been in before, out of reach: says so and leads with the way in', /out of reach/.test(t) && await pg.getAttribute('#waysTop a', 'href') === PANEL && await pg.getAttribute('#pickAlready', 'class') === 'lead' && /It has moved/.test(t), t);
  check('...and the walk-through starts fresh, not at an old step', !(await vis(pg, '#setup')));
  check('fits a phone screen (out of reach)', await fits(pg)); await shot(pg, '10-been-here-before-out-of-reach');
  svc.down = true; await pg.goto(U + '?BH-0555'); await pg.waitForFunction(() => /no internet/.test(document.querySelector('#stateTitle').textContent)); 
  check('no internet on a phone that has been in before: still offers the address it remembers', await pg.getAttribute('#waysTop a', 'href') === PANEL && await pg.getAttribute('#waysTop a + a', 'href') === 'https://192.168.4.20:7000/'); await shot(pg, '11-no-internet-remembered');
  svc.down = false; await cx.close();

  // ---- 6. a unit the service knows, on a phone that has never opened it (a new owner at a new venue)
  ({ cx, pg } = await phone());
  units['BH-0002'] = { url: PANEL, ip: '10.0.0.5' };
  await pg.goto(U + '?BH-0002'); await pg.waitForSelector('#choose:not([hidden])'); t = await text(pg);
  check('known unit, new phone, out of reach: the same question, "new here" leads, no stale address pushed', await pg.getAttribute('#pickSetup', 'class') === 'lead' && !(await vis(pg, '#waysTop')) && /cannot see the unit yet/.test(t), t);
  await pg.click('#pickAlready');
  check('already running, known unit: the panel address and the address by number, no "has not told BluHour"', await pg.getAttribute('#waysAlready a.btn-gold', 'href') === PANEL && (await pg.locator('#waysAlready a').nth(1).getAttribute('href')) === 'https://10.0.0.5:7000/' && !(await vis(pg, '#whyNot'))); await shot(pg, '12-already-running-known-unit');
  // ---- 7. the page follows the phone on and off the internet during setup
  await pg.click('#toSetup'); await pg.click('#byWifi'); svc.down = true;
  await pg.waitForFunction(() => document.querySelector('#steps li.now').dataset.step === '3');
  check('on step 2, the internet going away moves on to step 3 (the phone joined the unit\'s Wi-Fi)', /expected while it is on the unit/.test(await text(pg))); await shot(pg, '13-step-3-on-the-units-wifi');
  await pg.evaluate(() => { document.querySelector('#hot').addEventListener('click', (e) => e.preventDefault()); }); await pg.click('#hot');
  svc.down = false; await pg.waitForFunction(() => document.querySelector('#steps li.now').dataset.step === '4');
  check('after the unit\'s page, the internet coming back moves on to step 4', true);
  check('step 4 with an address from before setup: does not present the old address as new', /Looking for the unit on this phone/.test(await pg.textContent('#waitText')) && !(await vis(pg, '#waysWait')));
  check('fits a phone screen (step 4)', await fits(pg));
  await cx.close();

  // ---- 8. no serial, junk, and giving up
  ({ cx, pg } = await phone({ giveUpMs: 1200 }));
  await pg.goto(U); await pg.waitForSelector('#find:not([hidden])'); t = await text(pg);
  check('no serial: every step is shown, with a box for the number on the label', /Scan the code on the unit/.test(t) && /Join its Wi-Fi/.test(t) && /Give it your Wi-Fi/.test(t) && /skip to step 4/.test(t) && !/How will it reach/.test(t) && !(await vis(pg, '#choose')) && !(await vis(pg, '#byWifi')), t); await shot(pg, '14-no-serial');
  await pg.fill('#findSerial', '7'); await pg.click('#find button'); await pg.waitForURL(/\?BH-0007$/); check('typing 7 goes to BH-0007', true);
  await pg.goto(U + '?%3Cscript%3Ealert(1)%3C/script%3E'); await pg.waitForSelector('#find:not([hidden])'); check('junk in the address is ignored', !(await text(pg)).includes('<script>'));
  await pg.goto(U + '?%E0%A4%A'); await pg.waitForSelector('#find:not([hidden])'); check('a broken address does not break the page', true);
  await pg.goto(U + '?BH-0556'); await pg.waitForSelector('#again:not([hidden])', { timeout: 15000 }); const calls = svc.calls; await pg.waitForTimeout(1200);
  check('after long enough it stops asking the service, and says so', svc.calls === calls && /Stopped looking/.test(await text(pg)));
  await pg.click('#again'); await pg.waitForFunction(() => !/Stopped/.test(document.querySelector('#stateTitle').textContent)); check('"Look again" starts it again', svc.calls > calls);
  await cx.close();

  // ---- 9. the copy kept on the phone: a reload with no network still shows the page
  ({ cx, pg } = await phone({ worker: true }));
  await pg.goto(U + '?BH-0557'); await pg.waitForSelector('#choose:not([hidden])');
  await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForFunction(() => !!navigator.serviceWorker.controller || true);
  await pg.click('#pickSetup'); await pg.click('#byWifi'); await pg.click('#joined');
  await pg.reload(); await pg.waitForSelector('#setup:not([hidden])');                    // one online load under the worker
  await cx.setOffline(true);
  let loaded = true; try { await pg.reload({ timeout: 15000 }); await pg.waitForSelector('#setup:not([hidden])', { timeout: 15000 }); } catch (e) { loaded = String(e); }
  check('with no network at all, a reload still shows the page at the same step', loaded === true && await stepNow(pg) === 3, loaded);
  check('...with its styles', await pg.evaluate(() => getComputedStyle(document.querySelector('.steps li.now')).borderRadius) === '16px'); await shot(pg, '15-reloaded-with-no-network');
  await cx.setOffline(false); await cx.close();

  // ---- 10. the label and the app: copy the serial, #setup, and the App Store button
  await panelDown(); const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const aasa = JSON.parse(fs.readFileSync(path.join(ROOT, '.well-known/apple-app-site-association'), 'utf8')).applinks.details[0];
  check('the app link file: setup is left to the browser first, then the label opens the app', aasa.components[0].exclude === true && aasa.components[0]['#'] === 'setup' && aasa.components[1]['?'] === 'BH-????' && fs.existsSync(path.join(ROOT, '.nojekyll')));
  ({ cx, pg } = await phone({ ua: IPHONE }));
  await pg.goto(U + '?BH-0600'); await pg.waitForSelector('#app:not([hidden])');
  check('as published, an iPhone is offered the app', await vis(pg, '#appGet'));
  await pg.click('#appSkip'); await pg.waitForSelector('#choose:not([hidden])');
  await pg.click('#copy'); await pg.waitForFunction(() => /^Copied/.test(document.querySelector('#copy').textContent));
  check('copy puts just the serial on the clipboard', await pg.evaluate(() => navigator.clipboard.readText()) === 'BH-0600');
  await pg.goto(U + '?BH-0601#setup');
  check('#setup goes straight to step 1, without the question', await stepNow(pg) === 1 && !(await vis(pg, '#choose')) && !(await vis(pg, '#app'))); await shot(pg, '16-straight-to-setup');
  await pg.click('#byWifi'); await pg.reload(); check('#setup keeps its place on a reload', await stepNow(pg) === 2);
  await pg.goto(U + '#setup'); await pg.fill('#findSerial', '602'); await pg.click('#find button'); await pg.waitForURL(/\?BH-0602#setup$/); check('typing a serial keeps #setup', true);
  await cx.close();
  units['BH-0603'] = { url: PANEL, ip: '10.0.0.6' };
  ({ cx, pg } = await phone({ ua: IPHONE, appLive: true }));
  await pg.goto(U + '?BH-0603'); await pg.waitForSelector('#app:not([hidden])');
  check('once the app is live, an iPhone is offered it first, with the browser as the other way', /id6852215483$/.test(await pg.getAttribute('#appGet', 'href')) && await vis(pg, '#appSkip') && !(await vis(pg, '#choose')) && await fits(pg)); await shot(pg, '17-app-offer');
  await panelUp(); await pg.waitForFunction(() => /Found it/.test(document.querySelector('#stateTitle').textContent));
  check('the panel does not open over the offer', pg.url().startsWith(U));
  await pg.click('#appSkip'); await pg.waitForURL(PANEL + '/', { timeout: 15000 }); check('"Continue in the browser" opens the panel', true);
  await pg.goto(U + '?BH-0603'); await pg.waitForURL(PANEL + '/', { timeout: 15000 }); check('and the next scan goes straight in, with no offer', true);
  await panelDown(); await pg.goto(U + '?BH-0604#setup'); check('with the app live, #setup still skips the offer', await stepNow(pg) === 1 && !(await vis(pg, '#app')));
  await cx.close();
  ({ cx, pg } = await phone({ appLive: true, ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' }));
  await pg.goto(U + '?BH-0605'); await pg.waitForSelector('#choose:not([hidden])'); check('an Android phone is never offered it', !(await vis(pg, '#app')));
  await cx.close();

  check('no script errors', !errs.length, errs.join(' | '));
} finally {
  await browser.close(); service.close(); site.close();
}
console.log(`\n${ok} of ${n} checks passed`); process.exit(ok === n ? 0 : 1);
