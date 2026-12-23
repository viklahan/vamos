/* Slice 3: the build, the résumé and publish. Fonts come from a stand-in for Google Fonts, and the browser and gh
   are stand-in scripts (so those tests skip on Windows), so nothing here needs the network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { build, trace, shownFacts } from '../src/build.ts';
import { publish } from '../src/publish.ts';
import { check, numbersIn } from '../src/check.ts';
import { load } from '../src/content.ts';
import { candidates, findBrowser } from '../src/browser.ts';
import { faces, cssUrl } from '../src/webfonts.ts';
import { Renderer } from '../src/render.ts';
import { Refused } from '../src/store.ts';
import { app, listen } from '../src/server.ts';
import type { Content } from '../src/types.ts';

const DATE = '2026-12-19';
const WIN = process.platform === 'win32';

/* A stand-in for Google Fonts: one Latin and one Cyrillic block per family asked for. */
const fetcher = async (url: string): Promise<Buffer> => {
  if (url.startsWith('https://fonts.googleapis.com/')) {
    const fams = new URL(url).searchParams.getAll('family').map(f => f.split(':')[0]);
    return Buffer.from(fams.map(f => `/* cyrillic */\n@font-face {\n  font-family: '${f}';\n  src: url(https://fonts.gstatic.com/s/${f.replace(/ /g, '')}/cyr.woff2) format('woff2');\n}\n/* latin */\n@font-face {\n  font-family: '${f}';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/${f.replace(/ /g, '')}/latin.woff2) format('woff2');\n  unicode-range: U+0000-00FF;\n}\n`).join(''));
  }
  if (url.endsWith('.woff2')) return Buffer.from('wOF2' + url);
  if (url.endsWith('OFL.txt')) return Buffer.from('Copyright the authors. SIL Open Font License, Version 1.1');
  throw new Error('unexpected fetch ' + url);
};

/** A copy of the repository's content, public sheets and pictures in a fresh folder. */
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vamos-build-'));
  for (const d of ['content', 'public', 'img', 'inbox']) cpSync(d, join(dir, d), { recursive: true });
  return dir;
}

/** Make every claim pass: LEADs and REQUESTs become your word, numbers in the text are tied to your word, About is
 *  confirmed and filled in. Only for tests: it stands in for the work V does in the desk. */
function settleAll(dir: string): Content {
  const c = load(join(dir, 'content'), join(dir, 'public'));
  for (const p of Object.values(c.projects)) {
    for (const f of Object.values(p.facts)) if (f.tier === 'LEAD' || f.tier === 'REQUEST') Object.assign(f, { tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: DATE });
    p.ties = Object.fromEntries(p.blocks.map(b => [b.id, Object.fromEntries(numbersIn(p, b).map(n => [n, 'v']))]));
    writeFileSync(join(dir, 'content', 'projects', `${p.id}.json`), JSON.stringify(p, null, 2));
  }
  const a = c.site.about;
  a.drafted = [];
  a.elsewhere = a.elsewhere.map(r => r[0] === 'Email' || r[0] === 'LinkedIn' ? [r[0], r[0] === 'Email' ? 'me@example.com' : 'https://www.linkedin.com/in/example', 'OBSERVED', '', ''] : r);
  writeFileSync(join(dir, 'content', 'site.json'), JSON.stringify(c.site, null, 2));
  return load(join(dir, 'content'), join(dir, 'public'));
}

function stub(dir: string, name: string, body: string): string {
  const p = join(dir, name);
  writeFileSync(p, `#!/bin/sh\n${body}\n`);
  chmodSync(p, 0o755);
  return p;
}

test('a build refuses while anything holds back publish, and leaves no dist/', async () => {
  const dir = repo();
  await assert.rejects(build(dir, { date: DATE, fetcher, browser: null }), (e: Refused) => /hold back publish/.test(e.message) && e.detail.length > 0);
  assert.equal(existsSync(join(dir, 'dist')), false);
});

