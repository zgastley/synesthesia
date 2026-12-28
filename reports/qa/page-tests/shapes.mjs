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
 const {readFileSync:rf}=await import('fs');
 const load=(name,file)=>ev(`(()=>{window.${name}=new Function(${JSON.stringify(rf(file,'utf8')+'\nreturn {Synth,INSTRUMENTS};')})();return 1})()`);
 await load('NEW','browser/synth.js');await load('OLD',S+'/old-synth.js');
 await ev(`(()=>{
 const R={circle:[0,[0,0,0,0,0,0,0,0]],square:[.16,[0,0,0,.12,0,0,0,.03]],triangle:[.38,[0,0,.27,0,0,.08,0,0]],star:[.74,[0,0,0,0,.33,0,0,0]],ragged:[.8,[.2,.17,.14,.1,.1,.08,.06,.05]]};
 window.play=async(lib,sound,kind,shape,o={})=>{
  let seed=7;const real=Math.random;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  try{const rate=44100,secs=o.secs||1.6;const ctx=new OfflineAudioContext(2,rate*secs,rate);const y=new lib.Synth(ctx);
  y.shapely=shape;y.root=o.root??0;const [edge,ripple]=R[kind];
  y.outlines([{id:1,tall:1,shape:{line:[],round:1-edge,ripple}}]);
  let env;const st=y.strip.bind(y);y.strip=(...a)=>env=st(...a);
  const tap=ctx.createGain();
  y.midi('p',sound,0x90,o.note||60,100,1,0.05);
  y.mix?.disconnect?.();
  env.connect(tap).connect(ctx.destination); // the note, dry
  const b=await ctx.startRendering();return b.getChannelData(0)}finally{Math.random=real}};
 const rms=(d,a,b)=>{let q=0;const i=Math.floor(a*44100),j=Math.floor(b*44100);for(let k=i;k<j;k++)q+=d[k]*d[k];return Math.sqrt(q/(j-i))};
 const dB=x=>20*Math.log10(x+1e-9);
 const at=(d,f,a,b)=>{let re=0,im=0;const i=Math.floor(a*44100),n=Math.floor((b-a)*44100);for(let k=0;k<n;k++){const w=.5-.5*Math.cos(2*Math.PI*k/n),p=2*Math.PI*f*k/44100;re+=w*d[i+k]*Math.cos(p);im+=w*d[i+k]*Math.sin(p)}return 4*Math.hypot(re,im)/n};
 const centre=(d,a,b)=>{let s=0,q=0;for(let f=60;f<9000;f*=1.03){const e=at(d,f,a,b)**2*f;s+=e*f;q+=e}return s/q};
 window.M=(d,f)=>{let loud=0;for(let a=0.05;a<0.7;a+=0.02)loud=Math.max(loud,rms(d,a,a+0.1));let peak=0,step=0;for(let i=1;i<d.length;i++){peak=Math.max(peak,Math.abs(d[i]))}
  const e=[];for(let a=0.05;a<0.75;a+=0.005)e.push(rms(d,a,a+0.005+1/f));let on=1,low=e[3],top=Math.max(...e);for(let i=4;i<e.length;i++){low=Math.min(low,e[i]);if(e[i]>low*1.35&&e[i]>top*.2){on++;low=1e9;while(i<e.length-1&&e[i+1]>=e[i])i++;low=e[i]}}
  let fall=0;for(let a=0.05;a<1.5;a+=0.005)if(rms(d,a,a+0.01)>top*.1)fall=a-0.05;
  return {loud:dB(loud),peak,held:dB(rms(d,.35,.45)/loud),late:dB(rms(d,1.4,1.55)/loud),mid:centre(d,.05,.25),later:centre(d,.8,1.2),h:[1,2,3,4,5,7,2.41].map(n=>dB(at(d,f*n,.1,.5)/at(d,f,.1,.5))),on,fall}};
 window.same=async(sound,o)=>{const a=await play(OLD,sound,'star',0,o),b=await play(NEW,sound,'star',0,o),c=await play(NEW,sound,'circle',1,o);let m=0,p=0,k=0;for(let i=0;i<a.length;i++){m=Math.max(m,Math.abs(a[i]-b[i]));k=Math.max(k,Math.abs(a[i]-c[i]));p=Math.max(p,Math.abs(a[i]))}return [m/p,k/p]};
 })()`);
 const n=x=>x===null?'  - ':x.toFixed(0).padStart(4);
 for(const s of tag.split('-').slice(1)[0].split(',')){
  const drum=['brush','dusty','machine','skin','metal','live','break'].includes(s);
  for(const note of drum?[36,38,42]:[60]){
   const f=drum?100:['sub','round','growl','finger','upright','clay'].includes(s)?130.8:261.6;
   const [z,c]=JSON.parse(await ev(`same('${s}',{note:${note}}).then(JSON.stringify)`));
   console.log(`${s}${drum?' '+note:''}: shape 0 differs from before by ${(z*100).toFixed(1)}%, circle by ${(c*100).toFixed(1)}%`);
   for(const [k,x] of [['circle',1],['square',1],['triangle',1],['star',1],['ragged',1],['star',2]]){
    const m=JSON.parse(await ev(`play(NEW,'${s}','${k}',${x},{note:${note}}).then(d=>JSON.stringify(M(d,${f})))`));
    console.log(`  ${k.padEnd(8)} ${x}  loud ${m.loud.toFixed(1)} peak ${m.peak.toFixed(2)}  0.35s ${n(m.held)} 1.5s ${n(m.late)}  centre ${n(m.mid)} later ${n(m.later)}  strokes ${m.on}  falls ${m.fall.toFixed(2)}s  h1,2,3,4,5,7,2.41: ${m.h.map(n).join('')}`)}
  }}
 ws.close();}
}catch(e){console.log('CRASH',e)}finally{ch.kill()}
