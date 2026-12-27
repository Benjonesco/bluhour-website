// Draws the header pictures for the email composer (assets/email/*.jpg) from the site's own screenshots.
//   node tools/email_art.js        needs Playwright (or puppeteer-core's chromium) and the assets folder
// Run it again after tools/update.sh retakes the screenshots, so the emails show the current software.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const uri = (f) => 'data:image/' + (f.endsWith('.svg') ? 'svg+xml' : 'webp') + ';base64,' + fs.readFileSync(path.join(root, 'assets', f)).toString('base64');

const sky = `background:
  radial-gradient(60% 55% at 50% 108%,rgba(245,166,35,.55),transparent 70%),
  radial-gradient(70% 60% at 78% 30%,rgba(63,125,255,.38),transparent 70%),
  linear-gradient(180deg,#07111D 0%,#0A1B33 52%,#122B52 100%)`;
const base = `*{box-sizing:border-box}html,body{margin:0}body{width:1200px;height:640px;overflow:hidden;position:relative;${sky}}
.hz{position:absolute;left:0;right:0;bottom:86px;height:2px;background:linear-gradient(90deg,transparent,#F5A623 30%,#FFD58A 50%,#F5A623 70%,transparent);box-shadow:0 0 34px 6px rgba(245,166,35,.55)}
.shot{position:absolute;left:50%;top:64px;width:820px;transform:translateX(-50%) perspective(1800px) rotateX(7deg);transform-origin:50% 100%;border-radius:18px;border:1px solid rgba(255,255,255,.22);box-shadow:0 40px 90px rgba(0,0,0,.6),0 0 0 8px rgba(11,26,43,.85),0 0 120px rgba(63,125,255,.35)}
.shot img{display:block;width:100%;border-radius:17px}`;

const screen = (f) => `<style>${base}</style><div class="hz"></div><div class="shot"><img src="${uri(f)}"></div>`;
const beams = (cols) => `<style>${base}
.b{position:absolute;top:-80px;width:230px;height:900px;transform-origin:50% 0;filter:blur(14px);opacity:.8;mix-blend-mode:screen}
.mark{position:absolute;left:50%;top:50%;width:230px;transform:translate(-50%,-56%);filter:drop-shadow(0 0 40px rgba(63,125,255,.9))}
</style>${cols.map((c, i) => `<div class="b" style="left:${90 + i * 190}px;transform:rotate(${(i - (cols.length - 1) / 2) * -13}deg);background:linear-gradient(180deg,${c},transparent 78%);clip-path:polygon(44% 0,56% 0,100% 100%,0 100%)"></div>`).join('')}
<div class="hz"></div><img class="mark" src="${uri('bluhour-mark-white.svg')}">`;
const sun = `<style>${base}
body{background:radial-gradient(42% 70% at 50% 100%,#FFD58A 0%,#F5A623 22%,rgba(245,166,35,.35) 48%,transparent 74%),linear-gradient(180deg,#07111D 0%,#0D2345 55%,#1B3A6B 100%)}
.ray{position:absolute;left:50%;bottom:86px;width:3px;height:900px;transform-origin:50% 100%;background:linear-gradient(0deg,rgba(255,213,138,.5),transparent 70%)}
.mark{position:absolute;left:50%;top:150px;width:200px;transform:translateX(-50%);filter:drop-shadow(0 0 30px rgba(7,17,29,.6))}
</style>${Array.from({ length: 19 }, (_, i) => `<div class="ray" style="transform:rotate(${(i - 9) * 9}deg)"></div>`).join('')}<div class="hz"></div><img class="mark" src="${uri('bluhour-mark-white.svg')}">`;

const art = {
  'hero-home': screen('screen-home.webp'),
  'hero-3d': screen('screen-stage-inside.webp'),
  'hero-design': screen('screen-design.webp'),
  'hero-sound': screen('screen-sound.webp'),
  'hero-lab': screen('screen-lab.webp'),
  'hero-faders': screen('screen-faders.webp'),
  'hero-overrides': screen('screen-overrides.webp'),
  'hero-beams': beams(['#ff3ea5', '#3F7DFF', '#35e0ff', '#F5A623', '#9b5cff']),
  'hero-sunset': sun,
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 640 } });
  for (const [name, html] of Object.entries(art)) {
    await p.setContent('<!doctype html><meta charset="utf-8">' + html, { waitUntil: 'load' });
    await p.screenshot({ path: path.join(root, 'assets', 'email', name + '.jpg'), type: 'jpeg', quality: 84 });
    console.log(name);
  }
  await b.close();
})();
