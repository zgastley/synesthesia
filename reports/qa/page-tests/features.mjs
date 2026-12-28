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



 let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+n+(c?'  ('+x+')':' '+x))};
 const chg=x=>ev(`(async()=>{const s=platform.everything();${x};await platform.change(s)})()`);
 const lev=(ms=600)=>ev(`(async()=>{const y=${D}.synth;let m=0,a=new Float32Array(2048);const t=performance.now();while(performance.now()-t<${ms}){y.meter.getFloatTimeDomainData(a);let q=0;for(const v of a)q+=v*v;m=Math.max(m,Math.sqrt(q/2048));await new Promise(r=>setTimeout(r,30))}return m})()`);
 const head=()=>ev(D+'.deck.head');
 await sleep(500);
 await clickEl('#play');await sleep(1800);await shot('canvas');
 const h0=await head();await sleep(300);ok('line moves',await head()!==h0);
 // freeze on the big blue hill
 await chg("s.scan='16';s.shapes=[{kind:'hill',color:'Blue',x:400,y:500,w:330,h:130},{kind:'star',color:'Red',x:400,y:200,w:90,h:90}]");await sleep(300);
 await ev(D+'.deck.head='+D+'.deck.from=400/1280');await sleep(100);await clickEl('#freeze');await sleep(300);const f1=await head();await sleep(3000);const f2=await head();
 ok('freeze holds',f1===f2,f1);const l=await lev();ok('still sounding frozen 3 s',l>0.003,l.toFixed(4));ok('freeze lit, playing',await ev(`freeze.getAttribute('aria-pressed')==='true'&&!${D}.paused`.replace('freeze.',"document.getElementById('freeze').")));
 await sleep(5000);ok('and after 8 s',(await lev())>0.002,(await lev()).toFixed(4));await shot('frozen');
 // solo
 const vol=c=>ev(`${D}.synth.portOf(platform.state().settings.colors.find(c=>c.name==='${c}').port).heard.offset.value`);
 await ev(`document.querySelector('.color-row[data-color=Red]').scrollIntoView({block:'center'})`);await sleep(200);await clickEl('.color-row[data-color=Red] .solo');await sleep(200);ok('solo red',await vol('Red')>.95&&await vol('Blue')<.05,[await vol('Red'),await vol('Blue')]);
 await clickEl('.color-row[data-color=Yellow] .solo');await sleep(2500);ok('solo of a silent color says why',/only Yellow/.test(await T('#quiet')),await T('#quiet'));await shot('solo');
 await clickEl('.color-row[data-color=Yellow] .solo');await sleep(300);ok('solo off',await vol('Blue')>.95);
 // looks
 console.log(await ev(`JSON.stringify([...${D}.synth.looks].map(([i,l])=>[i,l.edge,l.tall,l.ripple]))+' dressed '+JSON.stringify([...${D}.synth.voices.values()].map(v=>[v.object,v.dressed?.swell,v.dressed?.amount]))`));
 // stop
 await ev(`document.getElementById('stop').scrollIntoView({block:'center'})`);await sleep(150); await clickEl('#stop');await sleep(500);ok('stop: at start, paused, unfrozen',await ev(`${D}.paused&&${D}.deck.head===0&&!${D}.deck.frozen`));await sleep(300);ok('stop is silent',(await lev(300))<0.02,(await lev(300)).toFixed(4));
 // drag
 await ev('scrollTo(0,0)');await sleep(300); const n=()=>ev(D+'.board.shapes.length');const n0=await n();
 const b=await ev(`(()=>{const r=document.querySelector('#add-shapes button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);const q=await at(900,300);
 await mouse('mousePressed',...b);for(let i=1;i<=10;i++){await mouse('mouseMoved',b[0]+(q[0]-b[0])*i/10,b[1]+(q[1]-b[1])*i/10);await sleep(20)}await shot('drag');await mouse('mouseReleased',...q);await sleep(200);
 const s=JSON.parse(await ev(`JSON.stringify(${D}.board.shapes.at(-1))`));ok('dropped where let go',await n()===n0+1&&Math.abs(s.x-900)<6&&Math.abs(s.y-300)<6,JSON.stringify(s));
 await mouse('mousePressed',...b);await mouse('mouseMoved',b[0]+30,b[1]+3);await mouse('mouseReleased',b[0]+30,b[1]+3);await sleep(100);ok('dropped outside adds nothing',await n()===n0+1);
 await click(...b);await sleep(100);ok('click still adds',await n()===n0+2);ok('no ghost left',await ev(`!document.querySelector('.ghost')`));
 // line off on canvas
 await clickEl('#play');await clickEl('#line');await sleep(900);ok('no line: all of it sounds',await ev(`document.querySelectorAll('#seen .sounding').length`)>=2,await T('#seen'));ok('freeze off without a line',await ev(`document.getElementById('freeze').disabled`));await shot('noline');await clickEl('#line');await sleep(300);ok('line back on',await ev(D+'.deck.on'));
 // wires
 await ev(`document.getElementById('wires').open=true;document.querySelector('[data-view=builder]').click();document.querySelector('[data-section=wires-guide]').open=true;document.getElementById('wires').scrollIntoView()`);await sleep(300);await shot('guide');
 const cards=await ev(`[...document.querySelectorAll('#wires-examples button')].map(b=>b.textContent).join()`);console.log(cards);
 for(const c of cards.split(',')){await ev(`[...document.querySelectorAll('#wires-examples button')].find(b=>b.textContent==='${c}').click()`);await sleep(350);const e=await ev(`document.getElementById('wires-errors').textContent+document.getElementById('wires-broken').textContent`);ok('example '+c,!e&&await ev(`document.querySelectorAll('#wires-list li').length`)>0,e)}
 const wires=()=>ev('platform.state().settings.wires');
 const setw=async v=>{await ev(`(async()=>{window.panel.use(await platform.api('PATCH','/api/settings',{wires:${JSON.stringify(v)}}))})()`);await sleep(400)};
 const sel=(l,v)=>ev(`(()=>{const e=document.querySelector('#wires-list select[aria-label="${l}"]');if(![...e.options].some(o=>o.value==='${v}'))return 'no '+[...e.options].map(o=>o.value);e.value='${v}';e.dispatchEvent(new Event('change'))})()`);
 await setw('red.appears -> chord.next');await ev(`document.querySelector('#wires-list .wire').click()`);await sleep(200);console.log(await T('#wires-list'));
 await sel('What changes','Blue');await sleep(400);ok('a hit can change a color',await wires()==='red.appears -> blue.brightness',await wires());console.log((await T('#wires-list .wire')));await shot('edit');
 for(const [a,v] of [['How much','0.4'],['How','loudness 1'],['How','pitch 0'],['What you do','height'],['What changes','.chord.next'],['What changes','.echo'],['What you do','leaves'],['What you do','wave'],['What changes','.chord.next'],['What you do','thickness'],['What changes','Red']]){const r=await sel(a,v);await sleep(350);console.log(a+' '+v+' => '+await wires()+' | '+(await T('#wires-list .wire')).replace(/\n/g,' ')+(r?' '+r:'')+(await T('#wires-broken')))}
 await ev(`document.querySelector('[data-section=wires-guide]').open=false`);
 // camera
 await clickEl('#start');await sleep(3000);await shot('cam');ok('camera has no line at first',!await ev(D+'.deck.on'));await clickEl('#line');await sleep(2500);const c1=await head();await sleep(400);ok('line crosses camera',await head()!==c1);let snd=0;for(let i=0;i<40;i++){snd+=await ev(`document.querySelectorAll('.color-row.sounding').length>0`)?1:0;await sleep(250);if(i===12)await shot('camline')}ok('and plays things',snd>2,snd+'/40');
 await clickEl('#freeze');await sleep(300);const c2=await head();await sleep(700);ok('freeze on camera',c2===await head());await clickEl('#play');await sleep(400);ok('pause camera',await ev(D+'.paused'));await clickEl('#play');await sleep(300);
 ok('camera setting kept apart',await ev(`platform.everything().scan==='16'&&platform.everything().cameraScan==='16'`),await ev(`platform.everything().scan+' '+platform.everything().cameraScan`));
 console.log('overflow',await ev('document.documentElement.scrollWidth-innerWidth'),'errors',JSON.stringify(errs),'bad',bad);
 ws.close();
}catch(e){console.log('CRASH',e)}finally{ch.kill()}
