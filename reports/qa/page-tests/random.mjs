// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The Random buttons for the canvas and the wires, pressed many times over.
import { spawn } from 'node:child_process'; import { writeFileSync, mkdtempSync } from 'node:fs';
const S=process.argv[2], url=process.argv[3], [W,H]=(process.argv[4]||'1360x900').split('x').map(Number), tag=process.argv[5]||'rnd';
const port=9900+Math.floor(Math.random()*90), sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0; const ok=(what,yes,more='')=>{ if(!yes)bad++; console.log(yes?'ok  ':'FAIL',what,yes?'':more); };
try{
 let t; for(let i=0;i<200&&!t;i++){await sleep(200); try{t=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const wait=new Map(), errs=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id)wait.get(m.id)?.(m); else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;wait.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}); if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value};
 const shot=async n=>writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
 await cdp('Page.navigate',{url});await sleep(1800);await ev(`document.getElementById('play').click()`);await sleep(1200);
 const D='platform.debug', click=i=>ev(`document.getElementById('${i}').click()`), shapes=()=>ev(`JSON.stringify(${D}.board.shapes)`), code=()=>ev(`platform.state().settings.wires`);

 const first=await shapes(), seen=new Set(); let few=99, most=0, overlap=0, out=0, off=0;
 const on=new Set(JSON.parse(await ev(`JSON.stringify(platform.state().settings.colors.filter(c=>c.enabled).map(c=>c.name))`)));
 for(let i=0;i<50;i++){ await click('random-board'); const text=await shapes(), l=JSON.parse(text); seen.add(text); few=Math.min(few,l.length); most=Math.max(most,l.length);
  if(l.some((a,i)=>l.some((b,j)=>j>i&&Math.abs(a.x-b.x)<a.w+b.w&&Math.abs(a.y-b.y)<a.h+b.h)))overlap++;
  if(l.some(s=>s.x-s.w<0||s.x+s.w>1280||s.y-s.h<0||s.y+s.h>720||(s.x-s.w)%80))out++; if(l.some(s=>!on.has(s.color)))off++; }
 ok(`50 drawings, all different`,seen.size===50,seen.size); ok(`${few} to ${most} shapes each`,few>=4&&most<=30); ok('none overlap',!overlap,overlap); ok('all inside, starting on a beat',!out,out); ok('only colors that are on',!off,off);
 for(let i=0;i<50;i++)await click('undo-board'); ok('undo goes back to the first one',await shapes()===first);
 let missed=0, silent=0, all=0; for(let i=0;i<6;i++){ await click('random-board'); await sleep(1100);
  const want=new Set(JSON.parse(await shapes()).map(s=>s.color)), got=new Set(JSON.parse(await ev(`JSON.stringify(platform.inView())`))); for(const c of want){all++;if(!got.has(c))missed++;}
  let loud=0; for(let k=0;k<12;k++){loud=Math.max(loud,await ev(`(()=>{const a=new Float32Array(2048);${D}.synth.meter.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))})()`));await sleep(130)} if(loud<.003)silent++; if(i<3)await shot('canvas'+i); }
 ok(`every color drawn is found (${all})`,!missed,missed); ok('every drawing makes sound',!silent,silent);

 const wiresTest=async(name,n)=>{ const was=await code(), got=new Set(); let wrong=[], absent=0, same=0, sizes=new Set();
  for(let i=0;i<n;i++){ await click('wires-random'); let c; for(let k=0;k<40;k++){await sleep(15);c=await code();if(c.startsWith('# Made up')&&!got.has(c))break;} got.add(c);
   const r=await ev(`platform.api('POST','/api/wires',{code:platform.state().settings.wires}).then(r=>JSON.stringify(r.errors))`); if(r!=='[]')wrong.push(c+r);
   const l=c.split('\n').slice(1); sizes.add(l.length); if(new Set(l.map(x=>x.split(' -> ')[1].split(' ')[0])).size!==l.length)same++; if(!(await ev(`document.getElementById('wires-absent').hidden`)))absent++; }
  ok(`${name}: ${n} sets, all different`,got.size===n,got.size); ok(`${name}: all read without mistakes`,!wrong.length,wrong.slice(0,2).join('\n')); ok(`${name}: 3 to 5 wires`,[...sizes].every(s=>s>=3&&s<=5),[...sizes]);
  ok(`${name}: each changes something else`,!same,same); ok(`${name}: only colors in the picture`,!absent,absent); return was; };
 const was=await wiresTest('canvas',60); const last=await code(); await click('wires-random');await sleep(150);await click('wires-undo');await sleep(150); ok('undo brings the wires back',await code()===last);
 await ev(`document.getElementById('wires').open=true;document.getElementById('wires').scrollIntoView()`);await sleep(300);await shot('wires');
 await ev(`(()=>{const b=document.getElementById('beat-style')||[...document.querySelectorAll('select')].find(s=>s.closest('label')?.textContent.trim().startsWith('Beat'));b.selectedIndex=1;b.dispatchEvent(new Event('input',{bubbles:true}));b.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 ok('the beat is on',await ev(`platform.state().settings.beat.style!=='off'`)); let drums=0; for(let i=0;i<40;i++){await click('wires-random');await sleep(60);if((await code()).includes('beat.'))drums++;} ok('with a beat, some wires play it',drums>5,drums);
 await click('start');await sleep(2500);await wiresTest('camera',30);
 ok('no errors on the page',!errs.length,errs.join('\n'));
}catch(e){bad++;console.log('FAIL',e)} console.log('bad',bad); ch.kill(); process.exit(bad?1:0);
