/* The launch blockers of 21 Dec 2026: the 3D intro's numbers, the covenant on blog posts, and the deploy workflow. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build, trace } from '../src/build.ts';
import { check, claimedNumbers, numbersIn } from '../src/check.ts';
import { checkPosts, claimsIn, postHolds } from '../src/claims.ts';
import { createBlogDraft, getBlogPost, listBlogPosts, publishBlogDraft, saveBlogPost, type BlogPost, type BlogBlock } from '../src/blog.ts';
import { load } from '../src/content.ts';
import { Renderer } from '../src/render.ts';
import { app, listen } from '../src/server.ts';
import { deleteSiteFact, Refused } from '../src/store.ts';
import { byCls, parse, t as textOf } from '../src/html.ts';
import type { Content } from '../src/types.ts';

const DATE = '2026-12-21';
const WIN = process.platform === 'win32';
const fetcher = async (url: string): Promise<Buffer> => {
  if (url.startsWith('https://fonts.googleapis.com/')) return Buffer.from(new URL(url).searchParams.getAll('family').map(f => `/* latin */\n@font-face {\n  font-family: '${f.split(':')[0]}';\n  src: url(https://fonts.gstatic.com/s/x/${f.split(':')[0].replace(/ /g, '')}.woff2) format('woff2');\n}\n`).join(''));
  if (url.endsWith('.woff2')) return Buffer.from('wOF2' + url);
  if (url.endsWith('OFL.txt')) return Buffer.from('SIL Open Font License 1.1');
  throw new Error('unexpected fetch ' + url);
};

/** A copy of the site with every spread and About settled, and no blog posts: what is left to hold is the test's own. */
function settled(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vamos-cov-'));
  for (const d of ['content', 'public', 'img', 'inbox']) cpSync(d, join(dir, d), { recursive: true });
  rmSync(join(dir, 'content', 'blog'), { recursive: true, force: true });
  const c = load(join(dir, 'content'), join(dir, 'public'));
  for (const p of Object.values(c.projects)) {
    for (const f of Object.values(p.facts)) if (f.tier === 'LEAD' || f.tier === 'REQUEST') Object.assign(f, { tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: DATE });
    p.ties = Object.fromEntries(p.blocks.map(b => [b.id, Object.fromEntries(numbersIn(p, b).map(n => [n, 'v']))]));
    writeFileSync(join(dir, 'content', 'projects', `${p.id}.json`), JSON.stringify(p, null, 2));
  }
  c.site.about.drafted = [];
  c.site.about.elsewhere = c.site.about.elsewhere.map(r => r[2] === 'REQUEST' ? [r[0], r[0] === 'Email' ? 'me@example.com' : 'https://www.linkedin.com/in/example', 'OBSERVED', '', ''] : r);
  writeFileSync(join(dir, 'content', 'site.json'), JSON.stringify(c.site, null, 2));
  return dir;
}
const page = (c: Content) => new Renderer(c, { buildDate: DATE, marks: true, css: { shared: '', themes: {} } }).page();
const introLine = (html: string) => textOf(byCls(parse(html), 'swarm-signal-line'));

/* ---------- 1. The 3D intro ---------- */

test('the 3D intro says the About facts, in their own labels, and follows them when they change', () => {
  const c = load();
  assert.equal(introLine(page(c)), '15,000 devices across remote deployments. 3,000 devices on one site, traced and fixed. Move to fracture the signal.');
  c.site.about.facts.devices.v = 12000;
  assert.match(introLine(page(c)), /^12,000 devices across remote deployments\./);
  assert.doesNotMatch(page(c), /live devices/);
  c.site.about.intro = [];
  assert.equal(introLine(page(c)), 'Move to fracture the signal.');
});

test('the check and the trace cover the intro like any other number', () => {
  const c = load();
  /* Shown only in the intro, a fact with no source still holds publish. */
  c.site.about.stats = c.site.about.stats.filter(k => k !== 'devices');
  Object.assign(c.site.about.facts.devices, { tier: 'LEAD', src: { k: 'sample' } });
  assert.ok(check(c, DATE).some(x => x.page === 'about' && x.fact === 'devices' && x.lvl === 'hold'));
  assert.ok(trace(page(c), c, DATE).wrong.some(w => /about\.devices/.test(w)));
  c.site.about.intro = ['nosuch'];
  assert.ok(check(c, DATE).some(x => /"nosuch" that does not exist/.test(x.msg)));
});

test('a number typed into the intro’s markup is caught by the trace', () => {
  const c = load(), html = page(c);
  assert.ok(!trace(html, c, DATE).wrong.some(w => /3D intro/.test(w)));
  for (const typed of ['15,000 live devices. ', 'Forty sites. ']) {
    const bad = html.replace('Move to fracture the signal.', typed + 'Move to fracture the signal.');
    assert.ok(trace(bad, c, DATE).wrong.some(w => /The 3D intro shows/.test(w)), typed);
  }
});

test('deleting an About fact takes it out of the intro too', () => {
  const dir = settled();
  deleteSiteFact(dir, 'devices');
  assert.deepEqual(load(join(dir, 'content'), join(dir, 'public')).site.about.intro, ['site']);
});

/* ---------- 2. Blog posts ---------- */

const src = (title: string) => ({ id: 's1', title, url: 'https://example.com/a', pub: 'Example' });
const post = (blocks: BlogBlock[], extra: Partial<BlogPost> = {}): BlogPost =>
  ({ vamos: 1, slug: 'a-post', title: 'A post', format: 'thought', category: 'Notes', date: DATE, dek: 'A summary.', blocks, sources: [], ...extra });
const p = (text: string, id = 'b1'): BlogBlock => ({ id, t: 'p', text });
const open = (x: BlogPost) => claimsIn(x).filter(c => !c.ok).map(c => c.key);

test('numbers: a word that only opens a sentence is not a name', () => {
  assert.deepEqual(claimedNumbers('In 40 cases it failed. Over 300 cameras. Node 22 and Postgres 16.'), ['40', '300']);
});

test('a number in a post passes when its own sentence cites a listed source, or when it is V’s word', () => {
  assert.deepEqual(open(post([p('Forty cameras dropped.')])), ['forty']);
  assert.deepEqual(open(post([p('Forty cameras dropped.[^1] Then it rained.')], { sources: [src('Log')] })), []);
  assert.deepEqual(open(post([p('Forty cameras dropped. The disks were fine.[^1]')], { sources: [src('Log')] })), ['forty'], 'the next sentence’s source does not speak for it');
  assert.deepEqual(open(post([p('Forty cameras dropped.[^2]')], { sources: [src('Log')] })), ['forty'], 'a source that is not listed');
  assert.deepEqual(open(post([p('Forty cameras dropped, like `[^1]` shows.')], { sources: [src('Log')] })), ['forty'], 'a code sample is not a citation');
  assert.deepEqual(open(post([p('Forty cameras dropped.')], { ties: { b1: { forty: 'v' } } })), []);
  assert.deepEqual(open(post([p('Forty dropped.[^1] Later, forty more.')], { sources: [src('Log')] })), ['forty'], 'said twice, backed once');
});

test('every place a post makes a claim is read: lists, tables, captions, specs, title and summary', () => {
  const x = post([
    { id: 'l', t: 'ul', items: ['Twelve sites', 'No number here'] },
    { id: 't', t: 'table', headers: ['Part', 'Ms'], rows: [{ cells: ['Parser', '12'] }, { cells: ['Writer[^1]', '90'] }] },
    { id: 'g', t: 'gallery', images: [{ src: 'img/a.png', alt: 'a', caption: 'Seven racks' }] },
    { id: 'v', t: 'verdict', subject: 'A film', score: '9 / 10', specs: [{ key: 'Runtime', value: '106 minutes' }] },
    { id: 'n', t: 'timeline', entries: [{ label: 'Later', heading: 'Three visits', text: '' }] }
  ], { sources: [src('Log')], title: 'Twenty years on', dek: 'What 90 ms costs.' });
  assert.deepEqual(open(x).sort(), ['106', '12', 'seven', 'three', 'twelve', 'twenty'], 'the score is an opinion, and the summary’s 90 is backed in the table');
});

test('a quotation needs a listed source or V’s word', () => {
  const q = (cite: string, extra: Partial<BlogPost> = {}) => open(post([{ id: 'q', t: 'quote', text: 'It was the switch.', cite }], extra));
  assert.deepEqual(q('Escalation notes'), ['quote'], 'an attribution alone is not a source');
  assert.deepEqual(q('Escalation notes[^1]', { sources: [src('Notes')] }), []);
  assert.deepEqual(q('Me', { ties: { q: { quote: 'v' } } }), []);
});

test('a source nobody could find, and a picture with no alt text, hold a post back', () => {
  const msgs = postHolds(post([p('Forty cameras.[^1]'), { id: 'x', t: 'pic', src: 'img/a.png' }], { sources: [{ id: 's1', title: 'Something' }] })).map(h => h.msg).join('\n');
  assert.match(msgs, /Source 1 \(Something\) needs/);
  assert.match(msgs, /"forty" has no source/);
  assert.match(msgs, /no alt text/);
});

test('publish refuses a post that fails a required rule or an unsourced claim, and leaves the draft where it was', () => {
  const dir = settled();
  const d = createBlogDraft(dir, 'Gaps', 'Notes', DATE, 'thought');
  /* The post from the review of 21 Dec: no summary, and a citation to a source that does not exist. */
  saveBlogPost(dir, d.dir, { ...d.post, dek: '', blocks: [p('It broke.[^3]')] });
  assert.throws(() => publishBlogDraft(dir, d.dir), (e: Refused) => /Not published: 2 things/.test(e.message) && /Missing: summary/.test(e.detail.join()) && /\[\^3\]/.test(e.detail.join()));
  assert.ok(existsSync(join(dir, 'content', 'blog', d.dir)));
  assert.equal(listBlogPosts(dir).filter(e => !e.draft).length, 0);
  for (const f of ['essay', 'deep-dive', 'review'] as const) {
    const x = createBlogDraft(dir, `A ${f}`, '', DATE, f);
    saveBlogPost(dir, x.dir, { ...x.post, dek: '' });
    assert.throws(() => publishBlogDraft(dir, x.dir), /Not published/, f);
  }
  saveBlogPost(dir, d.dir, { ...d.post, blocks: [p('Forty cameras.')] });
  assert.throws(() => publishBlogDraft(dir, d.dir), (e: Refused) => /"forty" has no source/.test(e.detail.join()));
  saveBlogPost(dir, d.dir, { ...d.post, blocks: [p('Forty cameras.')], ties: { b1: { forty: 'v' } } });
  assert.equal(publishBlogDraft(dir, d.dir).draft, false);
});

test('a published post edited later, or put in the folder by hand, stops the build; a draft never does', async () => {
  const dir = settled();
  const d = createBlogDraft(dir, 'Later', 'Notes', DATE, 'thought');
  await build(dir, { date: DATE, fetcher, browser: null });
  const live = publishBlogDraft(dir, d.dir);
  saveBlogPost(dir, live.dir, { ...live.post, blocks: [p('It took 90 days.')] });
  const items = checkPosts(listBlogPosts(dir));
  assert.deepEqual(items.map(x => [x.lvl, x.page, x.block]), [['hold', `blog/${live.dir}`, 'b1']]);
  await assert.rejects(build(dir, { date: DATE, fetcher, browser: null }), (e: Refused) => /1 thing holds back publish/.test(e.message) && /"90"/.test(e.detail.join()));

  saveBlogPost(dir, live.dir, { ...live.post, blocks: [p('It took 90 days.')], ties: { b1: { '90': 'v' } } });
  const r = await build(dir, { date: DATE, fetcher, browser: null });
  assert.ok(r.items.some(x => x.lvl === 'word' && x.page === `blog/${live.dir}`), 'V’s word passes and is listed');

  const byHand = join(dir, 'content', 'blog', `${DATE}-by-hand`);
  mkdirSync(byHand, { recursive: true });
  writeFileSync(join(byHand, 'post.json'), JSON.stringify(post([p('Fine.')], { slug: 'by-hand', dek: '' })));
  await assert.rejects(build(dir, { date: DATE, fetcher, browser: null }), (e: Refused) => /Missing: summary/.test(e.detail.join()));
});

test('"my word" goes when the claim it was given to goes', () => {
  const dir = settled();
  const d = createBlogDraft(dir, 'Ties', 'Notes', DATE, 'thought');
  saveBlogPost(dir, d.dir, { ...d.post, blocks: [p('Forty cameras.')], ties: { b1: { forty: 'v' }, gone: { ten: 'v' } } });
  assert.deepEqual(getBlogPost(dir, d.dir)!.post.ties, { b1: { forty: 'v' } });
  saveBlogPost(dir, d.dir, { ...getBlogPost(dir, d.dir)!.post, blocks: [p('Fifty cameras.')] });
  assert.equal(getBlogPost(dir, d.dir)!.post.ties, undefined);
});

test('the desk refuses to publish with the reasons, and lists a held post with the rest of the check', async () => {
  const dir = settled();
  const s = app(dir, { fetcher, browser: null }), port = await listen(s, 8530);
  const call = async (m: string, path: string, b?: unknown) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { 'x-vamos': '1', 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json() as any }; };
  try {
    const made = (await call('POST', '/api/blog', { title: 'Desk', category: 'Notes', format: 'thought' })).body.blogPost;
    const saved = (await call('PUT', `/api/blog/${made.dir}`, { ...made.post, blocks: [p('Forty cameras.')] })).body.blogPost;
    assert.deepEqual(saved.claims.map((c: any) => [c.block, c.key, c.ok]), [['b1', 'forty', '']]);
    assert.equal(saved.rules.find((r: any) => r.id === 'covenant').ok, false);
    const no = await call('POST', `/api/blog/${made.dir}/publish`);
    assert.equal(no.status, 400);
    assert.match(no.body.detail.join(), /"forty" has no source/);
    await call('PUT', `/api/blog/${made.dir}`, { ...made.post, blocks: [p('Plain.')] });
    const pub = (await call('POST', `/api/blog/${made.dir}/publish`)).body.blogPost;
    const after = await call('PUT', `/api/blog/${pub.dir}`, { ...pub.post, blocks: [p('Forty cameras.')] });
    assert.ok(after.body.items.some((x: any) => x.lvl === 'hold' && x.page === `blog/${pub.dir}`));
  } finally { s.close(); }
});

