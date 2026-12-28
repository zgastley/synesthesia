// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Suggestions while writing code: what could come next, from the same lists the
// code is read with (sheet.js) and the wires' guide (wires.js). Going through a
// setting's choices with the arrow keys plays each one, and Escape puts back
// what was there.
(() => {
'use strict';
const { platform, sheet, wires } = window;
const box = document.getElementById('wires-code');
const { token } = wires;
const MOST = 60;

// ---- what could go here ----

const { READS, HITS, CHANGES } = wires.words;
const about = (list, id) => list.find(([i]) => i === id)?.[2] || '';
const PAIRS = ['distance', 'touch'];
const TIMED = ['wave', 'every'];
// Colors in the picture first, then the rest that are on.
const colors = () => {
  const seen = platform.inView();
  const on = platform.shown().colors.filter((c) => c.enabled).map((c) => c.name);
  return [...new Set([...seen, ...on])].map((c) => ({ text: token(c), about: seen.includes(c) && !platform.layers.song()?.open ? 'in the picture' : '' }));
};
const inputs = (who) => (who === 'playhead' ? ['across', 'speed'].map((i) => ({ text: i, about: about(READS, `${i}/playhead`) }))
  : [...READS, ...HITS].filter(([i]) => !i.includes('/') && !PAIRS.includes(i) && !TIMED.includes(i)).map(([text, , what]) => ({ text, about: what })));
const isOwn = (out) => out.includes('.') || out === 'echo' || out === 'tempo'; // it belongs to no color

// A wire: sources, an arrow, and what they change.
function wire(left) {
  const arrow = left.lastIndexOf('->');
  const word = left.match(/[\p{L}\p{N}_.]*$/u)[0];
  const dot = word.lastIndexOf('.');
  const lead = left.slice(0, left.length - word.length);
  if (arrow >= 0) {
    if (left.slice(arrow + 2, left.length - word.length).trim()) return null; // its range
    const own = CHANGES.filter(([o]) => isOwn(o) && wires.offers(o)).map(([text, , what]) => ({ text, about: what }));
    const who = word.slice(0, dot).toLowerCase();
    if (dot >= 0 && !['beat', 'chord'].includes(who)) return { word: word.slice(dot + 1), items: CHANGES.filter(([o]) => !isOwn(o)).map(([text, , what]) => ({ text, about: what })) };
    return { word, items: [...own, { text: 'all', then: '.', about: 'every color' }, ...colors().map((c) => ({ ...c, then: '.' }))] };
  }
  const inside = lead.match(/([a-z]+)\(([^)]*)$/i);
  if (inside) {
    if (!PAIRS.includes(inside[1].toLowerCase())) return null; // how many beats
    const second = inside[2].includes(',');
    const first = inside[2].split(',')[0].trim().toLowerCase();
    return { word, items: colors().filter((c) => !second || c.text !== first).map((c) => ({ ...c, then: second ? ') -> ' : ', ' })) };
  }
  if (dot >= 0) return { word: word.slice(dot + 1), items: inputs(word.slice(0, dot).toLowerCase()).map((i) => ({ ...i, then: ' -> ' })) };
  if (!word && /[\p{L}\p{N}_)]\s+$/u.test(lead)) return { word, items: [{ text: '-> ', about: 'what it changes' }, { text: '+ ', about: 'mix in something else' }] };
  if (lead.trim() && !/\+\s*$/.test(lead)) return null;
  return { word, items: [
    ...colors().map((c) => ({ ...c, then: '.' })),
    { text: 'any', then: '.', about: 'the biggest thing' }, { text: 'playhead', then: '.', about: 'the line, or how fast you drag it' },
    { text: 'wave(8)', then: ' -> ', about: 'rises and falls every 8 beats' }, { text: 'every(4)', then: ' -> ', about: 'once every 4 beats' },
    { text: 'distance(', then: '', more: true, about: about(READS, 'distance') }, { text: 'touch(', then: '', more: true, about: about(HITS, 'touch') },
  ] };
}

// A shape: kind, color, then where it is.
function shape(left) {
  const word = left.match(/[a-z_]*$/i)[0];
  const before = left.slice(0, left.length - word.length).trim().split(/\s+/).filter(Boolean);
  if (before.length === 0) return { word, items: platform.shapes.kinds.map((text) => ({ text, then: ' ' })) };
  if (before.length === 1) return { word, items: platform.shapes.paints.map((p) => ({ text: token(p), then: ' at 640,360 size 120x120', more: false })) };
  return null;
}

// at says what could go where the caret is: the word there so far, where it
// starts and ends, and what it could be.
function at(text, caret) {
  const start = text.lastIndexOf('\n', caret - 1) + 1;
  const end = (text.indexOf('\n', caret) + 1 || text.length + 1) - 1;
  const [left, line] = [text.slice(start, caret), text.slice(start, end)];
  const note = sheet.noteAt(line);
  if (note >= 0 && caret - start > note) return null;
  const above = text.slice(0, start).split('\n');
  const head = above.findLast((l) => sheet.HEAD.test(l));
  const here = head ? head.match(sheet.HEAD)[1].toLowerCase() : '';
  const known = sheet.known();
  const found = (got, more) => got && { from: caret - got.word.length, to: caret, ...got, ...more };
  const names = left.match(/^\s*\[\s*([a-z]*)$/i);
  if (names) return found({ word: names[1], items: Object.keys(known).filter((k) => !new RegExp(`^\\s*\\[\\s*${k}\\s*\\]`, 'im').test(text)).map((k) => ({ text: k, then: ']' })) });
  if (/^\s*\[/.test(left)) return null;
  if (here === 'wires' || left.includes('->')) return /[\p{L}\p{N}_.]/u.test(line[left.length] || '') ? null : found(wire(left));
  const eq = line.indexOf('=');
  if (eq >= 0 && left.length > eq) {
    const key = line.slice(0, eq).trim().toLowerCase().replace(/[\s-]+/g, '_');
    const entry = Object.values(known).find((lines) => Object.hasOwn(lines, key))?.[key];
    if (!entry) return null;
    // The value, or the part of it between commas.
    let from = eq + 1;
    let to = note >= 0 ? note : line.length;
    let options = entry.options;
    if (entry.parts) {
      const part = left.slice(eq + 1).split(',').length - 1;
      options = entry.parts[part];
      if (part) from = left.lastIndexOf(',') + 1;
      const comma = line.indexOf(',', left.length);
      if (comma >= 0) to = Math.min(to, comma);
    }
    while (from < left.length && line[from] === ' ') from++;
    while (to > left.length && line[to - 1] === ' ') to--;
    const word = left.slice(from);
    if (!options) return word || line.slice(from, to).trim() ? null : { from: caret, to: caret, word, items: [], hint: `Takes ${entry.takes}.` };
    return { from: start + from, to: start + to, word, items: options.map((o) => ({ text: o })), plays: true, space: line[from - 1] === '=' ? ' ' : '' };
  }
  if (eq >= 0 || line.slice(left.length).trim()) return null;
  if (here === 'canvas') return found(shape(left));
  const key = left.trimStart();
  if (!Object.hasOwn(known, here) || /\s/.test(key)) return null;
  const have = new Set(text.split('\n').map((l) => l.split('=')[0].trim().toLowerCase()));
  return found({ word: key, items: Object.entries(known[here]).filter(([k]) => !have.has(k)).map(([k, e]) => ({ text: k, then: ' = ', about: `takes ${e.takes}` })) });
}

// matching keeps what fits the word so far: those that start with it, then
// those with a later word that does.
function matching({ word, items }) {
  const w = word.toLowerCase();
  if (!w) return items.slice(0, MOST);
  const starts = items.filter((i) => i.text.toLowerCase().startsWith(w));
  const later = items.filter((i) => !starts.includes(i) && i.text.toLowerCase().split(/[\s._]+/).some((p) => p.startsWith(w)));
  const all = [...starts, ...later].slice(0, MOST);
  return all.length === 1 && all[0].text.toLowerCase() === w && !all[0].then ? [] : all; // it's all there
}

// ---- the list ----

const list = Object.assign(document.createElement('ul'), { id: 'suggest', hidden: true });
list.setAttribute('role', 'listbox');
list.setAttribute('aria-label', 'Suggestions');
box.parentElement.append(list);
box.setAttribute('aria-autocomplete', 'list');
box.setAttribute('aria-controls', 'suggest');

let open = null; // what at said, with the items on show
let pick = -1;
let keys = false; // the arrow keys are for the list
let was = null; // the value before going through others, for Escape
let writing = false;

function close() {
  open = was = null;
  list.hidden = true;
  box.removeAttribute('aria-activedescendant');
}

// put swaps part of the text, as typing would, so the browser's own undo works.
function put(from, to, text) {
  writing = true;
  const top = box.scrollTop;
  box.focus();
  box.setSelectionRange(from, to);
  if (!(text ? document.execCommand('insertText', false, text) : from === to || document.execCommand('delete'))) {
    box.setRangeText(text, from, to, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  box.scrollTop = top;
  writing = false;
}

function mark(i) {
  pick = i;
  [...list.children].forEach((li, k) => li.setAttribute('aria-selected', k === i));
  const li = list.children[i];
  if (!li) { box.removeAttribute('aria-activedescendant'); return; }
  box.setAttribute('aria-activedescendant', li.id);
  if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
  else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
}

// look opens the list for where the caret is. byKeys: the arrow keys go to it.
const ruler = document.createElement('canvas').getContext('2d');
function look({ byKeys = true, all = false } = {}) {
  close();
  if (box.selectionStart !== box.selectionEnd || document.activeElement !== box || !platform.state().settings) return;
  const got = at(box.value, box.selectionStart);
  if (!got) return;
  const items = matching(all ? { ...got, word: '' } : got);
  if (!items.length && !got.hint) return;
  open = { ...got, items };
  keys = byKeys && items.length > 0;
  const now = box.value.slice(got.from, got.to).toLowerCase();
  list.replaceChildren(...items.map((item, i) => {
    const li = Object.assign(document.createElement('li'), { id: `suggest-${i}` });
    li.setAttribute('role', 'option');
    li.append(Object.assign(document.createElement('b'), { textContent: item.text }));
    if (item.about) li.append(Object.assign(document.createElement('span'), { textContent: item.about }));
    if (got.plays && item.text.toLowerCase() === now) li.className = 'is';
    li.onclick = () => take(i);
    return li;
  }), ...(got.hint && !items.length ? [Object.assign(document.createElement('li'), { className: 'hint', textContent: got.hint })] : []));
  list.hidden = false;
  // Only a word that's been started is ready to take, so Enter on its own is
  // still a new line.
  mark(!all && got.word ? 0 : all ? items.findIndex((i) => i.text.toLowerCase() === now) : -1);
  // The line may be out of sight.
  const high = parseFloat(getComputedStyle(box).lineHeight);
  const y = (box.value.slice(0, got.from).split('\n').length - 1) * high;
  if (y < box.scrollTop) box.scrollTop = y;
  else if (y + 2 * high > box.scrollTop + box.clientHeight) box.scrollTop = y + 3 * high - box.clientHeight;
  place();
}

// place puts the list under the word, or above it if there's no room.
function place() {
  const css = getComputedStyle(box);
  ruler.font = `${css.fontSize} ${css.fontFamily}`;
  const lines = box.value.slice(0, open.from).split('\n');
  const high = parseFloat(css.lineHeight);
  const x = parseFloat(css.paddingLeft) + ruler.measureText(lines.at(-1)).width - box.scrollLeft;
  const y = parseFloat(css.paddingTop) + (lines.length - 1) * high - box.scrollTop;
  list.style.left = `${Math.max(0, Math.min(x, box.parentElement.clientWidth - list.offsetWidth))}px`;
  const seen = window.visualViewport || { offsetTop: 0, height: innerHeight };
  const line = box.getBoundingClientRect().top + y;
  const under = line + high + list.offsetHeight < seen.offsetTop + seen.height || line - list.offsetHeight < seen.offsetTop;
  list.style.top = `${under ? y + high + 2 : y - list.offsetHeight - 2}px`;
}

function take(i) {
  const item = open?.items[i];
  if (!item) return;
  const { from, to, plays, space } = open;
  close();
  const then = plays ? '' : item.then || '';
  // What usually follows may be there already.
  const rest = box.value.slice(to).split('\n')[0];
  const more = then.trim() && rest.trimStart().startsWith(then.trim()) ? '' : then;
  put(from, to, (space || '') + item.text + more);
  if (!plays && item.more !== false && (more || item.more)) look();
}

// step goes through the list, and for a setting plays what it lands on.
function step(by) {
  const n = open.items.length;
  mark(pick < 0 ? (by > 0 ? 0 : n - 1) : (pick + by + n) % n);
  if (!open.plays) return;
  was ??= box.value.slice(open.from, open.to);
  put(open.from, open.to, (open.space || '') + open.items[pick].text);
  if (open.space) { open.from++; open.space = ''; }
  open.to = box.selectionEnd;
}

box.addEventListener('input', (e) => {
  if (writing) return;
  if (e.isComposing || (e.inputType && !/^(insertText|insertCompositionText|delete)/.test(e.inputType))) { close(); return; } // pasted, undone, or a new line
  look();
});
box.addEventListener('compositionend', () => setTimeout(look));
box.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const { key } = e;
  const done = () => { e.preventDefault(); e.stopPropagation(); };
  if ((e.ctrlKey && key === ' ') || (e.altKey && key === 'ArrowDown')) { done(); look({ all: true }); return; } // ask for it
  if (!open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === 'Escape') {
    done();
    const [back, { from, to }] = [was, open];
    close();
    if (back !== null) put(from, to, back);
  } else if (keys && (key === 'ArrowDown' || key === 'ArrowUp')) { done(); step(key === 'ArrowDown' ? 1 : -1); } else if ((key === 'Enter' || key === 'Tab') && !e.shiftKey && keys && pick >= 0) {
    done();
    if (was !== null) close(); // it's in already
    else take(pick);
  } else if (/^(Arrow|Home|End|Page|Enter|Tab)/.test(key)) close();
});
// Clicking a value shows its choices. The arrow keys still move the caret.
box.addEventListener('click', () => {
  const got = box.selectionStart === box.selectionEnd && platform.state().settings && at(box.value, box.selectionStart);
  if (got?.plays) look({ byKeys: false, all: true }); else close();
});
box.addEventListener('blur', close);
box.addEventListener('scroll', () => { // writing a long line scrolls it too
  if (!open) return;
  const y = (box.value.slice(0, open.from).split('\n').length - 1) * parseFloat(getComputedStyle(box).lineHeight) - box.scrollTop;
  if (y < -12 || y > box.clientHeight) close(); else place();
});
list.addEventListener('mousedown', (e) => e.preventDefault()); // the text keeps the keyboard

DEV: window.suggest = { at }; // for tests
})();
