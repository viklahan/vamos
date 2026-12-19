/* The golden file: V's Catalog sample. Rendering content/ must give the same words, in the same order, in every
   section, and the same chart data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, all, isEl, norm, type El, type Node } from '../src/html.ts';
import { load, validate } from '../src/content.ts';
import { Renderer } from '../src/render.ts';

const golden = readFileSync('tests/golden/catalog-sample.html', 'utf8');
const c = load();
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

test('every section of the sample is rendered, in the same order', () => assert.deepEqual(Object.keys(R), Object.keys(G)));

for (const id of Object.keys(G)) {
  test(`section ${id}: same words, same order`, () => assert.deepEqual(words(R[id]), words(G[id])));
}

test('the top bar has the same words', () => {
  const bar = (h: string) => words(all(parse(h), e => e.tag === 'header')[0]);
  assert.deepEqual(bar(html), bar(golden));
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

test('every section id, theme class and data-label match', () => {
  const heads = (h: string) => all(parse(h), e => e.tag === 'section').map(s => `${s.attrs.id} ${s.attrs.class} ${s.attrs['data-label']}`);
  assert.deepEqual(heads(html), heads(golden));
});

test('every picture keeps its address and alt text', () => {
  const imgs = (h: string) => all(parse(h), e => e.tag === 'img').map(i => `${i.attrs.src} | ${i.attrs.alt}`);
  assert.deepEqual(imgs(html), imgs(golden));
});

test('links go to the same places', () => {
  const links = (h: string) => all(parse(h), e => e.tag === 'a').map(a => `${a.attrs.href} ${norm(words(a).join(' '))}`);
  assert.deepEqual(links(html), links(golden));
});
