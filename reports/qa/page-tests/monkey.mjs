// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Plays with everything at random, as fast as a restless person could, and
// checks the instrument after every handful of moves. The tag's number is the
// seed, so a failure can be played again. Usage:
//   node monkey.mjs WORK URL 1280x900 mk1 [seconds] [camera]
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs';
const [, , S, url, size = '1280x900', tag = 'mk1', seconds = '60', source = ''] = process.argv; const [W, H] = size.split('x').map(Number);
let seed = Number(tag.replace(/\D/g, '')) || 1; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const port = 10000 + Math.floor(Math.random() * 900);
const ch = spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(`${S}/prof-`)}`, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${S}/cam.mjpeg`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let moves = 0; let reloads = 0; let bad = 0; const said = new Set();
const fail = (n, x) => { if (said.has(n + x)) return; said.add(n + x); bad++; console.log(`FAIL ${n}: ${x}`); };
const did = [];
try {
  let t; for (let i = 0; i<200&&!t; i++) { await sleep(200); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not yet */ } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: rnd() < 0.5, promptText: `Mine ${moves}` } })); else if (m.method === 'Runtime.exceptionThrown') fail('exception', `${(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 400)} after ${did.slice(-6).join(' | ')}`); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') fail('logged', m.params.entry.text); };
  const cdp = (method, params = {}) => new Promise((r, no) => { const i = ++id; const late = setTimeout(() => no(new Error(`the page didn't answer ${method} ${JSON.stringify(params).slice(0, 60)} in 10 s`)), 10000); wait.set(i, (m) => { clearTimeout(late); r(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  await cdp('Browser.setDownloadBehavior', { behavior: 'deny' });
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url }); await sleep(1800);
  await ev("document.getElementById('play').click()"); if (source === 'camera') await ev("document.getElementById('start').click()");
  // One random move on something in view or folded away. File pickers and MIDI are left out.
  const move = () => ev(`(()=>{const R=${rnd()},Q=${rnd()},P=${rnd()};
    const all=[...document.querySelectorAll('button,select,input,summary,textarea')].filter(e=>!e.disabled&&(e.checkVisibility()||(R<.15&&!e.closest('[hidden]')))&&e.type!=='file'&&!['output','load-settings','save-settings','open-photo','save-code'].includes(e.id)&&!e.matches('.open-photo'));
    const e=all[Math.floor(P*all.length)];if(!e)return 'nothing';const n=(e.id||e.dataset.path||e.dataset.knob||e.ariaLabel||e.textContent||e.tagName).trim().slice(0,40);
    if(e.tagName==='SELECT'){if(!e.options.length)return n;e.selectedIndex=Math.floor(Q*e.options.length);e.dispatchEvent(new Event('change',{bubbles:true}));return n+'='+e.value}
    if(e.type==='range'){e.value=Number(e.min||0)+Q*(Number(e.max||100)-Number(e.min||0));e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return n+'='+e.value}
    if(e.type==='number'){e.value=[-1,0,1,3.5,1e6,''][Math.floor(Q*6)];e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return n+'='+e.value}
    if(e.tagName==='TEXTAREA'||e.type==='text'){if(!e.readOnly){e.value=Q<.3?'':Q<.6?e.value+'\\nx':e.value.slice(0,Math.floor(Q*e.value.length));e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}return n+' text'}
    e.click();return n})()`);
  const press = async (key, code) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code }); return `key ${key}`; };
  const drag = async () => {
    const [x, y, w, h] = JSON.parse(await ev("(()=>{const r=document.getElementById('overlay').getBoundingClientRect();return JSON.stringify([r.x,r.y,r.width,r.height])})()"));
    const at = () => ({ x: x + rnd() * w, y: Math.max(1, Math.min(H - 2, y + rnd() * h)) }); const a = at(); const b = at();
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...a, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 6; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6, button: 'left', buttons: 1 }); await sleep(12); }
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...b, button: 'left', clickCount: 1 }); return 'drag';
  };
  const check = async () => {
    const r = JSON.parse(await ev(`(async()=>{const s=await Promise.race([platform.api('GET','/api/status').catch(e=>({dead:e.message})),new Promise(r=>setTimeout(r,4000,{dead:'no answer in 4 s'}))]);
      const y=platform.debug.synth;let peak=0,nan=false;if(y){const a=new Float32Array(2048);y.meter.getFloatTimeDomainData(a);for(const v of a){if(!Number.isFinite(v))nan=true;peak=Math.max(peak,Math.abs(v))}}
      const e=JSON.stringify(platform.everything());return JSON.stringify({dead:s.dead,nan,peak,ctx:y?.ctx.state,voices:y?.voices.size??0,nul:(e.match(/"[a-zA-Z_]+":null/g)||[]).filter(x=>!/roles|parts|shapes/.test(x)).join(),wide:document.documentElement.scrollWidth-innerWidth})})()`));
    const after = did.slice(-10).join(' | ');
    if (r.dead) fail('engine', `${r.dead} after ${after}`); if (r.nan) fail('sound is broken', after); if (r.peak > 1.001) fail('clips', `${r.peak.toFixed(2)} after ${after}`);
    if (r.nul) fail('lost value', `${r.nul} after ${after}`); if (r.wide > 1) fail('page is too wide', `${r.wide} px after ${after}`); if (r.voices > 200) fail('voices pile up', `${r.voices} after ${after}`);
  };
  const end = Date.now() + Number(seconds) * 1000; 
  while (Date.now() < end) {
    for (let i = 0; i < 8; i++) { const q = rnd(); did.push(q < 0.8 ? await move() : q < 0.9 ? await drag() : await press(...[[' ', 'Space'], ['f', 'KeyF'], ['m', 'KeyM'], ['r', 'KeyR'], ['1', 'Digit1'], ['4', 'Digit4']][Math.floor(rnd() * 6)])); moves++; await sleep(15 + rnd() * 60); }
    await check();
    if (rnd() < 0.04) { did.push('reload'); reloads++; const was = await ev('(()=>{document.activeElement?.blur();return 1})()'); await sleep(700); const a = await ev('JSON.stringify(platform.everything())'); await cdp('Page.navigate', { url }); await sleep(1900); const b = await ev('JSON.stringify(platform.everything())'); const flat = (t) => JSON.stringify(JSON.parse(t, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v))); if (was && flat(a) !== flat(b)) { const [x, y] = [JSON.parse(a), JSON.parse(b)]; fail('forgot on reload', `${Object.keys(x).filter((k) => flat(JSON.stringify(x[k] ?? null)) !== flat(JSON.stringify(y[k] ?? null))).map((k) => (k === 'settings' ? Object.keys(x[k]).filter((j) => JSON.stringify(x[k][j]) !== JSON.stringify(y[k][j])).map((j) => `${j}: ${JSON.stringify(x[k][j]).slice(0, 150)} -> ${JSON.stringify(y[k][j]).slice(0, 150)}`) : `${k}: ${JSON.stringify(x[k])?.slice(0, 200)} -> ${JSON.stringify(y[k])?.slice(0, 200)}`)).join('; ')} after ${did.slice(-12).join(' | ')}`); } await ev("document.getElementById('play').click()"); if (source === 'camera') await ev("document.getElementById('start').click()"); }
  }
  console.log(`ok   ${moves} moves, ${reloads} reloads`);
} catch (e) { bad++; console.log('CRASH', e.stack, did.slice(-10).join(' | ')); } finally { ch.kill(); }
console.log('bad', bad); process.exit(0);
