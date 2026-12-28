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
 const fade=(n,v)=>ev(`(()=>{const e=document.querySelector('.strip input[aria-label="${n}"]');e.value=${v};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 // rms of one port's own meter, after its fader
 await ev(`window.P=(port,ms)=>new Promise(r=>{let q=0,n=0;const a=new Float32Array(1024),t0=performance.now();const f=()=>{const m=${D}.synth.ports.get(port)?.meter;if(m){m.getFloatTimeDomainData(a);for(const v of a){q+=v*v;n++}}if(performance.now()-t0<ms)setTimeout(f,15);else r(20*Math.log10(Math.sqrt(q/n)+1e-9))};f()})`);

 const vis=q=>ev(`!!document.querySelector(${JSON.stringify(q)})?.checkVisibility()`);const tab=n=>clickEl('[data-tab='+n+']');
 // the Sound card
 ok('sounds first',await vis('#room-pick')&&!await vis('#strips'));ok('mixer tab in sight',await ev(`(()=>{const r=document.querySelector('[data-tab=mixer]').getBoundingClientRect();return innerWidth<700||r.bottom<800})()`));await shot('a');
 await ev(`document.querySelector('#sound-tabs').scrollIntoView({block:'center'})`);await tab('mixer');await sleep(300);ok('mixer shows',await vis('#strips')&&!await vis('#rooms'));await sleep(500);await shot('b');
 await cdp('Page.reload');await sleep(2000);ok('tab remembered',await vis('#strips'));
 await ev(`document.querySelector('#colors-card > summary').click()`);await sleep(300);ok('folds up',!await vis('#strips')&&!await vis('#sound-tabs')&&(await T('#colors-card > summary .now'))==='Dusk');await shot('c');
 await ev(`window.desk.show('sound')`);await sleep(300);ok('a link to a sound opens it',await vis('#room-pick'));
 await sleep(200);await clickEl('#play');await sleep(1500);
 // glitches
 await ev(`(()=>{const y=${D}.synth;window.Gl=[];const b=y.breakUp.bind(y);y.breakUp=c=>{Gl.push(c);b(c)}})()`);ok('loaded',await ev(`!!${D}.synth.glitcher`));
 await set('#beat','house');await sleep(2500);ok('none at 0%',await ev('Gl.length')===0);
 await input('[data-path="beat.glitch"]','1');await sleep(5000);const n=await ev('Gl.length');ok('many at 100%',n>=4,String(n));ok('several kinds',await ev('new Set(Gl.map(c=>c>>4)).size')>=2);
 await set('[data-path="beat.glitch_kind"]','stop');await sleep(600);await ev('Gl.length=0');await sleep(3500);ok('only the kind chosen',await ev('Gl.length>0&&Gl.every(c=>c>>4===3)'),await ev('Gl.join()'));
 ok('still sounding',await ev(`(async()=>{let p=0;const a=new Float32Array(2048);for(let i=0;i<30;i++){${D}.synth.meter.getFloatTimeDomainData(a);for(const v of a)p=Math.max(p,Math.abs(v));await new Promise(r=>setTimeout(r,40))}return p})()`)>.02);
 let e=await E();ok('saved',e.settings.beat.glitch===1&&e.settings.beat.glitch_kind==='stop');
 await pick('Pulse');await sleep(900);e=await E();ok('built-in scenes keep it',e.settings.beat.glitch===1);
 await input('[data-path="beat.glitch"]','0');await sleep(500);await ev(`platform.api('PATCH','/api/settings',{wires:'red.appears -> beat.glitch'}).then(r=>window.panel.use(r))`);await ev('Gl.length=0');await sleep(9000);ok('a wire breaks it',await ev('Gl.length')>=2,String(await ev('Gl.length')));
 ok('patch bay has it',await ev(`(()=>{const o=document.querySelector('.patch-all');if(/Open/.test(o?.textContent))o.click();return /Glitch/.test(document.querySelector('#wires').textContent)})()`));
 await ev(`document.getElementById('code-open').click()`);await sleep(500);ok('in the code',/^beat_glitch = 0%$/m.test(await ev(`document.querySelector('#wires-code').value`))&&/^beat_glitch_kind = tape stop$/m.test(await ev(`document.querySelector('#wires-code').value`)));
 await ev(`document.getElementById('beat-row').scrollIntoView({block:'center'})`);await sleep(300);await shot('d');ok('fits',await ev(`document.documentElement.scrollWidth<=innerWidth`));
 console.log(errs.length?'ERRORS '+errs.join('\n'):'no page errors');console.log('bad '+bad);

 }
}catch(e){console.log('CRASH',e.stack)}finally{ch.kill();process.exit(0)}
