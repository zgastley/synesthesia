// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// A video that gets too big for a phone to hold stops there and is saved; a computer goes on.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await Promise.race([cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}),sleep(15000)]);if(!r)throw Error('the page doesn’t answer: '+x.slice(0,80));if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});

 const phone=W<700;if(phone)await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 // a recorder whose every second is 60 MB, in next to no memory
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`{const B=Blob;let made=0;window.Blob=class extends B{constructor(parts=[],o){super(parts.map(p=>p.big?'x':p),o);if(parts.some(p=>p.big))window.Made={parts:parts.length,size:parts.reduce((n,p)=>n+p.size,0)}}};
 window.MediaRecorder=class{static isTypeSupported(){return true}constructor(){this.state='inactive'}start(){this.state='recording';this.t=setInterval(()=>this.ondataavailable({data:{big:true,size:6e7}}),100)}stop(){clearInterval(this.t);this.state='inactive';setTimeout(()=>this.onstop(),0)}}}`});
 await cdp('Page.navigate',{url});await sleep(2500);await ev(`HTMLAnchorElement.prototype.click=function(){};1`);
 ok('it knows a phone',await ev(`matchMedia('(pointer: coarse)').matches`)===phone);
 await ev(`document.getElementById('film').click()`);await sleep(2500);
 const [on,made,said]=await ev(`[document.getElementById('film').getAttribute('aria-pressed'),window.Made,document.getElementById('take').textContent]`);
 if(phone){ok('it stops before the phone runs out',on==='false'&&made?.size>=4e8&&made.size<=6e8,JSON.stringify([on,made]));ok('saves what there is, and says why',/as long as a phone can hold/.test(said)&&/0:0\d/.test(said),said)}
 else{ok('a computer goes on',on==='true',said);await ev(`document.getElementById('film').click()`);await sleep(500);ok('until it’s stopped, with all of it',(await ev('window.Made'))?.size>1e9,JSON.stringify(await ev('window.Made')))}
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill('SIGKILL')}process.exit(bad?1:0);