/* ---------- 3. The deploy workflow ---------- */

const yml = readFileSync('.github/workflows/deploy.yml', 'utf8').replace(/\r\n/g, '\n');
const steps = yml.slice(yml.indexOf('    steps:\n')).split(/\n(?=      - name: )/).slice(1);
const step = (name: string) => { const s = steps.find(x => x.includes(`- name: ${name}\n`)); assert.ok(s, name); return s; };
const script = (name: string) => step(name).split(/\n        run: \|\n/)[1].split('\n').map(l => l.slice(10)).join('\n');

test('no step’s if: reads a secret, and nothing builds or deploys while the check holds', () => {
  for (const m of yml.matchAll(/^\s*if:(.*)$/gm)) assert.doesNotMatch(m[1], /secrets\./, 'GitHub does not allow secrets in if:');
  assert.match(step('Build production Catalog + Blog site'), /if: steps\.covenant\.outputs\.clear == 'true'/);
  assert.match(step('Deploy dist/ to Hetzner Cloud'), /if: steps\.covenant\.outputs\.clear == 'true' && steps\.target\.outputs\.ready == 'true'/);
});

test('package-lock.json is in step with package.json, so npm ci works', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')), lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
  for (const d of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) assert.ok(lock.packages[`node_modules/${d}`], d);
});

