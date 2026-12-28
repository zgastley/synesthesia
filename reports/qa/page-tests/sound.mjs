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


 let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+n+(c?'':' '+x))};
 const all=()=>ev('JSON.stringify(platform.everything())');
 const put=async v=>{await ev(`document.getElementById('wires-code').focus()`);await type(v);await sleep(750)};const blur=async()=>{await ev('document.activeElement.blur()');await sleep(250)};
 const errsNow=()=>ev(`[...document.querySelectorAll('#wires-errors li')].map(l=>l.textContent).join(' | ')`);
 const sub1=(s,a,b)=>{if(!s.includes(a))throw new Error('not in text: '+a);return s.replace(a,b)};
 await sleep(500);await ev(`document.getElementById('wires').open=true;document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await sleep(300);
 const first=await codeNow();writeFileSync(S+'/sheet.txt',first);console.log(first.split('\n').length+' lines');await shot('code');


 {
 const st=x=>ev('(e=>('+x+'))(platform.everything())');const chg=x=>ev(`(async()=>{const s=platform.everything();${x};await platform.change(s)})()`);
 let nbad=0;const ok2=(n,c,x='')=>{if(!c)nbad++;console.log((c?'ok   ':'FAIL ')+n+' '+(c?'':String(x).slice(0,300)))};
 const mid=async s=>ev(`(()=>{const e=${s};e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
 const tapOn=async s=>{const [x,y]=await mid(s);await click(x,y);await sleep(350)};
 const scene=n=>tapOn(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent===${JSON.stringify(n)})`);
 const tool=n=>tapOn(`[...document.querySelectorAll('#scene-tools button,#notice button')].find(b=>b.textContent.startsWith(${JSON.stringify(n)})&&b.offsetParent)`);
 const has=n=>ev(`!![...document.querySelectorAll('#scene-tools button,#notice button')].find(b=>b.textContent.startsWith(${JSON.stringify(n)})&&b.offsetParent)`);
 const setv=async(id,v)=>{await ev(`(()=>{const e=document.getElementById('${id}');e.value='${v}';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()`);await sleep(300)};
 const hit=async(k,code,c)=>{const p={key:k,code,windowsVirtualKeyCode:c,...(k.length===1?{text:k}:{})};await cdp('Input.dispatchKeyEvent',{type:'keyDown',...p});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:c});await sleep(250)};
 const mouse=(type,x,y,b=1)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:b,clickCount:1});
 const at=async(x,y)=>ev(`(()=>{const r=overlay.getBoundingClientRect();return [r.x+${x}/1280*r.width,r.y+${y}/720*r.height]})()`.replace('overlay','document.getElementById("overlay")'));
 const reload=async(u=url)=>{await cdp('Page.navigate',{url:'about:blank'});await sleep(200);await cdp('Page.navigate',{url:u});await sleep(2200)};
 const paused=()=>ev('platform.debug.paused');
 const rms=()=>ev(`(()=>{const y=platform.debug.synth;if(!y)return -1;const a=new Float32Array(y.meter.fftSize);y.meter.getFloatTimeDomainData(a);return Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length)})()`);
 const peak=async ms=>{let p=0;for(let i=0;i<ms/60;i++){await sleep(60);p=Math.max(p,await rms())}return p};
 const why=p=>ev(`(()=>{const w=document.querySelector('[data-path="${p}"]').closest('label').querySelector('.why');return w&&!w.hidden?w.textContent:''})()`);

 await cdp('Browser.grantPermissions',{permissions:[]}).catch(()=>{});
 await tapOn(`document.getElementById('play')`);ok2('plays',await peak(1500)>.01);
 // the line goes away while paused, or while winding down
 await tapOn(`document.getElementById('play')`);await sleep(1500);await chg("s.scan='0'");await sleep(300);await tapOn(`document.getElementById('play')`);const p1=await peak(700);ok2('no line while paused: play sounds at once',p1>.01,p1);
 await chg("s.scan='16'");await sleep(1500);await tapOn(`document.getElementById('play')`).catch(()=>{});await chg("s.scan='0'");await sleep(1500);const p2=await peak(500);await sleep(2500);const p3=await peak(500);ok2('no line while winding down: only the reverb is left, fading',p3<p2/3&&await ev('platform.debug.synth.voices.size')===0,[p2,p3]);
 await tapOn(`document.getElementById('play')`);await sleep(600);
 // loudness wire over a sound restart
 await scene('Drift');await chg("s.scan='0';s.settings.wires='red.height -> all.loudness 0.2..0.3'");await sleep(900);const g=()=>ev(`Math.max(...[...platform.debug.synth.voices.keys()].map(k=>platform.debug.synth.portOf(k.split('/')[0]).loud.offset.value))`);const l1=await g();await ev('platform.debug.restartSound();1');await sleep(1500);const l2=await g();ok2('wired loudness survives a restart',Math.abs(l1-l2)<.05,[l1,l2]);
 await chg("s.settings.wires='red.height -> all.brightness 0..0';s.settings.harmony.root=84");await sleep(2600);console.log('     dark says:',await ev(`document.getElementById('quiet').textContent`));
 await chg("s.settings.wires='';s.settings.harmony.root=60");
 // settings
 await ev(`(async()=>{await platform.api('PATCH','/api/settings',{colors:platform.state().settings.colors.map(c=>({...c,enabled:false}))})})()`);await sleep(1900);ok2('all colors off says so',(await ev(`document.getElementById('quiet').textContent`)).includes('turned off'),await ev(`document.getElementById('quiet').textContent`));await ev(`platform.api('PATCH','/api/settings',{colors:platform.state().settings.colors.map(c=>({...c,enabled:true}))}).then(()=>1)`);
 await scene('Drift');await setv('style','pulse');ok2('short notes repeat',await st('e.settings.play.repeat_beats')===1);await setv('timing','1');await setv('repeat','0.25');ok2('faster repeat moves the grid',await st('e.settings.play.grid_div')===4);await setv('timing','1');ok2('coarser grid moves the repeat',await st('e.settings.play.repeat_beats')===1);
 await chg("s.settings.compose.enabled=false;s.settings.harmony.scale='Blues'");await setv('chords','i bVI bVII i');ok2('chords bring a scale',await st('e.settings.harmony.scale')==='Minor',await st('e.settings.harmony.scale'));await setv('chords','');ok2('and give yours back',await st('e.settings.harmony.scale')==='Blues');
 // beats per bar and the line
 await chg("s.scan='8';s.settings.tempo.bpm=120;s.settings.compose.beats_per_bar=3");await sleep(900);const h=()=>ev('platform.debug.deck.head');const a=await h(),t0=Date.now();await sleep(1000);const dt=(Date.now()-t0)/1000;const v=((await h())-a+1)%1/dt;ok2('2 bars of 3 take 3 s',Math.abs(1/v-3)<.25,1/v);ok2('three beat dots',await ev(`[...document.querySelectorAll('.beat .dot')].filter(d=>!d.hidden).length`)===3);
 ok2('tempo greys out when moved',await (async()=>{await chg("s.settings.tempo.dynamic=true");const d=await ev(`document.querySelector('#tempo-knob input').disabled`);await chg("s.settings.tempo.dynamic=false");return d&&!(await ev(`document.querySelector('#tempo-knob input').disabled`))})());
 // sliders move things while dragged
 const n=await ev(`(async()=>{const e=document.querySelector('[data-path="detection.min_area"]');let n=0,last;const o=platform.state;for(let i=0;i<40;i++){e.value=-3+i*.03;e.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,30));const v=platform.state().settings.detection.min_area;if(v!==last){n++;last=v}}return n})()`);ok2('a slider works while it’s dragged',n>8,n);
 await chg("s.settings.detection.max_area=0.02;s.settings.detection.min_area=0.05");await chg("s.settings.detection.min_area=0.005");ok2('largest is left alone',await st('e.settings.detection.max_area')===.02);
 // shapes in each other's corner; a full canvas
 await scene('Drift');await chg("s.scan='0';s.shapes=[{kind:'hill',color:'Blue',x:400,y:500,w:330,h:130},{kind:'circle',color:'Blue',x:130,y:420,w:46,h:46}]");await sleep(1200);ok2('both blues play',(await ev(`document.getElementById('seen').innerText`)).includes('×2'),await ev(`document.getElementById('seen').innerText`));
 await chg("s.shapes=[{kind:'square',color:'Red',x:640,y:360,w:640,h:360}]");await sleep(700);ok2('a full canvas plays',await ev('platform.debug.synth.voices.size')>0);
 console.log('     largest says:',await why('detection.max_area'));
 console.log(nbad+' failed');
 }
 console.log('errors:',errs.length?errs:'none'); ws.close();
}finally{ch.kill()}
