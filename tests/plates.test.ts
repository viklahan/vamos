/* Screens: the plates' geometry, their markup, what the check holds back, and what the build ships. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { load, validate } from '../src/content.ts';
import { check } from '../src/check.ts';
import { Renderer } from '../src/render.ts';
import { parse, all } from '../src/html.ts';
import { crop, plate, plateHtml, PLATES } from '../src/plates.ts';
import type { Block, Screen } from '../src/types.ts';

const one = (o: Partial<Screen> = {}): Screen => ({ src: 'img/beuk/zen-page.webp', alt: 'A page', w: 2000, h: 1250, title: 'A page', from: 'beuk.studio', on: '2026-12-22', lift: { x: 60, y: 10, w: 20, h: 30 }, ...o });
const site = (items: Screen[]) => { const c = load('content'); c.projects.beuk.blocks = c.projects.beuk.blocks.filter(b => b.t !== 'screens'); c.projects.beuk.blocks.splice(1, 0, { id: 'beuT', t: 'screens', h: 'On screen', items } as Block); return c; };
const page = (c: ReturnType<typeof load>, o = {}) => new Renderer(c, { buildDate: '2026-12-22', css: { shared: '', themes: {} }, ...o }).page();
const held = (c: ReturnType<typeof load>) => check(c, '2026-12-22').filter(i => i.block === 'beuT' && i.lvl === 'hold').map(i => i.msg);

test('a plate stays inside its stage, and the lift keeps the crop’s shape and stands larger', () => {
  for (const [w, h] of [[2000, 1250], [780, 1688], [1440, 900], [3000, 500]]) for (const lift of [{ x: 0, y: 0, w: 100, h: 100 }, { x: 95, y: 95, w: 40, h: 40 }, { x: 60, y: 10, w: 20, h: 47 }, { x: 2, y: 80, w: 90, h: 6 }]) {
    const g = plate(one({ w, h, lift })), c = crop(lift);
    for (const [x, y, bw, bh] of [g.ink, g.cut!, g.lift!]) assert.ok(x >= -.2 && y >= -.2 && x + bw <= 1000.2 && y + bh <= g.sh + .2, JSON.stringify(g));
    assert.ok(Math.abs(g.lift![2] / g.lift![3] - (c.w * w) / (c.h * h)) < .05 * (c.w * w) / (c.h * h));
  }
  const g = plate(one()); assert.ok(g.lift![2] > g.cut![2]);
});
test('the lift stands away from the part it was cut from, unless V says', () => {
  assert.equal(plate(one()).side, 'left');
  assert.equal(plate(one({ lift: { x: 5, y: 5, w: 20, h: 20 } })).side, 'right');
  assert.equal(plate(one({ side: 'right' })).side, 'right');
});
test('one picture file does the print, the lift and the full view, with its alt text once', () => {
  const h = plateHtml(one({ alt: 'A "page" <b>' }), 3, { title: 'A page', text: '', when: 'Captured.', attr: '' });
  const imgs = all(parse(h), e => e.tag === 'img');
  assert.deepEqual([...new Set(imgs.map(i => i.attrs.src))], ['img/beuk/zen-page.webp']);
  assert.equal(imgs.filter(i => i.attrs.alt).length, 1);
  assert.ok(!h.includes('<b>"'));
  assert.equal(all(parse(h), e => e.tag === 'a')[0].attrs.href, 'img/beuk/zen-page.webp');
});
test('with nothing lifted the whole screen shows in colour', () => {
  const h = plateHtml(one({ lift: undefined }), 1, { title: 'A page', text: '', when: '', attr: '' });
  assert.ok(h.includes('plate whole') && !h.includes('pl-lift') && !h.includes('class="k"'));
});
test('the caption says where, when and whose sample it is, and plates count on through the spread', () => {
  const c = site([one({ sample: 'beuk’s own sample story' }), one()]);
  c.projects.beuk.blocks.splice(3, 0, { id: 'beuU', t: 'screens', h: '', items: [one()] } as Block);
  const h = page(c).match(/<section[^>]*id="beuk"[\s\S]*?<\/section>/)![0];
  assert.ok(h.includes('Captured from beuk.studio, 22 Dec 2026. Shows beuk’s own sample story.'));
  assert.deepEqual([...h.matchAll(/class="pl-no">(Plate \d+)/g)].map(m => m[1]), ['Plate 1', 'Plate 2', 'Plate 3']);
});
test('the print V picks reaches the page, and nothing else does', () => {
  const cls = (print?: string) => plateHtml(one({ print } as Partial<Screen>), 1, { title: '', text: '', when: '', attr: '' }).match(/class="(plate[^"]*)"/)![1];
  assert.deepEqual([undefined, 'light', 'straight', 'x" y'].map(cls), ['plate lifted left', 'plate lifted left light', 'plate lifted left straight', 'plate lifted left']);
});
test('a picture whose day is only known from a repository says so', () =>
  assert.ok(page(site([one({ from: 'the X repository', added: true })])).includes('From the X repository, added 22 Dec 2026.')));
test('the script ships only with plates, never in the desk, and parses', () => {
  assert.ok(page(site([one()])).includes('pl-view'));
  assert.ok(!page(site([one()]), { edit: true }).includes('pl-view'));
  const none = load('content'); for (const p of Object.values(none.projects)) p.blocks = p.blocks.filter(b => b.t !== 'screens');
  assert.ok(!page(none).includes('pl-view'));
  new vm.Script(PLATES);
});
test('the check holds back a screen that does not say what it is', () => {
  assert.deepEqual(held(site([one()])), []);
  assert.deepEqual(held(site([])), ['The screens block has no screen yet']);
  const m = held(site([one({ src: '', alt: '', title: '', from: '', on: '' })]));
  assert.equal(m.length, 4);
  assert.ok(held(site([one({ on: 'last week' })])).some(x => /where and when/.test(x)));
});
test('a number in a screen’s words needs a source like any other', () =>
  assert.ok(held(site([one({ text: 'It has 4,321 themes.' })])).some(x => x.includes('4,321'))));
test('content/ is sound and every screen’s picture is there, no heavier than 300 KB', () => {
  const c = load('content'); assert.deepEqual(validate(c), []);
  for (const p of Object.values(c.projects)) for (const b of p.blocks) if (b.t === 'screens') for (const s of b.items) { assert.ok(existsSync(s.src), s.src); assert.ok(readFileSync(s.src).length < 300_000, s.src); }
});

/* The desk's half, run without a browser. */
const desk = () => { const w: any = {}; vm.runInNewContext(readFileSync('public/desk-plates.js', 'utf8'), { window: w, document: { addEventListener() {} } }); return w.VamosPlates; };
test('the box V drags is the same from any corner, and a stray click draws none', () => {
  const d = desk(), v = (o: unknown) => JSON.parse(JSON.stringify(o));
  assert.deepEqual(v(d.box({ x: 10, y: 20 }, { x: 40.04, y: 60 })), { x: 10, y: 20, w: 30, h: 40 });
  assert.deepEqual(v(d.box({ x: 40.04, y: 60 }, { x: 10, y: 20 })), { x: 10, y: 20, w: 30, h: 40 });
  assert.equal(d.box({ x: 10, y: 10 }, { x: 11, y: 40 }), null);
});
test('a screen that cannot be shrunk is stored as chosen', async () => {
  const f = { type: 'image/png', name: 'a.png', size: 9 };
  assert.equal((await desk().ready(f)).file, f);
});
