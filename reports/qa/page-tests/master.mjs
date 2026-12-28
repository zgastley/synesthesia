// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Master: the song's settings, and wires between layers.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<50&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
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
 const eg=async n=>{await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='${n}').click()`);await sleep(1500)};
 const master=()=>click('.layer.master .layer-name',900),wires=()=>ev('L.song().wires');
 await eg('Street');const first=await ev('platform.state().settings.wires');console.log('     Street:',JSON.stringify(first));await click('#layer-add',1500);
 ok('its beat wire went to Master',/layer_1_red\.appears -> beat\.fill/.test(await wires())&&!/beat/.test((await ev('platform.state().settings.wires')).split('\n').filter(l=>!l.startsWith('#')).join()),await wires());
 ok('a layer has no song settings',await ev(`!document.getElementById('tempo-knob').offsetWidth&&!document.getElementById('beat-row').offsetWidth&&!!document.getElementById('scene-card').offsetWidth`));
 await master();await shot('master');ok('Master opens',await ev(`document.body.classList.contains('master-open')&&document.querySelector('.master .layer-name').getAttribute('aria-expanded')==='true'`));
 ok('with the song’s settings',await ev(`!!document.getElementById('tempo-knob').offsetWidth&&!!document.getElementById('beat-row').offsetWidth&&!document.getElementById('scene-card').offsetWidth`));
 ok('its wires are on the page',await ev(`document.querySelectorAll('#wires-patch .cable, #wires-patch path').length>0||document.querySelectorAll('#wires-list li').length>0`));
 const nodes=await ev(`[...document.querySelectorAll('#wires-patch .node .name')].map(n=>n.textContent)`);ok('each layer is there to wire',!nodes.length||(nodes.includes('Layer 1')&&nodes.includes('Layer 2')&&nodes.some(n=>/Layer 2 Red/.test(n))),nodes.join());
 await ev(`document.getElementById('wires-patch').scrollIntoView({block:'start'})`);await sleep(500);await shot('patch');
 const outs=await ev(`[...document.querySelectorAll('#wires-patch [data-node^="out "]')].map(n=>n.dataset.node)`);ok('the song’s own come first',!outs.length||outs.slice(0,4).includes('out tempo')&&outs.slice(0,4).includes('out beat'),outs.slice(0,5).join());
 const labels=await ev(`(()=>{const c=document.getElementById('together');return [c.offsetWidth>100,getComputedStyle(document.getElementById('tools')).display]})()`);ok('Master shows every layer together',labels[0]&&labels[1]==='none',labels.join());
 // the code, for Master alone
 if(!await ev(`!!document.getElementById('code-card').offsetWidth`))await click('#code-open',900);const code=()=>ev(`document.getElementById('wires-code').value`);
 ok('its code',/layer_1_red/.test(await code())&&/^tempo = /m.test(await code())&&!/\[canvas\]/.test(await code()),(await code()).slice(0,300));
 const write=t=>ev(`(()=>{const b=document.getElementById('wires-code');b.focus();const i=b.value.indexOf('[wires]')+8,j=b.value.indexOf('[music]');b.setSelectionRange(i,j);document.execCommand('insertText',false,${JSON.stringify(t+'\n\n')});b.blur()})()`).then(()=>sleep(1100));
 await write('wave(4) -> layer_1.loudness 0..0.2\nwave(4) -> tempo 60..180\nlayer_1.height -> layer_2_red.brightness');ok('written in code',(await wires()).includes('wave(4) -> tempo'),await wires()+await ev(`document.getElementById('wires-errors').textContent`));
 const seen=await ev(`(async()=>{const loud={1:[],2:[]},bpm=[];const of=id=>{const l=L.list().find(x=>x.id===id);return l===L.front()?platform.debug.synth:l.synth};const t=performance.now();while(performance.now()-t<6000){for(const id of[1,2])for(const p of of(id).ports.values())loud[id].push(p.loud.offset.value);bpm.push(platform.debug.deck.bpm);await new Promise(r=>setTimeout(r,40))}const m=a=>[Math.min(...a),Math.max(...a)];return{one:m(loud[1]),two:m(loud[2]),bpm:m(bpm)}})()`);
 ok('Master turns layer 1 down, not layer 2',seen.one[0]<.21&&seen.two[0]>.9,JSON.stringify(seen));ok('and moves the tempo of everything',seen.bpm[1]-seen.bpm[0]>30,JSON.stringify(seen.bpm));
 await write('every(1) -> beat.fill');let n=await count(4000);ok('the beat is Master’s',(n[0]||[]).length>2&&!(n[1]||[]).concat(n[2]||[]).some(x=>/beat/i.test(x[1])));
 // a shape in Master's picture opens its layer
 const tap=async()=>{const p=await ev(`(()=>{const c=document.getElementById('together'),r=c.getBoundingClientRect();document.getElementById('screen').scrollIntoView({block:'center'});const q=c.getBoundingClientRect();const all=platform.debug.spots(),b=all.find(x=>x.l.id===2),t=b.tag;return [q.x+(t.x+t.wide/2)/c.width*q.width,q.y+(t.y+t.tall/2)/c.height*q.height,all.findLast(x=>x.tag===t).l.id]})()`);for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:p[0],y:p[1],button:'left',clickCount:1});await sleep(1300);return p[2]};
 const id1=await tap();ok('its number opens the layer',await ev(`L.front().id===${id1}&&!document.body.classList.contains('master-open')`),String(id1));await master();
 // names
 ok('a name that means something is refused',(await ev(`L.rename(1,'Red')`)).length>5&&(await ev(`L.rename(1,'tempo')`)).length>5&&(await ev(`L.rename(1,'Layer 2')`)).length>5);
 await write('layer_1.height -> layer_2.brightness\nlayer_1_red.appears -> chord.next # layer_1 stays in notes');await ev(`L.rename(1,'Bass')`);await sleep(900);ok('renaming a layer renames its wires',(await wires())==='bass.height -> layer_2.brightness\nbass_red.appears -> chord.next # layer_1 stays in notes',await wires());ok('without mistakes',await ev(`document.getElementById('wires-errors').textContent`)==='',await ev(`document.getElementById('wires-errors').textContent`));
 // back to a layer
 await ev(`document.querySelectorAll('.layer:not(.master) .layer-name')[1].click()`);await sleep(1200);ok('a layer opens, Master closes',await ev(`!document.body.classList.contains('master-open')&&L.front().id===2`));ok('its own code is back',/\[canvas\]/.test(await code())&&!/bass_red/.test(await code()),(await code()).slice(0,200));
 await write('red.appears -> beat.fill');ok('a song wire in a layer says where it goes',/goes in Master/.test(await ev(`document.getElementById('wires-errors').textContent`)),await ev(`document.getElementById('wires-errors').textContent`));await click('#code-undo',900);
 await write('red.height -> blue.brightness');ok('a layer’s wires are its own',await ev('platform.state().settings.wires')==='red.height -> blue.brightness'&&!(await wires()).includes('red.height -> blue'),await ev('platform.state().settings.wires'));
 await master();const slide=await ev(`(()=>{const t=document.querySelector('#tempo-knob input[type=range]');t.value=123;t.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(900);ok('the tempo is set from Master',await ev('L.list().every(l=>(l===L.front()?platform.state():l).settings.tempo.bpm===123)')&&await ev('L.song().settings.tempo.bpm')===123);ok('Master’s wires stay',(await wires()).startsWith('bass.height'));
 n=await count(3000);ok('both play',(n[1]||[]).length>2&&(n[2]||[]).length>2);
 // everything closed
 const shut=()=>ev(`document.body.classList.contains('folded')&&!document.querySelector('.layer-name[aria-expanded=true]')&&!document.getElementById('wires').offsetWidth&&getComputedStyle(document.getElementById('stage')).visibility==='hidden'&&document.querySelectorAll('.layer').length===3`);
 await master();ok('Master closes too',await shut());await shot('shut');n=await count(3000);ok('closed layers play on',(n[1]||[]).length>2&&(n[2]||[]).length>2);
 const look=()=>ev(`[...document.querySelectorAll('.layer canvas')].map(c=>c.toDataURL().length+c.toDataURL().slice(-400)).join()`);const l1=await look();await sleep(700);ok('and their pictures move',l1!==await look());
 await ev(`document.querySelectorAll('.layer:not(.master) .layer-name')[1].click()`);await sleep(1200);ok('one opens again',!await shut()&&await ev(`!!document.getElementById('wires').offsetWidth&&document.querySelectorAll('.layer-name')[2].getAttribute('aria-expanded')==='true'`));
 await ev(`document.querySelectorAll('.layer:not(.master) .layer-name')[1].click()`);await sleep(600);ok('and closes when clicked again',await shut());
 await master();ok('Master opens from there',await ev(`document.body.classList.contains('master-open')&&!document.body.classList.contains('folded')`));await master();
 await ev(`document.querySelectorAll('.layer-edit')[1].click()`);await sleep(200);await ev(`(()=>{const b=document.querySelector('.layer-rename');b.value='Lead';b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()`);await sleep(900);ok('the pencil renames',await ev(`L.list()[1].name==='Lead'`)&&/bass\.height -> lead\.brightness/.test(await wires()),await wires());
 await ev('L.drop(2)');await sleep(1200);const back=await ev('platform.state().settings.wires');ok('back to one layer, it takes its song wires back',/red\.appears -> chord\.next/.test(back)&&!/lead/.test(back.replace(/#.*/g,'')),back);ok('and Master is gone',await ev(`!document.body.classList.contains('master-open')&&!L.song()&&!!document.getElementById('tempo-knob').offsetWidth`));
 n=await count(3000);ok('it plays on, with its beat',(n[1]||[]).some(x=>/beat/i.test(x[1]))&&(n[1]||[]).some(x=>!/beat/i.test(x[1])),JSON.stringify(n).slice(0,200));
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
