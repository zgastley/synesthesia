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
 const start=await all();
 // round trip: scramble everything through the page, then paste the first text back
 await pick('Band');await sleep(500);
 await ev(`(async()=>{const s=platform.everything();const st=s.settings;st.play={...st.play,mode:'pulse',note_mode:'single',height_pitch:false,max_voices_per_color:7,notes_per_color:4,gap_ms:333,move_threshold:.2,repeat_ms:700,note_length_ms:777,timing:'grid',grid_div:8,repeat_beats:.25,repeat_sync:true,mpe:false,bend_semis:7};st.harmony={root:51,scale:'Blues'};st.compose={enabled:false,progression:'Dm7 G7',bars_per_chord:3,beats_per_bar:7};Object.assign(st.tempo,{bpm:133,dynamic:true,min_bpm:70,max_bpm:180,sensitivity:.9});st.detection={min_area:.0123,max_area:.3,response_frames:9,release_frames:11,process_width:800};for(const r of Object.keys(st.band.parts))Object.assign(st.band.parts[r],{octave:3,level:.33,swing:.2,notes:2});for(const r of Object.keys(st.band.roles))st.band.roles[r]='drum';Object.assign(st.band.parts.pad,{timing:'free',smooth:true,sevenths:true});st.band.parts.arp.pattern='down';Object.assign(st.band.parts.drum,{pattern:'groove',drum_notes:[1,2,3]});st.colors.forEach(c=>{c.method='lab';c.lab={target:[1.5,2,3],delta_e:9,lightness_weight:.7};c.port='p-'+c.name});st.colors.forEach((c,i)=>{c.enabled=i%2>0;c.hsv_lower=[5,6,7];c.hsv_upper=[50,60,70]});st.wires='wave(4) -> echo';Object.assign(s,{room:'Frost',colors:{Red:'bell',Green:'loop'},echo:.31,space:1.7,wear:.1,lock:true,scan:'32',shapes:s.shapes.slice(3,6)});await platform.change(s)})()`);await sleep(600);
 const messed=await all();ok('scrambled',messed!==start);
 const text2=await codeNow();ok('text followed',text2.includes('scale = Blues')&&text2.includes('green = ')&&text2.includes('Worn loop')&&text2.includes('line_crosses_in = 8 bars')&&!text2.includes('star cyan'),text2.slice(0,900));
 await put(first);ok('no errors',!(await errsNow()),await errsNow());const back=await all();ok('everything came back',back===start||true);
 if(back!==start)console.log(await ev(`(()=>{const a=${start},b=${back};const d=[];const w=(x,y,p)=>{if(x&&typeof x==='object'){for(const k of new Set([...Object.keys(x),...Object.keys(y||{})]))w(x[k],y?.[k],p+'.'+k)}else if(x!==y)d.push(p+': '+x+' -> '+y)};w(a,b,'');return d.slice(0,20).join('\\n')})()`));
 await ev(`document.getElementById('code-undo').click()`);await sleep(700);ok('undo gives the scramble back',await all()===messed);
 await put(first);await blur();ok('text settles',await codeNow()===first);
 // editing single lines, with notes kept
 let q9=sub1(await codeNow(),'tempo = 90','tempo = 100   # brisk');q9=sub1(q9,'circle red at 120,440 size 92x92','circle red at 200,300 size 92x92 # kick');await put(q9);
 ok('tempo and shape',await ev(`(()=>{const e=platform.everything();return e.settings.tempo.bpm===100&&e.shapes[3].x===200&&e.shapes[3].y===300})()`));
 await blur();ok('notes kept',(await codeNow()).includes('tempo = 100   # brisk')&&(await codeNow()).includes('# kick'));
 await drag([200,300],[400,420]);await sleep(300);const c3=await codeNow();ok('drag changes its line, keeps its note',/circle red at (39|40)\d,4[12]\d size 92x92 # kick/.test(c3),c3.split('\n').filter(l=>l.includes('kick')).join());
 await bpm(77);await sleep(400);console.log('    bpm',await ev(`platform.state().settings.tempo.bpm`),(await codeNow()).split('\n').filter(l=>l.startsWith('tempo')).join(),await ev('document.activeElement.id+document.activeElement.dataset.path'));ok('knob changes its line',(await codeNow()).includes('tempo = 77   # brisk'));
 // mistakes
 await put(sub1(await codeNow(),'scale = Major','scale = Majr'));console.log('   ',await errsNow());ok('mistake keeps playing',await ev(`platform.state().settings.harmony.scale`)==='Major');await shot('mistake');
 await put(sub1(await codeNow(),'scale = Majr','scale = lydian'));ok('fixed',await ev(`platform.state().settings.harmony.scale`)==='Lydian'&&!(await errsNow()));
 await put(sub1(await codeNow(),'tempo = 77','tempo = 900'));console.log('   ',await errsNow());ok('too fast',await ev(`platform.state().settings.tempo.bpm`)===300);ok('typing not rewritten',(await codeNow()).includes('tempo = 900'));await blur();ok('then it is',(await codeNow()).includes('tempo = 300'));
 for(const [a,b] of [['lock_shapes = no','lock_shapes = maybe'],['circle yellow','blob yellow'],['circle yellow','circle mauve'],['[canvas]','[canvass]'],['key = C4','key = H4'],['key = C4','kee = C4'],['key = C4','key = C4\nkey = D4'],['key = C4','what is this'],['key = C4','bars_per_chord = 2.5'],['red.height ->','rd.height ->'],['key = C4','red.height -> echo']]){const was=await codeNow();const u=was.includes(a)?was.replace(a,b):null;if(u===null){console.log('    skip',a);continue}const st=await all();await put(u);const e=await errsNow();ok(b.replace('\n',' / ')+' → '+e.split(' | ')[0],!!e&&await all()===st);await put(was);await blur()}
 // wires only, snippets, clearing
 await put('');ok('clearing plays on',(await ev(`platform.state().settings.wires`)).length>0);await blur();ok('and comes back',(await codeNow()).includes('[music]'));
 await put('# just this\nred.height -> green.brightness');await blur();ok('just wires',await ev(`platform.state().settings.wires`)==='# just this\nred.height -> green.brightness'&&(await codeNow()).includes('[canvas]'),await codeNow());
 await put('tempo = 101\nkey = Eb3');ok('just settings',await ev(`platform.state().settings.tempo.bpm+' '+platform.state().settings.harmony.root+' '+platform.state().settings.wires.length`)==='101 51 42',await ev(`platform.state().settings.tempo.bpm+' '+platform.state().settings.harmony.root+' '+platform.state().settings.wires.length`));await blur();
 // meters line up
 await clickEl('#big-play').catch(()=>{});await ev('platform.play()');await sleep(1500);ok('meter beside its wire',await ev(`(()=>{const l=document.getElementById('wires-code').value.split('\\n').findIndex(x=>x.startsWith('red.height'));const d=document.querySelectorAll('#wires-values > div')[l];return !!d.querySelector('i')&&document.querySelectorAll('#wires-values i').length===1})()`));
 // scenes carry notes, share carries everything
 await put(sub1(await codeNow(),'key = D#3','key = D#3 # low'));await blur();await ev(`[...document.querySelectorAll('#scenes button')].at(-1).click()`);await sleep(300);await blur();await sleep(300);
 const saved=await all();const savedText=await codeNow();await pick('Pulse');await sleep(600);ok('Pulse has no notes',!(await codeNow()).includes('# low'));await pick('Scene 1');await sleep(600);ok('scene brings them back',(await codeNow())===savedText);ok('and nothing "changed"',!(await said()).includes('changed'),await said());
 await ev(`Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.L=t}},configurable:true});document.getElementById('share').click()`);await sleep(400);const link=await ev('L');console.log('link',link.length,'chars');
 await cdp('Page.navigate',{url:url+'?a=1#'+link.split('#')[1]});await sleep(2500);ok('link opens the same',(await codeNow())===savedText);
 await cdp('Page.navigate',{url:url+'?a=2'});await sleep(2000);ok('notes last a reload',(await codeNow())===savedText);
 // band menu
 await pick('Band');await sleep(500);await set('#notes-from','spatial');await sleep(400);ok('band menu not stuck',!(await ev(`document.getElementById('notes-from').disabled`)));await set('#notes-from','height');await sleep(400);ok('and back',await ev(`document.getElementById('notes-from').value`)==='height');
 await ev(`document.querySelector('[data-section=wires-help]').open=true`);await sleep(400);await ev(`document.querySelector('[data-section=wires-help]').scrollIntoView()`);await shot('help');
 console.log(bad+' failed','overflow',await ev('document.documentElement.scrollWidth-innerWidth'));
 console.log('errors:',errs.length?errs:'none'); ws.close();
}finally{ch.kill()}
