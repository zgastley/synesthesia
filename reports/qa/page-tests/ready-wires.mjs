// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The ready-made wires: they stack, come out alone, leave your own wires and
// edits be, and Glitch breaks the beat every few beats.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [,,S,url,size='1280x900',tag='rw']=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});await cdp('Page.navigate',{url});await sleep(2000);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);

 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 const chip=n=>`[...document.querySelectorAll('#wires-examples button')].find(b=>b.textContent==='${n}')`,press=async n=>{await ev(`${chip(n)}.click()`);await sleep(250)},on=n=>ev(`${chip(n)}?.getAttribute('aria-pressed')==='true'`);
 const code=()=>ev('platform.state().settings.wires'),names=()=>ev(`[...document.querySelectorAll('#wires-examples button')].map(b=>b.textContent)`),wrong=()=>ev(`document.getElementById('wires-errors').textContent+document.getElementById('wires-broken').textContent`),say=()=>ev(`document.getElementById('wires-about-ready').innerText`);
 const setw=async v=>{await ev(`platform.api('PATCH','/api/settings',{wires:${JSON.stringify(v)}}).then(s=>window.panel.use(s))`);await sleep(300)};
 await ev(`document.getElementById('play').click();document.getElementById('wires').open=true`);await sleep(600);
 const mine='red.height -> blue.pitch  # mine';await setw(mine);
 await ev(`document.getElementById('wires').scrollIntoView()`);await sleep(200);await shot('off');
 const h=await ev(`document.querySelector('.wires-start').offsetHeight`);ok('it is short',h<(W<700?260:130),`${h} px`);
 await press('Pump');await press('Skyline');ok('those two do not get in each other’s way',!/average/.test(await say()),await say());await press('Skyline');await press('Outline');let c=await code();ok('two stack on top of mine',c.startsWith(mine)&&/# Pump/.test(c)&&/# Outline/.test(c)&&await on('Pump')&&await on('Outline'),JSON.stringify(c));
 ok('and it says what they share',/loudness too, so you hear the average/.test(await say()),await say());await shot('two');
 await press('Pump');c=await code();ok('one comes out alone',!/Pump/.test(c)&&/# Outline/.test(c)&&c.startsWith(mine)&&!await on('Pump')&&await on('Outline'));
 await setw(c.replace('0.15..1','0.2..1'));ok('still on after an edit',await on('Outline'));await press('Outline');ok('and comes out whole',await code()===mine,JSON.stringify(await code()));
 await setw('# Pump\n'+mine);ok('a note of yours with its name is left alone',!await on('Pump'));await press('Pump');await press('Pump');ok('even after pressing it twice',await code()==='# Pump\n'+mine,JSON.stringify(await code()));
 await press('Pump');await ev(`document.getElementById('wires-clear').click()`);await sleep(300);ok('Clear takes them all',await code()===''&&await ev(`document.getElementById('wires-clear').hidden`));
 await ev(`document.getElementById('wires-undo').click()`);await sleep(300);ok('and Undo brings them back',/# Pump/.test(await code())&&await on('Pump'));await setw('');
 const all=await names();for(const n of all)await press(n);ok('every one here at once, no mistakes',!await wrong()&&(await Promise.all(all.map(on))).every(Boolean),`${all.join(', ')} ${await wrong()}`);await shot('all');
 for(const n of all)await press(n);ok('and all out again',await code()==='',JSON.stringify(await code()));
 // Glitch
 await press('Glitch');ok('Glitch offers a beat',/needs a beat/.test(await say()),await say());await ev(`document.querySelector('#wires-about-ready button').click()`);await sleep(500);ok('and starts one',await ev('platform.state().settings.beat.style')!=='off'&&!/needs a beat/.test(await say()));
 await sleep(2000); // starting the beat brings its bars in step with the line, once
 await ev(`(()=>{const y=platform.debug.synth;window.G=[];const n=y.glitches||y.glitch,p=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(m,...r){if(m&&!m.type&&JSON.stringify(m).length<200)G.push([y.ctx.currentTime,JSON.stringify(m)]);return p.call(this,m,...r)}})()`);
 const bpm=await ev('platform.state().settings.tempo.bpm');await sleep(9000);const g=await ev('G');console.log(bpm,'BPM, messages:',g.length,JSON.stringify(g.slice(0,4)));const gaps=g.slice(1).map((x,i)=>(x[0]-g[i][0])*bpm/60);ok('the beat breaks every 3 beats',g.length>=3&&gaps.every(x=>Math.abs(x-3)<.35),gaps.map(x=>x.toFixed(2)).join());
 // the patch bay and the list
 ok('the patch bay has On the beat',await ev(`document.getElementById('wires-patch').innerText.includes('On the beat')`));await ev(`document.querySelector('[data-view=builder]').click()`);await sleep(200);await ev(`document.querySelector('#wires-list .wire').click()`);await sleep(200);const li=await ev(`document.getElementById('wires-list').innerText.replace(/\\s+/g,' ')`);ok('it reads as a sentence',/Every 3 beats/.test(li),li);
 await ev(`(()=>{const e=document.querySelector('select[aria-label="How often"]');e.value='8';e.dispatchEvent(new Event('change'))})()`);await sleep(300);ok('how often can be changed, and it is still Glitch',/every\(8\)/.test(await code())&&await on('Glitch'),await code());
 // camera
 await setw('');await ev(`[...document.querySelectorAll('.tabs button')].find(b=>b.textContent==='Camera').click()`);await sleep(3000);const cam=await names();for(const n of cam)await press(n);ok('every one on camera at once, no mistakes',!await wrong()&&cam.includes('Theremin'),`${cam.join(', ')} ${await wrong()}`);await ev(`document.getElementById('wires').scrollIntoView()`);await sleep(200);await shot('camera');
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs.slice(0,3).join(' | '));
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
