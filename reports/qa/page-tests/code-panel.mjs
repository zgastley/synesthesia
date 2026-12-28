// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The Code button at the top of the page, and what it opens.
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
 const vis=()=>ev(`!!document.getElementById('code-card').offsetWidth`),click=i=>ev(`document.getElementById('${i}').click()`).then(()=>sleep(900));
 ok('closed at first',!await vis());ok('and not in Wires',await ev(`!document.querySelector('#wires [data-view=code]')&&!document.querySelector('#wires #wires-code')`));await shot('closed');
 const top=await ev(`document.getElementById('code-open').getBoundingClientRect().y`);ok('its button is at the top',top>=0&&top<80,top);
 await click('code-open');await shot('open');ok('it opens, above modes',await vis()&&await ev(`document.getElementById('code-card').getBoundingClientRect().y<document.getElementById('scene-card').getBoundingClientRect().y`));ok('and is on the screen',await ev(`(()=>{const r=document.getElementById('code-card').getBoundingClientRect();const p=document.getElementById('screen'),s=getComputedStyle(p).position==='sticky'?p.getBoundingClientRect().bottom:0;return r.y>=s&&r.y<innerHeight*.6})()`));
 const type=v=>ev(`(()=>{const b=document.getElementById('wires-code');b.focus();b.value=b.value.replace(${v});b.dispatchEvent(new Event('input'));b.blur()})()`).then(()=>sleep(900));const bpm=()=>ev(`platform.state().settings.tempo.bpm`);
 await type(`'tempo = 90','tempo = 101'`);ok('typing plays',await bpm()===101,await bpm());await click('code-undo');ok('its own Undo',await bpm()===90&&await ev(`document.getElementById('code-undo').hidden`));
 await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='Street').click()`);await sleep(900);ok('it follows the page',await ev(`document.getElementById('wires-code').value.includes('beat.fill')`));
 await type(`'red.appears -> beat.fill','red.appears -> nonsense'`);ok('a mistake shows',await ev(`document.getElementById('wires-errors').textContent.length>5`));await ev(`[...document.querySelectorAll('.code-bar .btn')].at(-1).click()`);await sleep(300);ok('Close closes',!await vis());
 await ev(`document.getElementById('wires').open=true;document.querySelector('#wires-broken button').click()`);await sleep(600);ok('Wires leads back to the mistake',await vis()&&await ev(`document.activeElement.id`)==='wires-code');await click('code-undo');
 await cdp('Page.reload');await sleep(2500);ok('still open after a reload',await vis());ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
