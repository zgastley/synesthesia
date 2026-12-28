// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Leaves the page playing with everything on, and watches for memory, sounds or
// lateness that keep growing. Usage: node soak.mjs WORK URL 1280x900 so [minutes] [camera]
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs';
const [, , S, url, size = '1280x900', tag = 'so', minutes = '5', source = ''] = process.argv; const [W, H] = size.split('x').map(Number);
const port = 11000 + Math.floor(Math.random() * 900); const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ch = spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(`${S}/prof-`)}`, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${S}/cam.mjpeg`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
let bad = 0;
try {
  let t; for (let i = 0; i<200&&!t; i++) { await sleep(200); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not yet */ } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') { bad++; console.log('FAIL', m.params.exceptionDetails.exception?.description); } };
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url }); await sleep(1800);
  const shot = async (n) => writeFileSync(`${S}/${tag}-${n}.png`, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })).result.data, 'base64'));
  await ev("document.getElementById('play').click()"); if (source) await ev("document.getElementById('start').click()");
  await ev(`(async()=>{const s=platform.everything();Object.assign(s.settings.beat,{style:s.settings.beat.style==='off'?'house':s.settings.beat.style,glitch:1,busy:.8});s.settings.wires='wave(3) -> echo 0..1\\nwave(5) -> tempo 80..140\\nany.height -> all.brightness\\nwave(7) -> beat.busy\\nwave(2) -> all.loudness 0.5..1';await platform.change(s)})()`);
  await sleep(1000); await ev("document.getElementById('more-settings').open=true;scrollTo(0,1e5)"); await sleep(300); await shot('bottom'); await ev('scrollTo(0,0)');
  const rows = [];
  for (let i = 0; i <= Number(minutes) * 4; i++) {
    await cdp('HeapProfiler.collectGarbage');
    const r = JSON.parse(await ev(`(async()=>{const y=platform.debug.synth;const t=performance.now();await platform.api('GET','/api/status');return JSON.stringify({heap:performance.memory.usedJSHeapSize/1e6,nodes:document.querySelectorAll('*').length,voices:y.voices.size,reply:performance.now()-t,audio:y.ctx.state})})()`));
    rows.push(r); if (i % 4 === 0) console.log(`${i / 4} min: ${r.heap.toFixed(1)} MB, ${r.nodes} elements, ${r.voices} notes, reply ${r.reply.toFixed(0)} ms, ${r.audio}`); if (i < Number(minutes) * 4) await sleep(15000);
  }
  const half = (from, to, k) => rows.slice(from, to).reduce((s, r) => s + r[k], 0) / (to - from); const q = Math.max(1, Math.floor(rows.length / 3));
  for (const [k, most] of [['heap', 3], ['nodes', 100], ['voices', 12], ['reply', 30]]) { const up = half(rows.length - q, rows.length, k) - half(q > 1 ? 1 : 0, q, k); if (up > most) bad++; console.log(`${up > most ? 'FAIL' : 'ok  '} ${k} grew by ${up.toFixed(1)}`); }
} catch (e) { bad++; console.log('CRASH', e.stack); } finally { ch.kill(); }
console.log('bad', bad); process.exit(0);
