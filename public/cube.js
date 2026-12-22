/* The project cube on the Contents page. One side for each project, in that project's own theme.
   It is built from the contents list under it, so it can only say what the list already says: no copy of its own to
   keep in step, no number the covenant check hasn't read. The list stays the plain way to every project, and stands
   alone when this script can't run.

   Drag or press the arrow keys to turn it, tap the side facing you to open its project. "Mix it up" twists it like the
   puzzle; every twist is remembered, so "Put it back" always solves it. Plain CSS 3D, no library. */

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

/** The puzzle: 26 small blocks, each with a home and the turn it has picked up. */
export class Puzzle {
  constructor() {
    this.blocks = [];
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) this.blocks.push({ home: [x, y, z], q: ONE });
    this.past = [];
  }
  at(b) { return turn(b.q, b.home).map(Math.round); }
  layer([axis, n]) { return this.blocks.filter(b => this.at(b)[axis] === n); }
  /** A move is [axis, layer, direction]. */
  do(m, undo = false) {
    const r = spin(m[0], m[2] * Q);
    for (const b of this.layer(m)) b.q = unit(mul(r, b.q));
    if (undo) { if (!this.past.length) for (const b of this.blocks) b.q = ONE; } else this.past.push(m);
  }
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
        tiles.push(t);
      }
      t.style.transform = `${css(q)} translateZ(calc(var(--u) / 2))`;
      b.el.append(t);
      return { el: t, f, outside };
    });
    body.append(b.el);
  }

  const chips = h('div', 'cube-chips'), row = h('div', 'cube-row'), open = h('a', 'cube-open'), mix = h('button', 'cube-mix', 'Mix it up'), live = h('p', 'cube-live');
  chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Turn the cube to a project');
  live.setAttribute('aria-live', 'polite');
  mix.type = 'button';
  const chip = projects.map((p, f) => {
    const b = h('button', p.theme); b.type = 'button'; b.title = p.name; b.setAttribute('aria-label', `Show ${p.name}`);
    if (p.logo) { const i = h('img'); i.src = p.logo; i.alt = ''; b.append(i); } else b.textContent = p.name[0];
    b.addEventListener('click', () => go(f));
    chips.append(b);
    return b;
  });
  row.append(open, mix);
  box.append(stage, chips, row, h('p', 'cube-hint', 'Drag to turn it. Tap the front to open that project.'), live);

  /* What it is doing now. */
  let q = facing(0), cur = 0, u = 0, from = null, to = null, t0 = 0, dur = 0, move = null, mt0 = 0, want = 'solved', raf = 0, drag = null;
  const ease = t => 1 - (1 - t) ** 3;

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

  function tick(now) {
    raf = 0;
    if (to) { const t = Math.min(1, (now - t0) / dur); q = between(from, to, ease(t)); if (t === 1) { q = to; to = null; } }
    let changed = null;
    if (!move) {
      const m = want === 'solved' ? puzzle.back() : puzzle.past.length < MOVES ? puzzle.any() : null;
      if (m) { move = { m, undo: want === 'solved', blocks: puzzle.layer(m) }; mt0 = now; }
    }
    if (move) {
      const t = Math.min(1, (now - mt0) / 170);
      changed = move.blocks;
      if (t < 1) { const r = spin(move.m[0], move.m[2] * Q * ease(t)); for (const b of changed) b.now = mul(r, b.q); }
      else { for (const b of changed) b.now = null; puzzle.do(move.m, move.undo); if (puzzle.solved) changed = puzzle.blocks; move = null; }
    }
    box.classList.toggle('mixed', !!move || !puzzle.solved);
    paint(changed);
    if (to || move || (want === 'solved' ? !puzzle.solved : puzzle.past.length < MOVES)) wake();
  }
  const wake = () => { raf ||= requestAnimationFrame(tick); };

  function name() {
    const p = projects[cur];
    open.href = p.href; open.textContent = `Open ${p.name}`;
    chip.forEach((b, f) => b.setAttribute('aria-pressed', String(f === cur)));
  }
  function go(f) {
    if (f !== cur) live.textContent = `${projects[f].name}. ${projects[f].ds}`;
    cur = f; name();
    if (still.matches) { to = null; q = facing(f); paint(); return; }
    from = q; to = facing(f); t0 = performance.now(); dur = 560; wake();
  }
  const enter = f => { location.hash = projects[f].href; };

  /* Drag, tap and keys. A finger moving up or down still scrolls the page (touch-action in cube.css). */
  stage.addEventListener('pointerdown', e => {
    if (e.button || drag) return;
    const side = e.target.closest?.('[data-side]')?.dataset.side;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, at: e.timeStamp, side: side === undefined ? -1 : +side, on: false };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.on = true; to = null; stage.setPointerCapture(e.pointerId); box.classList.add('held');
    }
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly, dt = Math.max(1, e.timeStamp - drag.at), k = 1 / (u * 2.2);
    drag.vx = .6 * drag.vx + .4 * dx / dt; drag.vy = .6 * drag.vy + .4 * dy / dt;
    drag.lx = e.clientX; drag.ly = e.clientY; drag.at = e.timeStamp;
    q = unit(mul(mul(spin(1, dx * k), spin(0, -dy * k)), q));
    paint();
  });
  const drop = (e, lost) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; box.classList.remove('held');
    if (!d.on) { if (!lost && d.side >= 0) { if (d.side === cur || !puzzle.solved) enter(d.side); else go(d.side); } return; }
    if (e.timeStamp - d.at > 80) d.vx = d.vy = 0;
    const k = 140 / (u * 2.2), tx = d.lx - d.x, ty = d.ly - d.y;
    let f = front(mul(mul(spin(1, d.vx * k), spin(0, -d.vy * k)), q));
    /* A short, clear swipe turns one side even when it stopped before half way. */
    if (f === cur && Math.max(Math.abs(tx), Math.abs(ty)) > 36) f = Math.abs(tx) > Math.abs(ty) ? beside(cur, -Math.sign(tx), 0) : beside(cur, 0, -Math.sign(ty));
    go(f);
  };
  stage.addEventListener('pointerup', e => drop(e, false));
  stage.addEventListener('pointercancel', e => drop(e, true));
  stage.addEventListener('dragstart', e => e.preventDefault());

  const KEYS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  box.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.key]) { e.preventDefault(); e.stopPropagation(); go(beside(cur, ...KEYS[e.key])); } /* kept from the page's own next and previous */
    else if (e.key === 'Enter' && e.target === stage) { e.preventDefault(); enter(cur); }
  });

  mix.addEventListener('click', () => {
    want = want === 'solved' ? 'mixed' : 'solved';
    mix.textContent = want === 'solved' ? 'Mix it up' : 'Put it back';
    wake();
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
    box.classList.add('mixed');
    const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); setTimeout(wake, 350); } }, { threshold: .4 });
    seen.observe(stage);
  }
  mix.hidden = still.matches;
  still.addEventListener?.('change', () => { mix.hidden = still.matches; if (still.matches) { want = 'solved'; mix.textContent = 'Mix it up'; wake(); } });
  name();
  fit();
}

const box = typeof document === 'undefined' ? null : document.getElementById('cube');
if (box) {
  try { if (CSS.supports('transform-style', 'preserve-3d')) start(box); else box.remove(); }
  catch (e) { box.remove(); console.error(e); } /* the list below is the whole page without it */
}
