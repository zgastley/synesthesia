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
 const names=await ev(`[...document.querySelectorAll('.strip .who')].map(e=>e.textContent).join()`);ok('a strip each',/^Beat,Red,.*All$/.test(names),names);
 await set('#beat','house');await sleep(900);await shot('a');
 const b0=await ev(`P('Beat',4000)`);await fade('Beat level',1.4);await sleep(600);const b1=await ev(`P('Beat',4000)`);
 ok('beat gets louder',b1-b0>3.5,b0+' '+b1);ok('Level follows',(await V('nope').catch(()=>''),await ev(`document.querySelector('#beat-row [data-path="beat.level"]').value`))==='1.4');ok('saved',(await E()).settings.beat.level===1.4);
 await ev(`(()=>{const e=document.querySelector('#beat-row [data-path="beat.level"]');e.value=.7;e.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(700);ok('and back',await ev(`document.querySelector('.strip input[aria-label="Beat level"]').value`)==='0.7');
 // the beat's way out isn't through the crowd, so notes piling up don't move it
 await fade('Beat level',.7);const c0=await ev(`P('Beat',3000)`);ok('beat holds under a crowd',await ev(`${D}.synth.crowd.gain.value`)<=1&&Math.abs(c0-b0)<3,c0+' '+b0);
 const port=await ev(`${D}.synth&&[...${D}.synth.ports.keys()].filter(p=>p!=='Beat').join()`);
 await fade('Blue level',0);await sleep(500);ok('a color at 0 is silent',await ev(`P('blue',5000)`)<-90,port);ok('others play',await ev(`P('red',5000)`)>-60);
 await fade('Red level',.5);await sleep(200);ok('moved count',/2 colors moved/.test(await T('#mixer .now')),await T('#mixer .now'));
 await pick('Pulse');await sleep(900);let e=await E();ok('ready scenes leave the mix',e.levels.Red===.5&&e.levels.Blue===0,JSON.stringify(e.levels));
 await ev(`[...document.querySelectorAll('#scenes button')].at(-1).click()`);await sleep(300);await ev('document.activeElement.blur()');await sleep(400);
 await fade('Red level',1.5);await sleep(200);ok('counts as a change',/mixer/i.test(await said()),await said());await pick('Scene 1');await sleep(900);ok('my scene brings its mix',(await E()).levels.Red===.5);
 await fade('Overall volume',.5);await pick('Drift');await sleep(900);ok('volume stays',await ev(`JSON.parse(localStorage['chromesthesia-sound']).volume`)===.5&&Math.abs(await ev(`${D}.synth.out.gain.value`)-.225)<.02);
 await ev(`document.querySelector('.strip input[aria-label="Red level"]').dispatchEvent(new Event('dblclick',{bubbles:true}))`);await sleep(200);ok('double-click resets',!('Red' in (await E()).levels));
 await cdp('Page.reload');await sleep(2000);ok('kept after a reload',await ev(`document.querySelector('.strip input[aria-label="Blue level"]').value`)==='0');
 // code
 await ev(`document.getElementById('code-open').click()`);await sleep(500);
 const code=()=>ev(`document.querySelector('#wires-code').value`);ok('in the code',/^blue = on, 0%$/m.test(await code()),(await code()).match(/^blue.*$/m)?.[0]);
 await ev(`(()=>{const t=document.querySelector('#wires-code');t.focus();t.value=t.value.replace(/^blue = on, 0%$/m,'blue = on, Glass, 130%');t.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(1500);e=await E();ok('from the code',e.levels.Blue===1.3&&!!e.colors.Blue,JSON.stringify([e.levels,e.colors]));
 ok('fits',await ev(`document.documentElement.scrollWidth<=innerWidth`));await ev('document.activeElement.blur()');await ev(`document.getElementById('mixer').scrollIntoView({block:'end'})`);await sleep(300);await shot('b');
 console.log(errs.length?'ERRORS '+errs.join('\n'):'no page errors');console.log('bad '+bad);

 }
}catch(e){console.log('CRASH',e.stack)}finally{ch.kill();process.exit(0)}
