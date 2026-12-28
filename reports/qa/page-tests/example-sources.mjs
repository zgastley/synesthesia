// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Picking an example opens the canvas or the camera it is for, and Undo goes back.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,'--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0,ctx,nodes=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='WebAudio.contextCreated'&&m.params.context.contextType==='realtime')ctx=m.params.context.contextId;else if(/^WebAudio.audioNode(Created|WillBeDestroyed)$/.test(m.method))nodes+=m.method.endsWith('Created')?1:-1;else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await cdp('WebAudio.enable');await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map(['Red','Orange','Yellow','Green','Cyan','Blue','Indigo','Violet','White','Beat'].map(name=>[name,{name,send:m=>sent.push([name,...m])}])),inputs:new Map()});`});await cdp('Page.navigate',{url});await sleep(2500);
 const E=ms=>sleep(ms),click=async(q,ms=900)=>{await ev(`document.querySelector(${JSON.stringify(q)}).click()`);await sleep(ms)};
 const rows=()=>ev(`[...document.querySelectorAll('.layer-name b')].map(b=>b.textContent+(b.parentElement.getAttribute('aria-expanded')==='true'?'*':''))`);
 // every note each layer starts, in beats of the shared clock's tempo
 await ev(`window.L=platform.layers;window.notes={};window.hook=()=>{for(const l of [...L.list(),...(L.song()?[L.song()]:[])]){const s=l===L.front()?platform.debug.synth:l.synth;if(!s||s.hooked)continue;s.hooked=1;const id=l.id,was=s.midi;s.midi=function(port,snd,st,n,v,o,t){if((st&0xf0)===0x90&&v)(notes[id]??=[]).push([performance.now(),port,n]);return was.apply(this,arguments)}}}`);
 const count=async ms=>{await ev('hook();notes={}');await sleep(ms);return ev('notes')};
 const level=(which,ms=1200)=>ev(`(async()=>{const m=${which};const a=new Float32Array(2048);let top=0;const t=performance.now();while(performance.now()-t<${ms}){m.getFloatTimeDomainData(a);for(const v of a)top=Math.max(top,Math.abs(v));await new Promise(r=>setTimeout(r,35))}return top})()`);
 const at=q=>ev(`(()=>{const e=${q};e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
 const mouse=(type,[x,y],n=1)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:n});
 const press=async(q,ms=500)=>{const p=Array.isArray(q)?q:await at(q);await mouse('mousePressed',p);await sleep(60);await mouse('mouseReleased',p);await sleep(ms);return p};
 const key=async(k,code=k,vk=0,text)=>{await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,...(text?{text}:{})});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk});await sleep(400)};
 const R=(id,k)=>`document.querySelector('[data-layer="${id}"] [data-key="${k}"]')`,names=()=>ev('L.list().map(l=>l.name)'),focus=()=>ev(`(()=>{const e=document.activeElement;return e.closest('.layer')?.dataset.layer+' '+e.dataset.key})()`);
 const eg=n=>ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent===${JSON.stringify(n)}).click()`).then(()=>sleep(1300)),wires=()=>ev('platform.state().settings.wires'),lines=t=>t.split('\n').filter(Boolean).sort().join('|');
 const cap=async(n=8)=>{const t=[];for(let i=0;i<n;i++){await sleep(300);const d=(await cdp('WebAudio.getRealtimeData',{contextId:ctx})).result.realtimeData;t.push(d.renderCapacity)}t.sort((a,b)=>a-b);return [t[n>>1],t[n-1]].map(x=>+x.toFixed(2))};
 const vo=()=>ev(`JSON.stringify([...L.list(),...(L.song()?[L.song()]:[])].map(l=>{const s=l===L.front()?platform.debug.synth:l.synth;return [l.id,s.voices.size]}))`);
 const say=async n=>console.log(n.padEnd(34),'load mid/max',(await cap()).join(' / '),' nodes',nodes,' voices',await vo());
 await eg('Moonrise');await ev(`window.addEventListener('unhandledrejection',e=>{window.BAD=String(e.reason.stack)});1`);
const src=()=>ev('platform.source().from');const pk=async n=>{await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent===${JSON.stringify(n)}).click()`);await sleep(1800)};
const undo=async()=>{await ev(`[...document.querySelectorAll('#scene-tools button')].find(b=>b.textContent==='Undo').click()`);await sleep(1800)};
const says=()=>ev(`document.getElementById('scene-about').textContent`);
await click('#start',2500);ok('camera on',await src()==='camera');
await pk('Street');ok('an example opens the canvas',await src()==='canvas',await src());ok('with its drawing',await ev(`JSON.stringify(Object.keys(platform.board().shapes).length)===JSON.stringify(platform.exampleDrawing('Street').length)`));console.log(await says());
ok('and it plays',await level('platform.debug.master.meter',3000)>.01);
await undo();ok('Undo goes back to the camera',await src()==='camera',await src());
await pk('Street');await click('#start',2500);ok('you can switch it to the camera after',await src()==='camera');console.log(await says());
await pk('Pulse');ok('a mode leaves the camera on',await src()==='camera');
await click('#draw',900);await pk('Theremin');ok('a camera example turns the camera on',await src()==='camera',await src());console.log(await says(),await ev('platform.state().settings.wires'));ok('and it plays there',await level('platform.debug.master.meter',3000)>.003);await shot('cam');
await undo();ok('Undo goes back to the canvas',await src()==='canvas',await src());
await pk('Dance floor');ok('the other one too',await src()==='camera');console.log(await ev(`document.getElementById('problem').textContent`),await ev('window.BAD'));await click('#draw',900);console.log(await says());await ev(`document.getElementById('reset-board').click()`);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
