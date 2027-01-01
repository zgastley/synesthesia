// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// A color can have the name of a setting and the Code view still reads and writes both, and ready-made chords bring the scale they were written in.
import {spawn} from 'node:child_process';import {writeFileSync,mkdtempSync} from 'node:fs';
const [,,S,url,size,tag]=process.argv,[W,H]=size.split('x').map(Number),port=17000+Math.floor(Math.random()*8000),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(S+'/prof-')}`,'--no-first-run','--mute-audio','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
let bad=0;const ok=(what,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',what,yes?'':more)};
try{let t;for(let i=0;i<200&&!t;i++){await sleep(200);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map(),errs=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w.get(m.id)?.(m);else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description)};
 const cdp=(method,params={})=>new Promise(r=>{const i=++id;w.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async x=>{const r=await Promise.race([cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}),sleep(15000)]);if(!r)throw Error('the page doesn’t answer: '+x.slice(0,80));if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:W<700});

 await cdp('Page.navigate',{url});await sleep(2500);
 const text=()=>ev(`document.getElementById('wires-code').value`),line=(t,section,key)=>t.split(/^(?=\[)/m).find(x=>x.startsWith(`[${section}]`))?.match(new RegExp(`^${key} = (.*)$`,'m'))?.[1];
 const wrong=()=>ev(`[...document.querySelectorAll('#wires-errors li')].map(l=>l.textContent).join(' | ')`);
 const write=async t=>{await ev(`(()=>{const e=document.getElementById('wires-code');e.focus();e.value=${JSON.stringify(t)};e.dispatchEvent(new Event('input'))})()`);await sleep(1100);await ev('document.activeElement.blur()');await sleep(400)};
 const swap=(t,section,key,to)=>t.split(/^(?=\[)/m).map(x=>x.startsWith(`[${section}]`)?x.replace(new RegExp(`^${key} = .*$`,'m'),`${key} = ${to}`):x).join('');
 const color=n=>ev(`platform.state().settings.colors.find(c=>c.name==='${n}')?.enabled`),sound=()=>ev('platform.state().sound.shape');
 await ev(`document.getElementById('code-card').hidden&&document.getElementById('code-open').click()`);await sleep(500);
 await ev(`(async()=>{const s=platform.state().settings,c=(name,rgb)=>({name,rgb,taught:true,enabled:true,port:name,cc_port:'',method:'hsv',hsv_lower:[0,60,60],hsv_upper:[10,255,255],lab:{target:[50,20,20],delta_e:12,lightness_weight:.5}});panel.use(await platform.api('PATCH','/api/settings',{colors:[...s.colors,c('Shape',[230,120,90]),c('Key',[120,90,230])]}))})()`);await sleep(900);
 let c=await text();
 ok('a color called Shape and the sound’s shape each have their line',line(c,'sound','shape')==='100%'&&/^on/.test(line(c,'colors','shape')||''),`${line(c,'sound','shape')} / ${line(c,'colors','shape')}`);
 ok('and Key, and the music’s key',/^[A-G]/.test(line(c,'music','key')||'')&&/^on/.test(line(c,'colors','key')||''),`${line(c,'music','key')} / ${line(c,'colors','key')}`);
 await write(swap(c,'sound','shape','40%'));ok('the sound’s can be changed',await sound()===.4&&await color('Shape')&&!await wrong(),`${await sound()} ${await wrong()}`);
 c=await text();await write(swap(c,'colors','shape','off'));ok('and the color’s',await color('Shape')===false&&await sound()===.4&&!await wrong(),`${await color('Shape')} ${await sound()} ${await wrong()}`);
 c=await text();await write(swap(c,'music','key','D4'));c=await text();ok('the key too, with the color left on',line(c,'music','key')==='D4'&&await color('Key')&&!await wrong(),`${line(c,'music','key')} ${await wrong()}`);
 // changed on the page while the text is open
 await ev(`(()=>{const e=document.getElementById('shape');e.value=.7;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()`);await sleep(900);c=await text();ok('a change on the page is written in the right place',line(c,'sound','shape')==='70%'&&/^off/.test(line(c,'colors','shape')||''),`${line(c,'sound','shape')} / ${line(c,'colors','shape')}`);
 await write(c.replace(/^shape = off.*$/m,m=>m+'\nshape = on'));ok('the same line twice is still a mistake',/already on line/.test(await wrong()),await wrong());await write(c);
 const offers=s=>ev(`(()=>{const t=${JSON.stringify(s)};return window.suggest.at(t,t.length)?.hint||JSON.stringify(window.suggest.at(t,t.length)?.items.slice(0,2).map(i=>i.text))})()`);
 const [a,b]=[await offers('[sound]\nshape = '),await offers('[colors]\nshape = ')];ok('suggestions are for the one that’s being written',a!==b&&/%|percent/.test(a)&&/on/.test(b),a+' / '+b);
 // a few lines without a section are settings first
 await write('shape = 55%');ok('a line by itself is the setting',await sound()===.55&&!await wrong(),`${await sound()} ${await wrong()}`);
 // chords
 const pick=async v=>{await ev(`(()=>{const e=document.getElementById('chords');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'))})()`);await sleep(500);return ev('platform.state().settings.harmony.scale+" "+platform.state().settings.compose.progression')};
 const all=await ev(`[...document.getElementById('chords').options].map(o=>o.value).filter(v=>/^[#b]?[iv]/i.test(v))`),off=[];for(const v of all){const got=await pick(v);if(got!==(v.startsWith('i ')?'Minor ':'Major ')+v)off.push(got)}
 ok('ready-made chords come with their scale',all.length>6&&!off.length,off.join(' | '));
 ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill('SIGKILL')}process.exit(bad?1:0);
