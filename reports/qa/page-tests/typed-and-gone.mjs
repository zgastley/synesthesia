// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// What's typed or wired just before another layer is opened stays with its own layer, and a layer isn't offered what only Master can do.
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

 const type=async t=>{await ev(`(()=>{sheet.show(true,true);const b=document.getElementById('wires-code');b.focus();const at=b.value.indexOf('\\n[music]');b.setSelectionRange(at,at)})()`);await cdp('Input.insertText',{text:t+'\n'})};
 const code=()=>ev(`document.getElementById('wires-code').value`),of=id=>ev(`(L.front().id===${id}?platform.state():L.list().find(l=>l.id===${id})).settings.wires||''`),sw=()=>ev('L.song().wires');
 const put=w=>ev(`platform.api('PATCH','/api/settings',{wires:${JSON.stringify(w)}}).then(r=>panel.use(r))`);
 // typed, and straight away somewhere else
 let n=0;for(const ms of [0,150,390]){n++;await ev('L.openSong(false)');await ev('L.select(2)');await sleep(300);await type(`\nred.height -> blue.bend 0..0.${n}`);await sleep(ms);await ev('L.select(1)');await sleep(500);ok(`typed ${ms} ms before leaving a layer, it stays`,(await of(2)).includes(`0..0.${n}`)&&!(await of(1)).includes(`0..0.${n}`),await of(2));}
 await ev('L.openSong(true)');await sleep(400);await type('\nlayer_1_red.height -> layer_2.brightness 0.3..0.6');await ev('L.select(2)');await sleep(500);ok('typed in Master too',(await sw()).includes('0.3..0.6'),await sw());
 await ev('L.openSong(true)');await sleep(400);await type('\nwave(8) -> layer_1.loudness 0.4..0.9');await ev(`L.rename(1,'Bass')`);await sleep(500);ok('and before a rename',/bass\.loudness 0\.4/.test(await sw()),await sw());await ev(`L.rename(1,'Layer 1')`);
 await ev('L.openSong(false)');await ev('L.select(2)');await sleep(300);await type('\nred.height -> blue.wobble');await sleep(900);await ev('L.select(1)');await sleep(500);ok('another layer has no mistake',!/wobble/.test(await code()));await ev('L.select(2)');await sleep(600);ok('a mistake is still there to fix',/blue\.wobble/.test(await code())&&(await ev(`document.getElementById('wires-errors').textContent`)).length>5,await ev(`document.getElementById('wires-errors').textContent`));
 // what a layer offers
 await ev(`(()=>{const b=document.getElementById('wires-code');b.focus();b.value=b.value.replace(/\\n.*wobble/,'');b.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(900);await put('');await sleep(500);
 const shown=await ev(`document.getElementById('wires-examples').textContent+document.getElementById('wires-snippets').textContent+document.getElementById('wires-patch').textContent`);ok('a layer isn’t offered the song’s',!/Glitch|Drummer|New chord|Next chord|Tempo|tempo|beat\./.test(shown),shown.slice(0,400));
 let bad=0,none=0;for(let i=0;i<15;i++){await ev(`document.getElementById('wires-random').click()`);await sleep(130);const w=await of(2);if(/-> (tempo|chord|beat)/.test(w))bad++;if(!/->/.test(w))none++}ok('Random works in a layer, 15 times',!bad&&!none,`${bad} ${none}`);
 await put('red.height -> blue.bend');await sleep(400);await ev(`platform.api('PATCH','/api/settings',{wires:'red.height -> blue.bend'})`);
 await ev('L.openSong(true)');await sleep(500);const m=await ev(`document.getElementById('wires-examples').textContent+document.getElementById('wires-patch').textContent`);ok('Master is',/Glitch/.test(m)&&/Tempo/.test(m)&&/Next chord/.test(m));
 await put('');await sleep(300);await ev(`[...document.querySelectorAll('#wires-examples button')].find(b=>b.textContent==='Tide').click()`);await sleep(500);ok('its examples wire whole layers',/layer_1\.loudness/.test(await sw())&&/layer_2\.brightness/.test(await sw()),await sw());
 ok('a name with a two-part letter is refused',(await ev(`L.rename(1,'İstanbul')`)).length>5);
 // eight layers of nine colors
 for(let i=0;i<6;i++)await ev('L.add()');await sleep(800);await ev('L.openSong(true)');await sleep(700);const cs=await ev(`L.song().colors.length`);await put('layer_8_yellow.height -> layer_8.brightness');await sleep(500);ok('eight layers, the last one’s colors can be wired',/layer_8_yellow/.test(await sw()),cs+' '+await sw());
 // one color, or none
 await ev('L.openSong(false)');for(const n of [1,0]){await ev(`platform.api('PATCH','/api/settings',{wires:'',colors:platform.state().settings.colors.map((c,i)=>({...c,enabled:i<${n}}))}).then(r=>panel.use(r))`);await sleep(600);await ev(`[...document.querySelectorAll('#wires-examples button')].find(b=>b.textContent==='Tide').click()`);await sleep(400);await ev(`document.getElementById('wires-clear').click()`);await sleep(300);}ok('the examples work with one color, or none',!errs.length,errs[0]);
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
