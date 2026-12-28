// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
import { spawn } from 'node:child_process'; import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
const S=process.argv[2], url=process.argv[3], [W,H]=(process.argv[4]||'1280x800').split('x').map(Number), tag=process.argv[5]||'desk';
const port=9400+Math.floor(Math.random()*400), prof=mkdtempSync(S+'/prof-');
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${prof}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
try{
 let t; for(let i=0;i<50&&!t;i++){await sleep(200); try{t=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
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

 await tapOn(`document.getElementById('play')`);
 await setv('echo','1.7');await scene('Pulse');await scene('Pulse');ok2('scene twice keeps Undo',await has('Undo'));await tool('Undo');ok2('and it goes back',await st('e.echo')===1.7&&await st('e.settings.play.mode')!=='pulse');
 // canvas, mid-drag
 const before=await st('JSON.stringify(e.shapes)');let [x,y]=await at(250,190);await mouse('mousePressed',x,y);await mouse('mouseMoved',x+30,y+10);await hit('Delete','Delete',46);await mouse('mouseMoved',x+90,y+60);await mouse('mouseReleased',x+90,y+60,0);await sleep(200);
 ok2('delete mid-drag takes one shape',await st('e.shapes.length')===10&&await ev(`platform.everything().shapes.every(s=>${before}.some(b=>JSON.stringify(b)===JSON.stringify(s)))`));await ev('platform.debug.board.undo();platform.debug.board.undo();1');ok2('undo brings it all back',await st('JSON.stringify(e.shapes)')===before);
 [x,y]=await at(250,190);await mouse('mousePressed',x,y);await mouse('mouseMoved',x+30,y+10);await ev('platform.debug.board.undo();1');await mouse('mouseMoved',x+90,y+60);await mouse('mouseReleased',x+90,y+60,0);ok2('undo mid-drag',await st('JSON.stringify(e.shapes)')===before);
 // space
 for(const b of ['#mute','#add-shapes button','#lock-board','#draw']){if(await paused())await tapOn(`document.getElementById('play')`);await tapOn(`document.querySelector('${b}')`);const n=await st('e.shapes.length');await hit(' ','Space',32);ok2('space pauses after '+b,await paused()&&await st('e.shapes.length')===n)}
 await tapOn(`document.getElementById('mute')`);await tapOn(`document.getElementById('lock-board')`);
 await ev(`document.getElementById('play').focus();1`);await hit('Tab','Tab',9);await ev(`document.getElementById('lock-board').focus();1`);const lk=await st('e.lock');await hit(' ','Space',32);ok2('with Tab, space presses the button',await st('e.lock')!==lk);await tapOn(`document.getElementById('lock-board')`);if(await st('e.lock'))await tapOn(`document.getElementById('lock-board')`);
 // delete and bring back
 await tapOn(`[...document.querySelectorAll('#scenes button')].at(-1)`);await hit('Enter','Enter',13);await tapOn(`[...document.querySelectorAll('#scenes button')].at(-1)`);await hit('Enter','Enter',13);await scene('Scene 1');await tool('Delete');await setv('echo','0.5');await reload();ok2('deleted scene still offered after a reload',await has('Bring back'));await tool('Bring back');ok2('back in its place',await ev(`[...document.querySelectorAll('#scenes button')].map(b=>b.textContent).join()`)==='Drift,Band,Pulse,Pluck,Chords,Drums,Moonrise,Street,Starlight,Raindrops,Stained glass,Drum machine,Record player,Theremin,Dance floor,Rain on the hills,Block party,Slow and fast,Play along,Scene 1,Scene 2,+ Save this');
 // names
 await tapOn(`[...document.querySelectorAll('#scenes button')].at(-1)`);await cdp('Input.insertText',{text:'Mine'});await scene('Band');ok2('one click leaves the name and picks',await st('e.settings.arrangement')==='band'&&await ev(`!!JSON.parse(localStorage['chromesthesia-scenes']).Mine`));
 await scene('Mine');await tool('Rename');await cdp('Input.insertText',{text:'Scene 1'});await hit('Enter','Enter',13);ok2('a taken name is refused aloud',(await ev(`document.getElementById('notice').innerText`)).includes('already'));
 // wires undo
 await scene('Drift');await ev(`document.getElementById('wires').open=true;1`);await ev(`document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await ev(`(()=>{const b=document.getElementById('wires-code');b.focus();b.value=b.value.replace('tempo = 90','tempo = 91');b.dispatchEvent(new Event('input'))})()`);await sleep(700);await scene('Band');ok2('a scene click right after typing lands',await st('e.settings.arrangement')==='band');ok2('no stale wires Undo',await ev(`document.getElementById('wires-undo').hidden`));
 // links
 await setv('echo','1.9');const link=await ev(`(async()=>{let l;const w=navigator.clipboard.writeText;navigator.clipboard.writeText=async x=>{l=x};document.getElementById('share').click();for(let i=0;i<30&&!l;i++)await new Promise(r=>setTimeout(r,50));return l})()`);const hash=link.slice(link.indexOf('#'));
 await scene('Pulse');await setv('echo','0.3');await chg(`s.shapes=s.shapes.slice(0,3)`);const mineNow=await st('JSON.stringify([e.settings,e.echo,e.shapes])');
 await ev(`location.hash=${JSON.stringify(hash+'%20')};1`);await sleep(900);ok2('a link pasted into this tab opens',await st('e.echo')===1.9&&await st('e.shapes.length')>3,await ev(`document.getElementById('notice').innerText`));
 ok2('one way back, not two',!(await has('Undo'))&&await has('Go back to mine'));await scene('Drift');await reload();ok2('still offered after a reload',await has('Go back to mine'));await tool('Go back');await sleep(300);ok2('and it’s all there',await st('JSON.stringify([e.settings,e.echo,e.shapes])')===mineNow);ok2('then gone',!(await has('Go back')));
 await ev(`location.hash='#scene=zzzz';1`);await sleep(500);ok2('a broken link says so',(await ev(`document.getElementById('notice').innerText`)).includes('broken'));
 // settings file
 const was=await st('e.settings.tempo.bpm');await ev(`(async()=>{const s=platform.everything().settings;s.tempo.bpm=77;const f=new File([JSON.stringify(s)],'a.json');const d=new DataTransfer();d.items.add(f);const i=document.getElementById('settings-file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);await sleep(2500);ok2('settings file loads',await st('e.settings.tempo.bpm')===77);await tool('Go back');await sleep(2300);ok2('and can be undone',await st('e.settings.tempo.bpm')===was);
 // damaged storage
 await ev(`(()=>{const s=JSON.parse(localStorage['chromesthesia-sound']);s.room='Gone';s.colors=null;localStorage['chromesthesia-sound']=JSON.stringify(s);const n=JSON.parse(localStorage['chromesthesia-scene-now']);n.activeKey='{oops';localStorage['chromesthesia-scene-now']=JSON.stringify(n)})()`);await reload();ok2('damaged storage still opens',await ev(`document.querySelectorAll('#scenes button').length`)>4);
 await ev(`Storage.prototype.setItem=()=>{throw new Error('full')};1`);await setv('echo','0.8');ok2('full storage says so',(await ev(`document.getElementById('problem').textContent`)).includes('storage'));
 console.log(nbad+' failed');
 }
 console.log('errors:',errs.length?errs:'none'); ws.close();
}finally{ch.kill()}
