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



 {
 const chg=x=>ev(`(async()=>{const s=platform.everything();${x};await platform.change(s)})()`);
 await sleep(500);await clickEl('#play');await sleep(300);
 await ev(`(()=>{const y=${D}.synth;
  window.C={swaps:0,ons:0,ms:0,frames:0};const o=y.outlines.bind(y);y.outlines=(...a)=>{const t=performance.now();const was=new Map([...y.voices.values()].map(v=>[v,v.dressed?.curve]));o(...a);C.ms+=performance.now()-t;C.frames++;for(const v of y.voices.values())if(was.get(v)&&v.dressed?.curve!==was.get(v))C.swaps++};
  const m=y.midi.bind(y);y.midi=(p,s,st,n,...r)=>{if((st&0xf0)===0x90&&r[0])C.ons++;return m(p,s,st,n,...r)};
  const h=y.ctx.createBiquadFilter();h.type='highpass';h.frequency.value=9000;const h2=y.ctx.createBiquadFilter();h2.type='highpass';h2.frequency.value=9000;window.H=y.ctx.createAnalyser();H.fftSize=32768;y.crowd.connect(h).connect(h2).connect(H)})()`);
 // clicks: moments (2 ms) whose highs jump far above the usual
 const run=async(name,secs)=>{const r=JSON.parse(await ev(`(async()=>{Object.assign(C,{swaps:0,ons:0,ms:0,frames:0});const b=new Float32Array(32768);let clicks=0,top=0;const t0=performance.now();for(let k=0;k<${Math.round(secs/0.68)};k++){await new Promise(r=>setTimeout(r,680));H.getFloatTimeDomainData(b);const e=[];for(let i=0;i+96<=b.length;i+=96){let p=0;for(let j=i;j<i+96;j++)p=Math.max(p,Math.abs(b[j]));e.push(p)}const mid=[...e].sort((a,b)=>a-b)[e.length>>1];for(const p of e){top=Math.max(top,p);if(p>Math.max(mid*8,0.0008))clicks++}}const s=(performance.now()-t0)/1000;return JSON.stringify([clicks/s,top,C.swaps/s,C.ons/s,C.ms/s,C.frames/s])})()`));console.log(name.padEnd(34)+` clicks/s ${r[0].toFixed(1)}  highest ${r[1].toFixed(4)}  swaps/s ${r[2].toFixed(0)}  notes/s ${r[3].toFixed(1)}  page time ${r[4].toFixed(0)} ms/s  frames/s ${r[5].toFixed(0)}`)};
 // held canvas shapes, steady, then with outlines that wobble as a camera's do
 await chg(`s.settings.wires='';s.scan='0';s.shape=1;const c=['Red','Orange','Yellow','Green','Cyan','Blue','Indigo','Violet'];s.shapes=Array.from({length:16},(_,i)=>({kind:'star',color:c[i%8],x:80+(i%8)*160,y:150+Math.floor(i/8)*300,w:62,h:62}))`);await sleep(2500);
 await run('16 stars, steady',5);
 await ev(`(()=>{const y=${D}.synth,o=y.outlines;y.outlines=(l)=>o(l.map(x=>x.shape?{...x,shape:{...x.shape,ripple:x.shape.ripple.map(r=>Math.max(0,r+(Math.random()-.5)*.14)),round:Math.max(0,Math.min(1,x.shape.round+(Math.random()-.5)*.15))}}:x));window.un=()=>{y.outlines=o}})()`);await sleep(800);
 await run('16 stars, outlines wobbling',5);await chg('s.shape=0');await sleep(500);await run('  same, Shape 0%',5);await ev('un()');await chg('s.shape=1');
 await clickEl('#start');await sleep(4000);await run('camera, Shape 100%',6);await chg('s.shape=0');await sleep(500);await run('camera, Shape 0%',6);
 ws.close();}
}catch(e){console.log('CRASH',e)}finally{ch.kill()}
