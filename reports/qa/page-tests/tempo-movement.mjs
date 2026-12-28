// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The tempo following movement: where it's switched on, that dragging a shape
// speeds it up and stopping slows it, and that the slider shows it.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [,,S,url,size='1280x900',tag='tm']=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await cdp('Page.navigate',{url});await sleep(2000);
 const T=`document.querySelector('#tempo-knob [data-path="tempo.bpm"]')`,C=`document.querySelector('#tempo-knob [data-path="tempo.dynamic"]')`,slider=()=>ev(`Number(${T}.value)`),shown=()=>ev(`Number(${T}.closest('label').querySelector('output').textContent)`);
 const seen=s=>ev(`(document.querySelector('${s}')?.offsetHeight||0)>0`);
 await ev(`document.getElementById('play').click()`);await sleep(600);const own=await slider();
 ok('the switch is beside Tempo, its range tucked away',await ev(`${C}.offsetHeight>0`)&&!await seen('#tempo-range'));
 ok('More settings no longer has a Tempo box',await ev(`getComputedStyle(document.querySelector('[data-section="tempo"]')).display==='none'`));
 await ev(`${C}.click()`);await sleep(600);ok('its range opens',await seen('#tempo-range')&&await ev('platform.state().settings.tempo.dynamic'),await ev(`document.getElementById('tempo-range').innerText.replace(/\\s+/g,' ')`));
 ok('it is called Follow movement',await ev(`${C}.closest('label').innerText.trim()`)==='Follow movement',await ev(`${C}.closest('label').innerText.trim()`));
 const diff=await ev(`document.getElementById('scene-tools').parentElement.innerText`);ok('what you changed lists it once',/tempo follows movement/.test(diff)&&!/fine-tuning/.test(diff));
 const min=await ev('platform.state().settings.tempo.min_bpm');
 await sleep(3500);const rest=await slider();ok('still is the slowest',Math.abs(rest-min)<2,`${rest}, slowest ${min}`);
 const c=await ev(`(()=>{const o=document.getElementById('overlay');o.scrollIntoView({block:'center'});const r=o.getBoundingClientRect();return [r.x,r.y,r.width/1280]})()`);await sleep(200);
 // Shake the largest shape: big things count for most.
 const g=await ev(`(()=>{const s=[...platform.debug.board.shapes].sort((a,b)=>b.w*b.h-a.w*a.h)[0];return [s.x,s.y]})()`),at=(x,y)=>({x:c[0]+x*c[2],y:c[1]+y*c[2]}),mouse=(type,p)=>cdp('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:1,clickCount:1});
 await mouse('mousePressed',at(...g));const t0=Date.now();let top=0;while(Date.now()-t0<5000){const k=Math.sin((Date.now()-t0)/160);await mouse('mouseMoved',at(640+k*450,g[1]));top=Math.max(top,await slider());await sleep(16)}await mouse('mouseReleased',at(640,g[1]));
 ok('moving speeds it up, and the slider shows it',top>rest+10,`${rest} to ${top}`);ok('the number beside it agrees',Math.abs(await shown()-await slider())<=1);
 await cdp('Page.captureScreenshot',{format:'png'}).then(r=>writeFileSync(`${S}/${tag}-shake.png`,Buffer.from(r.result.data,'base64')));
 await ev(`document.getElementById('knobs').scrollIntoView({block:'center'})`);await sleep(200);await cdp('Page.captureScreenshot',{format:'png'}).then(r=>writeFileSync(`${S}/${tag}-knobs.png`,Buffer.from(r.result.data,'base64')));
 await sleep(7000);ok('and it settles again',await slider()<rest+4,String(await slider()));
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));
 await ev(`platform.api('PATCH','/api/settings',{wires:'wave(8) -> tempo 120..120'}).then(s=>window.panel.use(s))`);await sleep(1200);ok('a wire goes first, and the page says so',Math.abs(await slider()-120)<2&&/wire/.test(await ev(`document.getElementById('tempo-why').textContent`)));
 await ev(`platform.api('PATCH','/api/settings',{wires:''}).then(s=>window.panel.use(s))`);await sleep(500);await ev(`${C}.click()`);await sleep(1500);
 ok('off gives your own tempo back',await slider()===own&&!await seen('#tempo-range')&&await ev(`!${T}.disabled`),`${own}, ${await slider()}`);
 await ev(`(async()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,640,360);x.fillStyle='#e02030';x.fillRect(200,100,120,120);const b=await new Promise(r=>c.toBlob(r)),d=new DataTransfer();d.items.add(new File([b],'a.png',{type:'image/png'}));const f=document.querySelector('input[type=file][accept*="image"]');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(1500);await ev(`${C}.click()`);await sleep(600);
 ok('on a photo it says nothing moves',/photo/.test(await ev(`document.getElementById('tempo-why').textContent`)),await ev(`document.getElementById('tempo-why').textContent`));
 ok('no errors',!errs.length,errs.slice(0,3).join(' | '));
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
