// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Draws with a finger: moving, resizing, dropping, scrolling and sharing.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [,,S,url,size='390x844',tag='pcv']=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const f=w.get(m.id);if(f){f.done=true;f(m)}}else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);setTimeout(()=>{if(w.has(i)&&!w.get(i).done){r({result:{result:{}},late:console.log('LATE',method,JSON.stringify(params).slice(0,140))})}},12000);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 for(const d of ['Runtime','Page'])await cdp(d+'.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.shared=[];navigator.share=async d=>{shared.push(d)};navigator.canShare=()=>true;`});
 const send=(type,pts)=>cdp('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))});
 const drag=async([x,y],[dx,dy])=>{await send('touchStart',[[x,y]]);for(let i=1;i<=10;i++){await send('touchMove',[[x+dx*i/10,y+dy*i/10]]);await sleep(16)}await send('touchEnd',[]);await sleep(400)};
 const shapes=()=>ev('JSON.stringify(platform.drawing())').then(JSON.parse);
 const px=([x,y])=>ev(`(()=>{const r=document.getElementById('overlay').getBoundingClientRect();return [r.x+${x}/1280*r.width,r.y+${y}/1280*r.width]})()`);
 await cdp('Page.navigate',{url});await sleep(2000);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);

 const all=await shapes(),k=all.reduce((n,s,i)=>s.w<all[n].w?i:n,0),was=all[k],scale=await ev(`document.getElementById('overlay').clientWidth/1280`);
 for(const n of [1,2]){const b=(await shapes())[k];await drag(await px([b.x,b.y]),[20,14]);const a=(await shapes())[k];ok(`drag ${n} from the middle of a small shape moves it`,Math.abs(a.x-b.x-20/scale)<8&&a.w===b.w&&a.h===b.h,JSON.stringify([b,a]))}
 let b=(await shapes())[k];await drag(await px([b.x+b.w+8,b.y+b.h+8]),[15,15]);let a=(await shapes())[k];ok('its corner still resizes it',a.w>b.w&&a.x===b.x,`${b.w} to ${a.w}`);
 await ev(`document.getElementById('reset-board').click()`);await sleep(300);
 const empty=await px([640,20]);await send('touchStart',[empty]);await send('touchEnd',[]);await sleep(200);
 const y0=await ev('scrollY');await drag([empty[0],empty[1]+20],[0,-0]);const c0=JSON.stringify(await shapes());
 const gap=await px([700,420]);await drag(gap,[0,-140]);ok('a swipe on empty canvas scrolls',await ev('scrollY')>y0+60,`${y0} to ${await ev('scrollY')}`);ok('and moves no shape',JSON.stringify(await shapes())===c0);await ev('scrollTo(0,0)');await sleep(200);
 b=(await shapes())[k];const y1=await ev('scrollY');await drag(await px([b.x,b.y]),[0,30]);ok('dragging a shape down moves it and not the page',(await shapes())[k].y>b.y+30&&await ev('scrollY')===y1);
 b=(await shapes())[k];const [cx,cy]=await px([b.x,b.y]);await send('touchStart',[[cx,cy]]);await send('touchStart',[[cx,cy],[cx+60,cy+60]]);for(let i=1;i<=6;i++)await send('touchMove',[[cx,cy],[cx+60+8*i,cy+60+8*i]]);await send('touchEnd',[]);await sleep(300);a=(await shapes())[k];ok('a second finger does not throw it',Math.abs(a.x-b.x)<20&&Math.abs(a.y-b.y)<20,JSON.stringify([b,a]));
 const n=(await shapes()).length,from=await ev(`(()=>{const e=document.querySelector('#add-shapes .btn');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`),to=await px([400,500]);await drag(from,[to[0]-from[0],to[1]-from[1]]);a=(await shapes()).at(-1);ok('a dropped shape lands above the finger',(await shapes()).length===n+1&&Math.abs(a.y-(500-44/scale))<12,JSON.stringify(a));
 await ev(`document.getElementById('share').click()`);await sleep(500);ok('Share opens the phone’s own sheet',(await ev('JSON.stringify(shared)')).includes('#scene='));
 await ev(`scrollTo(0,900);document.getElementById('play').click();document.getElementById('film').click()`);await sleep(2500);await ev(`document.getElementById('film').click()`);await sleep(1200);
 const take=await ev(`(()=>{const r=document.getElementById('take').getBoundingClientRect();return [r.y,r.bottom,document.getElementById('take').innerText]})()`);ok('the finished video says so in sight',take[0]>=0&&take[1]<=H&&/Save or share/.test(take[2]),take.join(' '));
 {const r=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(`${S}/${tag}-take.png`,Buffer.from(r.result.data,'base64'))}
 await ev(`[...document.querySelectorAll('#take button')].find(b=>/Save/.test(b.textContent)).click()`);await sleep(200);ok('and saves through the sheet',await ev(`shared.at(-1).files?.[0]?.size>1000`));
 // Scrolling past things leaves them alone.
 await ev(`[...document.querySelectorAll('#take button')].find(b=>b.textContent==='Close')?.click()`);await sleep(200);
 const mid=e=>ev(`(()=>{const e=${e};e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width*.8,r.y+r.height/2]})()`),tempo=()=>ev('platform.state().settings.tempo.bpm');
 const T=`document.querySelector('[data-path="tempo.bpm"]')`;const t0=await tempo(),p=await mid(T);await sleep(200);const y2=await ev('scrollY');await drag(p,[0,-90]);ok('a swipe over Tempo scrolls and changes nothing',await tempo()===t0&&await ev('scrollY')!==y2,`${t0} to ${await tempo()}`);
 const q=await mid(T);await sleep(200);await drag(q,[-12,0]);ok('sliding it sideways still works',await tempo()!==t0,`${t0} to ${await tempo()}`);
 await ev(`if(platform.state().sound.scan!=='0')document.getElementById('line').click()`);await sleep(700);const on=()=>ev(`platform.state().settings.colors.filter(c=>c.enabled).length`),C=`document.querySelector('#seen [data-color]')`;
 const n0=await on(),c1=await mid(C);await sleep(200);await drag(c1,[0,-80]);ok('a swipe over the colors in view turns none off',await on()===n0,`${n0} to ${await on()}`);
 const c2=await mid(C);await sleep(200);await send('touchStart',[c2]);await sleep(60);await send('touchEnd',[]);await sleep(500);ok('a tap on one does',await on()===n0-1,`${n0} to ${await on()}`);
 ok('no errors',!errs.length,errs.join());
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
