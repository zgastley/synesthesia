// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The canvas the page opens with: shapes to add, drag, resize and recolor
// while the line plays them. Where a shape sits is what it plays.
class Board {
  static KEY = 'chromesthesia-board';
  static WIDTH = 1280;
  static HEIGHT = 720;
  static BACKGROUND = '#1c2240'; // dark enough that no color is found in it
  static MOST = 80;

  // Paints that are found as the color they're named after.
  static PAINTS = {
    Red: '#e0263a', Orange: '#f58a12', Yellow: '#f6e01c', Green: '#1fa35a', Cyan: '#1fc3d6',
    Blue: '#1f5fe0', Indigo: '#8a2be2', Violet: '#e02bb0', White: '#f4f4f4',
  };

  // Outlines in a box from -1 to 1.
  static KINDS = {
    circle: (g) => g.arc(0, 0, 1, 0, 7),
    square: (g) => g.rect(-1, -1, 2, 2),
    triangle: (g) => { g.moveTo(0, -1); g.lineTo(1, 1); g.lineTo(-1, 1); g.closePath(); },
    star: (g) => {
      for (let i = 0; i < 10; i++) {
        const [r, a] = [i % 2 ? 0.5 : 1, Math.PI * (i / 5 - 0.5)];
        g.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      g.closePath();
    },
    hill: (g) => { g.moveTo(-1, 1); g.bezierCurveTo(-0.45, 1, -0.45, -1, 0, -1); g.bezierCurveTo(0.45, -1, 0.45, 1, 1, 1); g.closePath(); },
  };

  // What each example draws. A note starts as the line reaches a shape's left
  // edge, so each is placed by the beat its edge is on: kind, beat, half its
  // width, middle's height, half its height, color. Later ones are in front.
  static EXAMPLES = Object.fromEntries(Object.entries({
    Moonrise: [16, [ // a moon over hills, and a tent
      ['circle', 9, 150, 215, 150, 'Indigo'], ['circle', 10, 70, 215, 70, 'White'],
      ['star', 1, 64, 120, 64, 'Yellow'], ['star', 4.5, 64, 230, 64, 'Yellow'], ['star', 14, 64, 110, 64, 'Yellow'],
      ['hill', 0, 300, 540, 180, 'Violet'], ['hill', 7, 360, 520, 200, 'Violet'],
      ['hill', 3, 320, 590, 130, 'Blue'], ['hill', 10, 240, 600, 120, 'Blue'],
      ['hill', 0, 200, 645, 75, 'Green'], ['hill', 7, 280, 640, 80, 'Green'],
      ['triangle', 6, 58, 640, 60, 'Orange'],
    ]],
    Street: [16, [ // houses, with a red sun
      ['circle', 11, 120, 170, 120, 'Red'],
      ['square', 0, 75, 500, 220, 'Blue'], ['square', 2, 75, 570, 150, 'Indigo'], ['square', 4, 75, 440, 280, 'Blue'], ['square', 6, 75, 540, 180, 'Indigo'],
      ['square', 8, 75, 480, 240, 'Blue'], ['square', 10, 75, 580, 140, 'Indigo'], ['square', 12, 75, 520, 200, 'Blue'], ['square', 14, 75, 600, 120, 'Indigo'],
      ['square', 0.5, 38, 360, 38, 'Yellow'], ['square', 4.5, 38, 250, 38, 'Yellow'], ['square', 4.5, 38, 420, 38, 'Yellow'], ['square', 8.5, 38, 330, 38, 'Yellow'], ['square', 12.5, 38, 410, 38, 'Yellow'],
      ['triangle', 2, 75, 350, 70, 'Orange'], ['triangle', 6, 75, 290, 70, 'Orange'], ['triangle', 14, 75, 410, 70, 'Orange'],
      ['circle', 1, 60, 110, 42, 'White'], ['circle', 7.5, 70, 90, 42, 'White'],
    ]],
    Raindrops: [16, [ // short notes wait for the next step, so these start just before one
      ...[[0.9, 110], [1.9, 230], [2.9, 350], [4.4, 150], [5.9, 90], [10.4, 130], [11.9, 90], [12.9, 210], [13.9, 330], [14.9, 450]].map(([beat, y], i) => ['circle', beat, 42, y, 54, ['Cyan', 'Blue'][i % 2]]),
      ['hill', 5.9, 240, 330, 120, 'Red'], ['square', 8.4, 40, 550, 100, 'Orange'],
      ['hill', 0.4, 200, 665, 56, 'Green'], ['hill', 10.9, 200, 665, 56, 'Green'], ['circle', 3.9, 42, 520, 42, 'Yellow'],
    ]],
    'Stained glass': [16, [ // a window: held chords, with a rose in the middle
      ['square', 0, 155, 500, 210, 'Blue'], ['square', 4, 155, 440, 270, 'Violet'], ['square', 8, 155, 440, 270, 'Indigo'], ['square', 12, 155, 500, 210, 'Blue'],
      ['circle', 1, 75, 420, 75, 'Yellow'], ['circle', 13, 75, 420, 75, 'Yellow'], ['circle', 6, 155, 340, 155, 'Red'], ['star', 7, 78, 340, 78, 'White'],
      ['triangle', 0, 155, 200, 80, 'Orange'], ['triangle', 12, 155, 200, 80, 'Orange'], ['square', 5, 80, 620, 50, 'Green'], ['square', 9, 80, 620, 50, 'Cyan'],
    ]],
    'Drum machine': [8, [ // rows of big, middling and small drums, and a bass line
      ...[0, 1.5, 4, 5.5].map((beat) => ['square', beat, 62, 620, 62, 'Red']),
      ...[2, 6].map((beat) => ['circle', beat, 53, 480, 53, 'Orange']), ['circle', 7.5, 50, 480, 50, 'Orange'],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((beat) => ['square', beat + 0.5, 39, 350, 39, beat % 2 ? 'Cyan' : 'Yellow']),
      ...[[0, 230], [2.5, 130], [4, 200], [6.5, 90]].map(([beat, y]) => ['square', beat, 105, y, 42, 'Blue']),
    ]],
    'Record player': [8, [ // a record, and level meters
      ['circle', 0, 300, 360, 300, 'Indigo'], ['circle', 0.5, 220, 360, 220, 'Blue'], ['circle', 1, 140, 360, 140, 'Violet'], ['circle', 1.5, 60, 360, 60, 'White'],
      ...[[4, 3], [5, 2], [6, 4], [7, 3]].flatMap(([beat, tall]) => ['Green', 'Yellow', 'Orange', 'Red'].slice(0, tall).map((color, i) => ['square', beat, 65, 595 - 157 * i, 65, color])),
    ]],
  }).map(([name, [beats, list]]) => [name, list.map(([kind, beat, w, y, h, color]) => ({ kind, x: Math.round(beat * Board.WIDTH / beats + w), y, w, h, color }))]));

  static {
    Board.EXAMPLES.Starlight = [
      ['hill', 640, 622, 223, 98, 'Blue'], ['star', 240, 388, 62, 62, 'Indigo'], ['star', 400, 410, 62, 62, 'Indigo'], ['star', 560, 368, 62, 62, 'Indigo'],
      ['star', 720, 355, 62, 62, 'Indigo'], ['star', 880, 389, 62, 62, 'Indigo'], ['star', 1040, 283, 62, 62, 'Indigo'], ['star', 1200, 373, 62, 62, 'Indigo'],
      ['circle', 160, 553, 74, 74, 'Violet'], ['star', 240, 218, 63, 63, 'Orange'], ['star', 1040, 501, 90, 90, 'Red'], ['triangle', 480, 166, 54, 54, 'Cyan'], ['star', 80, 175, 62, 62, 'Blue'],
    ].map(([kind, x, y, w, h, color]) => ({ kind, x, y, w, h, color }));
  }

  static START = Board.EXAMPLES.Moonrise;

  // What the canvas opened with before there were examples.
  static OLD_START = [
    ['hill', 330, 640, 330, 100, 'Blue'], ['hill', 960, 610, 330, 130, 'Green'], ['circle', 250, 190, 92, 92, 'Yellow'],
    ['circle', 120, 440, 46, 46, 'Red'], ['circle', 420, 390, 54, 54, 'Red'], ['circle', 645, 260, 62, 62, 'Red'], ['circle', 850, 350, 50, 50, 'Red'],
    ['triangle', 530, 130, 75, 72, 'Orange'], ['triangle', 1050, 370, 68, 70, 'Orange'],
    ['square', 1000, 115, 130, 52, 'Violet'], ['star', 1190, 290, 66, 66, 'Cyan'],
  ].map(([kind, x, y, w, h, color]) => ({ kind, x, y, w, h, color }));

  // outline is a kind as an SVG path, in the same box.
  static outline(kind) {
    return { circle: 'M1 0A1 1 0 1 1 -1 0A1 1 0 1 1 1 0Z', square: 'M-1 -1H1V1H-1Z', triangle: 'M0 -1L1 1H-1Z',
      star: `M${Array.from({ length: 10 }, (_, i) => { const [r, a] = [i % 2 ? 0.5 : 1, Math.PI * (i / 5 - 0.5)]; return `${r * Math.cos(a)} ${r * Math.sin(a)}`; }).join('L')}Z`,
      hill: 'M-1 1C-.45 1 -.45 -1 0 -1C.45 -1 .45 1 1 1Z' }[kind];
  }

  constructor() {
    this.canvas = Object.assign(document.createElement('canvas'), { width: Board.WIDTH, height: Board.HEIGHT });
    this.picked = -1;
    this.past = [];
    this.song = ''; // the scene this drawing belongs to
    this.pasts = new Map(); // other songs' undo steps
    let saved;
    try { saved = JSON.parse(localStorage.getItem(Board.KEY)); } catch { /* none */ }
    this.shapes = Board.clean(saved) || structuredClone(Board.START);
    this.paint();
  }

  // clean checks shapes that came from a link or an old visit.
  static clean(list) {
    if (!Array.isArray(list)) return null;
    const near = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
    return list.slice(0, Board.MOST).flatMap((s) => {
      if (!s || !Object.hasOwn(Board.KINDS, s.kind) || !Object.hasOwn(Board.PAINTS, s.color)) return [];
      const shape = { kind: s.kind, color: s.color, x: near(s.x, 0, Board.WIDTH), y: near(s.y, 0, Board.HEIGHT), w: near(s.w, 20, 700), h: near(s.h, 20, 700) };
      return Object.values(shape).includes(null) ? [] : [Board.sized(shape)];
    });
  }

  // sized keeps a shape big enough to be found: thin shapes need more.
  static sized(s) {
    const least = { circle: 42, square: 38, triangle: 54, star: 62, hill: 56 }[s.kind];
    return { ...s, w: Math.max(least, Math.min(640, s.w)), h: Math.max(least, Math.min(360, s.h)) };
  }

  get current() { return this.shapes[this.picked]; }

  path(s) {
    const p = new Path2D();
    const unit = new Path2D();
    Board.KINDS[s.kind](unit);
    p.addPath(unit, new DOMMatrix([s.w, 0, 0, s.h, s.x, s.y]));
    return p;
  }

  paint(g = this.canvas.getContext('2d'), shapes = this.shapes) {
    g.fillStyle = Board.BACKGROUND;
    g.fillRect(0, 0, Board.WIDTH, Board.HEIGHT);
    for (const s of shapes) {
      g.fillStyle = Board.PAINTS[s.color];
      g.fill(this.path(s));
    }
  }

  keep() { window.platform?.stack?.changed(); try { localStorage.setItem(Board.KEY, JSON.stringify(this.shapes)); } catch { window.platform?.notKept(); } }

  // remember saves the shapes as they are, for undo. Call it before a change.
  remember() {
    this.drag = null; // whatever was held may be somewhere else in the list now
    this.past.push(JSON.stringify(this.shapes));
    if (this.past.length > 60) this.past.shift();
  }

  undo() {
    if (!this.past.length) return;
    this.drag = null;
    this.shapes = JSON.parse(this.past.pop());
    this.picked = -1;
    this.changed();
  }

  changed() {
    this.paint();
    this.keep();
    this.onchange?.();
  }

  // open shows a song's drawing. Undo stays within a song: what it had when
  // last open is one step back, and other songs keep their own steps.
  open(shapes, song) {
    this.remember();
    if (song !== this.song) {
      this.pasts.set(this.song, this.past);
      this.past = this.pasts.get(song) || [];
      this.song = song;
    }
    this.shapes = shapes;
    while (this.past.at(-1) === JSON.stringify(shapes)) this.past.pop();
    this.picked = -1;
    this.changed();
  }

  renamed(from, to) {
    if (this.song === from) this.song = to;
    if (this.pasts.has(from)) { this.pasts.set(to, this.pasts.get(from)); this.pasts.delete(from); }
  }

  replace(shapes) {
    if (JSON.stringify(shapes) === JSON.stringify(this.shapes)) return;
    this.remember();
    this.shapes = structuredClone(shapes);
    this.picked = -1;
    this.changed();
  }

  // random makes up a drawing that plays well: a hill or two to stand on, a
  // run of one shape for a tune, and a few others round it. Everything starts on
  // one of the 16 beats across, clear of the rest so each is its own note.
  static random(colors) {
    const upTo = (n) => Math.floor(Math.random() * n);
    const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    const [step, paints, shapes] = [Board.WIDTH / 16, shuffled(colors).slice(0, 4 + upTo(3)), []];
    const color = (i) => paints[i % paints.length];
    const fits = (s) => s.x + s.w <= Board.WIDTH - 8 && s.y - s.h >= 20 && s.y + s.h <= Board.HEIGHT
      && shapes.every((o) => Math.abs(o.x - s.x) >= o.w + s.w + 6 || Math.abs(o.y - s.y) >= o.h + s.h + 6);
    const put = (make) => { for (let i = 0; i < 40; i++) { const s = Board.sized(make()); s.x += s.w; if (fits(s)) { shapes.push(s); return; } } };
    const hills = upTo(3);
    for (let i = 0; i < hills; i++) {
      put(() => { const h = 60 + upTo(60); return { kind: 'hill', color: color(i), x: step * upTo(13), y: Board.HEIGHT - h, w: 130 + upTo(150), h }; });
    }
    const [tune, size, apart, first] = [shuffled(['circle', 'square', 'triangle', 'star'])[0], 44 + upTo(22), 2 + upTo(2), upTo(3)];
    let y = 180 + upTo(240);
    for (let x = first; x < 16; x += apart) {
      put(() => { y = Math.max(90, Math.min(480, y + upTo(260) - 130)); return { kind: tune, color: color(hills), x: step * x, y, w: size, h: size }; });
    }
    for (let i = 0, more = 4 + upTo(5); i < more; i++) {
      put(() => {
        const [kind, w] = [shuffled(['circle', 'square', 'triangle', 'star'])[0], 42 + upTo(60)];
        return { kind, color: color(hills + 1 + i), x: step * upTo(15), y: 80 + upTo(480), w: kind === 'square' ? w * (1 + upTo(2)) : w, h: w };
      });
    }
    return shapes;
  }

  // sizeOf is how big a new shape is, from its middle.
  static sizeOf(kind) { return kind === 'hill' ? [170, 90] : [66, 66]; }

  // add puts a shape at x, and at y or anywhere up and down.
  add(kind, color, x, y) {
    if (this.shapes.length >= Board.MOST) return;
    this.remember();
    const size = Board.sizeOf(kind);
    const spot = y === undefined ? { x: Math.round(Math.max(80, Math.min(Board.WIDTH - 80, x))), y: Math.round(150 + Math.random() * 380) } : { x: Math.round(x), y: Math.round(y) };
    this.shapes.push(Board.sized({ kind, color, ...spot, w: size[0], h: size[1] }));
    this.picked = this.shapes.length - 1;
    this.changed();
  }

  // change edits the picked shape.
  change(fields) {
    if (!this.current) return;
    const next = Board.sized({ ...this.current, ...fields });
    if (JSON.stringify(next) === JSON.stringify(this.current)) return;
    this.remember();
    this.shapes[this.picked] = next;
    this.changed();
  }

  scale(by) { if (this.current) this.change({ w: Math.round(this.current.w * by), h: Math.round(this.current.h * by) }); }

  // copy puts another one a whole number of beats along, clear of the first,
  // so it's a new note in time. Past the edge it goes round to the start.
  copy(beat) {
    const s = this.current;
    if (!s || this.shapes.length >= Board.MOST) return;
    this.remember();
    const step = Math.ceil((2 * s.w + 30) / beat) * beat;
    const x = s.x + step <= Board.WIDTH - s.w / 2 ? s.x + step : (s.x + step) % beat + Math.ceil(s.w / beat) * beat;
    this.shapes.push({ ...s, x });
    this.picked = this.shapes.length - 1;
    this.changed();
  }

  remove() {
    if (!this.current) return;
    this.remember();
    this.shapes.splice(this.picked, 1);
    this.picked = -1;
    this.changed();
  }

  // hit is what's at a point: the resize handle, a shape, or nothing. reach
  // is how far off still counts, for fingers.
  hit(x, y, reach) {
    const s = this.current;
    if (s && Math.abs(x - s.x) < s.w * 0.6 && Math.abs(y - s.y) < s.h * 0.6) return { i: this.picked }; // on a small shape the handle reaches its middle
    if (s && Math.hypot(x - (s.x + s.w), y - (s.y + s.h)) < reach * 1.6) return { handle: true, i: this.picked };
    const g = this.canvas.getContext('2d');
    g.save();
    g.lineWidth = reach;
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const p = this.path(this.shapes[i]);
      if (g.isPointInPath(p, x, y) || g.isPointInStroke(p, x, y)) { g.restore(); return { i }; }
    }
    g.restore();
    return null;
  }

  // press starts dragging a shape or its handle; false if there's none there.
  press(x, y, reach) {
    const at = this.hit(x, y, reach);
    this.picked = at ? at.i : -1;
    this.drag = at && { ...at, x, y, was: { ...this.current }, before: JSON.stringify(this.shapes), moved: false };
    return !!at;
  }

  move(x, y) {
    const d = this.drag;
    if (!d) return;
    const [dx, dy] = [x - d.x, y - d.y];
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    if (!d.moved) this.past.push(d.before);
    d.moved = true;
    const edge = (v, most) => Math.max(0, Math.min(most, v));
    this.shapes[d.i] = d.handle ? Board.sized({ ...d.was, w: Math.round(d.was.w + dx), h: Math.round(d.was.h + dy) })
      : { ...d.was, x: Math.round(edge(d.was.x + dx, Board.WIDTH)), y: Math.round(edge(d.was.y + dy, Board.HEIGHT)) }; // whole numbers read better as code
    this.changed();
  }

  release() { this.drag = null; }
}
