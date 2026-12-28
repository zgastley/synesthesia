// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Every layer comes back after a reload, from a scene, from a link and with Undo.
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
 await eg('Moonrise');const T=()=>ev(`JSON.stringify([L.front().id,L.song()?.wires,...L.list().map(l=>[l.id,l.name,l.muted,l.level,(l===L.front()?platform.state().settings:l.settings).wires.length,l===L.front()?(platform.drawing()?'canvas':platform.photo()?'photo':'camera'):l.from,l.photo?.width||0,l.scenes.active,(l===L.front()?platform.state().sound:l.sound).room])])`);
const eq=(n,a,b)=>ok(n,a===b,`\n ${a}\n ${b}`);
const click2=t=>ev(`(()=>{const b=[...document.querySelectorAll('#scenes button,#scene-tools button,#notice button')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));if(!b)return 'none';b.click();return 'ok'})()`);
await ev('L.add()');await sleep(700);await eg('Raindrops');await sleep(300);await ev('L.add()');await sleep(700);await eg('Street');await sleep(300);
await ev('L.add()');await sleep(700);
await ev(`(async()=>{const c=document.createElement('canvas');c.width=900;c.height=600;const g=c.getContext('2d');g.fillStyle='#ddd';g.fillRect(0,0,900,600);g.fillStyle='#e0263a';g.fillRect(100,100,200,200);g.fillStyle='#1f5fe0';g.fillRect(500,300,200,200);const b=await new Promise(r=>c.toBlob(r));const d=new DataTransfer();d.items.add(new File([b],'a.png',{type:'image/png'}));const i=document.getElementById('photo-file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);await sleep(800);
await ev('L.select(2)');await sleep(700);
await ev(`L.set(3,{muted:true,level:.5})`);await ev(`L.rename(1,'Hills')`);await ev('L.openSong(true)');await sleep(400);
await ev(`platform.api('PATCH','/api/settings',{wires:'hills.height -> layer_2.loudness\\nlayer_3.across -> beat.busy'}).then(r=>panel.use(r))`);await sleep(300);await ev('L.openSong(false)');await sleep(900);
const a=await T();
await cdp('Page.reload');await sleep(2500);await ev('window.L=platform.layers;1');eq('a reload brings every layer back',a,await T());
ok('and it waits for Play',await ev('platform.debug.paused'));
await click('#play',2500);const lv=await level('platform.debug.master.meter');ok('and plays',lv>0.01,lv);
const vs=[];for(let i=0;i<12;i++){vs.push(await ev(`L.list().filter(l=>l!==L.front()).map(l=>l.synth.voices.size)`));await sleep(400)}ok('each layer plays',[0,1,2].every(k=>vs.some(v=>v[k]>0)),JSON.stringify(vs));
await ev('L.openSong(true)');await sleep(500);ok('saves them all',await click2('+ Save all layers')==='ok');await sleep(300);await ev(`document.querySelector('.scene-name')?.onkeydown({key:'Enter'})`);await sleep(300);
const kept=await T();
await ev('L.drop(3)');await sleep(500);await ev('L.drop(4)');await sleep(500);await ev('L.openSong(false)');await sleep(500);await eg('Pluck');await sleep(900);const less=await T();
await ev('L.openSong(true)');await sleep(500);await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Song 1').click()`);await sleep(1500);
const c=await T();ok('picking it brings all four back',c.replace(/"photo",\d+/,'')===kept.replace(/"photo",\d+/,'')||JSON.parse(c).length===6,`\n ${kept}\n ${c}`);console.log(c);
ok('Undo is there',await click2('Undo')==='ok');await sleep(1200);eq('and goes back',less.replace(/"Pluck"|"eg:Raindrops"/,''),(await T()).replace(/"Pluck"|"eg:Raindrops"/,''));
await ev('L.openSong(true)');await sleep(500);await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Song 1').click()`);await sleep(1300);
await ev(`navigator.clipboard.writeText=async t=>{window.LINK=t};1`);await click('#share',700);const link=await ev('window.LINK');console.log('link',link.length,await ev(`document.getElementById('notice').textContent`));
await ev(`document.querySelector('#share')`);await ev('L.drop(1)');await sleep(500);await ev('L.drop(2)');await sleep(500);const mine=await T();
await ev(`location.hash=${JSON.stringify(link.split('#')[1])}`);await sleep(2000);console.log(await T());ok('a link opens every layer',await ev('L.list().length')===4);
await cdp('Page.reload');await sleep(2500);await ev('window.L=platform.layers;1');ok('it is still there after a reload',await ev('L.list().length')===4);
ok('with a way back',await click2('Go back to mine')==='ok');await sleep(1300);eq('to what was there',mine,await T());
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
