// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Layers: pictures playing together on one clock, and how many a computer can take.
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
 const rows=()=>ev(`[...document.querySelectorAll('.layer:not(.master) .layer-name b')].map(b=>b.textContent+(b.parentElement.getAttribute('aria-expanded')==='true'?'*':''))`);
 // every note each layer starts, in beats of the shared clock's tempo
 await ev(`window.L=platform.layers;window.notes={};window.hook=()=>{for(const l of [...L.list(),...(L.song()?[L.song()]:[])]){const s=l===L.front()?platform.debug.synth:l.synth;if(!s||s.hooked)continue;s.hooked=1;const id=l.id,was=s.midi;s.midi=function(port,snd,st,n,v,o,t){if((st&0xf0)===0x90&&v)(notes[id]??=[]).push([performance.now(),port,n]);return was.apply(this,arguments)}}}`);
 const count=async ms=>{await ev('hook();notes={}');await sleep(ms);return ev('notes')};
 const level=(which,ms=1200)=>ev(`(async()=>{const m=${which};const a=new Float32Array(2048);let top=0;const t=performance.now();while(performance.now()-t<${ms}){m.getFloatTimeDomainData(a);for(const v of a)top=Math.max(top,Math.abs(v));await new Promise(r=>setTimeout(r,35))}return top})()`);
 ok('one layer looks as before',await ev(`document.getElementById('layers-above').hidden&&!document.body.classList.contains('layered')`));
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Drum machine').click()`);await sleep(900);
 await sleep(1500);ok('it plays',Object.values(await count(2000))[0]?.length>2);
 await click('#layer-copy',1200);ok('a second layer, open',JSON.stringify(await rows())==='["Layer 1","Layer 2*"]',await rows());await shot('two');
 ok('a copy',await ev(`JSON.stringify(L.list()[0].drawing)===JSON.stringify(platform.board().shapes)`));
 let n=await count(6000);const ons=l=>(n[l]||[]).filter(x=>!/beat/i.test(x[1]));ok('both play',ons(1).length>4&&ons(2).length>4,[ons(1).length,ons(2).length]);
 const gaps=()=>{const used=ons(2).map(x=>x[0]);return ons(1).map(([t])=>Math.min(...used.map(u=>Math.abs(u-t)))).sort((a,b)=>a-b)};let g=gaps();
 console.log('     same drawing, twice: apart by',g[g.length>>1]?.toFixed(0),'ms typically,',g[Math.floor(g.length*.9)]?.toFixed(0),'ms at 90%');ok('in time with each other',g[g.length>>1]<30&&g[Math.floor(g.length*.9)]<60,g.map(Math.round).join());
 // its own mode, the song's tempo
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Chords').click()`);await sleep(1200);
 ok('a mode is only this layer’s',await ev(`L.list()[0].sound.room!==platform.state().sound.room||JSON.stringify(L.list()[0].settings.band)!==JSON.stringify(platform.state().settings.band)`));
 const bpm=await ev('platform.state().settings.tempo.bpm');ok('the song’s tempo and beat stay',bpm===96&&await ev(`platform.state().settings.beat.style===L.list()[0].settings.beat.style`),bpm);await ev(`platform.api('PATCH','/api/settings',{tempo:{bpm:104}}).then(r=>panel.use(r))`);await sleep(400);ok('a new tempo is everyone’s',await ev('L.list()[0].settings.tempo.bpm')===104);
 await ev(`platform.board().replace([{kind:'circle',color:'Violet',x:200,y:200,w:80,h:80}])`);await sleep(600);
 await click('.layer:not(.master) .layer-name',1500);ok('back to the first',JSON.stringify(await rows())==='["Layer 1*","Layer 2"]',await rows());await shot('first');
 ok('with its own drawing',await ev('platform.board().shapes.length')>3&&await ev('L.list()[1].drawing.length')===1);ok('and its own sound',await ev(`platform.state().sound.room`)==='Vinyl',await ev(`platform.state().sound.room`));
 n=await count(6000);ok('both still play',ons(1).length>4&&ons(2).length>=1,[ons(1).length,ons(2).length]);
 // where the lines are
 const drift=await ev(`(()=>{const d=platform.debug.deck,b=(d.clock.beat+(performance.now()-d.clock.at)/60000*d.clock.bpm)/d.beats;const o=b-d.head;return Math.abs(o-Math.round(o))*d.beats})()`);ok('the line is on the clock',drift<.06,drift);
 // mute, solo, level
 const set=(id,w)=>ev(`L.set(${id},${JSON.stringify(w)})`).then(()=>sleep(500));ok('there is sound',await level('platform.debug.synth.meter')>.02);
 await set(1,{muted:true});ok('mute',await ev('L.list()[0].fader.gain.value')<.001);await set(1,{muted:false});await set(2,{solo:true});ok('solo',await ev('L.list()[0].fader.gain.value')<.001&&await ev('L.list()[1].fader.gain.value')>.9);await set(2,{solo:false});
 // pausing
 await click('#play',2500);n=await count(1500);ok('pause stops everything',!Object.keys(n).length,JSON.stringify(n).slice(0,200));ok('and is silent',await level('L.list()[1].synth.meter',300)<.002);await click('#play',600);n=await count(5000);ok('play starts everything',ons(1).length>3&&ons(2).length>=1,[ons(1).length,ons(2).length]);
 // removing, and how much a computer can take
 await ev('L.drop(2)');await sleep(900);ok('removed',JSON.stringify(await ev('L.list().length'))==='1'&&await ev(`!L.song()&&document.querySelectorAll('[data-layer]').length===0`));ok('the first plays on',Object.values(await count(2500))[0]?.length>2);
 for(const many of [2,4,8]){while(await ev('L.list().length')<many)await ev('L.add()');await sleep(2500);
  const r=await ev(`(async()=>{const c=platform.debug.synth.ctx,t=performance.now(),a=c.currentTime,frames=[];let last=t;while(performance.now()-t<4000){await new Promise(r=>requestAnimationFrame(r));const n=performance.now();frames.push(n-last);last=n}const s=(performance.now()-t)/1000;frames.sort((x,y)=>x-y);return{audio:(c.currentTime-a)/s,late:frames[Math.floor(frames.length*.95)],load:L.load()}})()`);
  const top=await level('(()=>{const c=platform.debug.synth.ctx,a=new AnalyserNode(c,{fftSize:2048});platform.debug.master.out.connect(a);return a})()',2500);
  console.log(`     ${many} layers: worker ${(r.load.share*100).toFixed(0)}% busy with those behind (longest step ${r.load.most.toFixed(0)} ms), sound keeps up ${(r.audio*100).toFixed(0)}%, screen ${r.late.toFixed(0)} ms, peak ${top.toFixed(2)}`);ok(`${many} layers keep up`,r.audio>.98&&r.load.share<.7&&top<1,JSON.stringify(r));}
 await shot('eight');ok('no more than eight',await ev(`document.getElementById('layer-copy').disabled`));
 n=await count(5000);ok('all eight play',Object.keys(n).filter(k=>k!=='0').length===8,Object.keys(n));
 for(let i=0;i<7;i++)await ev('L.drop(L.list().at(-1).id)');await sleep(500);ok('back to one',await ev('L.list().length')===1);
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
