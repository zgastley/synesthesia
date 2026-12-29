// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The layers' rows with a real mouse, keys and a finger: renaming, removing and Undo, focus, and what keys leave alone.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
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
 const at=q=>ev(`(()=>{const e=${q};e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
 const mouse=(type,[x,y],n=1)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:n});
 const press=async(q,ms=500)=>{const p=Array.isArray(q)?q:await at(q);await mouse('mousePressed',p);await sleep(60);await mouse('mouseReleased',p);await sleep(ms);return p};
 const key=async(k,code=k,vk=0,text)=>{await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,...(text?{text}:{})});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk});await sleep(400)};
 const R=(id,k)=>`document.querySelector('[data-layer="${id}"] [data-key="${k}"]')`,names=()=>ev('L.list().map(l=>l.name)'),focus=()=>ev(`(()=>{const e=document.activeElement;return e.closest('.layer')?.dataset.layer+' '+e.dataset.key})()`);
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Street').click()`);await sleep(1500);await click('#layer-copy',1500);await click('#layer-copy',1500);
 ok('the open layer is right under its row',await ev(`(()=>{const r=q=>document.querySelector(q).getBoundingClientRect();return Math.abs(r('#screen').top-r('#layers-above').bottom)<=20})()`),await ev(`document.querySelector('#screen').getBoundingClientRect().top+' / '+document.querySelector('#layers-above').getBoundingClientRect().bottom`));
 // About opens over the page and moves nothing
 const place=()=>ev(`JSON.stringify(['#layers-above','#screen'].map(q=>document.querySelector(q).getBoundingClientRect().top))`),still=await place(),about=()=>ev(`(()=>{const e=document.getElementById('about'),r=e.getBoundingClientRect();return e.matches(':popover-open')&&r.height>50&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()`);
 ok('About is closed at first',!await about());await press(`document.getElementById('about-open')`);ok('its button opens it, all in view',await about());ok('and moves nothing',await place()===still);await shot('about');await key('Escape','Escape',27);ok('Escape closes it',!await about());await ev('scrollTo(0,0)');
 // renaming
 await press(R(3,'edit'));await cdp('Input.insertText',{text:'x'});await ev(`document.querySelector('.layer-rename').value='Lead'`);await key('Enter','Enter',13);await sleep(300);ok('Enter renames and closes the box',(await names())[2]==='Lead'&&!await ev(`!!document.querySelector('.layer-rename')`),String(await names()));ok('focus is back on its row',(await focus())==='3 edit',await focus());
 await press(R(3,'edit'));await ev(`document.querySelector('.layer-rename').value='Nope'`);await key('Escape','Escape',27);ok('Escape leaves it and closes',(await names())[2]==='Lead'&&!await ev(`!!document.querySelector('.layer-rename')`));
 await press(R(3,'edit'));await press(R(1,'muted'));ok('a click that ends a rename still counts',await ev('L.list()[0].muted')&&!await ev(`!!document.querySelector('.layer-rename')`));
 await press(R(1,'muted'));ok('focus stays on what was pressed',(await focus())==='1 muted',await focus());
 // keys leave what isn't on the page alone
 await ev(`(()=>{const b=platform.board();b.picked=2;})()`);const was=await ev(`JSON.stringify([platform.board().shapes,platform.state().sound.room])`);
 await press(`document.querySelector('.layer.master .layer-name')`,900);for(const [k,c,v] of [['Delete','Delete',46],['ArrowLeft','ArrowLeft',37],['2','Digit2',50]])await key(k,c,v);ok('keys in Master leave the layer alone',await ev(`JSON.stringify([platform.board().shapes,platform.state().sound.room])`)===was);
 await press(`document.querySelector('.layer.master .layer-name')`,900);await key('Delete','Delete',46);ok('and with everything closed',await ev(`JSON.stringify([platform.board().shapes,platform.state().sound.room])`)===was);
 // removing, twice by accident, and back
 await press(`document.querySelector('[data-layer="2"] .layer-name')`,1500);await ev(`platform.api('PATCH','/api/settings',{wires:'red.height -> blue.bend'}).then(r=>panel.use(r))`);await ev(`(async()=>{await L.openSong(true);panel.use(await platform.api('PATCH','/api/settings',{wires:L.song().wires+'\\nlayer_2.height -> lead.brightness'}))})()`);await sleep(500);
 const before=await ev(`JSON.stringify([L.list().map(l=>l.name),L.song().wires,L.list()[1].drawing])`);
 const x=await press(R(2,'remove'),200);await press(x,1500);ok('× twice takes one layer',(await names()).length===2,String(await names()));ok('and says so, with Undo',await ev(`document.getElementById('layer-undo')?.textContent`)==='Layer 2 is removed.Undo');
 await press(`document.querySelector('#layer-undo button')`,2200);const after=await ev(`JSON.stringify([L.list().map(l=>l.name),L.song().wires,L.front()===L.list()[1]?platform.board().shapes:L.list()[1].drawing])`);ok('Undo puts it back as it was, Master’s wires too',after===before,after.slice(0,300)+' / '+before.slice(0,300));ok('with its own wires',await ev(`(L.front()===L.list()[1]?platform.state():L.list()[1]).settings.wires`)==='red.height -> blue.bend');
 const n=await count(3500);ok('and it plays',[1,2,3].every(k=>(n[k]||[]).length>2),JSON.stringify(Object.entries(n).map(([k,v])=>[k,v.length])));
 await ev('L.drop(3)');await sleep(1200);await ev('L.drop(2)');await sleep(1500);ok('from one layer too',await ev(`!!document.getElementById('layer-undo').offsetWidth`));await press(`document.querySelector('#layer-undo button')`,2500);ok('Undo brings Master back',(await names()).length===2&&await ev(`!!L.song()`),String(await names()));
 await ev(`document.getElementById('wires').open=true`); // a finger on a wire
 await ev(`platform.api('PATCH','/api/settings',{wires:'red.height -> blue.brightness'}).then(r=>panel.use(r))`);await sleep(700);await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});await sleep(700);await ev(`(()=>{const e=document.querySelector('.cable .base');e.scrollIntoView({block:'center'})})()`);await sleep(500);
 const c=await ev(`(()=>{const p=document.querySelector('.cable .base'),o=document.querySelector('.patch-bay').getBoundingClientRect(),q=p.getPointAtLength(p.getTotalLength()*.55);return [o.x+q.x,o.y+q.y]})()`);
 const touch=(type,p)=>cdp('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p[0],y:p[1]}]:[]});await touch('touchStart',c);for(let i=1;i<=12;i++){await touch('touchMove',[c[0]-i*2,c[1]+i*5]);await sleep(20)}await touch('touchEnd');await sleep(700);ok('a finger pulls a wire off',!/blue\.brightness/.test(await ev('platform.state().settings.wires')),await ev('platform.state().settings.wires'));
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));await shot('end');ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
