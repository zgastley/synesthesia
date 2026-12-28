// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Real sound while a camera starts, is slow, never comes, or the sound restarts. Needs cam.mjpeg in WORK.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,'--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await cdp('Page.navigate',{url});await sleep(2500);
 const E=ms=>sleep(ms),click=async(q,ms=900)=>{await ev(`document.querySelector(${JSON.stringify(q)}).click()`);await sleep(ms)};
 const rows=()=>ev(`[...document.querySelectorAll('.layer-name b')].map(b=>b.textContent+(b.parentElement.getAttribute('aria-expanded')==='true'?'*':''))`);
 // every note each layer starts, in beats of the shared clock's tempo
 await ev(`window.L=platform.layers;window.notes={};window.hook=()=>{for(const l of [...L.list(),...(L.song()?[L.song()]:[])]){const s=l===L.front()?platform.debug.synth:l.synth;if(!s||s.hooked)continue;s.hooked=1;const id=l.id,was=s.midi;s.midi=function(port,snd,st,n,v,o,t){if((st&0xf0)===0x90&&v)(notes[id]??=[]).push([performance.now(),port,n]);return was.apply(this,arguments)}}}`);
 const count=async ms=>{await ev('hook();notes={}');await sleep(ms);return ev('notes')};
 const level=(which,ms=1200)=>ev(`(async()=>{const m=${which};const a=new Float32Array(2048);let top=0;const t=performance.now();while(performance.now()-t<${ms}){m.getFloatTimeDomainData(a);for(const v of a)top=Math.max(top,Math.abs(v));await new Promise(r=>setTimeout(r,35))}return top})()`);

 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Drum machine').click()`);await sleep(1500);


 // how loud each layer (0 is the song's beat) and everything is
 const loud=(ms=2200)=>ev(`(async()=>{const m=platform.debug.master,c=m.in.context;const mk=x=>{const a=c.createAnalyser();x.connect(a);return a};const all=[['out',mk(m.out)],...[...L.list(),...(L.song()?[L.song()]:[])].map(l=>[l.id,mk(l.fader)])];const b=new Float32Array(2048),top={};const t=performance.now();while(performance.now()-t<${ms}){for(const [k,a] of all){a.getFloatTimeDomainData(b);top[k]=Math.max(top[k]||0,...b.map(Math.abs))}await new Promise(r=>setTimeout(r,40))}for(const k in top)top[k]=+top[k].toFixed(3);return top})()`);
 const slow=ms=>ev(`(()=>{const d=navigator.mediaDevices;window.gum??=d.getUserMedia.bind(d);d.getUserMedia=async o=>{${ms<0?"await new Promise(()=>{})":`await new Promise(r=>setTimeout(r,${ms}))`};return gum(o)}})()`);
 const said=()=>ev(`document.getElementById('problem').textContent`),on=()=>ev(`!!document.getElementById('video').srcObject&&!platform.photo()`);
 const good=(t,...ks)=>ks.every(k=>t[k]>.02);let l;
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Drum machine').click()`);await sleep(1500);
 if(process.env.DARK){}else if(process.env.PART!=='2'){
 l=await loud();ok('one layer plays',good(l,'out'),JSON.stringify(l));
 await slow(4500);await click('#start',300);l=await loud();ok('it plays on while the camera is on its way',good(l,'out')&&!await on(),JSON.stringify(l));ok('and says it’s waiting',/Waiting for the camera/.test(await said()),await said());
 await sleep(3500);ok('then the camera takes over',await on()&&await said()==='');l=await loud();ok('and plays',good(l,'out'),JSON.stringify(l));
 await click('#start',900);await click('#play',900);await slow(-1);await click('#start',2500);l=await loud();ok('a camera that never comes stops nothing',good(l,'out')&&/Waiting/.test(await said()),JSON.stringify(l));
 await click('#start',500);ok('pressed again it gives up',await said()===''&&await ev(`document.getElementById('start').getAttribute('aria-pressed')==='false'`));
 await slow(100);await click('#start',2500);await ev(`document.getElementById('video').srcObject.getVideoTracks()[0].onended()`);await sleep(1200);l=await loud();ok('a camera that stops leaves the drawing playing, and says so',good(l,'out')&&!await on()&&/stopped/.test(await said()),JSON.stringify(l)+await said());
 await ev(`navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('','NotAllowedError')}`);await click('#start',600);l=await loud();ok('blocked, it says so and plays on',good(l,'out')&&/blocked/.test(await said()),JSON.stringify(l));
 await ev(`platform.debug.synth.ctx.suspend()`);await sleep(1500);l=await loud();ok('paused audio wakes by itself',good(l,'out'),JSON.stringify(l));
 }else{
 await click('#layer-copy',1300);await slow(300);await click('#start',3500);await click('#layer-copy',1500);l=await loud();ok('three layers, the camera behind',good(l,'out',0,1,2,3),JSON.stringify(l));
 for(let i=0;i<3;i++){await ev('platform.debug.restartSound()');await sleep(1500);l=await loud();ok('restarted sound '+(i+1)+' has every layer',good(l,'out',0,1,2,3),JSON.stringify(l))}
 await ev(`document.querySelector('#which-camera').onchange({target:{value:''}})`);await sleep(3000);l=await loud();ok('another camera, everything plays',good(l,'out',0,1,2,3),JSON.stringify(l));
 await ev('L.openSong(true)');await sleep(600);const w=await ev('L.song().wires');for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:'3',code:'Digit3',windowsVirtualKeyCode:51});await sleep(1200);ok('a number key leaves Master alone',await ev('L.song().wires')===w);
 await ev(`platform.applyScene(Object.assign(structuredClone({settings:{wires:'red.height -> blue.brightness'},room:'Dusk'}),{}))`);await sleep(900);ok('a scene is for the layer, not Master',await ev('L.song().wires')===w);
 ok('a name needs a letter',(await ev(`L.rename(1,'8')`)).length>5);
 }
 if(process.env.DARK){await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Stained glass').click()`);await sleep(1200);await ev(`platform.api('PATCH','/api/settings',{beat:{...platform.state().settings.beat,style:'off'}}).then(r=>panel.use(r))`);await click('#start',9000);ok('nothing to play says so, even with hiss',/^Quiet: (?!the sound)/.test(await ev(`document.getElementById('quiet').textContent`)),await ev(`document.getElementById('quiet').textContent+platform.debug.synth.hiss.gain.value`));}
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
