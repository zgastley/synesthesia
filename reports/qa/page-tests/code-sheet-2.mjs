// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
import { spawn } from 'node:child_process'; import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
const S=process.argv[2], url=process.argv[3], [W,H]=(process.argv[4]||'1280x800').split('x').map(Number), tag=process.argv[5]||'desk';
const port=9400+Math.floor(Math.random()*400), prof=mkdtempSync(S+'/prof-');
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${prof}`,'--no-first-run','--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${S}/cam.mjpeg`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
try{
 let t; for(let i=0;i<200&&!t;i++){await sleep(200); try{t=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const wait=new Map(); const errs=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){wait.get(m.id)?.(m);} else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text); else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errs.push(m.params.entry.text)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;wait.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}); if(r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value};
 const click=async(x,y)=>{for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})};
 const clickEl=async s=>{const [x,y]=await ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);await click(x,y)};
 const shot=async n=>{const r=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(`${S}/${tag}-${n}.png`,Buffer.from(r.result.data,'base64'))};
 const tap=async(vx,vy)=>{const r=await ev(`(()=>{const r=overlay.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`);const fx=await ev('mirrored')?1-vx:vx;await click(r[0]+fx*r[2],r[1]+vy*r[3])};
 await cdp('Runtime.enable');await cdp('Log.enable');await cdp('Page.enable');
 await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});



 const D='platform.debug';const txt=q=>ev(`document.querySelector(${JSON.stringify(q)})?.textContent`);
 const set=(q,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(q)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'))})()`);
 const rows=()=>ev(`JSON.stringify([...document.querySelectorAll('#wires-list li')].map(l=>[...l.querySelectorAll('select')].map(s=>s.selectedOptions[0]?.text).join(' ')+' '+[...l.querySelectorAll('input')].map(i=>i.value).join('..')))`);
 const type=v=>ev(`(()=>{const e=document.getElementById('wires-code');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input'))})()`);
 const codeNow=()=>ev(`document.getElementById('wires-code').value`);
 await cdp('Page.navigate',{url});await sleep(1500);
 // The drawing and wires these steps were written for, with no beat.
 await ev(`(async()=>{const b=platform.board();platform.openDrawing(b.constructor.OLD_START,b.song);window.panel.use(await platform.api('PATCH','/api/settings',{beat:{style:'off',busy:0.6,swing:0,level:0.7},wires:'# Drag the picture fast:\\nplayhead.speed -> all.brightness 0.5..1\\n# Lift something green:\\ngreen.height -> blue.brightness'}))})()`);await sleep(600);


 const b64=readFileSync(S+'/photo.png').toString('base64');
 const open=(b,name)=>ev(`(async()=>{const u=Uint8Array.from(atob(${JSON.stringify(b)}),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([u],'${name}',{type:'image/png'}));const i=document.getElementById('photo-file');i.files=dt.files;i.dispatchEvent(new Event('change'))})()`);


 const T=q=>ev(`document.querySelector(${JSON.stringify(q)})?.innerText`), P=()=>ev(`(()=>{const y=${D}.synth;let q=0;if(y){const a=new Float32Array(2048);y.meter.getFloatTimeDomainData(a);for(const v of a)q+=v*v}return 'play "'+document.getElementById('play').textContent+'" paused '+${D}.paused+' head '+${D}.deck.head.toFixed(2)+' voices '+(y?.voices.size??'-')+' rms '+Math.sqrt(q/2048).toFixed(4)+' quiet "'+document.getElementById('quiet').textContent+'" seen '+[...document.querySelectorAll('#seen li')].map(l=>l.textContent+(l.classList.contains('sounding')?'*':'')).join(',')})()`);
 const key=async(k,code,v)=>{await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:v});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:v});await sleep(250)};
 const chip=async t=>{const ok=await ev(`(()=>{const b=[...document.querySelectorAll('.chip-btn')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));if(!b)return false;b.click();return true})()`);await sleep(500);return ok};

 const mouse=(type,x,y)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 const B=()=>ev(`(()=>{const b=${D}.board;return b.shapes.length+' shapes, picked '+(b.current?JSON.stringify(b.current):'none')})()`);
 const at=async(x,y)=>ev(`(()=>{const r=document.getElementById('overlay').getBoundingClientRect();return [r.x+${x}/1280*r.width,r.y+${y}/720*r.height]})()`);
 const drag=async(a,b,ms=500)=>{const p=await at(...a),q=await at(...b);await mouse('mousePressed',...p);const k=Math.round(ms/16);for(let i=1;i<=k;i++){await mouse('mouseMoved',p[0]+(q[0]-p[0])*i/k,p[1]+(q[1]-p[1])*i/k);await sleep(16)}await mouse('mouseReleased',...q)};

 const pick=n=>ev(`[...document.querySelectorAll('#scenes [data-scene]')].find(b=>b.textContent==='${n}').click()`);
 const K=()=>ev(`['chords','style','timing','repeat','scan'].map(i=>{const e=document.getElementById(i);return i+'='+e.selectedOptions[0]?.text+(e.disabled?' (off)':'')}).join(', ')`);
 const said=async()=>(await T('#scene-about'))+' || '+(await T('#scene-tools')).replace(/\n/g,' | ');

 const V=i=>ev(`(()=>{const e=document.getElementById('${i}');return e.value+(e.disabled?' off':'')+' '+(e.selectedOptions?.[0]?.text||'')})()`);
 const tops=()=>ev(`['knobs','colors-card','wires'].map(i=>Math.round(document.getElementById(i).getBoundingClientRect().top)).join()`);
 const bpm=v=>ev(`(()=>{const e=document.querySelector('[data-path="tempo.bpm"]');e.value=${v};for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()`);


 let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+n+(c?'':' '+x))};
 const all=()=>ev('JSON.stringify(platform.everything())');
 const put=async v=>{await ev(`document.getElementById('wires-code').focus()`);await type(v);await sleep(750)};const blur=async()=>{await ev('document.activeElement.blur()');await sleep(250)};
 const errsNow=()=>ev(`[...document.querySelectorAll('#wires-errors li')].map(l=>l.textContent).join(' | ')`);
 const sub1=(s,a,b)=>{if(!s.includes(a))throw new Error('not in text: '+a);return s.replace(a,b)};
 await sleep(500);await ev(`document.getElementById('wires').open=true;document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await sleep(300);
 const first=await codeNow();writeFileSync(S+'/sheet.txt',first);console.log(first.split('\n').length+' lines');await shot('code');

 const st=x=>ev('(e=>('+x+'))(platform.everything())');const chg=x=>ev(`(async()=>{const s=platform.everything();${x};await platform.change(s)})()`);
 const line=async re=>(await codeNow()).split('\n').find(l=>re.test(l));
 // put the caret after some text, and type with real keys
 const caret=async(txt,del=0)=>{await ev(`(()=>{const b=document.getElementById('wires-code');b.focus();const i=b.value.indexOf(${JSON.stringify(txt)})+${txt.length};b.setSelectionRange(i-${del},i)})()`)};
 const keys=async s=>{for(const c of s){await cdp('Input.insertText',{text:c});await sleep(25)}};
 await caret('circle red at 645,260 size 124x124',7);await keys('1');await sleep(700);await keys('20');await sleep(700);ok('1 size typed slowly',(await line(/645,260/))==='circle red at 645,260 size 120'&&await st('e.shapes[5].w')===60,await line(/645,260/));await blur();ok('1 and stays',(await line(/645,260/)).endsWith('size 120'));
 await put(sub1(await codeNow(),'tempo = 90','tempo = 95 # my note'));await blur();await sleep(300);await cdp('Page.navigate',{url:url+'?r=1'});await sleep(2200);ok('2 note lasts a reload',(await codeNow()).includes('tempo = 95 # my note'));
 await put(sub1(await codeNow(),'circle yellow','circle yelow'));await chg("s.shapes[4].x=500;s.shapes.push({kind:'star',color:'Blue',x:700,y:500,w:70,h:70})");await sleep(300);const mid=await codeNow();ok('3 page changes reach a broken text',mid.includes('yelow')&&mid.includes('circle red at 500,390')&&mid.includes('star blue at 700,500'),mid.slice(mid.indexOf('[canvas]'),mid.indexOf('[band]')));
 await put(mid.replace('yelow','yellow'));ok('3 and stay when fixed',await st('e.shapes.length+","+e.shapes[4].x')==='12,500');await blur();
 await ev(`[...document.querySelectorAll('#scenes button')].at(-1).click()`);await sleep(300);await blur();await put(sub1(await codeNow(),'echo = 100%','echo = oops'));await bpm(97);await sleep(400);ok('knob changes a broken text',(await line(/^tempo =/))==='tempo = 97 # my note'&&(await codeNow()).includes('oops'),await line(/^tempo =/));
 await chip('Update');await sleep(300);ok('4 update keeps the notes',(await ev(`JSON.parse(localStorage['chromesthesia-scenes'])['Scene 1'].notes||''`)).includes('# my note'));
 await put((await codeNow()).replace('oops','50%'));await sleep(200);await chg("s.settings.tempo.bpm=133;s.room='Rain'");await sleep(300);ok('5 no undo over later changes',await ev(`document.getElementById('wires-undo').hidden`)&&await st('e.echo')===.5);
 await blur();await put(sub1(await codeNow(),'chords = Imaj7 IVmaj7','chords = I #IV V # hm'));ok('6 #IV',await st('e.settings.compose.progression')==='I #IV V',await errsNow());await blur();await bpm(99);await sleep(300);ok('6 stays put',(await line(/^chords =/))==='chords = I #IV V # hm',await line(/^chords =/));
 await put((await codeNow()).replace(/chords = .*/,'chords = zzz'));console.log('    ',await errsNow());ok('9 bad chords',await st('e.settings.compose.progression')==='I #IV V');await put((await codeNow()).replace('chords = zzz','chords = C G'));await blur();
 await put((await codeNow()).replace('repeat_beats = 0','repeat_beats = 2').replace('shortest_gap_ms = 150','shortest_gap_ms = 160'));ok('7 follows says no',await st('e.settings.play.repeat_sync')===false);await put((await codeNow()).replace('repeat_beats = 2','repeat_beats = 1'));ok('7 alone turns it on',await st('e.settings.play.repeat_sync')===true);await blur();
 await put(sub1(await codeNow(),'green.height','green.heigh'));await ev(`document.querySelector('#wires-snippets button').click()`);await sleep(500);const sn=await ev(`document.querySelector('#wires-snippets button').textContent`);ok('8 snippet joins',(await codeNow()).includes(sn)&&(await codeNow()).includes('green.heigh '),(await codeNow()).slice(0,500));await put((await codeNow()).replace('green.heigh ','green.height '));ok('8 and stays',(await st('e.settings.wires')).includes(sn)&&(await st('e.settings.wires')).includes('green.height '));await blur();
 for(const [a,b] of [[/bars_per_chord = .*/,'bars_per_chord = 99999999999999'],[/mpe = .*/,'mpe = constructor'],[/red.lab = .*/,'red.lab = 1e9 0 0 -5 1e99'],[/^red = .*/m,'red = constructor']]){const was=await codeNow();await put(was.replace(a,b));ok(b+' → '+await errsNow(),!!(await errsNow()));await put(was);await blur()}
 await chg("s.settings.compose.progression=''");await put(sub1(await codeNow(),'key = C4','key = D4'));ok('no chords is fine',!(await errsNow())&&await st('e.settings.harmony.root')===62);await blur();
 // random: page changes and text edits, some broken for a while, mixed together
 const r=await ev(`(async()=>{let seed=7;const R=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n;const box=document.getElementById('wires-code');const wait=ms=>new Promise(r=>setTimeout(r,ms));const type=v=>{box.value=v;box.dispatchEvent(new Event('input'))};
  const F={tempo:[s=>s.settings.tempo.bpm,(s,v)=>{s.settings.tempo.bpm=v},()=>60+R(100)],echo:[s=>Math.round(s.echo*100)+'%',(s,v)=>{s.echo=parseInt(v)/100},()=>R(200)+'%'],shortest_gap_ms:[s=>s.settings.play.gap_ms,(s,v)=>{s.settings.play.gap_ms=v},()=>R(900)],'melody.octave':[s=>s.settings.band.parts.lead.octave,(s,v)=>{s.settings.band.parts.lead.octave=v},()=>R(6)-2]};
  const bad=[];let edits=0;for(let k=0;k<45;k++){const want=platform.everything();box.focus();const names=Object.keys(F);const a=names[R(4)],b=names[(names.indexOf(a)+1+R(3))%4];const va=F[a][2](),vb=F[b][2]();const broken=R(2);const i=R(want.shapes.length);
   let v=box.value.replace(new RegExp('^'+a.replace('.','\\\\.')+' = .*','m'),a+' = '+(broken?'?':va));type(v);if(R(2))await wait(450);
   {const s=platform.everything();F[b][1](s,vb);if(R(2))s.shapes[i].x=100+R(1000);else if(s.shapes.length<20)s.shapes.splice(i,0,{kind:'circle',color:'Cyan',x:100+R(1000),y:300,w:60,h:60});else s.shapes.splice(i,1);await platform.change(s);want.shapes=platform.everything().shapes;F[b][1](want,vb)}
   await wait(480);if(broken){type(box.value.replace(new RegExp('^'+a.replace('.','\\\\.')+' = .*','m'),a+' = '+va));await wait(480)}F[a][1](want,va);if(R(3)===0)box.blur();await wait(60);const is=platform.everything();edits++;for(const n of names)if(String(F[n][0](is))!==String(F[n][0](want)))bad.push(k+' '+n+' '+F[n][0](is)+' not '+F[n][0](want));if(JSON.stringify(is.shapes)!==JSON.stringify(want.shapes))bad.push(k+' shapes');box.blur();await wait(60);const lines=box.value.split('\\n').filter(l=>/ at .* size /.test(l)&&l[0]!=='#');if(lines.length!==is.shapes.length)bad.push(k+' lines '+lines.length+' for '+is.shapes.length)}return edits+' mixed edits, wrong: '+(bad.slice(0,8).join('; ')||'none')})()`);
 console.log(r);if(!r.endsWith('none'))bad++;
 console.log(bad+' failed');
 console.log('errors:',errs.length?errs:'none'); ws.close();
}finally{ch.kill()}
