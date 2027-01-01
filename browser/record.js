// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Record makes a video of the picture and the sound as they're played, with
// whatever you change along the way. It's made here in the browser and saved
// to this device; nothing is sent anywhere.
(() => {
const $ = (id) => document.getElementById(id);
const LONG = 1280; // the video's longer side
// It's all in memory until it's saved, and a phone closes a page that takes too
// much, with the video in it.
const LONGEST = 30 * 60; // seconds
const MOST = matchMedia('(pointer: coarse)').matches ? 500e6 : Infinity; // bytes
const KINDS = [['video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm', 'webm']];
const kind = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && KINDS.find(([type]) => MediaRecorder.isTypeSupported(type));

const button = $('film');
const [dot, label] = button.children;
let now = null; // the recording being made
let url = ''; // the last one's file

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function show() {
  button.setAttribute('aria-pressed', !!now);
  button.title = !kind ? 'This browser can’t make videos' : now ? 'Stop, and save the video (R)' : 'Record the picture and sound as a video (R)';
  button.setAttribute('aria-label', now ? 'Stop recording' : 'Record a video');
  label.textContent = now ? clock((performance.now() - now.from) / 1000) : 'Record';
}
function say(...what) {
  $('take').replaceChildren(...what);
  $('take').hidden = !what.length;
}

function start() {
  const { ctx, out } = platform.sound(); // wakes it: this is a click
  const [w, h] = platform.pictureSize();
  const scale = LONG / Math.max(w, h);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale / 2) * 2, height: Math.round(h * scale / 2) * 2 });
  const g = canvas.getContext('2d', { alpha: false });
  const paint = () => platform.paint(g, canvas.width, canvas.height);
  paint();
  const ear = ctx.createMediaStreamDestination();
  out.connect(ear);
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...ear.stream.getAudioTracks()]);
  const parts = [];
  let size = 0;
  const rec = new MediaRecorder(stream, { mimeType: kind[0], videoBitsPerSecond: 8e6, audioBitsPerSecond: 192e3 });
  const mine = now = { rec, ctx, from: performance.now(), why: '' };
  rec.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data);
    size += e.data.size;
    if (size >= MOST && now === mine && !mine.why) { mine.why = 'That’s as long as a phone can hold. '; stop(); }
  };
  rec.onerror = () => { mine.why = 'The browser stopped recording early. '; stop(); };
  mine.timer = setInterval(() => {
    paint();
    const s = (performance.now() - mine.from) / 1000;
    if (platform.sound().ctx !== ctx) { mine.why = 'The sound had to restart, so the video ends there. '; stop(); }
    else if (s > LONGEST) { mine.why = 'Videos stop at 30 minutes. '; stop(); }
    if (label.textContent !== clock(s)) show();
  }, 1000 / 30);
  rec.onstop = () => {
    clearInterval(mine.timer);
    if (now === mine) now = null;
    try { out.disconnect(ear); } catch { /* the sound was restarted */ }
    stream.getTracks().forEach((t) => t.stop());
    save(new Blob(parts, { type: kind[0].split(';')[0] }), (mine.to - mine.from) / 1000, mine.why);
    show();
  };
  rec.start(1000);
  say();
  platform.play();
  show();
}

function stop() {
  if (!now || now.rec.state === 'inactive') return;
  now.to = performance.now();
  now.rec.stop();
}

function save(file, seconds, why) {
  if (!file.size) { say(`${why}Nothing was recorded.`); return; }
  URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const name = `synesthesia ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.${kind[1]}`;
  const link = Object.assign(document.createElement('a'), { href: url, download: name, textContent: 'Save it again' });
  const watch = Object.assign(document.createElement('a'), { href: url, target: '_blank', textContent: 'Watch it' });
  const close = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Close', onclick: () => say() });
  const silent = platform.state().sound.output === 'midi' ? ' It has no sound, because that’s going out as MIDI.' : '';
  // A phone has a better place for it than its downloads.
  const f = matchMedia('(pointer: coarse)').matches && new File([file], name, { type: file.type });
  if (f && navigator.canShare?.({ files: [f] })) {
    const keep = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Save or share', onclick: () => navigator.share({ files: [f] }).catch((err) => { if (err.name !== 'AbortError') link.click(); }) });
    say(`${why}Your video is ready: ${clock(seconds)}, ${(file.size / 1e6).toFixed(file.size < 1e7 ? 1 : 0)} MB.${silent} `, keep, ' ', watch, ' ', close);
    return;
  }
  say(`${why}Saved “${name}” to your downloads: ${clock(seconds)}, ${(file.size / 1e6).toFixed(file.size < 1e7 ? 1 : 0)} MB.${silent} `, watch, ' ', link, ' ', close);
  link.click();
}

button.disabled = !kind;
button.onclick = () => {
  if (now) { stop(); return; }
  try { start(); } catch (err) {
    console.warn('no recording:', err);
    if (now) { clearInterval(now.timer); now = null; }
    show();
    say('This browser couldn’t start a video.');
  }
};
document.addEventListener('keydown', (e) => {
  if (e.key !== 'r' && e.key !== 'R') return;
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.activeElement.matches('textarea, input:not([type=range]), select')) return;
  button.click();
});
addEventListener('beforeunload', (e) => { if (now) e.preventDefault(); }); // it isn't saved yet
show();
})();
