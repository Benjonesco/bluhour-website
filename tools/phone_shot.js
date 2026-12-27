#!/usr/bin/env node
/* Retake the phone remote picture on the Live demo page.
   Usage: node tools/phone_shot.js path/to/phone.html   (phone.html is in the app zip of each build, under assets/)
   It feeds the real remote page the demo show, the way the controller would. */
const puppeteer = require('puppeteer-core'), fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'), page = fs.readFileSync(process.argv[2], 'utf8').replace("k = localStorage.getItem('bluhour.phoneTab') || 'hits';", "k = 'hits';");
(async () => {
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await b.newPage(); p.on('pageerror', e=>console.log('ERR', e.message.slice(0,200)));
  await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const src=fs.readFileSync(path.join(root, 'demo', 'demo-show.js'), 'utf8'); const show=JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}')+1));
  const lk=show.looks.find(l=>l.id==='LK04');
  await p.evaluateOnNewDocument((show,lk)=>{
    window.WebSocket=function(){ const me=this; me.readyState=1; me.send=()=>{}; me.close=()=>{};
      setTimeout(()=>{ me.onopen&&me.onopen(); me.onmessage({data:JSON.stringify({t:'show',show})});
        const tick=()=>me.onmessage({data:JSON.stringify({t:'state',master:0.85,tempo:{bpm:126},live:Object.assign({look:'LK04',sound:true,soundColors:false,blackout:false},lk.state),
          info:{perform:{atmos:{co2:{n:2,mode:'fire',burst:2},smoke:{n:1,mode:'fire',burst:4},haze:{n:1,on:false}}}}})}); tick(); setInterval(tick,800); },50); };
  }, show, lk);
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(page); }).listen(0);
  await p.goto(`http://127.0.0.1:${srv.address().port}/`, {waitUntil:'domcontentloaded'}); await new Promise(r=>setTimeout(r,2500));
  await p.screenshot({path: path.join(root, 'assets', 'phone-remote.webp'),type:'webp',quality:90});
  await b.close(); srv.close();
})();
