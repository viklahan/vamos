/* The covenant check, on small hand-made projects and on the imported content. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, factIssues, numbersIn } from '../src/check.ts';
import { load } from '../src/content.ts';
import type { Block, Content, Fact, Project } from '../src/types.ts';

const T = '2026-12-19';
const theme = { cls: 't-x', bg: '#ffffff', ink: '#111111', mut: '#555555', acc: '#0c6b58', line: '#dddddd', card: '#fafafa', disp: 'Bitter', body: 'Lato', mono: 'IBM Plex Mono' };
const proj = (facts: Record<string, Fact>, blocks: Block[], extra: Partial<Project> = {}): Project =>
  ({ vamos: 1, id: 'x', name: 'X', kicker: 'k', dek: 'd', toc: 't', status: 's', tags: [], theme, sources: [], facts, blocks: [{ id: 'h', t: 'header' }, ...blocks], ...extra });
const site = (order: string[]): Content['site'] => ({ vamos: 1, title: 'T', owner: 'O', edition: 'E', season: 'S', buildLabel: 'B', order,
  contents: { h1: '', lede: '', meta: [], src: [] },
  about: { kicker: '', h2: '', role: '', employer: '', team: '', location: '', lede: '', paras: [], src: [], facts: {}, stats: [], story: { h: '', title: '', steps: [] }, works: [], career: [], elsewhere: [] } });
const run = (p: Project) => check({ site: site([p.id]), projects: { [p.id]: p } }, T);
const stats = (keys: string[]): Block => ({ id: 's', t: 'stats', left: [], facts: keys });

test('a LEAD or REQUEST fact holds back publish', () => {
  const p = proj({ a: { l: 'A', v: 1, tier: 'LEAD', src: { k: 'sample' } }, b: { l: 'B', v: 2, tier: 'REQUEST', src: { k: 'v' } } }, [stats(['a', 'b'])]);
  assert.equal(run(p).filter(x => x.lvl === 'hold').length, 2);
});

test('an OBSERVED fact needs what was read and when', () => {
  const f = (o: Partial<Fact>): Fact => ({ l: 'A', v: 1, tier: 'OBSERVED', src: { k: 'repo' }, ...o });
  assert.ok(factIssues(proj({}, []), 'a', f({}), T).some(x => x[0] === 'hold'));
  assert.ok(factIssues(proj({}, []), 'a', f({ src: { k: 'repo', ref: 'o/r main' } }), T).some(x => x[0] === 'hold'));
  const ok = factIssues(proj({}, []), 'a', f({ src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: T }), T);
  assert.deepEqual(ok, []);
});

test('a repository read with no commit, or older than 30 days, is worth a look but does not hold', () => {
  const iss = factIssues(proj({}, []), 'a', { l: 'A', v: 1, tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main' }, read: '2026-10-01' }, T);
  assert.deepEqual(iss.map(x => x[0]), ['look', 'look']);
});

test('your word passes but is listed', () => {
  const iss = factIssues(proj({}, []), 'a', { l: 'A', v: 7, tier: 'OBSERVED', src: { k: 'v', ref: 'Typed by V' }, read: T }, T);
  assert.deepEqual(iss.map(x => x[0]), ['word']);
});

test('a DERIVED fact is only as good as what it was worked out from', () => {
  const base: Fact = { l: 'Per day', v: '2026-12-01:3', tier: 'LEAD', src: { k: 'sample' } };
  const d: Fact = { l: 'Commits', v: 3, tier: 'DERIVED', src: { k: 'derived', from: ['perDay'] } };
  assert.ok(factIssues(proj({ perDay: base }, []), 'c', d, T).some(x => x[0] === 'hold'));
  assert.deepEqual(factIssues(proj({ perDay: { ...base, tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: T } }, []), 'c', d, T), []);
});

test('numbers in prose need a source; versions, dates, ratios and joined words do not count', () => {
  const p = proj({}, []);
  const text = (s: string): Block => ({ id: 't', t: 'text', paras: [s] });
  assert.deepEqual(numbersIn(p, text('Node 22, OAuth 2.1 and Postgres 16 on a two-step login.')), []);
  assert.deepEqual(numbersIn(p, text('Recorded on 12 Nov 2026, in 1:1, 4:5 and 9:16.')), []);
  assert.deepEqual(numbersIn(p, text('Forty route modules and 35 migrations. One place.')), ['forty', '35']);
});

test('a number tied to a fact or to your word stops holding', () => {
  const f: Fact = { l: 'Routes', v: 40, tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: T };
  const p = proj({ routes: f }, [{ id: 't', t: 'text', paras: ['Forty route modules and 35 migrations.'] }], { ties: { t: { forty: 'routes', '35': 'v' } } });
  const items = run(p);
  assert.equal(items.filter(x => x.lvl === 'hold').length, 0);
  assert.equal(items.filter(x => x.lvl === 'word').length, 1);
});

test('an employer’s project holds until cleared', () => {
  assert.ok(run(proj({}, [], { work: true })).some(x => x.lvl === 'hold'));
  assert.ok(!run(proj({}, [], { work: true, cleared: true })).some(x => x.lvl === 'hold'));
});

test('the imported sample: what holds and what passes, as recorded on 19 Dec 2026', () => {
  const c = load(), items = check(c, T);
  const holds = (page: string) => items.filter(x => x.page === page && x.lvl === 'hold');
  // beuk's commits, busiest day, per-day series and file mix are read from viklahan/beuk: none of them holds.
  for (const k of ['perDay', 'commits', 'busiestDay', 'fileMix', 'typescriptFiles']) assert.ok(!holds('beuk').some(x => x.fact === k), k);
  // Every Onvify number holds: the sample names no repository for them.
  assert.ok(Object.keys(c.projects.onvify.facts).every(k => holds('onvify').some(x => x.fact === k)));
  // The landing page waits on V's read of the parts Claude drafted. V gave LinkedIn and the contact address on
  // 21 Dec 2026. It does not wait on the résumé (made at build time). Its numbers are V's word, and the product count is worked out.
  const about = holds('about').map(x => x.msg);
  assert.equal(about.filter(m => /drafted by Claude/.test(m)).length, c.site.about.drafted!.length);
  assert.deepEqual(about.filter(m => !/drafted by Claude/.test(m)), []);
  for (const r of c.site.about.elsewhere) if (r[0] === 'LinkedIn' || r[0] === 'Email') Object.assign(r, { 1: '', 2: 'REQUEST' });
  assert.deepEqual(check(c, T).filter(x => x.page === 'about' && x.lvl === 'hold' && !/drafted by Claude/.test(x.msg)).map(x => x.msg.split(':')[0]), ['LinkedIn', 'Email'], 'an empty address still holds');
  assert.ok(items.some(x => x.page === 'about' && x.lvl === 'word' && x.fact === 'years'));
});

test('the product count on the landing page must match the contents order', () => {
  const c = load();
  c.site.about.facts.built.v = 7;
  assert.ok(check(c, T).some(x => x.page === 'about' && x.fact === 'built' && x.lvl === 'hold'));
});
