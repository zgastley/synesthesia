// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Steps through every sound with a full band and a beat, and listens for
// silence, clipping, notes that hang, and errors.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs';
const [,,S,url]=process.argv,port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description);else if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))errs.push(m.params.args.map(a=>a.value||a.description).join(' '))};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url});await sleep(2000);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);

 const listen=ms=>ev(`(async()=>{const y=platform.debug.synth,a=new Float32Array(2048);let top=0,sum=0,n=0;const t=performance.now();while(performance.now()-t<${ms}){y.meter.getFloatTimeDomainData(a);for(const v of a){top=Math.max(top,Math.abs(v));sum+=v*v;n++}await new Promise(r=>setTimeout(r,40))}return [top,10*Math.log10(sum/n+1e-12),y.voices.size]})()`);
 await ev(`document.getElementById('play').click()`);await sleep(500);
 const names=await ev('platform.rooms');
 for(const mode of ['classic','band']){
  await ev(`platform.api('PATCH','/api/settings',{arrangement:'${mode}',beat:{style:'${mode==='band'?'house':'off'}'}}).then(s=>window.panel.use(s))`);await sleep(300);const db=[];
  for(const room of names){await ev(`platform.pickRoom('${room}')`);await sleep(250);const [top,level]=await listen(1400);db.push(level);ok(`${mode} ${room}`,level>-50&&top<1,`${level.toFixed(1)} dB, peak ${top.toFixed(2)}`)}
  ok(mode+': none is far louder or quieter than the rest',Math.max(...db)-Math.min(...db)<14,(Math.max(...db)-Math.min(...db)).toFixed(1)+' dB apart');
 }
 const was=await ev('platform.state().sound.room');await ev(`document.querySelector('#room-row [data-step="1"]').click()`);await sleep(200);ok('the arrow goes round to the first',was===names.at(-1)&&await ev('platform.state().sound.room')===names[0]&&await ev(`document.getElementById('room-pick').innerText.trim()`)===names[0]);
 await ev(`document.getElementById('play').click()`);await sleep(3500);const [, end]=await listen(300);ok('silent after pausing',end<-60,end.toFixed(1)+' dB');
 ok('no errors',!errs.length,errs.slice(0,3).join(' | '));
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
