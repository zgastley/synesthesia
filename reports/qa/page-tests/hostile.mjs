// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Attacks the page the way a stranger could: with links, settings files and
// broken saved data. Usage: node hostile.mjs WORK URL 1280x900 tag
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { deflateRawSync } from 'node:zlib';
const [, , S, url, size = '1280x900', tag = 'ho'] = process.argv; const [W, H] = size.split('x').map(Number);
const port = 9900 + Math.floor(Math.random() * 90);
const ch = spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(`${S}/prof-`)}`, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (x !== '' ? `  (${x})` : '')); };
try {
  let t; for (let i = 0; i<200&&!t; i++) { await sleep(200); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not yet */ } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(); let errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text); };
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cdp('Runtime.evaluate', { allowUnsafeEvalBlockedByCSP: false, expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "window.csp=[];document.addEventListener('securitypolicyviolation',e=>csp.push(e.violatedDirective+' '+e.blockedURI))" });
  const go = async (u, ms = 1500) => { await cdp('Page.navigate', { url: 'about:blank' }); await sleep(100); errs = []; await cdp('Page.navigate', { url: u }); await sleep(ms); };
  const wipe = async () => { await go(url); await ev('localStorage.clear()'); };
  // Still working: the engine answers fast, the line moves and nothing ran.
  const alive = async (n) => {
    const r = JSON.parse(await ev(`(async()=>{const t=performance.now();const s=await Promise.race([platform.api('GET','/api/status'),new Promise(r=>setTimeout(r,3000,null))]);const took=performance.now()-t;
      return JSON.stringify({took:Math.round(took),ok:!!s,pwned:window.pwned||0,hurt:({}).hurt||0,imgs:document.querySelectorAll('main img[src^="x"],section img[src^="x"]').length,csp:window.csp})})()`));
    ok(n, r.ok && r.took < 700 && !r.pwned && !r.hurt && !r.imgs && !r.csp.length && !errs.length, `${r.took} ms${r.pwned ? ' SCRIPT RAN' : ''}${r.imgs ? ` ${r.imgs} INJECTED` : ''} ${r.csp} ${errs.slice(0, 2).join(' / ').slice(0, 400)}`);
  };
  const X = '"><img src=x onerror="window.pwned=1"><b a="';

  const only = process.argv[6]; // just the attacks whose name has this in it
  const some = (all) => Object.entries(all).filter(([n]) => !only || n.includes(only));
  // ---- settings files ----
  const file = (text) => ev(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(text)}],'chromesthesia.json'));const i=document.getElementById('settings-file');i.files=dt.files;i.dispatchEvent(new Event('change'))})()`);
  const color = (name, more = {}) => ({ name, rgb: [220, 40, 50], enabled: true, method: 'hsv', port: X, hsv_lower: [0, 100, 100], hsv_upper: [10, 255, 255], ...more });
  const files = {
    'color names are never HTML': JSON.stringify({ colors: [color(X), color('Blue', { rgb: [0, 0, 200] })], wires: `red.height -> ${X}`, compose: { enabled: true, progression: X } }),
    'five thousand colors': JSON.stringify({ colors: Array.from({ length: 5000 }, (_, i) => color(`C${i}${'y'.repeat(200)}`)) }),
    'nonsense numbers': JSON.stringify({ colors: [color('Red', { rgb: [1e9, -5, 3], hsv_lower: [-1e6, 1e6, 0] })], tempo: { bpm: 1e300 }, detection: { min_area: -1, process_width: 1e12 } }),
    'not settings at all': '[[[[["', 'a list': '[]', 'null': 'null',
  };
  for (const [n, text] of some(files)) { await wipe(); await go(url); await file(text); await sleep(2200); await alive(`file: ${n}`); await go(url); await alive(`file: ${n}, after a reload`); }

  // ---- links ----
  const code = (x) => deflateRawSync(Buffer.from(typeof x === 'string' ? x : JSON.stringify(x))).toString('base64url');
  const scene = (more = {}, settings = {}) => ({ settings: { wires: 'red.height -> blue.pitch', ...settings }, room: 'Night', ...more });
  const links = {
    'every text is HTML': scene({ room: X, kit: X, colors: { [X]: X, Red: X }, boxes: { [`in ${X}`]: [1, 2] }, levels: { [X]: 1.5 }, scan: X, notes: X, off: [X] }, { arrangement: X, compose: { enabled: true, progression: X }, beat: { style: X, kick: X, glitch_kind: X }, band: { roles: { [X]: X }, parts: { [X]: { pattern: X } } } }),
    'reaching for the prototype': '{"settings":{"wires":"","__proto__":{"hurt":1},"play":{"__proto__":{"hurt":1}}},"__proto__":{"hurt":1},"room":"constructor","kit":"__proto__","colors":{"__proto__":{"hurt":1},"Red":"constructor"},"levels":{"__proto__":2},"boxes":{"__proto__":[1,2]}}',
    'wrong types': scene({ room: 5, kit: [], colors: 7, boxes: 'x', levels: null, drawing: { a: 1 }, off: 'Red', echo: 'x', space: null, wear: {}, shape: [], notes: 9 }),
    'endless chords': scene({}, { compose: { enabled: true, progression: 'I V '.repeat(45000) } }),
    'endless wires': { settings: { wires: 'red.height -> blue.pitch\n'.repeat(7000) } },
    'the most wires allowed': { settings: { wires: 'red.height*red.size*blue.speed -> all.pitch\n'.repeat(60) } },
    'a hundred thousand shapes': scene({ drawing: Array.from({ length: 9000 }, () => ({ kind: 'star', x: 1, y: 1, w: 9, h: 9, color: 'Red' })) }),
    'shapes from nowhere': scene({ drawing: [{ kind: 'constructor', x: 1, y: 1, w: 1, h: 1, color: 'toString' }, { kind: 'star', x: 1e99, y: -1e99, w: 1e99, h: 0, color: 'Red' }, null] }),
    'a bomb': ' '.repeat(50e6), 'deeply nested': '['.repeat(90000), 'empty': '', 'null': 'null', 'a list': '[]', 'no settings': '{}', 'null settings': '{"settings":null}',
    'extreme sound': scene({ echo: 1e9, space: -1e9, wear: 1e9, shape: 1e9, levels: { Red: 1e9, Blue: -5 } }, { tempo: { bpm: 1e9 }, beat: { style: 'own', busy: 1e9, level: 1e9, swing: -1e9, glitch: 1e9 }, play: { gap_ms: 0, repeat_ms: 1, notes_per_color: 99 } }),
  };
  const layer = (more = {}, sc = {}) => ({ id: 1, name: 'One', from: 'canvas', scene: scene(), drawing: [], ...more, ...(Object.keys(sc).length && { scene: scene(...sc) }) });
  const stack = (layers, song = { wires: '' }, more = {}) => ({ stack: { front: 1, song, layers, ...more } });
  Object.assign(links, {
    'stack: every text is HTML': stack([layer({ name: X, from: X, notes: X, mode: X, is: { active: X, last: X }, photoKey: X, photoColors: [X] }), layer({ id: X, name: X, scene: scene({ taught: [{ name: X, rgb: [1, 2, 3], hsv_lower: [0, 0, 0], hsv_upper: [9, 9, 9] }], room: X }) })], { wires: '', boxes: { [X]: [1, 2] }, code: X }),
    'stack: wrong types': stack([layer({ id: 'x', level: 'loud', muted: 5, drawing: 7, is: 5 }), layer({ scene: { settings: { wires: '', tempo: 'x', band: 7 }, taught: 'x', boxes: 9 } }), null], 'x', { front: {} }),
    'stack: a thousand layers': stack(Array.from({ length: 1000 }, (_, i) => layer({ id: i, name: `L${i}` }))),
    'stack: the same layer twice': stack([layer(), layer(), layer({ name: 'one_red' })]),
    'stack: wires that aren’t': stack([layer(), layer({ id: 2, name: 'Two' })], { wires: X }),
    'stack: reaching for the prototype': '{"stack":{"__proto__":{"hurt":1},"front":1,"song":{"__proto__":{"hurt":1},"wires":""},"layers":[{"__proto__":{"hurt":1},"id":1,"name":"constructor","is":{"active":"eg:constructor","last":"__proto__"},"mode":"__proto__","scene":{"settings":{"__proto__":{"hurt":1},"wires":""},"taught":[{"name":"__proto__","rgb":[1,2,3],"hsv_lower":[1,2,3],"hsv_upper":[4,5,6]}]}},{"id":2,"name":"toString","scene":{"settings":{}}}]}}',
    'stack: colors taught to break': stack([layer({ scene: scene({ taught: Array.from({ length: 5000 }, (_, i) => ({ name: `T${i}`, rgb: [1e9, -1, 0], hsv_lower: [-1e9, 0, 0], hsv_upper: [1e9, 1e9, 1e9] })) }) }), layer({ id: 2, name: 'Two' })]),
    'stack: no layers': stack([]), 'stack: null': '{"stack":null}',
  });
  for (const [n, x] of some(links)) { await wipe(); await go(`${url}#scene=${code(x)}`, 2300); await ev("document.getElementById('play').click()"); await sleep(700); await alive(`link: ${n}`); }
  await wipe(); await go(`${url}#scene=!!!not base64%%%`, 1800); await alive('link: gibberish');

  // ---- broken saved data ----
  await wipe(); await go(url); await ev("document.querySelector('[data-scene]')?.click()"); await sleep(800);
  await ev("[...document.querySelectorAll('.card')].forEach(c=>c.open=true)"); await sleep(300);
  const seeds = ['', 'null', '[]', '5', '"x"', '{"a":1}', '{', JSON.stringify({ scene: { settings: {} }, active: X, activeKey: '{}', settings: {}, colors: null, levels: [], boxes: 5, volume: 'x', echo: null, scan: {}, room: null, kit: 7, [X]: { settings: {} } })];
  for (const [i, v] of only ? [] : seeds.entries()) {
    await wipe(); await go(url); await sleep(300);
    const keys = await ev(`(()=>{const k=new Set([...Object.keys(localStorage),'synesthesia-stack','chromesthesia-board','chromesthesia-before-link','chromesthesia-settings','chromesthesia-sound','chromesthesia-scenes','chromesthesia-scene-now','chromesthesia-wires-boxes','chromesthesia-sound-tab','chromesthesia-sections','chromesthesia-code','chromesthesia-wires-view']);for(const x of k)localStorage.setItem(x,${JSON.stringify(v)});return k.size})()`);
    await go(url, 2200); await ev("document.getElementById('play').click()"); await sleep(500); await alive(`saved data: all ${keys} are ${v.slice(0, 20) || 'empty'} (${i})`);
  }

  for (const [n, x] of some(links)) { // the same, as a last visit
    if (!n.startsWith('stack')) continue;
    const v = JSON.stringify((JSON.parse(typeof x === 'string' ? x : JSON.stringify(x)).stack));
    const flat = v.replaceAll('"scene":{"settings"', '"settings"').slice(0, 2e6);
    for (const [i, t] of [v, flat].entries()) { await wipe(); await go(url); await ev(`localStorage.setItem('synesthesia-stack',${JSON.stringify(t)})`); await go(url, 1800); await alive(`last visit: ${n} (${i})`); }
  }

  // ---- the page's own rules ----
  await wipe(); await go(url);
  const rules = JSON.parse(await ev(`(async()=>{const r={};try{r.eval=(0,eval)('1')}catch{r.eval='blocked'}
    const s=document.createElement('script');s.textContent='window.inline=1';document.body.append(s);r.inline=window.inline||'blocked';
    const far=document.createElement('script');far.src='https://example.invalid/x.js';document.body.append(far);
    try{await fetch('https://example.invalid/');r.fetch='sent'}catch{await new Promise(r=>setTimeout(r,300));r.fetch=csp.some(c=>c.startsWith('connect-src'))?'blocked':'only failed'}
    r.remote=csp.some(c=>c.startsWith('script-src-elem https'))?'blocked':'allowed';
    const f=document.createElement('iframe');f.src='https://example.invalid/';document.body.append(f);await new Promise(r=>setTimeout(r,200));r.frame=csp.some(c=>c.startsWith('frame-src'))?'blocked':'allowed';return JSON.stringify(r)})()`));
  for (const [k, v] of Object.entries(rules)) ok(`${k} is blocked`, v === 'blocked', v);
} catch (e) { bad++; console.log('CRASH', e.stack); } finally { ch.kill(); }
console.log('bad', bad); process.exit(0);
