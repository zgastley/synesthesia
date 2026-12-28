// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Wires things up in the patch bay with a finger, on a phone-sized screen.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [,,S,url,size='390x844',tag='pw']=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*9000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(w,y,m='')=>{if(!y)bad++;console.log(y?'ok  ':'FAIL',w,m)};
try{
 let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 for(const d of ['Runtime','Page'])await cdp(d+'.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:2,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
 const touch=(type,...p)=>cdp('Input.dispatchTouchEvent',{type,touchPoints:p.length?[{x:p[0],y:p[1]}]:[]});
 const tapAt=async([x,y])=>{await touch('touchStart',x,y);await sleep(40);await touch('touchEnd');await sleep(450)};
 const swipe=async([x,y],dy)=>{await touch('touchStart',x,y);for(let i=1;i<=10;i++){await touch('touchMove',x,y+dy*i/10);await sleep(16)}await touch('touchEnd');await sleep(500)};
 const shot=async n=>{const r=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from(r.result.data,'base64'))};
 const wires=()=>ev('platform.state().settings.wires');const set=async v=>{await ev(`(async()=>{window.panel.use(await platform.api('PATCH','/api/settings',{wires:${JSON.stringify(v)}}))})()`);await sleep(500)};
 const node=(side,name)=>`[...document.querySelectorAll('.patch-side.${side} .node')].find(n=>n.querySelector('.name').innerText.trim()==='${name}')`;
 const at=(e)=>ev(`(()=>{const r=(${e}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
 const dot=(side,name)=>at(node(side,name)+`.querySelector('.head .jack')`);
 const see=(side,name,y=.62)=>ev(`(()=>{const r=${node(side,name)}.getBoundingClientRect();scrollBy(0,r.y-innerHeight*${y})})()`).then(()=>sleep(250));
 await cdp('Page.navigate',{url});await sleep(2000);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);

 await ev(`document.getElementById('play').click();document.getElementById('wires').open=true`);await set('');
 ok('the patch bay shows',await ev(`!!document.querySelector('.patch-bay')?.offsetWidth&&!document.querySelector('#wires [data-view=patch]').hidden`));
 ok('nothing is wider than the screen',await ev('document.documentElement.scrollWidth')<=W);
 const fit=await ev(`(()=>{const b=document.querySelector('.patch-bay').getBoundingClientRect(),n=[...document.querySelectorAll('.patch-bay .node')].map(e=>e.getBoundingClientRect());return {gap:Math.round(Math.min(...n.filter(r=>r.x>b.x+b.width/2).map(r=>r.x))-Math.max(...n.filter(r=>r.x<b.x+b.width/2).map(r=>r.right))),node:Math.round(n[0].width),cut:[...document.querySelectorAll('.patch-bay .name')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.innerText)}})()`);
 ok('room between the columns',fit.gap>=40,JSON.stringify(fit));ok('no name is cut off',!fit.cut.length,fit.cut.join());
 const j=await ev(`(()=>{const r=document.querySelector('.jack').getBoundingClientRect();return [r.width,r.height]})()`);ok('dots are big enough for a finger',j[0]>=44&&j[1]>=34,j.join('x'));
 await see('in','Red');await shot('bay');
 // Tap, then tap.
 await tapAt(await dot('in','Red'));ok('a tap picks up a wire',await ev(`!!document.querySelector('.loose')`));await shot('armed');const cap=()=>ev(`(()=>{const c=document.querySelector('.patch-say'),r=c.getBoundingClientRect();return [c.innerText,r.y<innerHeight&&r.bottom<=innerHeight+1&&r.y>0]})()`);let said=await cap();ok('it says so on the screen',/picked up/.test(said[0])&&said[1],said.join(' '));
 await see('out','Echo');await tapAt(await dot('out','Echo'));ok('a tap puts it down',/^red\.\w+ -> echo/.test(await wires()),await wires());said=await cap();ok('it says what was joined, on the screen',/connected/.test(said[0])&&said[1],said.join(' '));await shot('made');await ev(`[...document.querySelectorAll('.patch-say .btn')].find(b=>b.textContent==='Undo').click()`);await sleep(400);ok('Undo there takes it back',await wires()==='',await wires());
 // Tap, scroll with a finger, tap.
 await set('');await see('in','Red');await tapAt(await dot('in','Red'));const y0=await ev('scrollY');await swipe(await at(node('in','Blue')+`.querySelector('.name')`),-90);
 ok('a swipe on a box scrolls',await ev('scrollY')>y0+30,`${y0} to ${await ev('scrollY')}`);ok('and the wire waits',await ev(`!!document.querySelector('.loose')`)&&await wires()==='');
 await see('out','Tempo');await tapAt(await dot('out','Tempo'));ok('then it joins',/^red\.\w+ -> tempo/.test(await wires()),await wires());
 // Tapping nothing drops it.
 await set('');await see('in','Red');await tapAt(await dot('in','Red'));await tapAt(await at(`document.querySelector('.patch-say')`));ok('a tap on nothing drops it',!await ev(`!!document.querySelector('.loose')`)&&await wires()==='');
 // Drag.
 await see('in','Red');let a=await dot('in','Red'),b=await dot('out','Red');await touch('touchStart',...a);for(let i=1;i<=12;i++){await touch('touchMove',a[0]+(b[0]-a[0])*i/12,a[1]+(b[1]-a[1])*i/12);await sleep(20)}await shot('drag');await touch('touchEnd');await sleep(500);
 ok('dragging works too',/^red\.\w+ -> red\./.test(await wires()),await wires());
 // Drag to the bottom edge: the page follows.
 await see('in','Orange',.8);a=await dot('in','Orange');const y1=await ev('scrollY');await touch('touchStart',...a);for(let i=1;i<=8;i++){await touch('touchMove',a[0]+5*i,a[1]+(H-20-a[1])*i/8);await sleep(20)}await sleep(500);ok('holding it at the edge scrolls',await ev('scrollY')>y1+40,`${y1} to ${await ev('scrollY')}`);const had=await wires();await touch('touchMove',W/2,H-120);await sleep(60);await touch('touchCancel');await sleep(300);ok('a drag the phone takes away changes nothing',await wires()===had&&!await ev(`!!document.querySelector('.loose')`));
 // Open a box, and use what's inside.
 await set('');await see('in','Red');await tapAt(await at(node('in','Red')+`.querySelector('.name')`));ok('a tap on a name opens it',await ev(node('in','Red')+`.classList.contains('open')`));await shot('open');
 await tapAt(await at(node('in','Red')+`.querySelectorAll('.sock')[2].querySelector('.jack')`));await see('out','Echo');await tapAt(await dot('out','Echo'));const inner=await wires();ok('what is inside connects',/^red\.\w+ -> echo/.test(inner),inner);
 // Tap a wire.
 await see('out','Echo');const mid=`(()=>{const p=document.querySelector('.cable .hit'),q=p.getPointAtLength(p.getTotalLength()/2),m=p.getScreenCTM();return [q.x*m.a+m.e,q.y*m.d+m.f]})()`;await tapAt(await ev(mid));const edits=()=>ev(`!!document.querySelector('#wires .wire-edit')?.offsetWidth`);ok('a tap on a new wire closes its settings',!await edits());await see('out','Echo');await tapAt(await ev(mid));ok('and another opens them',await edits());await ev(`document.querySelector('.wire-edit').scrollIntoView({block:'end'})`);await sleep(200);await shot('edit');
 const wide=await ev(`[...document.querySelectorAll('#wires *')].filter(e=>e.offsetWidth&&e.getBoundingClientRect().right>${W}).map(e=>e.tagName+'.'+(e.className.baseVal??e.className)+' '+Math.round(e.getBoundingClientRect().right)).slice(0,6).join(' | ')`);ok('the settings fit the screen',!wide&&await ev('innerWidth')===W,wide);
 await ev(`document.getElementById('wires-patch').scrollIntoView();scrollBy(0,-150)`);await sleep(200);ok('nothing in the patch bay covers the picture',await ev(`(()=>{const s=document.getElementById('screen').getBoundingClientRect(),b=[...document.querySelectorAll('.patch-tools .btn, .jack')].map(e=>e.getBoundingClientRect()).filter(r=>r.y>s.y&&r.bottom<s.bottom);return b.every(r=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#screen'))})()`));
 ok('no errors',!errs.length,errs.join());
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
