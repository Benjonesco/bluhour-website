#!/usr/bin/env node
/* Draws assets/midi.webp: an Akai APC mini mk2, seen from above at an angle, with the pads lit the way
   BluHour's ready-made layout lights them (looks, plain colors, strobe colors, hits). Our own drawing, with no logos.
   Usage:  node tools/apc_picture.js   (needs puppeteer-core and Chrome, and ffmpeg for the webp) */
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const W = 960, H = 840;                                             // the top of the controller: 240 x 210 mm
const looks = ['#FF9A3C', '#FF8A2A', '#FF3F9A', '#A04BFF', '#2BE3C0', '#2F5BFF', '#FF2E2E', '#4FD8FF', '#8A3CFF', '#FFD23C', '#FF45C8', '#FFAE57', '#FFFFFF',
  '#1F3CFF', '#12E33A', '#FF1E1E', '#FF9A50', '#9600FF', '#00DCFF', '#FF5096', '#FFC800', '#00FF8C', '#FF6A00', '#5A1FFF', '#FFFFFF', '#FF00C8', '#3C8CFF', '#FFD23C', '#FF0046', '#2BE3C0', '#A04BFF', '#FF8A2A'];
const colors = ['#FF1E1E', '#FF6A00', '#FFC800', '#12E33A', '#00DCFF', '#1F3CFF', '#9600FF', '#FF00C8', '#FFFFFF', '#FF9A50', '#FF5096', '#7DFF1A', '#00FF8C', '#3C8CFF', '#5A1FFF', '#FF0046'];
const strobes = ['#FFFFFF', '#FF1E1E', '#FF6A00', '#FFC800', '#12E33A', '#00DCFF', '#1F3CFF', '#9600FF', '#FF00C8', '#FF5096', '#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF', '#12E33A', '#12E33A'];
const at = (c, r) => c < 4 ? looks[c * 8 + r] : c < 6 ? colors[(c - 4) * 8 + r] : strobes[(c - 6) * 8 + r];
let s = '', glow = '';
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
  const x = 46 + c * 98, y = 92 + r * 58, col = at(c, r);
  if (col) glow += `<rect x="${x - 6}" y="${y - 6}" width="102" height="62" rx="14" fill="${col}"/>`;
  s += `<rect x="${x}" y="${y}" width="90" height="50" rx="8" fill="${col || '#3A4048'}" opacity="${col ? 1 : .55}"/><rect x="${x}" y="${y}" width="90" height="50" rx="8" fill="url(#pad)"/>`;
}
const btn = (x, y, on) => `<rect x="${x - 15}" y="${y - 14}" width="30" height="28" rx="6" fill="${on ? on : '#AEB6C2'}"/><rect x="${x - 15}" y="${y - 14}" width="30" height="28" rx="6" fill="url(#pad)"/>`;
for (let c = 0; c < 8; c++) s += btn(91 + c * 98, 582, c === 2 ? '#FF4A3C' : 0);
for (let r = 0; r < 8; r++) s += btn(884, 117 + r * 58, r === 6 ? '#5CFF7A' : 0);
s += btn(884, 582);
const lv = [.18, .3, .8, .55, .42, .66, .5, .25, .62];
for (let f = 0; f < 9; f++) { const x = f < 8 ? 91 + f * 98 : 884, y = 652 + lv[f] * 108;
  s += `<rect x="${x - 36}" y="622" width="72" height="184" rx="8" fill="#0B0D11"/><rect x="${x - 4}" y="636" width="8" height="156" rx="4" fill="#000"/>` +
       `<rect x="${x - 29}" y="${y - 11}" width="58" height="40" rx="6" fill="#000" opacity=".55"/><rect x="${x - 29}" y="${y - 20}" width="58" height="40" rx="6" fill="url(#cap)"/><rect x="${x - 29}" y="${y - 2.5}" width="58" height="5" fill="#fff"/>`; }
const top = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>
<linearGradient id="pad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A3F48"/><stop offset=".45" stop-color="#14161A"/><stop offset=".55" stop-color="#2A2E35"/><stop offset="1" stop-color="#0A0B0D"/></linearGradient>
<linearGradient id="top" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24272D"/><stop offset="1" stop-color="#121418"/></linearGradient><filter id="g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="17"/></filter></defs>
<rect width="${W}" height="${H}" rx="10" fill="#C4161C"/><rect x="11" width="${W - 22}" height="${H}" rx="4" fill="url(#top)"/><g filter="url(#g)" opacity=".62">${glow}</g>${s}</svg>`;
const layers = Array.from({ length: 34 }, (_, i) => `<div class="l" style="transform:translateZ(${-(i + 1) * 2}px);background:linear-gradient(90deg,#8E0F14 11px,#0C0D10 11px ${W - 11}px,#8E0F14 ${W - 11}px)"></div>`).join('');
const html = `<style>*{margin:0;box-sizing:border-box}body{width:1272px;height:760px;overflow:hidden;background:radial-gradient(60% 80% at 22% 18%,rgba(63,125,255,.5),transparent),radial-gradient(55% 75% at 86% 88%,rgba(255,70,140,.34),transparent),linear-gradient(#0A1524,#101F36)}
.s{position:absolute;inset:0;perspective:2300px}.d{position:absolute;left:150px;top:-70px;width:${W}px;height:${H}px;transform-style:preserve-3d;transform:rotateX(47deg) rotateZ(-17deg) scale(.78)}.l,.d svg{position:absolute;left:0;top:0;width:${W}px;height:${H}px;border-radius:10px}
.sh{position:absolute;left:-10px;top:10px;width:${W + 20}px;height:${H + 20}px;transform:translateZ(-74px);background:#02060C;filter:blur(34px);opacity:.9}</style><div class="s"><div class="d"><div class="sh"></div>${layers}${top}</div></div>`;
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage(); await p.setViewport({ width: 1272, height: 760, deviceScaleFactor: 1.25 }); await p.setContent(html);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'apc-')), 'a.png'); await p.screenshot({ path: f }); await b.close();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-quality', '86', path.join(__dirname, '..', 'assets', 'midi.webp')]); console.log('wrote assets/midi.webp');
})();