test('a draft build: banner, noindex, self-hosted faces, only the pictures shown, résumé without held numbers', async () => {
  const dir = repo();
  const donut = JSON.parse(readFileSync(join(dir, 'content/projects/donut.json'), 'utf8'));
  donut.facts.cloudInferenceCost.tier = 'LEAD'; donut.resume = ['cloudInferenceCost'];
  writeFileSync(join(dir, 'content/projects/donut.json'), JSON.stringify(donut));
  const r = await build(dir, { date: DATE, draft: true, fetcher, browser: null });
  assert.equal(r.out, join(dir, 'drafts', 'site'));
  const html = readFileSync(join(r.out, 'index.html'), 'utf8');
  assert.match(html, /class="draftbar"/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.doesNotMatch(html, /data-(fact|tier|block)=/);
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/);
  assert.match(html, /href="css\/fonts\.css"/);
  const fonts = readFileSync(join(r.out, 'css', 'fonts.css'), 'utf8');
  assert.doesNotMatch(fonts, /cyr\.woff2|gstatic/, 'only Latin subsets, all local');
  for (const f of readdirSync(join(r.out, 'fonts')).filter(f => f.endsWith('.woff2'))) assert.ok(fonts.includes(`../fonts/${f}`));
  assert.match(readFileSync(join(r.out, 'fonts', 'LICENSES.txt'), 'utf8'), /==== Inter ====/);
  const imgs = readdirSync(join(r.out, 'img'));
  assert.ok(imgs.includes('logo-beuk.png') && imgs.includes('gg-studio-kits.webp'));
  assert.equal(r.resume, 'resume.html');
  assert.match(html, /<a href="resume\.html">Résumé<\/a>/);
  assert.ok(r.notes.some(n => /No Edge or Chrome/.test(n)));
  const cv = readFileSync(join(r.out, 'resume.html'), 'utf8');
  assert.match(cv, /Vikrant Lahankar/);
  assert.doesNotMatch(cv, /Cloud cost per frame/, 'a LEAD on DONUT never reaches the résumé');
  assert.match(cv, /2,669/, 'beuk commits are worked out from an observed series');
});

