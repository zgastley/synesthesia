// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// A session with layers: removed ones leave nothing running, MIDI follows mute and solo, and scenes, reloads and shared links keep what's in Master.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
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
 await eg('Street');const street=lines(await wires());
 if(process.env.PART!=='2'){
 // removed layers
 const load=async()=>{const t=[];for(let i=0;i<4;i++){await sleep(400);t.push((await cdp('WebAudio.getRealtimeData',{contextId:ctx})).result.realtimeData.renderCapacity)}return t.sort()[1]};
 const look=async()=>{for(let i=0;i<2;i++){await cdp('HeapProfiler.collectGarbage');await sleep(500)}return [await load(),nodes]};
 const some=async n=>{for(let i=0;i<n;i++){await ev('L.add()');await sleep(500);await ev('L.drop(L.list().at(-1).id)');await sleep(300)}return look()};const one=await some(6);const ten=await some(12);ok('twelve more layers added and removed leave nothing running',ten[1]<one[1]+500&&ten[0]<one[0]+.3,JSON.stringify([one,ten]));console.log('     audio load and nodes after six:',one.map(x=>+x.toFixed(2)),'after eighteen:',ten.map(x=>+x.toFixed(2)));
 // stopped, nothing hisses
 await eg('Drum machine');await ev('L.add()');await ev('L.add()');await sleep(800);await ev(`document.getElementById('stop').click()`);await sleep(4500);const hiss=await level('platform.debug.master.meter',1500);ok('stopped, it’s silent',hiss<.002,hiss);
 }else{
 // kept: scenes, reload, links
 const kept=()=>ev(`JSON.parse(localStorage['chromesthesia-scenes'])['Scene 1'].settings.wires`),chipped=t=>ev(`(()=>{const b=[...document.querySelectorAll('#scene-card button,#notice button')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));b?.click();return !!b})()`).then(async r=>{await sleep(900);return r});
 await ev(`Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.link=t;return Promise.resolve()}},configurable:true})`);await chipped('+ Save this');await ev(`document.querySelector('.scene-name')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);await sleep(500);
 await click('#layer-copy',1300);await chipped('Scene 1');await click('#room-row .step[data-step="1"]',900);ok('Update keeps a scene’s wires for the whole song',await chipped('Update')&&lines(await kept())===street,await kept());
 await click('#share',900);const link=(await ev('window.link')).replace(/^[^#]*/,'');const read=await ev(`(()=>L.list().map(l=>l===L.front()?[platform.board().shapes.length,platform.state().sound.room]:[l.drawing.length,l.sound.room]))()`);
 await eg('Moonrise');const rooms=()=>ev(`JSON.stringify(L.list().map(l=>(l===L.front()?platform.state():l).sound.room))`),was=await rooms();await ev(`location.hash=${JSON.stringify(link)}`);await sleep(1500);ok('a link with wires for the whole song opens in a layer',/Someone shared/.test(await ev(`document.getElementById('notice').textContent`))&&await rooms()!==was,await ev(`document.getElementById('notice').textContent`));
 await ev('L.select(1)');await sleep(900);await chipped('Go back to mine');await sleep(1300);ok('Go back is for the layer it opened in',await rooms()===was&&await ev('L.front().id')===2,was+await rooms());
 // MIDI
 const on=ms=>ev(`(async()=>{sent.length=0;await new Promise(r=>setTimeout(r,${ms}));return sent.filter(x=>(x[1]&0xf0)===0x90&&x[3]).map(x=>x[0])})()`),stuck=()=>ev(`(()=>{const on=new Set();for(const [p,s,a,b] of all){const k=p+(s&15)+'/'+a;if((s&0xf0)===0x90&&b)on.add(k);else if((s&0xf0)===0x80||(s&0xf0)===0x90)on.delete(k)}return [...on]})()`);
 await ev(`window.all=[];const push=sent.push.bind(sent);sent.push=(...x)=>{all.push(...x);return push(...x)}`);const out=v=>ev(`(()=>{const e=document.getElementById('output');e.value='${v}';e.dispatchEvent(new Event('change'))})()`).then(()=>sleep(900));
 await out('midi');let n=await on(3000);ok('MIDI has both layers',n.filter(p=>p!=='Beat').length>4,String(n));await ev('L.set(1,{muted:true});L.set(2,{muted:true})');await sleep(200);n=await on(3000);ok('muted, only the beat is sent',!n.filter(p=>p!=='Beat').length,String(n));ok('and no color’s note is left on',!(await stuck()).filter(k=>!k.startsWith('Beat')).length,String(await stuck()));
 await ev('L.set(1,{muted:false});L.set(2,{muted:false})');n=await on(3000);ok('unmuted, they’re back',n.filter(p=>p!=='Beat').length>4,String(n));await out('builtin');ok('nothing is left on at the ports',!(await stuck()).length,String(await stuck()));
 // a reload keeps the open layer, whole
 await eg('Street');await ev('L.openSong(true)');await sleep(400);await ev(`platform.api('PATCH','/api/settings',{wires:'layer_1.height -> beat.busy 0.3..0.9\\nlayer_1.height -> layer_2.bend'})`);await sleep(400);await ev(`location.hash='';location.reload()`);await sleep(3000);const again=await wires();const all=await ev(`JSON.stringify([platform.layers.list().length,platform.layers.song()?.wires])`);ok('after a reload both layers and their wires are back',all===JSON.stringify([2,'layer_1.height -> beat.busy 0.3..0.9\nlayer_1.height -> layer_2.bend']),all+again);
 }
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
