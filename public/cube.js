/* The project cube on the Contents page. One side for each project, in that project's own theme.
   It is built from the contents list under it, so it can only say what the list already says: no copy of its own to
   keep in step, no number the covenant check hasn't read. The list stays the plain way to every project, and stands
   alone when this script can't run.

   Two ways to hold it, on two buttons. Turn: a drag anywhere turns the whole cube, and a finger moving up or down still
   scrolls the page. Twist: a drag on a tile twists its row or column, and a drag beside the cube turns it. A mouse
   starts on Twist, a finger on Turn. A tap opens a project either way. Every twist is remembered, so "Put it back"
   always solves it. Plain CSS 3D, no library. */

/* ---- the turning, kept apart from the page so tests/cube.test.ts can run it ---- */
/** Quaternions are [x, y, z, w]. Axes are the screen's: x right, y down, z towards you. */
export const spin = (axis, a) => { const s = Math.sin(a / 2); return [axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0, Math.cos(a / 2)]; };
export const mul = ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g];
export const inv = ([x, y, z, w]) => [-x, -y, -z, w];
export const turn = (q, [x, y, z]) => { const r = mul(mul(q, [x, y, z, 0]), inv(q)); return [r[0], r[1], r[2]]; };
const unit = q => { const n = Math.hypot(...q); return q.map(v => v / n); };
export function between(a, b, t) {
  let d = a.reduce((s, v, i) => s + v * b[i], 0);
  if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > .9995) return unit(a.map((v, i) => v + (b[i] - v) * t));
  const o = Math.acos(d), k = Math.sin(o);
  return a.map((v, i) => (Math.sin((1 - t) * o) * v + Math.sin(t * o) * b[i]) / k);
}

const Q = Math.PI / 2, ONE = [0, 0, 0, 1];
/** Where each side sits: front, right, back, left, top, bottom. */
export const SIDES = [ONE, spin(1, Q), spin(1, Math.PI), spin(1, -Q), spin(0, Q), spin(0, -Q)];
export const NORMALS = SIDES.map(q => turn(q, [0, 0, 1]).map(Math.round));
/** The resting pose shows the top and right sides too. */
export const POSE = mul(spin(0, -.3), spin(1, -.4));
/** The pose that brings a side to the front, always the right way up. */
export const facing = f => mul(POSE, inv(SIDES[f]));
/** Which side faces you most. */
export const front = q => { const u = mul(inv(POSE), q), z = NORMALS.map(n => turn(u, n)[2]); return z.indexOf(Math.max(...z)); };
/** The side you get to from f by turning a quarter: dx 1 shows what is on the right, dy 1 what is below. */
export const beside = (f, dx, dy) => front(mul(POSE, mul(dx ? spin(1, -dx * Q) : spin(0, dy * Q), inv(SIDES[f]))));

/** The side that points this way. */
export const dir = v => NORMALS.findIndex(n => n.every((x, i) => x === Math.round(v[i])));
/** The twist that carries a tile on side n, at place p, along m: all three in the cube's own axes. */
export function twist(p, n, m) {
  const a = [n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], n[0] * m[1] - n[1] * m[0]], i = a.findIndex(v => Math.abs(v) > .5);
  return [i, Math.round(p[i]), Math.sign(a[i])];
}

/** The puzzle: 26 small blocks, each with a home and the turn it has picked up. */
export class Puzzle {
  constructor() {
    this.blocks = [];
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) this.blocks.push({ home: [x, y, z], q: ONE });
    this.past = [];
  }
  at(b) { return turn(b.q, b.home).map(Math.round); }
  layer([axis, n]) { return this.blocks.filter(b => this.at(b)[axis] === n); }
  /** A move is [axis, layer, direction]. One that takes back the last is not remembered twice. */
  do(m, undo = false) {
    const r = spin(m[0], m[2] * Q), last = this.past.at(-1);
    for (const b of this.layer(m)) b.q = unit(mul(r, b.q));
    if (!undo) { if (last && last[0] === m[0] && last[1] === m[1] && last[2] === -m[2]) this.past.pop(); else this.past.push(m); }
    if (!this.past.length) this.clear();
  }
  clear() { this.past = []; for (const b of this.blocks) b.q = ONE; }
  /** Solved by hand, perhaps lying another way round: every block has picked up the same turn. That turn, or null. */
  whole() {
    const a = this.blocks[0].q;
    return this.blocks.every(b => Math.abs(b.q.reduce((s, v, i) => s + v * a[i], 0)) > .999) ? a : null;
  }
  /** The side a project's middle tile is on now, and the project whose middle tile is on a side. */
  slot(f) { return dir(turn(this.blocks.find(b => String(b.home) === String(NORMALS[f])).q, NORMALS[f])); }
  owner(side) { return NORMALS.findIndex((_, f) => this.slot(f) === side); }
  /** The move that takes the last one back. */
  back() { const m = this.past.pop(); return m && [m[0], m[1], -m[2]]; }
  any(rand = Math.random) {
    const last = this.past.at(-1), axis = last ? (last[0] + 1 + Math.floor(rand() * 2)) % 3 : Math.floor(rand() * 3);
    return [axis, Math.floor(rand() * 3) - 1, rand() < .5 ? -1 : 1];
  }
  get solved() { return !this.past.length; }
}

