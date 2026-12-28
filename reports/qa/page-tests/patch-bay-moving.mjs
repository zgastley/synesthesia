// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
import { spawn } from 'node:child_process'; import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
const S=process.argv[2], url=process.argv[3], [W,H]=(process.argv[4]||'1280x800').split('x').map(Number), tag=process.argv[5]||'desk';
const port=9400+Math.floor(Math.random()*400), prof=mkdtempSync(S+'/prof-');
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${prof}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
try{
 let t; for(let i=0;i<200&&!t;i++){await sleep(200); try{t=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const wait=new Map(); const errs=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){wait.get(m.id)?.(m);} else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text); else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errs.push(m.params.entry.text)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;wait.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}); if(r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value};
 const click=async(x,y)=>{for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})};
 const clickEl=async s=>{const [x,y]=await ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);await click(x,y)};
 const shot=async n=>{const r=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from(r.result.data,'base64'))};
 const tap=async(vx,vy)=>{const r=await ev(`(()=>{const r=overlay.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`);const fx=await ev('mirrored')?1-vx:vx;await click(r[0]+fx*r[2],r[1]+vy*r[3])};
 await cdp('Runtime.enable');await cdp('Log.enable');await cdp('Page.enable');
 await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});



 const D='platform.debug';const txt=q=>ev(`document.querySelector(${JSON.stringify(q)})?.textContent`);
 const set=(q,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(q)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'))})()`);
 const rows=()=>ev(`JSON.stringify([...document.querySelectorAll('#wires-list li')].map(l=>[...l.querySelectorAll('select')].map(s=>s.selectedOptions[0]?.text).join(' ')+' '+[...l.querySelectorAll('input')].map(i=>i.value).join('..')))`);
 const type=v=>ev(`(()=>{const e=document.getElementById('wires-code');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input'))})()`);
 const codeNow=()=>ev(`document.getElementById('wires-code').value`);
 await cdp('Page.navigate',{url});await sleep(1500);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);


 const b64=readFileSync(S+'/photo.png').toString('base64');
 const open=(b,name)=>ev(`(async()=>{const u=Uint8Array.from(atob(${JSON.stringify(b)}),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([u],'${name}',{type:'image/png'}));const i=document.getElementById('photo-file');i.files=dt.files;i.dispatchEvent(new Event('change'))})()`);


 const T=q=>ev(`document.querySelector(${JSON.stringify(q)})?.innerText`), P=()=>ev(`(()=>{const y=${D}.synth;let q=0;if(y){const a=new Float32Array(2048);y.meter.getFloatTimeDomainData(a);for(const v of a)q+=v*v}return 'play "'+document.getElementById('play').textContent+'" paused '+${D}.paused+' head '+${D}.deck.head.toFixed(2)+' voices '+(y?.voices.size??'-')+' rms '+Math.sqrt(q/2048).toFixed(4)+' quiet "'+document.getElementById('quiet').textContent+'" seen '+[...document.querySelectorAll('#seen li')].map(l=>l.textContent+(l.classList.contains('sounding')?'*':'')).join(',')})()`);
 const key=async(k,code,v)=>{await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:v});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:v});await sleep(250)};
 const chip=async t=>{const ok=await ev(`(()=>{const b=[...document.querySelectorAll('.chip-btn')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));if(!b)return false;b.click();return true})()`);await sleep(500);return ok};

 const mouse=(type,x,y)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 const B=()=>ev(`(()=>{const b=${D}.board;return b.shapes.length+' shapes, picked '+(b.current?JSON.stringify(b.current):'none')})()`);
 const at=async(x,y)=>ev(`(()=>{const r=document.getElementById('overlay').getBoundingClientRect();return [r.x+${x}/1280*r.width,r.y+${y}/720*r.height]})()`);
 const drag=async(a,b,ms=500)=>{const p=await at(...a),q=await at(...b);await mouse('mousePressed',...p);const k=Math.round(ms/16);for(let i=1;i<=k;i++){await mouse('mouseMoved',p[0]+(q[0]-p[0])*i/k,p[1]+(q[1]-p[1])*i/k);await sleep(16)}await mouse('mouseReleased',...q)};

 const pick=n=>ev(`[...document.querySelectorAll('#scenes [data-scene]')].find(b=>b.textContent==='${n}').click()`);
 const K=()=>ev(`['chords','style','timing','repeat','scan'].map(i=>{const e=document.getElementById(i);return i+'='+e.selectedOptions[0]?.text+(e.disabled?' (off)':'')}).join(', ')`);
 const said=async()=>(await T('#scene-about'))+' || '+(await T('#scene-tools')).replace(/\n/g,' | ');

 const V=i=>ev(`(()=>{const e=document.getElementById('${i}');return e.value+(e.disabled?' off':'')+' '+(e.selectedOptions?.[0]?.text||'')})()`);
 const tops=()=>ev(`['knobs','colors-card','wires'].map(i=>Math.round(document.getElementById(i).getBoundingClientRect().top)).join()`);
 const bpm=v=>ev(`(()=>{const e=document.querySelector('[data-path="tempo.bpm"]');e.value=${v};for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()`);



 let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+n+(c?'':' '+x))};
 {
 const E=()=>ev('JSON.stringify(platform.everything())').then(JSON.parse);
 const hook=()=>ev(`(()=>{const y=${D}.synth;if(!window.H){window.H=[];const m=y.midi.bind(y);y.midi=(port,snd,...a)=>{window.H.push([performance.now(),port,snd,JSON.stringify(a).slice(0,120)]);return m(port,snd,...a)}}window.H.length=0})()`);
 const hits=()=>ev(`JSON.stringify(window.H)`).then(JSON.parse);
 const input=(q,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(q)});e.value=${JSON.stringify(v)};for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()`);

 await sleep(500);await clickEl('#play');await sleep(1200);


 const wires=()=>ev(`platform.everything().settings.wires`);
 const setW=async t=>{await ev(`(async()=>{const s=platform.everything();s.settings.wires=${JSON.stringify(t)};await platform.change(s)})()`);await sleep(500)};
 const dot=(side,key,head)=>ev(`(()=>{const d=[...document.querySelectorAll('.patch-side.${side} .jack[data-key="${key}"]')].filter(e=>e.offsetWidth);const e=${head?'d[0]':'d.at(-1)'};if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
 const go=async(p,q,hold=0,up=true)=>{await mouse('mousePressed',...p);for(let i=1;i<=12;i++){await mouse('mouseMoved',p[0]+(q[0]-p[0])*i/12,p[1]+(q[1]-p[1])*i/12);await sleep(12)}if(hold){await sleep(hold);await mouse('mouseMoved',q[0]+1,q[1])}if(up){await mouse('mouseReleased',...q);await sleep(500)}};
 await ev(`document.getElementById('wires').open=true;document.getElementById('wires').scrollIntoView()`);await sleep(400);

 const box=(id)=>ev(`(()=>{const r=document.querySelector('[data-node="${id}"] .head').getBoundingClientRect(),o=document.querySelector('.patch-bay').getBoundingClientRect();return [r.x+60,r.y+13,Math.round(r.x-o.x),Math.round(r.y-o.y)]})()`);
 const onCable=(line,f,seg=0)=>ev(`(()=>{const c=document.querySelectorAll('.cable[data-line="${line}"] .base')[${seg}],o=document.querySelector('.patch-bay').getBoundingClientRect(),p=c.getPointAtLength(c.getTotalLength()*${f});return [o.x+p.x,o.y+p.y]})()`);
 await setW('red.height -> blue.brightness\nany.size -> echo');
 // both ends of a wire
 await go(await onCable(1,.2),await dot('in','green.height',1));ok('left end moves',/^green\.height -> blue\.brightness/.test(await wires()),await wires());
 await go(await onCable(1,.15),await dot('in','orange.height',1));ok('grab a cable near its left',/^orange\.height -> blue\.brightness/.test(await wires()),await wires());
 await go(await onCable(1,.85),await dot('out','tempo'));ok('grab a cable near its right',/^orange\.height -> tempo/.test(await wires()),await wires());
 await ev(`[...document.querySelectorAll('#wires-list .btn')].find(b=>b.textContent==='Done')?.click()`);await sleep(200); await click(...await onCable(1,.5));await sleep(300);ok('a click still opens settings',await ev(`document.querySelector('#wires-list li')?.dataset.line==='1'`));
 await setW('red.height + blue.size -> echo\nany.size -> all.loudness');
 await go(await onCable(1,.2,1),await dot('in','green.height',1));ok('one end of a mix moves',/^red\.height \+ green\.height -> echo/.test(await wires()),await wires());
 let p=await onCable(1,.2,0);await go(p,[p[0]+70,p[1]-20]);ok('one end of a mix comes out',/^green\.height -> echo/.test(await wires()),await wires());
 p=await dot('in','any.size');await click(...p);await sleep(80);await click(...await dot('out','tempo'));await sleep(500);ok('click a used dot for one more wire',/any\.size -> all\.loudness/.test(await wires())&&/any\.size -> tempo/.test(await wires()),await wires());
 // arrows
 await ev(`document.querySelector('.patch-all').click()`);await sleep(200);ok('open all',await ev(`[...document.querySelectorAll('.node')].filter(n=>n.querySelector('button.name')).every(n=>n.classList.contains('open'))&&document.querySelector('.patch-all').textContent==='Close all'`));await shot('m1');
 await ev(`document.querySelector('.patch-all').click()`);await sleep(200);
 // moving boxes
 const boxes=()=>ev(`JSON.stringify(platform.everything().boxes)`).then(JSON.parse);
 const other=await box('out blue');p=await box('in green');await go(p,[p[0]+60,p[1]+150]);let q=await box('in green');
 ok('box moves',Math.abs(q[2]-p[2]-60)<4&&q[3]-p[3]>130,p+' '+q);const o2=await box('out blue');ok('others stay',Math.abs(other[2]-o2[2])<3&&Math.abs(other[3]-o2[3])<3,other+' '+o2);
 ok('moving is not a click',!await ev(`document.querySelector('[data-node="in green"]').classList.contains('open')`));
 const over=()=>ev(`(()=>{const r=[...document.querySelectorAll('.node')].map(n=>n.getBoundingClientRect());let n=0;r.forEach((a,i)=>r.slice(i+1).forEach(b=>{if(a.x<b.right-1&&b.x<a.right-1&&a.y<b.bottom-1&&b.y<a.bottom-1)n++}));return n})()`);
 ok('none overlap',await over()===0,await over());
 await click(...(await box('in red')).slice(0,2));await sleep(250);ok('opening one makes room',await over()===0&&await ev(`document.querySelector('[data-node="in red"]').classList.contains('open')`),await over());await shot('m2');await click(...(await box('in red')).slice(0,2));await sleep(200);
 const ends=await ev(`(()=>{let worst=0;const o=document.querySelector('.patch-bay').getBoundingClientRect();for(const p of document.querySelectorAll('.cable .base')){for(const e of [p.getPointAtLength(0),p.getPointAtLength(p.getTotalLength())]){worst=Math.max(worst,Math.min(...[...document.querySelectorAll('.jack,.joint')].map(d=>{const r=d.getBoundingClientRect();return Math.hypot(r.x+r.width/2-o.x-e.x,r.y+r.height/2-o.y-e.y)})))}}return worst})()`);ok('cables follow',ends<2,ends);
 await go(await dot('in','green.height',1),await dot('out','beat.busy',1));ok('connects after moving',/green\.height -> beat\.busy/.test(await wires()),await wires());
 // kept, in code, and tidied
 const code0=await ev(`(()=>{document.getElementById('code-card').hidden&&document.getElementById('code-open').click();return document.getElementById('wires-code').value})()`);ok('in the code',/\[patch\]/.test(code0)&&/boxes = in any \d+,\d+; /.test(code0),code0.match(/boxes.*/)?.[0]);
 await ev(`document.getElementById('wires-code').focus()`);await type(code0.replace(/in green \d+,\d+/,'in green 40,500'));await sleep(900);await ev('document.activeElement.blur()');await sleep(200);
 ok('code moves a box',(await boxes())['in green'].join()==='40,500',JSON.stringify(await boxes())+await T('#wires-errors'));
 await ev(`document.querySelector('[data-view=patch]').click()`);await sleep(300);await shot('m3');
 await cdp('Page.reload');await sleep(2000);ok('kept after a reload',(await boxes())['in green']?.join()==='40,500'&&await ev(`document.querySelector('.patch-bay').classList.contains('free')`));
 await ev(`document.querySelector('.patch-tidy').click()`);await sleep(200);ok('tidy up',Object.keys(await boxes()).length===0&&!await ev(`document.querySelector('.patch-bay').classList.contains('free')`));
 await ev(`document.querySelector('.patch-tidy').click()`);await sleep(200);ok('put them back',(await boxes())['in green']?.join()==='40,500');
 ok('fits',await ev(`document.documentElement.scrollWidth<=innerWidth`));
 console.log(errs.length?'ERRORS '+errs.join('\n'):'no page errors');console.log('bad '+bad);
 }
}catch(e){console.log('CRASH',e.stack)}finally{ch.kill();process.exit(0)}
