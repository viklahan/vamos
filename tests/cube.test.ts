/* The project cube (public/cube.js): the turning, the puzzle, and how it reaches the page. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error a plain browser module, no types
import { SIDES, NORMALS, POSE, facing, front, beside, turn, mul, inv, between, spin, dir, twist, Puzzle } from '../public/cube.js';
import { load } from '../src/content.ts';
import { Renderer } from '../src/render.ts';

const near = (a: number[], b: number[], what?: string) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${what || ''} ${a} vs ${b}`));

test('every side comes to the front the right way up', () => {
  for (let f = 0; f < 6; f++) {
    assert.equal(front(facing(f)), f);
    const u = mul(inv(POSE), facing(f));
    near(turn(u, NORMALS[f]), [0, 0, 1], `side ${f} faces you`);
    near(turn(u, turn(SIDES[f], [0, 1, 0])), [0, 1, 0], `side ${f} is upright`);
    near(turn(u, turn(SIDES[f], [1, 0, 0])), [1, 0, 0], `side ${f} is not mirrored`);
  }
});

test('the six sides are six different directions', () => assert.equal(new Set(NORMALS.map(String)).size, 6));

test('arrow keys go to the neighbour on that side, and reach all six', () => {
  assert.deepEqual([beside(0, 1, 0), beside(0, -1, 0), beside(0, 0, -1), beside(0, 0, 1)], [1, 3, 4, 5]);
  const seen = new Set([0]);
  for (const f of seen) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) seen.add(beside(f, x, y));
  assert.equal(seen.size, 6);
});

test('a turn starts and ends where it should', () => { near(between(facing(0), facing(4), 0), facing(0)); assert.equal(front(between(facing(0), facing(4), 1)), 4); });

test('mixing keeps 26 blocks in 26 places, and putting it back always solves it', () => {
  for (let run = 0; run < 50; run++) {
    const p = new Puzzle();
    for (let i = 0; i < 40; i++) p.do(p.any());
    assert.equal(new Set(p.blocks.map((b: { q: number[] }) => String(p.at(b)))).size, 26);
    assert.ok(!p.solved);
    for (let m = p.back(); m; m = p.back()) p.do(m, true);
    assert.ok(p.solved);
    for (const b of p.blocks) assert.deepEqual(b.q, [0, 0, 0, 1]);
  }
});

test('a twist carries every tile of every side the way it is pushed', () => {
  for (let f = 0; f < 6; f++) for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
    const at = turn(SIDES[f], [x, y, 1.5]), m = turn(SIDES[f], way), [axis, layer, sign] = twist(turn(SIDES[f], [x, y, 1]).map(Math.round), NORMALS[f], m.map(Math.round));
    const to = turn(spin(axis, sign * .1), at), by = [0, 1, 2].reduce((s, i) => s + (to[i] - at[i]) * m[i], 0);
    assert.ok(by > .1, `side ${f} tile ${x},${y} way ${way}`);
    assert.equal(layer, Math.round(at[axis]));
  }
});

test('a twist and its opposite leave nothing to put back', () => {
  const p = new Puzzle();
  p.do([1, -1, 1]); p.do([1, -1, -1]);
  assert.ok(p.solved);
  for (const b of p.blocks) assert.deepEqual(b.q, [0, 0, 0, 1]);
});

test('turning all three rows by hand counts as solved, lying another way round', () => {
  const p = new Puzzle();
  p.do([1, -1, 1]); assert.equal(p.whole(), null);
  p.do([1, 0, 1]); p.do([1, 1, 1]);
  near(p.whole(), spin(1, Math.PI / 2));
});

test('every project has its own side however mixed it is', () => {
  const p = new Puzzle();
  for (let i = 0; i < 200; i++) {
    p.do(p.any());
    const slots = [0, 1, 2, 3, 4, 5].map(f => p.slot(f));
    assert.equal(new Set(slots).size, 6);
    slots.forEach((s, f) => assert.equal(p.owner(s), f));
  }
  assert.equal(dir([0, 0, 1]), 0);
});

test('the page holds an empty place for the cube, above the full list of projects', () => {
  const c = load('tests/fixtures/catalog');
  const html = new Renderer(c, { buildDate: '2026-12-18', css: { shared: '', themes: {} } }).page();
  assert.match(html, /<div class="cube" id="cube"><\/div>\n<ol class="toc">/);
  for (const id of c.site.order) assert.ok(html.includes(`href="#${id}"><span class="no">`), id);
});
