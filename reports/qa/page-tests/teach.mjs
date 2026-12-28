// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Teaching a color from a photo: naming, wires, forgetting, code, links and reloads.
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
const tap=async(fx,fy)=>{const p=JSON.parse(await ev(`(()=>{const r=document.getElementById('overlay').getBoundingClientRect();return JSON.stringify([r.left+r.width*${fx},r.top+r.height*${fy}])})()`));for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:p[0],y:p[1],button:'left',clickCount:1});await sleep(900)};
const cols=()=>ev(`JSON.stringify(platform.state().settings.colors.filter(c=>c.taught).map(c=>[c.name,c.hsv_lower,c.hsv_upper,c.largest]))`);
const objs=()=>ev(`JSON.stringify([...document.querySelectorAll('#seen li')].map(l=>l.textContent))`);
const note=()=>ev(`document.getElementById('notice').textContent`);
ok('no Teach on the canvas',await ev(`document.getElementById('teach').hidden`));
await ev(`(async()=>{const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d');g.fillStyle='#8a8f96';g.fillRect(0,0,1280,720);g.fillStyle='#e6b296';g.beginPath();g.ellipse(500,360,190,240,0,0,7);g.fill();g.fillStyle='#be282d';g.fillRect(900,200,150,150);const b=await new Promise(r=>c.toBlob(r));const d=new DataTransfer();d.items.add(new File([b],'a.png',{type:'image/png'}));const i=document.getElementById('photo-file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);await sleep(900);
console.log('before',await objs());
await click('#teach',200);await shot('hint');await tap(.02,.02);console.log(await ev(`document.getElementById('teach-hint').textContent`));ok('gray is refused, and it still waits',await ev(`!document.getElementById('teach-hint').hidden`));
await tap(.39,.5);console.log(await cols(),await objs(),await note());ok('it learned it',JSON.parse(await cols()).length===1);await shot('taught');
await ev(`[...document.querySelectorAll('#notice button')].find(b=>b.textContent==='Name it').click()`);await sleep(200);await ev(`(()=>{const i=document.querySelector('input.name');i.value='Hand';i.onkeydown({key:'Enter',stopPropagation(){}})})()`);await sleep(500);ok('it can be named',(await cols()).includes('"Hand"'),await cols()+await note());
await ev(`platform.api('PATCH','/api/settings',{wires:'hand.height -> echo\\nred.height -> all.brightness'}).then(r=>panel.use(r))`);await sleep(300);
await ev(`(()=>{const b=document.querySelector('[data-color=Hand] .name');b.click();const i=document.querySelector('input.name');i.value='Left hand';i.onkeydown({key:'Enter',stopPropagation(){}})})()`);await sleep(500);console.log(await cols(),await ev('platform.state().settings.wires'),await note());ok('wires follow a new name',(await ev('platform.state().settings.wires')).startsWith('left_hand.height'));
const lv=await level('platform.debug.master.meter',3000);ok('it plays',lv>.005,lv);
await ev(`navigator.clipboard.writeText=async t=>{window.LINK=t};1`);await click('#share',500);const link=await ev('window.LINK');
await click('#code-open',500);const text=await ev(`window.sheet.view().text`);console.log(text.split('\n').filter(l=>/left_hand/.test(l)).join(' | '));
await ev(`document.querySelector('[data-color=Left_hand] .forget').click()`);await sleep(600);console.log(await note(),await cols(),await ev('platform.state().settings.wires'));ok('forgotten, with its wire',(await cols())==='[]'&&!(await ev('platform.state().settings.wires')).includes('hand'));
ok('and from the code',!(await ev(`window.sheet.view().text`)).includes('left_hand'));
await ev(`document.querySelector('#notice button').click()`);await sleep(600);ok('Undo brings it back',(await cols()).includes('Left_hand')&&(await ev('platform.state().settings.wires')).includes('left_hand'));
await ev(`document.querySelector('[data-color=Left_hand] .forget').click()`);await sleep(500);
await ev(`(()=>{const b=document.getElementById('wires-code');b.focus();b.value=${JSON.stringify(text)};b.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(2200);console.log(await cols(),await ev(`JSON.stringify(window.sheet.view().errors)`));ok('pasting the text teaches it again',(await cols()).includes('Left_hand'));
await ev(`document.querySelector('[data-color=Left_hand] .forget').click()`);await sleep(500);
await ev(`location.hash=${JSON.stringify(link.split('#')[1])}`);await sleep(1500);ok('a link brings it',(await cols()).includes('Left_hand'),await note());
await ev('platform.layers.add()');await sleep(900);await cdp('Page.reload');await sleep(2500);console.log(await cols(),await objs());ok('a reload keeps it',(await cols()).includes('Left_hand'));console.log(await ev('window.BAD'));
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
