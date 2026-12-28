// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Suggestions while writing code, with real key presses.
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
 const codes={Enter:13,Tab:9,Escape:27,ArrowUp:38,ArrowDown:40,ArrowLeft:37,Backspace:8,' ':32};
 const key=async(k,modifiers=0,wait=250)=>{for(const type of [k==='Enter'?'keyDown':modifiers||k!==' '?'rawKeyDown':'keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:k,code:k===' '?'Space':k,windowsVirtualKeyCode:codes[k],modifiers,...(type==='keyDown'?{text:k==='Enter'?'\r':k}:{})});await sleep(wait)};
 const type=async t=>{for(const c of t){await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:c,text:c});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:c})}await sleep(200)};
 const B=`document.getElementById('wires-code')`,L=`document.getElementById('suggest')`;
 const items=()=>ev(`${L}.hidden?null:[...${L}.children].map(l=>(l.querySelector('b')||l).textContent)`);
 const picked=()=>ev(`${L}.querySelector('[aria-selected=true] b')?.textContent??null`);
 const line=()=>ev(`(()=>{const b=${B},v=b.value,i=b.selectionStart;return v.slice(v.lastIndexOf('\\n',i-1)+1,(v.indexOf('\\n',i)+1||v.length+1)-1)})()`);
 const lines=()=>ev(`${B}.value.split('\\n').length`);
 // put the caret after some text, or at the end of the line it's on
 const caret=async(after,eol=true)=>{if(await items())await key('Escape');await ev(`(()=>{const b=${B};b.focus();let i=b.value.indexOf(${JSON.stringify(after)});if(i<0)throw Error('no '+${JSON.stringify(after)});i+=${after.length};if(${eol}){const e=b.value.indexOf('\\n',i);i=e<0?b.value.length:e}b.setSelectionRange(i,i)})()`);await sleep(150)};
 const set=()=>ev(`platform.state().settings`);const has=(a,...x)=>!!a&&x.every(y=>a.includes(y));
 await ev(`document.getElementById('code-open').click()`);await sleep(900);
 // a wire, from nothing
 await caret('[wires]');await key('Enter');ok('Enter is a new line',await items()===null);const n=await lines();
 await type('y');ok('a color',(await items())?.[0]==='yellow'&&await picked()==='yellow',await items());await shot('wire');await key('Tab');ok('then what it does',await line()==='yellow.'&&has(await items(),'height','appears'),[await line(),await items()]);
 ok('not two-color readings after one color',!has(await items(),'touch'));
 await type('he');await key('Enter');ok('then the arrow, and what changes',await line()==='yellow.height -> '&&has(await items(),'echo','beat.fill','all','yellow'),[await line(),await items()]);
 await type('beat.f');ok('names with a dot',(await items())?.[0]==='beat.fill',await items());await key('Escape');ok('Escape only closes it',await items()===null&&await line()==='yellow.height -> beat.f');
 for(let i=0;i<6;i++)await key('Backspace',0,30);await type('ech');await key('Enter');ok('taken',await line()==='yellow.height -> echo',await line());ok('no line was added',await lines()===n);await sleep(900);
 ok('and it plays',(await set()).wires.includes('yellow.height -> echo'));
 await key('Enter');ok('the next Enter is a new line',await lines()===n+1&&await items()===null);
 await type('touch');await key('Tab');ok('two colors',await line()==='touch('&&has(await items(),'yellow'),[await line(),await items()]);await type('yel');await key('Tab');ok('the second is another one',await line()==='touch(yellow, '&&!has(await items(),'yellow'),[await line(),await items()]);
 const second=(await items())?.[0];await type(second.slice(0,3));await key('Tab');ok('closed, with an arrow',await line()===`touch(yellow, ${second}) -> `,await line());await type('all.');ok('a color’s changes only',has(await items(),'pitch')&&!has(await items(),'echo'),await items());await type('bri');await key('Enter');await sleep(900);ok('no mistakes in it',await ev(`document.getElementById('wires-errors').textContent.trim()`)==='',await ev(`document.getElementById('wires-errors').textContent`));
 await key('Enter');await type('# re');ok('nothing in a note',await items()===null,await items());
 // a setting: going through plays each
 const was=(await set()).beat.style;await caret('\nbeat = ');await key('ArrowDown',1);ok('Alt+Down shows all the choices',has(await items(),'off','trap','house'),await items());const from=await line();await key('ArrowDown',0,900);const b1=(await set()).beat.style;await key('ArrowDown',0,900);const b2=(await set()).beat.style;ok('each one plays',b1!==was&&b2!==b1,[was,b1,b2]);await shot('beat');const see=await ev(`(()=>{const b=${B}.getBoundingClientRect(),l=${L}.getBoundingClientRect();return[b.top,l.top,l.bottom,innerHeight]})()`);ok('the list is by its line, on the screen',see[1]>=0&&see[2]<=see[3],see);
 await key('Escape',0,900);ok('Escape puts yours back',(await set()).beat.style===was&&await line()===from,[await line(),from]);
 await key('ArrowDown',1);await key('ArrowDown',0,900);const kept=await line();await key('Enter',0,900);ok('Enter keeps it',(await set()).beat.style===b1&&await line()===kept&&await items()===null,[await line(),kept]);
 await key(' ',2);ok('Ctrl+Space too',has(await items(),'off'),await items());await key('Escape');
 await caret('\nbeat = ',false);await ev(`(()=>{const b=${B};const s=b.selectionStart,e=b.value.indexOf('\\n',s);b.setSelectionRange(s,e)})()`);await type('ho');ok('typing over a value',await picked()==='house',await items());await key('Tab',0,900);ok('Tab takes it',(await set()).beat.style==='house',await line());
 await caret('\ntempo = ',false);await ev(`(()=>{const b=${B};const s=b.selectionStart,e=b.value.indexOf('\\n',s);b.setSelectionRange(s,e)})()`);await key('Backspace');await shot('number');ok('says what a number can be',/Takes a number/.test((await items())?.[0]),await items());await type('97');ok('and leaves you to it',await items()===null);await sleep(900);ok('the number plays',(await set()).tempo.bpm===97);
 await key('ArrowDown');ok('arrows still move the caret',!(await line()).startsWith('tempo'),await line());
 // colors: on or off, a sound, a level
 await caret('\nyellow = ',false);await ev(`(()=>{const b=${B};const s=b.selectionStart,e=b.value.indexOf('\\n',s);b.setSelectionRange(s,e)})()`);await type('on, fel');ok('a color’s sound',await picked()==='Felt piano',await items());await key('Tab',0,900);ok('goes in after the comma',await line()==='yellow = on, Felt piano',await line());
 // a line that's missing, and a shape
 const gone=await ev(`(()=>{const b=${B};const m=b.value.match(/\\nspace = [^\\n]*/)[0];const i=b.value.indexOf(m);b.focus();b.setSelectionRange(i+1,i+m.length);return m.slice(1)})()`);await type('spa');ok('a missing setting',(await items())?.[0]==='space',await items());await key('Enter');ok('with its equals sign',await line()==='space = ',await line());await type(gone.split('= ')[1]);await sleep(900);
 const shapes=await ev('platform.everything().shapes.length');await caret('[canvas]');await key('Enter');await type('cir');await key('Tab');ok('a shape, then paints',await line()==='circle '&&has(await items(),'red'),[await line(),await items()]);await type('red');await key('Tab',0,900);ok('and it’s drawn',await ev('platform.everything().shapes.length')===shapes+1,await line());
 await caret('[wires]');await key('Enter');await type('[');const heads=await items();ok('sections that aren’t there',heads===null||!has(heads,'wires'),heads);await key('Escape');await key('Backspace');
 // taps and clicks
 await caret('\nsound = ');const box=await ev(`(()=>{const b=${B},i=b.value.slice(0,b.selectionStart).split('\\n').length-1;b.scrollTop=Math.max(0,i*24-60);b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return[r.x+90,r.y+10+i*24-b.scrollTop+12]})()`);await sleep(300);
 const clickAt=async(x,y)=>{for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});await sleep(500)};
 await clickAt(...box);ok('clicking a value shows its choices',has(await items(),'Dusk','Night'),[await line(),await items()]);await shot('sound');
 const at=await ev(`(()=>{const l=[...${L}.children].find(l=>!l.classList.contains('is')&&l.offsetTop<${L}.clientHeight-20),r=l.getBoundingClientRect();return[r.x+20,r.y+r.height/2,l.querySelector('b').textContent,innerWidth,innerHeight]})()`);ok('the list is on the screen',at[0]>0&&at[0]<at[3]&&at[1]>0&&at[1]<at[4],at);await clickAt(at[0],at[1]);await sleep(600);ok('tapping one picks it',await ev('platform.state().sound.room')===at[2]&&await ev(`document.activeElement.id`)==='wires-code',[await line(),at[2]]);
 await ev(`${B}.blur()`);await sleep(200);ok('it closes when you leave',await items()===null);
 ok('nothing spills sideways',await ev('document.documentElement.scrollWidth<=innerWidth'));ok('no errors',!errs.length,errs[0]);
}catch(e){bad++;console.log('CRASH',e)}finally{console.log('bad',bad);ch.kill()}process.exit(bad?1:0);
