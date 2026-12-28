// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Master's patch bay: each layer is one box with its colors inside, for a mouse or a finger.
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

 const N=id=>`document.querySelector('[data-node="${id}"]')`,seen=()=>ev(`[...document.querySelectorAll('.patch-side.in .node')].filter(n=>n.offsetWidth).map(n=>n.querySelector('.name').textContent)`),sw=()=>ev('L.song().wires');
 const put=w=>ev(`platform.api('PATCH','/api/settings',{wires:${JSON.stringify(w)}}).then(r=>panel.use(r))`).then(()=>sleep(500));
 await ev('L.openSong(true)');await sleep(700);await ev(`document.getElementById('wires').open=true`);await put('');await ev(`document.getElementById('wires-patch').scrollIntoView({block:'start'})`);await sleep(300);
 let v=await seen();ok('one box for each layer',v.filter(n=>/^Layer \d$/.test(n)).length===3&&!v.some(n=>/Red|Blue/.test(n)),v.join());await shot('closed');
 await ev(N('in layer_1')+`.querySelector('.name').click()`);await ev(N('out layer_2')+`.querySelector('.name').click()`);await sleep(300);v=await seen();ok('opened, its colors are inside',v.includes('Red')&&v.includes('Blue')&&v.filter(n=>n==='Red').length===1,v.join());await shot('open');
 const drag=async(a,b,mid)=>{await ev(a+`.scrollIntoView({block:'center'})`);await sleep(250);const p=await at(a),q=await at(b);if(W<700){const t=(type,p)=>cdp('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p[0],y:p[1]}]:[]});await t('touchStart',p);await t('touchEnd');await sleep(250);await ev(b+`.scrollIntoView({block:'center'})`);await sleep(300);const q2=await at(b);await t('touchStart',q2);await t('touchEnd');await sleep(700);return}
  await mouse('mousePressed',p);for(let i=1;i<=8;i++){await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:p[0]+(q[0]-p[0])*i/8,y:p[1]+(q[1]-p[1])*i/8,button:'left',buttons:1});await sleep(25)}await mouse('mouseReleased',q);await sleep(700)};
 if(W<700)await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
 await drag(N('in layer_1_red')+`.querySelector('.head .jack')`,N('out layer_2_blue')+`.querySelector('.head .jack')`);ok('a color in one layer wires to a color in another',/^layer_1_red\.height -> layer_2_blue\.brightness/m.test(await sw()),await sw());
 await drag(N('in layer_1')+`.querySelector('.head .jack')`,N('out layer_2')+`.querySelector('.head .jack')`);ok('and a whole layer to a whole layer',/^layer_1\.height -> layer_2\.brightness/m.test(await sw()),await sw());
 await ev(N('in layer_1')+`.querySelector('.name').click()`);await ev(N('out layer_2')+`.querySelector('.name').click()`);await sleep(300);v=await seen();ok('closed, only the wired color stays',v.includes('Red')&&!v.includes('Blue'),v.join());
 const gap=await ev(`(()=>{const o=document.querySelector('.patch-bay').getBoundingClientRect(),d=[...document.querySelectorAll('.jack.used')].filter(e=>e.offsetWidth).map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2-o.x,r.y+r.height/2-o.y]});return Math.max(...[...document.querySelectorAll('.cable .base')].flatMap(p=>[0,p.getTotalLength()].map(l=>{const q=p.getPointAtLength(l);return Math.min(...d.map(([x,y])=>Math.hypot(x-q.x,y-q.y)))})))})()`);ok('the wires end on their dots',gap<3,gap);await ev(`document.getElementById('wires-patch').scrollIntoView({block:'start'})`);await sleep(300);await shot('wired');
 if(W>=700){ // a layer's box moves whole
  const h=await at(N('out layer_2')+`.querySelector('.name')`);await mouse('mousePressed',h);for(let i=1;i<=6;i++){await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:h[0]-i*25,y:h[1]+i*4,button:'left',buttons:1});await sleep(25)}await mouse('mouseReleased',[h[0]-150,h[1]+24]);await sleep(500);
  const m=await ev(`(()=>{const a=${N('out layer_2')}.getBoundingClientRect(),b=${N('out layer_2_blue')}.getBoundingClientRect(),c=${N('out layer_3')}.getBoundingClientRect();return [Math.round(c.x-a.x),b.x>=a.x&&b.right<=a.right+1&&b.bottom<=a.bottom+1]})()`);ok('a layer’s box moves with its colors',m[0]>60&&m[1],m.join());await shot('moved');await ev(`document.querySelector('.patch-tidy').click()`);}
 await ev(`document.querySelector('.patch-all').click()`);await sleep(300);v=await seen();ok('Open all opens every layer',v.filter(n=>n==='Blue').length===3,v.join());
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
