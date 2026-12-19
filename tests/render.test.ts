/* The golden file: V's Catalog sample. Rendering content/ must give the same words, in the same order, in every
   section, and the same chart data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, all, isEl, norm, type El, type Node } from '../src/html.ts';
import { load, validate } from '../src/content.ts';
import { Renderer } from '../src/render.ts';

const golden = readFileSync('tests/golden/catalog-sample.html', 'utf8');
/* The sample-era content, kept as a fixture: content/ itself moves as the pullers read fresh numbers. */
const c = load('tests/fixtures/catalog');
const html = new Renderer(c, { buildDate: '2026-12-18', css: { shared: '', themes: {} } }).page();

/** Each text node, trimmed and collapsed, in order. Scripts and styles left out. */
function words(n: Node, out: string[] = []): string[] {
  if (!isEl(n)) { const s = norm(n); if (s) out.push(s); return out; }
  if (n.tag === 'script' || n.tag === 'style') return out;
  n.kids.forEach(k => words(k, out));
  return out;
}
const sections = (h: string) => Object.fromEntries(all(parse(h), e => e.tag === 'section').map(s => [s.attrs.id, s] as [string, El]));
const G = sections(golden), R = sections(html);

test('content/ loads with no problems', () => assert.deepEqual(validate(c), []));

test('the site opens on About, then Contents and the spreads in the sample’s order', () =>
  assert.deepEqual(Object.keys(R), ['about', ...Object.keys(G).filter(k => k !== 'about')]));

/* About is now the landing page (V, 19 Dec 2026), so only the contents page and the spreads are held to the sample. */
for (const id of Object.keys(G).filter(k => k !== 'about')) {
  test(`section ${id}: same words, same order`, () => assert.deepEqual(words(R[id]), words(G[id])));
}

test('the top bar starts on About and offers the work', () => {
  const bar = words(all(parse(html), e => e.tag === 'header')[0]);
  assert.deepEqual(bar, ['The Catalog · Vikrant Lahankar', '← Prev', 'About', 'Next →', 'Work']);
});

test('the landing page keeps every About fact the sample had, and adds the career in full', () => {
  const lp = words(R.about).join(' ').replace(/,/g, '');
  const oldCareer = new Set(all(G.about, e => e.attrs.class === 'tl').flatMap(e => words(e)));
  for (const s of words(G.about).filter(w => !oldCareer.has(w) && !/^(YOUR|About the builder|Career|Works with|Elsewhere|Back to contents|Start at No. 01)/.test(w))) assert.ok(lp.includes(s.replace(/,/g, '')), s);
  for (const w of ['Motorola Solutions', 'Pelco', 'Schneider Electric', 'From the field', 'An entire test suite.', '15000', '3000', '18+']) assert.ok(lp.includes(w), w);
});

test('chart series are the sample’s, day for day', () => {
  const series = (h: string) => { const m = /var S=(\{[\s\S]*?\});/.exec(h)!; return m[1]; };
  const g: Record<string, string> = {};
  for (const m of series(golden).matchAll(/(\w+):"([^"]+)"/g)) g[m[1]] = m[2];
  const r = JSON.parse(series(html)) as Record<string, string>;
  assert.equal(r['beuk.perDay'], g.beuk);
  assert.equal(r['quietshelf.perDay'], g.qs);
  assert.equal(r['meadowbee.perDay'], g.mb);
});

test('bar heights, profile bars and file mix match the sample’s inline values', () => {
  const vals = (h: string, re: RegExp) => [...h.matchAll(re)].map(m => m[1]);
  for (const re of [/--h:(\d+)/g, /--w:([\d.]+)/g, /--f:([\d.]+)/g, /title="([^"]+ files)"/g, /--o:([\d.]+)/g]) assert.deepEqual(vals(html, re), vals(golden, re), String(re));
});

const notAbout = (h: string) => Object.entries(sections(h)).filter(([k]) => k !== 'about').map(([, s]) => s);

test('every spread’s id, theme class and data-label match', () => {
  const heads = (h: string) => notAbout(h).map(s => `${s.attrs.id} ${s.attrs.class} ${s.attrs['data-label']}`);
  assert.deepEqual(heads(html), heads(golden));
});

test('every picture keeps its address and alt text', () => {
  const imgs = (h: string) => notAbout(h).flatMap(s => all(s, e => e.tag === 'img')).map(i => `${i.attrs.src} | ${i.attrs.alt}`);
  assert.deepEqual(imgs(html), imgs(golden));
});

test('links go to the same places', () => {
  const links = (h: string) => notAbout(h).flatMap(s => all(s, e => e.tag === 'a')).map(a => `${a.attrs.href} ${norm(words(a).join(' '))}`);
  assert.deepEqual(links(html), links(golden));
});
