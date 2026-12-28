// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Some phones never show the video element. This hides it, as they do, and
// checks the camera can still be seen on a touch screen, the right way round.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [,,S,url,,tag='pc']=process.argv, port=17000+Math.floor(Math.random()*9000), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0; const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 for(const d of ['Runtime','Page'])await cdp(d+'.enable');
 for(const touch of [true,false]){
  await cdp('Emulation.setDeviceMetricsOverride',{width:touch?390:1300,height:844,deviceScaleFactor:touch?3:1,mobile:touch});await cdp('Emulation.setTouchEmulationEnabled',{enabled:touch});
  await cdp('Page.navigate',{url});await sleep(2000);const name=touch?'phone':'desktop';
  ok(name+': touch screen seen as '+touch,await ev(`matchMedia('(pointer: coarse)').matches`)===touch);
  await ev(`document.getElementById('start').click()`);await sleep(2500);
  if(!touch){ok('desktop: still shows the video itself',await ev(`document.getElementById('feed').hidden`));continue}
  await ev(`document.getElementById('video').style.visibility='hidden'`);
  const shot=async()=>{const r=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(`${S}/${tag}-phone.png`,Buffer.from(r.result.data,'base64'))};await shot();
  const sum=`(()=>{const f=document.getElementById('feed'),d=f.getContext('2d').getImageData(0,0,f.width,f.height).data;let s=0;for(let i=0;i<d.length;i+=404)s=(s*31+d[i])>>>0;return s})()`;
  ok('phone: the camera is on the canvas',!await ev(`document.getElementById('feed').hidden`),await ev(`document.getElementById('feed').width+'x'+document.getElementById('feed').height`));
  const a=await ev(sum);await sleep(400);ok('phone: and moves',a!==await ev(sum));
  ok('phone: mirrored like the video',await ev(`(()=>{const f=document.getElementById('feed'),v=document.getElementById('video'),W=64,H=36,p=(s,flip)=>{const c=new OffscreenCanvas(W,H),g=c.getContext('2d');if(flip)g.setTransform(-1,0,0,1,W,0);g.drawImage(s,0,0,W,H);return g.getImageData(0,0,W,H).data},x=p(f),far=y=>x.reduce((n,q,i)=>n+Math.abs(q-y[i]),0),m=document.getElementById('frame').classList.contains('mirrored');return far(p(v,m))<far(p(v,!m))})()`));
  await ev(`document.getElementById('play').click()`);await sleep(400);const b=await ev(sum);await sleep(400);ok('phone: pause holds the picture',b===await ev(sum)&&!await ev(`document.getElementById('feed').hidden`));
  await ev(`document.getElementById('draw').click()`);await sleep(800);ok('phone: gone on the canvas',await ev(`document.getElementById('feed').hidden`));
 }
 ok('no errors',!errs.length,errs.join());
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()} process.exit(bad?1:0);