test('once every claim passes, the build writes dist/ with nothing held, and every number traces to its fact', async () => {
  const dir = repo();
  const c = settleAll(dir);
  assert.deepEqual(check(c, DATE).filter(x => x.lvl === 'hold'), []);
  const r = await build(dir, { date: DATE, fetcher, browser: null });
  assert.equal(r.out, join(dir, 'dist'));
  assert.equal(r.traced, shownFacts(c).length);
  const html = readFileSync(join(r.out, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /draftbar|noindex/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /href="mailto:me@example\.com"/);
  assert.match(html, /<b>Résumé<\/b><span><a href="resume\.html">resume\.html<\/a>/);
});

test('the trace finds a number shown without its mark', () => {
  const c = load('content');
  c.projects.beuk.facts.importFormats.tier = 'LEAD';
  const html = new Renderer(c, { buildDate: DATE, marks: true, css: { shared: '', themes: {} } }).page();
  const ok = trace(html, c, DATE);
  assert.ok(ok.traced > 20);
  const cut = html.replace(/ data-fact="beuk\.testFiles" data-tier="OBSERVED"/, '');
  assert.ok(trace(cut, c, DATE).wrong.some(w => w.startsWith('beuk.testFiles')));
  assert.ok(ok.wrong.some(w => /Import formats/.test(w)), 'a LEAD shown on the page is caught');
});

test('numbers in a spread header are checked too', () => {
  const c = load('content');
  const p = c.projects.quietshelf;
  assert.ok(numbersIn(p, p.blocks[0]).includes('five'), 'Quiet Shelf’s contents line says "Five free tools"');
});

test('fonts: only Latin subsets are kept, and the address asks for just the faces in use', () => {
  const css = '/* cyrillic */\n@font-face { font-family: \'Inter\'; src: url(https://x/c.woff2); }\n/* latin */\n@font-face { font-family: \'Inter\'; src: url(https://x/l.woff2); }';
  assert.deepEqual(faces(css).map(f => f.url), ['https://x/l.woff2']);
  assert.equal(cssUrl(['Inter', 'Bricolage Grotesque']), 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Inter:wght@400..700&display=swap');
});

test('the browser: VAMOS_BROWSER wins, a missing one is none, and Windows looks for Edge first', () => {
  assert.equal(findBrowser({ VAMOS_BROWSER: '/no/such/browser' }), null);
  assert.equal(findBrowser({ VAMOS_BROWSER: process.execPath }), process.execPath);
  assert.match(candidates({ PROGRAMFILES: 'C:\\Program Files' }, 'win32')[0], /msedge\.exe$/);
});

test('with a browser, the résumé is printed and the site links the PDF; when it fails, the HTML', { skip: WIN }, async () => {
  const dir = repo();
  const good = stub(dir, 'browser', 'for a in "$@"; do case "$a" in --print-to-pdf=*) printf "%%PDF-1.4 stand-in" > "${a#--print-to-pdf=}";; esac; done');
  const r = await build(dir, { date: DATE, draft: true, fetcher, browser: good });
  assert.equal(r.resume, 'resume.pdf');
  assert.ok(r.files.includes('resume.pdf'));
  assert.match(readFileSync(join(r.out, 'index.html'), 'utf8'), /<a href="resume\.pdf">Résumé \(PDF\)<\/a>/);
  const bad = stub(dir, 'broken', 'echo "no display" >&2; exit 3');
  const r2 = await build(dir, { date: DATE, draft: true, fetcher, browser: bad });
  assert.equal(r2.resume, 'resume.html');
  assert.ok(r2.notes.some(n => /could not print/.test(n) && /no display/.test(n)));
});

test('publish: a branch with content/ only, pushed, and a pull request with the check’s result; dry run changes nothing', { skip: WIN }, async () => {
  const dir = repo();
  const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  const origin = mkdtempSync(join(tmpdir(), 'vamos-origin-'));
  execFileSync('git', ['init', '--bare', '-q', '-b', 'main', origin]);
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@example.com'); g('config', 'user.name', 'Test');
  writeFileSync(join(dir, '.gitignore'), 'dist/\ndrafts/\n.cache/\n');
  g('add', '-A'); g('commit', '-qm', 'start'); g('remote', 'add', 'origin', origin); g('push', '-q', 'origin', 'main');

  await assert.rejects(publish(dir, { date: DATE, fetcher, browser: null }), /hold back publish/);
  settleAll(dir);
  writeFileSync(join(dir, 'notes.txt'), 'not content');
  const log = join(dir, 'gh-args');
  const gh = stub(dir, 'gh', `printf '%s\\n' "$@" > "${log}"; echo "https://github.com/viklahan/vamos/pull/9"`);

  const dry = await publish(dir, { date: DATE, fetcher, browser: null, gh, dryRun: true });
  assert.equal(dry.branch, `site/${DATE}`);
  assert.equal(g('branch', '--show-current'), 'main');
  assert.equal(existsSync(log), false);

  const r = await publish(dir, { date: DATE, fetcher, browser: null, gh });
  assert.equal(r.url, 'https://github.com/viklahan/vamos/pull/9');
  assert.equal(g('branch', '--show-current'), `site/${DATE}`);
  const files = g('show', '--name-only', '--format=', 'HEAD').split('\n');
  assert.ok(files.length > 0 && files.every(f => /^(content|img|inbox)\//.test(f)), files.join(', '));
  assert.match(g('ls-remote', '--heads', 'origin'), new RegExp(`refs/heads/site/${DATE}`));
  const args = readFileSync(log, 'utf8');
  assert.match(args, /^pr\ncreate\n--base\nmain\n--head\nsite\/2026-12-19\n/);
  assert.match(r.body, /Held back: 0/);

  await assert.rejects(publish(dir, { date: DATE, fetcher, browser: null, gh }), /nothing to publish/, 'once published, the same content has nothing new');
});

test('the desk builds a draft from Publish…, serves it under /built/draft/, and the real build refuses while things hold', async () => {
  const dir = repo();
  const s = app(dir, { fetcher, browser: null }), port = await listen(s, 8460);
  try {
    const H = { 'x-vamos': '1', 'content-type': 'application/json' };
    const at = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${p}`, init);
    assert.equal((await at('/api/build?draft=1', { method: 'POST' })).status, 403, 'only from the desk page');
    const r = await (await at('/api/build?draft=1', { method: 'POST', headers: H })).json() as { built: { open: string; draft: boolean } };
    assert.equal(r.built.open, '/built/draft/');
    assert.match(await (await at('/built/draft/')).text(), /class="draftbar"/);
    assert.equal((await at('/built/draft/resume.html')).status, 200);
    assert.equal((await at('/built/draft/../content/site.json')).status, 404);
    const no = await at('/api/build', { method: 'POST', headers: H });
    assert.equal(no.status, 400);
    assert.match(((await no.json()) as { error: string }).error, /hold back publish/);
    assert.equal((await at('/built/site/')).status, 404);
  } finally { s.close(); }
});