test('the workflow’s own scripts: held on a push ends quietly, by hand it fails, a crash fails, clear goes on', { skip: WIN }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'vamos-ci-'));
  const run = (name: string, env: Record<string, string>, npm?: string) => {
    if (npm) { writeFileSync(join(dir, 'npm'), `#!/bin/sh\n${npm}\n`); chmodSync(join(dir, 'npm'), 0o755); }
    const out = join(dir, 'out'), sum = join(dir, 'sum');
    writeFileSync(out, ''); writeFileSync(sum, '');
    /* As GitHub runs shell: bash. */
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script(name)], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, ...env } });
    return { code: r.status, log: r.stdout, out: readFileSync(out, 'utf8').trim() };
  };
  const held = 'echo "Held back (50)"; exit 1', push = { GITHUB_EVENT_NAME: 'push' }, hand = { GITHUB_EVENT_NAME: 'workflow_dispatch' };
  assert.deepEqual((({ code, out }) => ({ code, out }))(run('Covenant check', push, held)), { code: 0, out: 'clear=false' });
  assert.match(run('Covenant check', push, held).log, /::warning::Not built or deployed: 50 held back/);
  assert.equal(run('Covenant check', hand, held).code, 1);
  const crash = run('Covenant check', push, 'echo "boom" >&2; exit 1');
  assert.equal(crash.code, 1, 'a check that crashed is not a check that held');
  assert.equal(crash.out, '');
  assert.deepEqual((({ code, out }) => ({ code, out }))(run('Covenant check', push, 'echo "Held back (0)"; exit 0')), { code: 0, out: 'clear=true' });
  const all = { SSH_KEY: 'k', SSH_HOST: 'h', SSH_USER: 'u', REMOTE_PATH: '/var/www/vamos' };
  assert.equal(run('Look for the server\'s settings', all).out, 'ready=true');
  const some = run('Look for the server\'s settings', { ...all, SSH_KEY: '', SSH_USER: '' });
  assert.equal(some.out, 'ready=false');
  assert.match(some.log, /not set: HETZNER_USER HETZNER_SSH_KEY/);
});