/** A quaternion and a place, as a CSS matrix. */
export function css([x, y, z, w], [a, b, c] = [0, 0, 0]) {
  const m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, a, b, c, 1];
  return `matrix3d(${m.map(v => +v.toFixed(5)).join(',')})`;
}

/* ---- the page ---- */
const MOVES = 7, LIGHT = [-.3, -.35, .89];

function start(box) {
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* Read the list. More than six projects: the first six. Fewer: the spare sides lead to About. */
  const said = (a, s) => (a.querySelector(s)?.textContent || '').trim();
  const projects = [...document.querySelectorAll('#contents .toc a')].slice(0, 6).map(a => {
    const nm = a.querySelector('.nm'), look = getComputedStyle(nm), em = parseFloat(look.fontSize) || 16;
    return {
      href: a.getAttribute('href'), theme: (a.className.match(/t-[\w-]+/) || [''])[0], no: said(a, '.no'), name: said(a, '.nm'), ds: said(a, '.ds'),
      logo: nm.querySelector('img')?.getAttribute('src') || '',
      type: { fontFamily: look.fontFamily, fontWeight: look.fontWeight, fontStyle: look.fontStyle, fontStretch: look.fontStretch, textTransform: look.textTransform, letterSpacing: `${(parseFloat(look.letterSpacing) || 0) / em}em` }
    };
  });
  if (!projects.length) return box.remove();
  while (projects.length < 6) projects.push({ href: '#about', theme: 't-about', no: '', name: 'About', ds: '', logo: '', type: {} });

  const face = p => {
    const f = h('div', `cube-face ${p.theme}`), nm = h('b', 'cube-name', p.name);
    Object.assign(nm.style, p.type);
    if (p.logo) { const i = h('img', 'cube-logo'); i.src = p.logo; i.alt = ''; i.draggable = false; f.append(i); }
    f.append(h('span', 'cube-no', p.no), nm, h('span', 'cube-ds', p.ds));
    return f;
  };

  const stage = h('div', 'cube-stage'), body = h('div', 'cube-body');
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Project cube. Arrow keys turn it, Enter opens the project facing you.');
  body.setAttribute('aria-hidden', 'true');
  stage.append(body);

  const puzzle = new Puzzle(), faces = projects.map(face), tiles = [];
  for (const b of puzzle.blocks) {
    b.el = h('div', 'cube-block');
    b.tiles = SIDES.map((q, f) => {
      const outside = NORMALS[f].every((n, i) => !n || n === b.home[i]), t = h('i', outside ? 'cube-tile' : 'cube-in');
      if (outside) {
        const [cx, cy] = turn(inv(q), b.home).map(Math.round), copy = faces[f].cloneNode(true);
        copy.style.left = `calc(var(--u) * ${-(cx + 1)})`; copy.style.top = `calc(var(--u) * ${-(cy + 1)})`;
        t.dataset.side = f; t.append(copy);
        t.block = b; t.home = f;
        tiles.push(t);
      }
      t.style.transform = `${css(q)} translateZ(calc(var(--u) / 2))`;
      b.el.append(t);
      return { el: t, f, outside };
    });
    body.append(b.el);
  }

  const chips = h('div', 'cube-chips'), row = h('div', 'cube-row'), tools = h('div', 'cube-row'), open = h('a', 'cube-open'), mix = h('button', 'cube-mix', 'Mix it up'), modes = h('div', 'cube-modes'), hint = h('p', 'cube-hint'), live = h('p', 'cube-live');
  chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Turn the cube to a project');
  live.setAttribute('aria-live', 'polite');
  mix.type = 'button';
  const chip = projects.map((p, f) => {
    const b = h('button', p.theme); b.type = 'button'; b.title = p.name; b.setAttribute('aria-label', `Show ${p.name}`);
    if (p.logo) { const i = h('img'); i.src = p.logo; i.alt = ''; b.append(i); } else b.textContent = p.name[0];
    b.addEventListener('click', () => go(puzzle.slot(f)));
    chips.append(b);
    return b;
  });
  modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'What a drag does');
  const mode = [['Turn', false], ['Twist', true]].map(([word, on]) => { const b = h('button', '', word); b.type = 'button'; b.addEventListener('click', () => hold(on)); modes.append(b); return b; });
  row.append(open); tools.append(modes, mix); /* apart, so a longer name moves nothing */
  box.append(stage, chips, row, tools, hint, live);

  /* What it is doing now. cur is the side facing you, want what the puzzle is on its way to, mark the tile the keys are on. */
  let q = facing(0), cur = 0, u = 0, from = null, to = null, t0 = 0, dur = 0, move = null, want = null, raf = 0, drag = null, twisting = false, mark = [0, 0];
  const ease = t => 1 - (1 - t) ** 3, busy = () => !!(want || move);

  function paint(blocks) {
    body.style.transform = css(q);
    for (const b of blocks || []) b.el.style.transform = css(b.now || b.q, turn(b.now || b.q, b.home).map(v => v * u));
    /* Light: a side turned away from the lamp is darker. */
    for (const b of puzzle.blocks) {
      const all = mul(q, b.now || b.q);
      for (const t of b.tiles) if (t.outside) {
        const n = turn(all, NORMALS[t.f]), lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), s = Math.max(0, .42 * (1 - lit / .77)).toFixed(2);
        if (s !== t.s) t.el.style.setProperty('--shade', t.s = s);
      }
    }
  }

  /** The next twist on the way to solved or mixed. A long history is put back faster, so it never drags on. */
  function next(now) {
    if (want === 'solved' && still.matches) { puzzle.clear(); want = null; settled(); return puzzle.blocks; }
    const m = want === 'solved' ? puzzle.back() : want === 'mixed' && puzzle.past.length < MOVES ? puzzle.any() : null;
    if (m) move = { m, n: 1, undo: want === 'solved', blocks: puzzle.layer(m), a0: 0, a1: m[2] * Q, t0: now, dur: want === 'solved' ? Math.max(50, Math.min(170, 2600 / (puzzle.past.length + 1))) : 170 };
    else if (want) { want = null; settled(); }
    return null;
  }
  function tick(now) {
    raf = 0;
    if (to) { const t = Math.min(1, (now - t0) / dur); q = between(from, to, ease(t)); if (t === 1) { q = to; to = null; } }
    let changed = move || drag?.layer ? null : next(now);
    if (move) {
      const t = move.dur ? Math.min(1, (now - move.t0) / move.dur) : 1, a = move.a0 + (move.a1 - move.a0) * ease(t);
      changed = move.blocks;
      if (t < 1) { const r = spin(move.m[0], a); for (const b of changed) b.now = mul(r, b.q); }
      else {
        const { m, n, undo } = move;
        for (const b of changed) b.now = null;
        for (let i = 0; i < n; i++) puzzle.do(m, undo);
        move = null;
        if (puzzle.solved) changed = puzzle.blocks;
        else if (!want) changed = byHand() || changed;
        settled();
      }
    }
    paint(changed);
    if (to || move || want) wake();
  }
  const wake = () => { raf ||= requestAnimationFrame(tick); };

  /** Solved by hand but lying another way round: the turn goes to the cube, and the blocks start fresh. */
  function byHand() {
    const w = puzzle.whole();
    if (!w) return null;
    q = mul(q, w); to = null; puzzle.clear();
    go(front(q));
    return puzzle.blocks;
  }
  /** What the words, buttons and marker say, after anything moved. */
  function settled() {
    const p = projects[puzzle.owner(cur)], whole = want === 'solved' || (!want && !move && puzzle.solved);
    box.classList.toggle('mixed', !!(move || drag?.layer || want || !puzzle.solved));
    open.href = p.href; open.textContent = `Open ${p.name}`;
    chip.forEach((b, f) => b.setAttribute('aria-pressed', String(puzzle.slot(f) === cur)));
    mix.textContent = whole ? 'Mix it up' : 'Put it back';
    mix.hidden = still.matches && puzzle.solved;
    const at = twisting && tileAt(cur, mark);
    for (const t of tiles) t.classList.toggle('at', t === at);
  }
  function go(side) {
    const p = projects[puzzle.owner(side)];
    if (side !== cur) live.textContent = `${p.name}. ${p.ds}`;
    cur = side; settled();
    if (still.matches) { to = null; q = facing(side); paint(); return; }
    from = q; to = facing(side); t0 = performance.now(); dur = 560; wake();
  }
  const enter = f => { location.hash = projects[f].href; };

  /* Places on the cube: a tile's own spot, and the tile at a spot on the side facing you. */
  const normal = t => turn(t.block.q, NORMALS[t.home]).map(Math.round);
  const spot = (side, [x, y]) => turn(SIDES[side], [x, y, 1]).map(Math.round);
  const tileAt = (side, c) => { const p = String(spot(side, c)), n = String(NORMALS[side]); return tiles.find(t => String(puzzle.at(t.block)) === p && String(normal(t)) === n); };

  function hold(on) {
    twisting = on;
    box.classList.toggle('twist', on);
    mode.forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === on)));
    hint.textContent = on ? 'Drag a tile to twist its row. Drag beside the cube to turn it.' : 'Drag to turn it. Tap the front to open that project.';
    stage.setAttribute('aria-label', on
      ? 'Project cube. Arrow keys move the marker and turn the cube past an edge. Shift and an arrow twists the marked row or column. Enter opens the project facing you.'
      : 'Project cube. Arrow keys turn it, Enter opens the project facing you.');
    settled();
  }
  /** Twist by n quarter turns, from where the hand left it. */
  function letGo(m, blocks, a0, n) {
    const a1 = n * Q, s = Math.sign(n) || 1;
    move = { m: [m[0], m[1], s], n: Math.abs(n), blocks, a0, a1, t0: performance.now(), dur: still.matches ? 0 : 60 + 150 * Math.min(1, Math.abs(a1 - a0) / Q) };
    settled(); wake();
  }

  /* Drag and tap. */
  stage.addEventListener('pointerdown', e => {
    if (e.button || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, at: e.timeStamp, tile: e.target.closest?.('.cube-tile') || null, on: false };
  });
  /** A drag on a tile: the row or column that runs the way the hand moves. */
  function grab(d, dx, dy) {
    const n = normal(d.tile), p = puzzle.at(d.tile.block);
    let best = null;
    for (let i = 0; i < 3; i++) if (!n[i]) for (const s of [1, -1]) {
      const m = [0, 0, 0]; m[i] = s;
      const [x, y] = turn(q, m), len = Math.hypot(x, y), fit = (x * dx + y * dy) / (len || 1);
      if (len > .2 && (!best || fit > best.fit)) best = { fit, m, x, y, len };
    }
    if (!best) return;
    const [axis, layer, sign] = twist(p, n, best.m);
    d.layer = [axis, layer, 1]; d.blocks = puzzle.layer(d.layer); d.a = 0;
    /* The same pull turns a row the same amount on every side, however slanted it looks. */
    d.kx = sign * best.x / (best.len * 1.5 * u); d.ky = sign * best.y / (best.len * 1.5 * u);
    box.classList.add('mixed');
  }
  stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    if (!d.on) {
      const x = e.clientX - d.x, y = e.clientY - d.y;
      if (Math.hypot(x, y) < 6) return;
      d.on = true; stage.setPointerCapture(e.pointerId); box.classList.add('held');
      if (twisting && d.tile && !busy()) grab(d, x, y);
      if (!d.layer) to = null;
    }
    const dx = e.clientX - d.lx, dy = e.clientY - d.ly, dt = Math.max(1, e.timeStamp - d.at), k = 1 / (u * 2.2);
    d.vx = .6 * d.vx + .4 * dx / dt; d.vy = .6 * d.vy + .4 * dy / dt;
    d.lx = e.clientX; d.ly = e.clientY; d.at = e.timeStamp;
    if (d.layer) {
      d.a = (d.lx - d.x) * d.kx + (d.ly - d.y) * d.ky;
      const r = spin(d.layer[0], d.a);
      for (const b of d.blocks) b.now = mul(r, b.q);
      return paint(d.blocks);
    }
    q = unit(mul(mul(spin(1, dx * k), spin(0, -dy * k)), q));
    paint();
  });
  const drop = (e, lost) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; box.classList.remove('held');
    if (!d.on) {
      if (lost || !d.tile) return;
      const side = dir(normal(d.tile));
      if (side === cur || !puzzle.solved) enter(d.tile.home); else go(side);
      return;
    }
    if (lost || e.timeStamp - d.at > 80) d.vx = d.vy = 0;
    if (d.layer) {
      const v = d.vx * d.kx + d.vy * d.ky, end = d.a + v * 120;
      /* A short, clear pull goes one quarter. */
      const n = lost ? 0 : Math.max(-2, Math.min(2, Math.round(end / Q))) || (Math.abs(d.a) > .3 && Math.sign(end) === Math.sign(d.a) ? Math.sign(d.a) : 0);
      return letGo(d.layer, d.blocks, d.a, n);
    }
    const k = 140 / (u * 2.2), tx = d.lx - d.x, ty = d.ly - d.y;
    let f = front(mul(mul(spin(1, d.vx * k), spin(0, -d.vy * k)), q));
    /* A short, clear swipe turns one side even when it stopped before half way. */
    if (f === cur && Math.max(Math.abs(tx), Math.abs(ty)) > 36) f = Math.abs(tx) > Math.abs(ty) ? beside(cur, -Math.sign(tx), 0) : beside(cur, 0, -Math.sign(ty));
    go(f);
  };
  stage.addEventListener('pointerup', e => drop(e, false));
  stage.addEventListener('pointercancel', e => drop(e, true));
  stage.addEventListener('dragstart', e => e.preventDefault());

  /* Keys. Arrows are kept from the page's own next and previous. */
  const KEYS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function arrow([x, y], shift) {
    if (!twisting) return go(beside(cur, x, y));
    if (shift) {
      if (busy() || drag) return;
      const m = twist(spot(cur, mark), NORMALS[cur], turn(SIDES[cur], [x, y, 0]).map(Math.round));
      live.textContent = x ? `${['Top', 'Middle', 'Bottom'][mark[1] + 1]} row twisted ${x > 0 ? 'right' : 'left'}.` : `${['Left', 'Middle', 'Right'][mark[0] + 1]} column twisted ${y > 0 ? 'down' : 'up'}.`;
      return letGo(m, puzzle.layer(m), 0, m[2]);
    }
    const to = [mark[0] + x, mark[1] + y];
    if (Math.abs(to[0]) > 1 || Math.abs(to[1]) > 1) { mark = [x ? -x : mark[0], y ? -y : mark[1]]; return go(beside(cur, x, y)); }
    mark = to; settled();
    live.textContent = `Row ${mark[1] + 2}, column ${mark[0] + 2}.`;
  }
  box.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.key]) { e.preventDefault(); e.stopPropagation(); arrow(KEYS[e.key], e.shiftKey); }
    else if (e.key === 'Enter' && e.target === stage) { e.preventDefault(); enter(puzzle.owner(cur)); }
  });

  mix.addEventListener('click', () => {
    if (drag) return;
    want = want === 'solved' ? 'mixed' : want === 'mixed' || !puzzle.solved || move ? 'solved' : 'mixed';
    settled(); wake();
  });

  /* Size, on every change of the column. The section is hidden until its page is open, so the first size comes then. */
  function fit() {
    const w = stage.clientWidth;
    if (!w) return;
    const n = Math.max(56, Math.min(124, Math.floor(w * .67 / 3)));
    if (n !== u) { u = n; box.style.setProperty('--u', `${u}px`); }
    /* Names are set as large as their side allows. */
    projects.forEach((p, f) => {
      const all = tiles.filter(t => +t.dataset.side === f).map(t => t.querySelector('.cube-name'));
      all[0].style.fontSize = `${u}px`;
      const size = Math.min(u * .72, u * (u * 2.62) / Math.max(1, all[0].offsetWidth));
      for (const n of all) n.style.fontSize = `${size.toFixed(1)}px`;
    });
    paint(puzzle.blocks);
  }
  new ResizeObserver(fit).observe(stage);
  /* The faces load when the page is first shown, so the names are measured again once they are in. */
  document.fonts?.ready.then(fit);
  document.fonts?.addEventListener?.('loadingdone', fit);

  /* It arrives mixed and puts itself together the first time it is seen. */
  if (!still.matches && 'IntersectionObserver' in window) {
    for (let i = 0; i < MOVES; i++) puzzle.do(puzzle.any());
    want = 'solved';
    const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); setTimeout(wake, 350); } }, { threshold: .4 });
    seen.observe(stage);
  }
  still.addEventListener?.('change', () => { if (still.matches && want) want = 'solved'; settled(); if (want) wake(); });
  hold(matchMedia('(pointer: fine)').matches);
  fit();
}

const box = typeof document === 'undefined' ? null : document.getElementById('cube');
if (box) {
  try { if (CSS.supports('transform-style', 'preserve-3d')) start(box); else box.remove(); }
  catch (e) { box.remove(); console.error(e); } /* the list below is the whole page without it */
}
