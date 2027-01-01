// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// A settings file opened with several layers or a photo stays open and can be undone, a removed layer leaves no MIDI note on, and no layer's name stops the page from opening.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await Promise.race([cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}),sleep(15000)]);if(!r)throw Error('the page doesn’t answer: '+x.slice(0,80));if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map(['Red','Orange','Yellow','Green','Cyan','Blue','Indigo','Violet','White','Beat'].map(name=>[name,{name,send:m=>sent.push([name,...m])}])),inputs:new Map()});`});
 await cdp('Page.navigate',{url});await sleep(2500);
 const eg=n=>ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent===${JSON.stringify(n)}).click()`).then(()=>sleep(1300)),here=()=>ev('window.L=platform.layers;1');
 const notice=t=>ev(`(()=>{const b=[...document.querySelectorAll('#notice button')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));b?.click();return !!b})()`).then(async r=>{await sleep(3000);await here();return r});
 const patch=x=>ev(`platform.api('PATCH','/api/settings',${JSON.stringify(x)}).then(r=>{panel.use(r)})`).then(()=>sleep(700));
 const file=async change=>{await ev(`(async()=>{const s=structuredClone(platform.state().settings);(${change})(s);const d=new DataTransfer();d.items.add(new File([JSON.stringify(s)],'a.json'));const i=document.getElementById('settings-file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);await sleep(3500);await here()};
 const all=()=>ev(`(()=>{const f=L.front(),set=l=>l===f?platform.state().settings:l.settings;return JSON.stringify({front:f.id,song:L.song()?.wires.split('\\n').filter(Boolean).sort(),layers:L.list().map(l=>[l.id,l.name,set(l).tempo.bpm,set(l).play.note_length_ms,set(l).wires,(l===f?platform.board().shapes:l.drawing).length])},null,1)})()`);
 await here();

 if(process.env.PART!=='2'){
 // a settings file, with two layers
 await eg('Moonrise');await ev('L.add()');await sleep(900);await eg('Street');
 await ev('L.openSong(true)');await sleep(500);await patch({wires:'layer_1.height -> beat.swing\nlayer_2_red.height -> beat.busy\nlayer_1.height -> layer_2.loudness'});await ev('L.openSong(false)');await sleep(900);
 const two=await all();
 await file(`s=>{s.tempo.bpm=77;s.play.note_length_ms=432;s.wires='red.height -> red.bend\\nblue.height -> beat.busy'}`);
 const got=JSON.parse(await all()),mine=got.layers.find(l=>l[0]===got.front),other=got.layers.find(l=>l[0]!==got.front);
 ok('a settings file stays open with two layers',mine[2]===77&&mine[3]===432&&mine[4]==='red.height -> red.bend',JSON.stringify(got));
 ok('the song’s tempo is the file’s on the other too, and the rest its own',other[2]===77&&JSON.stringify(other.slice(3))===JSON.stringify(JSON.parse(two).layers.find(l=>l[0]===other[0]).slice(3)),JSON.stringify(got)+two);
 ok('its wires for the song take the place of this layer’s in Master',JSON.stringify(got.song)===JSON.stringify(['layer_1.height -> beat.swing','layer_1.height -> layer_2.loudness','layer_2_blue.height -> beat.busy']),JSON.stringify(got.song));
 await ev(`document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await sleep(700);const text=await ev(`document.getElementById('wires-code').value`);ok('the Code view has it too',/^tempo = 77$/m.test(text)&&text.includes('red.height -> red.bend'),text.slice(0,500));
 ok('there’s a way back',await notice('Go back'));const back=await all();ok('to all that was there',back===two,back+two);

 // and with one layer and a photo
 await ev('L.drop(1)');await sleep(1200);
 await ev(`(async()=>{const c=document.createElement('canvas');c.width=900;c.height=600;const g=c.getContext('2d');g.fillStyle='#ddd';g.fillRect(0,0,900,600);g.fillStyle='#e0263a';g.fillRect(100,100,200,200);const b=await new Promise(r=>c.toBlob(r));const d=new DataTransfer();d.items.add(new File([b],'a.png',{type:'image/png'}));const i=document.getElementById('photo-file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);await sleep(1200);
 const photo=await all();await file('s=>{s.tempo.bpm=66}');ok('a settings file stays open with a photo',JSON.parse(await all()).layers[0][2]===66&&await ev('!!platform.photo()&&!platform.drawing()'),await all());
 await notice('Go back');ok('and goes back',await all()===photo,await all()+photo);
 }else{
 // a removed layer's notes, over MIDI
 await eg('Drift');await ev('L.add()');await sleep(900);await ev('L.add()');await sleep(900);
 await ev(`window.all=[];const push=sent.push.bind(sent);sent.push=(...x)=>{all.push(...x);return push(...x)};1`);
 const on=()=>ev(`(()=>{const on=new Set();for(const [p,s,a,b] of all){const k=p+(s&15)+'/'+a;if((s&0xf0)===0x90&&b)on.add(k);else if((s&0xf0)===0x80||(s&0xf0)===0x90)on.delete(k)}return [...on]})()`);
 await ev(`(()=>{const e=document.getElementById('output');e.value='midi';e.dispatchEvent(new Event('change'))})()`);await sleep(900);
 await ev(`platform.debug.paused&&document.getElementById('play').click()`);
 const ids=await ev('L.list().map(l=>l.id)'),last=await ev('L.front().id');
 // only the one to be removed is heard, so what's on is its
 const drop=async(gone,what)=>{for(const i of ids)await ev(`L.list().some(l=>l.id===${i})&&L.set(${i},{muted:${i}!==${gone}})`);let held=[];for(let i=0;i<60&&!held.length;i++){await sleep(100);held=(await on()).filter(k=>!k.startsWith('Beat'))}await ev(`L.drop(${gone})`);await sleep(900);const left=(await on()).filter(k=>!k.startsWith('Beat'));ok(what,held.length&&!left.length,`held ${held}, left ${left}`)};
 await drop(ids.find(i=>i!==last),'a layer behind leaves no note on when it’s removed');await drop(last,'nor does the open one');
 await ev(`document.getElementById('stop').click()`);await sleep(900);ok('and stopped, nothing is on at all, the beat included',!(await on()).length,String(await on()));

 // names
 await ev('L.add()');await sleep(900);const [a,b]=await ev('L.list().map(l=>l.id)');
 ok('a layer can be called Layer',!await ev(`L.rename(${b},'Drums')`)&&!await ev(`L.rename(${a},'Layer')`));
 await ev('L.add()');await sleep(1200);const names=await ev('L.list().map(l=>l.name)');
 ok('the next one gets a name that goes with it',names.length===3&&await ev(`L.list().every((l,i)=>!L.whyNot(l.name,L.list().filter(x=>x!==l).map(x=>x.name)))`),String(names));
 const reload=async()=>{cdp('Page.reload');await sleep(3000);await here()};
 await reload();ok('and all are back after a reload',String(await ev('L.list().map(l=>l.name)'))===String(names),String(await ev('L.list().map(l=>l.name)')));
 // as the page used to keep them
 await ev(`(()=>{const k='synesthesia-stack',s=JSON.parse(localStorage[k]);s.layers[2].name='Layer 3';window.addEventListener('pagehide',()=>{localStorage[k]=JSON.stringify(s)})})()`);await reload();
 const old=await ev('L.list().map(l=>l.name)');ok('a page that couldn’t open before does now',old.length===3&&old[0]==='Layer'&&new Set(old).size===3,String(old));
 }
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill('SIGKILL')}process.exit(bad?1:0);
