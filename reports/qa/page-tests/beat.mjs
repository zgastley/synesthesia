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
 await sleep(500);await ev(`document.getElementById('play').click()`);await sleep(1200);
 ok('beat starts off',(await E()).settings.beat.style==='off');
 await shot('off');
 ok('kit idle while off',await ev(`document.getElementById('beat-kit').disabled`));
 const mix=(await E()).settings.play.timing;
 await set('#beat','boombap');await sleep(500);
 let e=await E();ok('boombap with its swing',e.settings.beat.style==='boombap'&&e.settings.beat.swing===0.35,JSON.stringify(e.settings.beat));
 ok('snap offer follows timing',(await ev(`!document.getElementById('beat-snap').hidden`))===(mix==='free'),mix);
 if(mix==='free'){await ev(`document.getElementById('snap').click()`);await sleep(400);ok('snap snaps',(await E()).settings.play.timing==='grid'&&await ev(`document.getElementById('beat-snap').hidden`));}
 await hook();await sleep(6000);
 let h=(await hits()).filter(x=>x[1]==='Beat');console.log(h.length+' beat messages, e.g. '+JSON.stringify(h[0]));
 ok('beat reaches the synth',h.length>10);ok('no kit means the pack drum',(await ev(`Object.keys(platform.kits).includes(${JSON.stringify(h[0]?.[2])})`)),h[0]?.[2]);
 const dt=[...new Set(h.map(x=>Math.round(x[0])))];const gaps=dt.slice(1).map((v,i)=>v-dt[i]);console.log('gaps ms',gaps.join(' '));
 await shot('on');
 const kit=await ev(`Object.keys(platform.kits).at(-1)`);await set('#beat-kit',kit);await sleep(200);await hook();await sleep(2500);
 h=(await hits()).filter(x=>x[1]==='Beat');ok('kit changes the sound',h.length&&h.every(x=>x[2]===kit),JSON.stringify(h.slice(0,2)));
 await input('[data-path="compose.beats_per_bar"]','7');await sleep(500);ok('7 beats per bar',(await E()).settings.compose.beats_per_bar===7);
 await input('[data-path="compose.beats_per_bar"]','13');await sleep(500);ok('13 beats per bar',(await E()).settings.compose.beats_per_bar===13);
 await input('[data-path="compose.beats_per_bar"]','0');await sleep(500);ok('0 becomes 1',(await E()).settings.compose.beats_per_bar===1);
 await input('[data-path="compose.beats_per_bar"]','');await sleep(500);ok('empty keeps it',(await E()).settings.compose.beats_per_bar===1);await input('[data-path="compose.beats_per_bar"]','6');await sleep(400);await input('[data-path="compose.beats_per_bar"]','');await sleep(300);ok('cleared keeps 6',(await E()).settings.compose.beats_per_bar===6);console.log('empty -> '+(await E()).settings.compose.beats_per_bar+' shows '+await ev(`document.querySelector('[data-path="compose.beats_per_bar"]').value`));
 await input('[data-path="compose.beats_per_bar"]','4');await sleep(500);
 await set('#beat','own');await sleep(400);ok('own shows three lines',await ev(`document.getElementById('beat-own').offsetHeight>60`));await shot('own');
 await input('[data-path="beat.kick"]','x.x.');await sleep(400);ok('own kick kept',(await E()).settings.beat.kick==='x.x.');
 // pause and stop
 await ev(`document.getElementById('play').click()`);await sleep(1500);await hook();await sleep(2000);
 h=(await hits()).filter(x=>x[1]==='Beat');ok('paused is silent',h.length===0,h.length);
 await ev(`document.getElementById('play').click()`);await sleep(500);
 await ev(`if(${D}.deck.on)document.getElementById('line').click()`);await sleep(500);await hook();await sleep(2500);
 h=(await hits()).filter(x=>x[1]==='Beat');ok('beat without a line',h.length>5,h.length);
 // wires + code
 await ev(`document.getElementById('wires').open=true;document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await sleep(300);
 let c=await codeNow();ok('[beat] in code',/\[beat\]/.test(c)&&/beat_kick = x\.x\./.test(c)&&/beats_per_bar = 4/.test(c));
 const put=async v=>{await ev(`document.getElementById('wires-code').focus()`);await type(v);await sleep(900);await ev('document.activeElement.blur()');await sleep(300)};
 await put(c.replace(/^beat = .*$/m,'beat = trap').replace(/^beat_busy = .*$/m,'beat_busy = 90%').replace(/^beat_kit = .*$/m,'beat_kit = goes with the sound').replace(/^beats_per_bar = .*$/m,'beats_per_bar = 5').replace('[wires]','[wires]\nwave(4) -> beat.busy\nany.appears -> beat.fill'));
 e=await E();ok('code sets the beat',e.settings.beat.style==='trap'&&e.settings.beat.busy===0.9&&e.kit===''&&e.settings.compose.beats_per_bar===5,JSON.stringify([e.settings.beat,e.kit,await T('#wires-errors')]));
 ok('wires taken',/beat\.busy/.test(e.settings.wires)&&/beat\.fill/.test(e.settings.wires),e.settings.wires+await T('#wires-errors'));
 await ev(`document.querySelector('[data-view=builder]').click()`);await sleep(400);console.log(await T('#wires-list'));
 await set('#beat','off');await sleep(600);ok('says it is waiting',/Waiting: the beat is off/.test(await T('#wires-list')));await shot('wires');
 await set('#beat','house');await sleep(400);await pick(await ev(`[...document.querySelectorAll('#scenes [data-scene]')][2].textContent`));await sleep(900);
 e=await E();ok('a ready scene keeps the beat',e.settings.beat.style==='house',e.settings.beat.style);
 console.log(await said());
 ok('fits across',await ev(`document.documentElement.scrollWidth<=innerWidth`));
 console.log(errs.length?'ERRORS '+errs.join('\n'):'no page errors');console.log('bad '+bad);
 }
}catch(e){console.log('CRASH',e.stack)}finally{ch.kill();process.exit(0)}
