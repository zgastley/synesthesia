// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The page open in two windows, both saving scenes.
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
 const other=(await(await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`,{method:'PUT'})).json());const ws2=new WebSocket(other.webSocketDebuggerUrl);await new Promise(r=>ws2.onopen=r);let id2=0;const w2=new Map();ws2.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w2.get(m.id)?.(m)};
 const ev2=async x=>{const r=await new Promise(r=>{const i=++id2;w2.set(i,r);ws2.send(JSON.stringify({id:i,method:'Runtime.evaluate',params:{expression:x,awaitPromise:true,returnByValue:true}}))});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await sleep(2500);const save=`[...document.querySelectorAll('#scenes button')].at(-1).click();document.querySelector('.scene-name')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`;
 const kept=()=>ev(`Object.keys(JSON.parse(localStorage['chromesthesia-scenes']||'{}'))`),named=t=>`[...document.querySelectorAll('#scenes button')].some(b=>b.textContent==='${t}')`;
 await ev(save);await sleep(700);const a=await kept();ok('one window saves',a.length===1,a);ok('the other shows it',await ev2(named(a[0])));
 await ev2(save);await sleep(700);const b=await kept();ok('the other saves too, and both are kept',b.length===2&&b.includes(a[0]),b);ok('the first shows both',await ev(named(b[1])));
 await ev2(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='${a[0]}').click()`);await sleep(900);await ev(`[...document.querySelectorAll('#scenes button')].find(b=>b.textContent==='${a[0]}').click()`);await sleep(900);
 await ev(`[...document.querySelectorAll('#scene-tools button')].find(b=>b.textContent==='Delete').click()`);await sleep(700);const c=await kept();ok('deleting takes only that one',c.length===1&&c[0]===b[1],c);ok('and it goes from the other',!await ev2(named(a[0])));
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
