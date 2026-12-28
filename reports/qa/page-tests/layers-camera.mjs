// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// A camera layer over a drawn one. Needs cam.mjpeg in WORK.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,'--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<50&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await cdp('Page.navigate',{url});await sleep(2500);
 const E=ms=>sleep(ms),click=async(q,ms=900)=>{await ev(`document.querySelector(${JSON.stringify(q)}).click()`);await sleep(ms)};
 const rows=()=>ev(`[...document.querySelectorAll('.layer-name b')].map(b=>b.textContent+(b.parentElement.getAttribute('aria-expanded')==='true'?'*':''))`);
 // every note each layer starts, in beats of the shared clock's tempo
 await ev(`window.L=platform.layers;window.notes={};window.hook=()=>{for(const l of L.list()){const s=l===L.front()?platform.debug.synth:l.synth;if(!s||s.hooked)continue;s.hooked=1;const id=l.id,was=s.midi;s.midi=function(port,snd,st,n,v,o,t){if((st&0xf0)===0x90&&v)(notes[id]??=[]).push([performance.now(),port,n]);return was.apply(this,arguments)}}}`);
 const count=async ms=>{await ev('hook();notes={}');await sleep(ms);return ev('notes')};
 const level=(which,ms=1200)=>ev(`(async()=>{const m=${which};const a=new Float32Array(2048);let top=0;const t=performance.now();while(performance.now()-t<${ms}){m.getFloatTimeDomainData(a);for(const v of a)top=Math.max(top,Math.abs(v));await new Promise(r=>setTimeout(r,35))}return top})()`);
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Drum machine').click()`);await sleep(1500);await click('#layer-add',1200);
 await click('#start',4000);ok('the second layer is the camera',await ev(`!!document.getElementById('video').srcObject&&!platform.photo()`));
 let n=await count(5000);ok('both play',(n[1]||[]).length>4&&(n[2]||[]).length>0,JSON.stringify([n[1]?.length,n[2]?.length]));await shot('camera');
 await ev('L.select(1)');await sleep(1500);ok('the first is a drawing again, and the camera is off',await ev(`!document.getElementById('video').srcObject&&platform.photo()&&platform.board().shapes.length>3`));
 n=await count(3000);ok('it plays',(n[1]||[]).length>2);ok('the camera one rests',!(n[2]||[]).filter(x=>!/beat/i.test(x[1])).length);
 await ev('L.select(2)');await sleep(3500);ok('opened again, the camera is on',await ev(`!!document.getElementById('video').srcObject`));n=await count(4000);ok('and both play',(n[1]||[]).length>3&&(n[2]||[]).length>0,JSON.stringify([n[1]?.length,n[2]?.length]));
 await ev('L.add()');await sleep(1500);ok('a layer added from the camera is a canvas',await ev(`platform.photo()&&platform.board().shapes.length>3`));n=await count(4000);ok('that plays',(n[3]||[]).length>3,JSON.stringify([n[1]?.length,n[3]?.length]));
 // the first one leads the beat; without it the next does
 await ev('L.drop(1)');await sleep(900);await ev(`platform.api('PATCH','/api/settings',{beat:{style:'house'}}).then(r=>panel.use(r))`);n=await count(3000);const beat=Object.values(n).flat().filter(x=>/beat/i.test(x[1])).length;ok('the beat goes on without the first',beat>4,beat);
 await ev('platform.debug.restartSound()');await sleep(1500);n=await count(4000);ok('a restarted sound has every layer',(n[3]||[]).length>3&&await ev('L.list().every(l=>l===L.front()||l.synth)'));
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
