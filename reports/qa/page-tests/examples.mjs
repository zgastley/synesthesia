// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Each example brings its drawing, wires and beat, and Undo goes back through
// several. Modes leave the player's drawing and wires alone.
// End with part 1 (play every example), 2 (modes) or 3 (Undo, camera, old visits).
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size='1280x900',tag='eg',part='1']=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,'--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 const load=async()=>{await cdp('Page.navigate',{url});for(let i=0;i<60;i++){await sleep(100);if(await ev(`!!window.scenes&&!!document.querySelector('#scenes button')`).catch(()=>0))break}await sleep(900)};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await load();
 const D='platform.debug',press=async(box,text)=>{const hit=await ev(`(()=>{const b=[...document.querySelectorAll('${box} button')].find(b=>b.textContent.startsWith(${JSON.stringify(text)}));b?.click();return !!b})()`);await sleep(700);return hit};
 const pick=n=>press('#scenes',n),tool=n=>press('#scene-tools',n),shapes=()=>ev(`${D}.board.shapes.map(s=>[s.kind,s.color,s.x,s.y,s.w,s.h].join()).join('|')`),beat=()=>ev(`platform.state().settings.beat.style`),says=()=>ev(`document.getElementById('scene-tools').innerText`),isIts=n=>ev(`(()=>{const k=s=>[s.kind,s.color,s.x,s.y,s.w,s.h].join();return ${D}.board.shapes.map(k).join('|')===platform.exampleDrawing('${n}').map(k).join('|')})()`);

 const st=k=>ev(`platform.state().settings.${k}`),wires=()=>st('wires'),setBeat=v=>ev(`(()=>{const e=document.getElementById('beat');e.value='${v}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`).then(()=>sleep(500)),setWires=v=>ev(`platform.api('PATCH','/api/settings',{wires:'${v}'}).then(s=>window.panel.use(s))`).then(()=>sleep(400));
 const on=()=>ev(`[...document.querySelectorAll('#scenes button[aria-pressed=true]')].map(b=>b.textContent).join()`),star=()=>ev(`${D}.board.add('star','Red',600,300)`).then(()=>sleep(500));
 const EG={Moonrise:['Drift','halftime'],Street:['Band','boombap'],Starlight:['Pulse','trap'],Raindrops:['Pluck','bossa'],'Stained glass':['Chords','brushes'],'Drum machine':['Drums','shaker'],'Record player':['Drift','boombap']};
 ok('a first visit has a drawing, wires and a beat',await st('beat.style')==='halftime'&&await isIts('Moonrise')&&/yellow\.appears/.test(await wires())&&await on()==='Drift,Moonrise',await on()+await wires());
 await ev(`document.getElementById('play').click()`);await sleep(400);
 if(part==='1')for(const [n,[mode,beat]] of Object.entries(EG)){
  await pick(n);ok(`${n}: drawing, beat and mode`,await isIts(n)&&await st('beat.style')===beat&&await on()===`${mode},${n}`,await on());ok(`${n}: nothing counts as changed`,!/You changed|stayed/.test(await says()),await says());
  ok(`${n}: its wires all read, and name what's there`,await ev(`platform.api('POST','/api/wires',{code:platform.state().settings.wires}).then(r=>!r.errors.length&&r.wires.length>1)`)&&await ev(`document.getElementById('wires-absent').hidden`),await wires());
  await sleep(300);const want=await ev(`JSON.stringify([...new Set(${D}.board.shapes.map(s=>s.color))].sort())`);ok(`${n}: every color is found`,await ev(`JSON.stringify([...platform.inView()].sort())`)===want,want);await shot(n);
  await ev(`(()=>{const h=${D}.handlers;window.om??=h.midi;window.N=[];window.pk=0;clearInterval(window.iv);const a=new Float32Array(2048);window.iv=setInterval(()=>{${D}.synth.meter.getFloatTimeDomainData(a);for(const v of a)pk=Math.max(pk,Math.abs(v))},40);h.midi=m=>{if((m.status&0xf0)===0x90&&m.b)N.push([${D}.deck.head*${D}.deck.beats,m.port,m.a]);om(m)}})()`);
  await sleep(Math.min(6500,await ev(`8*60000/platform.state().settings.tempo.bpm`)));const N=JSON.parse(await ev('JSON.stringify(N)')),notes=N.filter(x=>x[1]!=='Beat');
  ok(`${n}: plays, with drums, and not too loud`,notes.length>=6&&N.length-notes.length>=5&&new Set(notes.map(x=>x[2])).size>=3&&await ev('pk<.95&&pk>.05'),`${notes.length} notes, ${N.length-notes.length} drums, peak ${await ev('pk')}`);console.log('    ',(await ev('pk')).toFixed(2),notes.map(x=>`${x[0].toFixed(2)}:${x[1]}:${x[2]}`).join(' '));
 }
 if(part==='2'){
  await star();const mine=await shapes();await setWires('red.height -> echo');
  for(const [n,b] of [['Band','boombap'],['Pulse','trap'],['Pluck','bossa'],['Chords','brushes'],['Drums','shaker'],['Drift','halftime']]){await pick(n);ok(`${n}: my drawing and wires stay, the beat is its own`,await shapes()===mine&&await wires()==='red.height -> echo'&&await st('beat.style')===b&&await on()===n&&!/stayed/.test(await says()),await on()+await says());
   await ev(`(()=>{const h=${D}.handlers;window.om??=h.midi;window.N=0;h.midi=m=>{if((m.status&0xf0)===0x90&&m.b&&m.port!=='Beat')N++;om(m)}})()`);await sleep(3500);ok(`${n}: it plays`,await ev('N')>2,await ev('N'));}
  await setBeat('trap');await pick('Pluck');ok('a beat you chose stays',await st('beat.style')==='trap'&&/Your beat stayed/.test(await says()),await says());await shot('stayed');await tool('Use Pluck');ok('or take the mode’s',await st('beat.style')==='bossa');
  await setBeat('off');await pick('Band');ok('turned off stays off',await st('beat.style')==='off');await load();await pick('Chords');ok('after a reload too',await st('beat.style')==='off'&&await wires()==='red.height -> echo');
  await pick('Street');await pick('Pulse');ok('an example’s own wires stay with a mode',/beat\.fill/.test(await wires())&&await isIts('Street'),await wires());
 }
 if(part==='3'){
  await star();const mine=await shapes();await setWires('red.height -> echo');await pick('Street');ok('an example replaces both',await isIts('Street')&&/beat\.fill/.test(await wires()));await pick('Raindrops');await pick('Starlight');await star();await pick('Starlight');ok('pressed again, it’s fresh',await isIts('Starlight'));
  await tool('Undo');ok('Undo from that',!await isIts('Starlight'));await tool('Undo');ok('and back',await isIts('Raindrops'));await tool('Undo');await tool('Undo');ok('all the way to mine',await shapes()===mine&&await wires()==='red.height -> echo',await wires());ok('and no further',!/Undo/.test(await says()));
  await ev(`document.getElementById('keep-wires').click()`);await sleep(200);await pick('Street');ok('Keep keeps my wires',await wires()==='red.height -> echo'&&/because Keep is on/.test(await says()),await says());await tool('Use Street');ok('until I ask',/beat\.fill/.test(await wires()));await ev(`document.getElementById('keep-wires').click()`);
  await star();await ev(`document.getElementById('reset-board').click()`);await sleep(300);ok('Start over is the example’s',await isIts('Street'));
  await pick('Moonrise');await ev(`document.getElementById('start').click()`);await sleep(5500);ok('on camera its wires fit',!/playhead|thickness/.test(await wires()),await wires());
  for(const n of Object.keys(EG)){await pick(n);const its=await isIts(n)&&await ev(`platform.source().from`)==='canvas';await ev(`document.getElementById('start').click()`);await sleep(3500);ok(`${n} from the camera: opens its canvas, and its wires fit once it's on camera again`,its&&await ev(`platform.source().from`)==='camera'&&!/playhead|thickness/.test(await wires())&&await ev(`document.getElementById('wires-errors').textContent===''`),its+await wires())}
  await ev(`localStorage.clear()`);await load();await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{if(sessionStorage.old||!localStorage['chromesthesia-scene-now'])return;sessionStorage.old=1;const s=JSON.parse(localStorage['chromesthesia-settings']);s.beat.style='off';s.beat.busy=.6;s.beat.swing=0;s.beat.level=.7;const n=JSON.parse(localStorage['chromesthesia-scene-now']),k=JSON.parse(n.activeKey);k.settings.beat=s.beat;n.activeKey=JSON.stringify(k);n.active='Drift';delete n.stockBeat;delete n.last;localStorage['chromesthesia-scene-now']=JSON.stringify(n);localStorage['chromesthesia-settings']=JSON.stringify(s)})()`});
  await load();ok('it was an old visit',await ev('sessionStorage.old')==='1');ok('it becomes Moonrise, with a beat',await st('beat.style')==='halftime'&&await on()==='Drift,Moonrise',await on());
 }
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs.slice(0,3).join(' | '));
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
