// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Plays to pretend MIDI ports with the page in view, then with it hidden, as it
// is behind a DAW, and compares the timing. Chrome slows hidden pages down much
// more after 5 minutes; that's brought forward to 10 seconds.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs';
const S=process.argv[2], url=process.argv[3], from=process.argv[5]||'canvas';
const port=15000+Math.floor(Math.random()*500), sleep=(ms)=>new Promise(r=>setTimeout(r,ms)), SECS=11;
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required','--enable-features=IntensiveWakeUpThrottling:grace_period_seconds/10','about:blank'],{stdio:'ignore'});
let bad=0; const ok=(what,yes,more='')=>{ if(!yes)bad++; console.log(yes?'ok  ':'FAIL',what,more); };
try{
 let t; for(let i=0;i<200&&!t;i++){await sleep(200); try{t=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const wait=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id)wait.get(m.id)?.(m)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;wait.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}); if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value};
 await cdp('Page.enable');await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.at=[];window.ccs=[];navigator.requestMIDIAccess=async()=>({outputs:new Map(['red','orange','yellow','green','cyan','blue','indigo','violet','Beat'].map(n=>[n,{name:n,send(d){if(d[0]>>4===9)at.push([n,d[1],performance.now()]);if(d[0]>>4===11)ccs.push(performance.now())}}]))})`});
 await cdp('Page.navigate',{url});await sleep(1500);
 await ev(`document.getElementById('output').value='midi';document.getElementById('output').dispatchEvent(new Event('change'))`);
 if(from==='camera')await ev(`document.getElementById('start').click()`); else await ev(`document.getElementById('play').click()`);
 await ev(`platform.api('PATCH','/api/settings',{beat:{style:'house'},wires:'wave(4) -> all.brightness'})`);await sleep(2000);
 const listen=async()=>{await ev('at=[];ccs=[]');await sleep(SECS*1000);const all=JSON.parse(await ev('JSON.stringify(at)')), cc=JSON.parse(await ev('JSON.stringify(ccs)'));
  const kicks=all.filter(([n,k])=>n==='Beat'&&k===36).map(x=>x[2]), gaps=kicks.slice(1).map((k,i)=>k-kicks[i]), beat=60000/90, off=Math.max(...gaps.map(g=>Math.abs(g-Math.round(g/beat)*beat)));
  const quiet=Math.max(...cc.slice(1).map((c,i)=>c-cc[i])); return {notes:all.filter(([n])=>n!=='Beat').length,kicks:kicks.length,off,quiet}};
 const say=r=>`${r.notes} notes, ${r.kicks} kicks at most ${r.off.toFixed(1)} ms out, wires never still for more than ${r.quiet.toFixed(0)} ms`;
 const seen=await listen(); console.log('in view:',say(seen));
 const n=await cdp('Target.createTarget',{url:'about:blank'});await cdp('Target.activateTarget',{targetId:n.result.targetId});await sleep(500);ok('the page is hidden',await ev('document.hidden'));
 const hid=await listen(), later=await listen(); console.log('hidden:',say(hid)); console.log('hidden for longer:',say(later));
 for(const [name,r] of [['hidden',hid],['hidden for longer',later]]){ if(from==='canvas')ok(`${name}: as many notes`,r.notes>=seen.notes*.75,`${r.notes} and ${seen.notes}`); ok(`${name}: the beat is steady`,r.kicks>=seen.kicks-1&&r.off<30,r.off.toFixed(1)); ok(`${name}: wires keep moving`,r.quiet<250,r.quiet.toFixed(0)); }
}catch(e){bad++;console.log('FAIL',e)} console.log('bad',bad); ch.kill(); process.exit(bad?1:0);
