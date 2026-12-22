/* Slice 2: worked-out facts, typing over a value, the pullers, and the desk's writes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, cpSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { work, rederive } from '../src/derive.ts';
import { typedOver } from '../src/store.ts';
import { pull, readMcp, globRe, mixValue } from '../src/pull.ts';
import { factIssues } from '../src/check.ts';
import { app, listen } from '../src/server.ts';
import { typoStyle } from '../src/fonts.ts';
import { load } from '../src/content.ts';
import { Renderer } from '../src/render.ts';
import { renderBlogPostPage } from '../src/blog.ts';
import type { BlogPost, BlogPostEntry } from '../src/blog.ts';
import type { Fact, Project } from '../src/types.ts';

const T = '2026-12-19';
const series: Fact = { l: 'Commits per day', v: '2026-12-15:3 2026-12-16:4 2026-12-17:13', tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: '2026-12-18' };
const d = (calc: string, from = 'perDay'): Fact => ({ l: calc, v: 0, tier: 'DERIVED', src: { k: 'derived', from: [from], calc } });

test('derived facts are worked out by their rule', () => {
  const mix: Fact = { l: 'Files', v: 'TypeScript:899 Markdown:435 TSX:210', tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: T };
  const facts = { perDay: series, mix };
  assert.equal(work(d('sum'), facts), 20);
  assert.equal(work(d('max'), facts), 13);
  assert.equal(work(d('count'), facts), 3);
  assert.equal(work(d('days'), facts), 4);
  assert.equal(work(d('mix:TypeScript+TSX', 'mix'), facts), 1109);
  const all: Record<string, Fact> = { perDay: { ...series }, commits: d('sum') };
  assert.equal(rederive(all)[0].now, 20);
  assert.equal(all.commits.v, 20);
});

test('a derived fact that disagrees with its rule holds back publish', () => {
  const p = { facts: { perDay: series, commits: { ...d('sum'), v: 19 } } } as unknown as Project;
  assert.ok(factIssues(p, 'commits', p.facts.commits, T).some(([l, m]) => l === 'hold' && /gives 20/.test(m)));
});

test('typing over a read value makes it your word and keeps the old value in the note', () => {
  const before = { a: { l: 'Tests', v: 593, tier: 'OBSERVED', src: { k: 'repo', ref: 'o/r main@abcdef1' }, read: '2026-12-18', pull: 'git.count' } as Fact };
  const after = structuredClone(before); after.a.v = 600;
  assert.deepEqual(typedOver(before, after, T), ['a']);
  assert.equal(after.a.src.k, 'v'); assert.equal(after.a.tier, 'OBSERVED'); assert.equal(after.a.read, T); assert.equal(after.a.pull, undefined);
  assert.match(after.a.note!, /Was 593 \(OBSERVED, o\/r main@abcdef1\)/);
  // Changing the source along with the value is not typing over: it is a new source.
  const moved = structuredClone(before); moved.a.v = 600; moved.a.src = { k: 'repo', ref: 'o/r main@1234567' };
  assert.deepEqual(typedOver(before, moved, T), []);
});

test('globs count the files they name and nothing else', () => {
  assert.ok(globRe('migrations/*.sql').test('migrations/0001_init.sql'));
  assert.ok(!globRe('migrations/*.sql').test('db/migrations/0001_init.sql'));
  assert.ok(globRe('**/*.test.{ts,tsx}').test('a/b/c.test.tsx'));
  assert.ok(globRe('**/*.test.{ts,tsx}').test('c.test.ts'));
  assert.ok(!globRe('src/routes/*.ts').test('src/routes/x/y.ts'));
});

test('the file mix keeps the kinds you chose, in size order', () => {
  assert.equal(mixValue([['TypeScript', 9], ['Markdown', 5], ['JSON', 4]], 'JSON:1 TypeScript:1'), 'TypeScript:9 JSON:4');
  assert.equal(mixValue([['TypeScript', 9], ['Markdown', 5]]), 'TypeScript:9 Markdown:5');
});

/* A small repository with known author dates. */
function repo(): { base: string; commits: string[] } {
  const base = mkdtempSync(join(tmpdir(), 'vamos-git-'));
  const dir = join(base, 'me', 'proj');
  mkdirSync(join(dir, 'migrations'), { recursive: true }); mkdirSync(join(dir, 'src'), { recursive: true }); mkdirSync(join(dir, 'node_modules', 'x'), { recursive: true });
  const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, env: { ...process.env, GIT_AUTHOR_NAME: 'V', GIT_AUTHOR_EMAIL: 'v@example.com', GIT_COMMITTER_NAME: 'V', GIT_COMMITTER_EMAIL: 'v@example.com' } }).toString().trim();
  g('init', '-q', '-b', 'main');
  const commits: string[] = [];
  const at = (date: string, files: Record<string, string>, msg: string) => {
    for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
    g('add', '-A');
    execFileSync('git', ['commit', '-q', '-m', msg], { cwd: dir, env: { ...process.env, GIT_AUTHOR_NAME: 'V', GIT_AUTHOR_EMAIL: 'v@example.com', GIT_COMMITTER_NAME: 'V', GIT_COMMITTER_EMAIL: 'v@example.com', GIT_AUTHOR_DATE: `${date}T10:00:00-08:00`, GIT_COMMITTER_DATE: `${date}T10:00:00-08:00` } });
    commits.push(g('rev-parse', 'HEAD'));
  };
  at('2026-12-01', { 'README.md': '# Proj\n\nProj is a small tool that reads a camera feed and writes a clip whenever something moves in the frame for longer than a second.\n\n```\nnpm start\n```\n', 'src/a.ts': '' }, 'one');
  at('2026-12-01', { 'src/b.ts': '', 'package.json': JSON.stringify({ dependencies: { express: '^5' }, devDependencies: { tsx: '^4' } }) }, 'two');
  at('2026-12-03', { 'migrations/0001.sql': '', 'migrations/0002.sql': '', 'src/c.tsx': '', 'node_modules/x/i.js': '', 'logo.png': 'x' }, 'three');
  return { base: base + '/', commits };
}

test('the git puller reads per day, the file mix and counts, works out the rest, and names the commit', async () => {
  const { base, commits } = repo();
  const p: Project = {
    vamos: 1, id: 'proj', name: 'Proj', kicker: '', dek: '', toc: '', status: '', tags: [], blocks: [{ id: 'h', t: 'header' }],
    theme: { cls: 't-p', bg: '#fff', ink: '#000', mut: '#555', acc: '#00f', line: '#ddd', card: '#fafafa', disp: 'Bitter', body: 'Lato', mono: 'IBM Plex Mono' },
    sources: [{ k: 'repo', ref: 'me/proj main' }],
    facts: {
      perDay: { l: 'Commits per day', v: '2026-12-01:1', tier: 'LEAD', src: { k: 'sample' }, pull: 'git.perDay' },
      commits: { l: 'Commits', v: 1, tier: 'DERIVED', src: { k: 'derived', from: ['perDay'], calc: 'sum' } },
      mix: { l: 'Files', v: 'TypeScript:1 TSX:1', tier: 'LEAD', src: { k: 'sample' }, pull: 'git.fileMix' },
      sql: { l: 'SQL migrations', v: 0, tier: 'REQUEST', src: { k: 'repo', glob: 'migrations/*.sql' }, pull: 'git.count' },
      mine: { l: 'Mine', v: 7, tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: T }
    }
  };
  const cache = mkdtempSync(join(tmpdir(), 'vamos-cache-'));
  const r = await pull(p, { cache, today: T, base });
  assert.deepEqual(r.errors, []);
  assert.equal(p.facts.perDay.v, '2026-12-01:2 2026-12-03:1');
  assert.equal(p.facts.perDay.tier, 'OBSERVED');
  assert.equal(p.facts.perDay.src.ref, `me/proj main@${commits[2].slice(0, 7)}`);
  assert.equal(p.facts.perDay.read, T);
  assert.match(p.facts.perDay.note!, /Was 2026-12-01:1 \(LEAD/);
  assert.equal(p.facts.commits.v, 3);
  assert.equal(p.facts.mix.v, 'TypeScript:2 TSX:1');
  assert.equal(p.facts.sql.v, 2); assert.equal(p.facts.sql.src.glob, 'migrations/*.sql');
  assert.equal(p.facts.mine.v, 7, 'a fact with no puller is never changed');
  assert.ok(r.offers.stack.some(s => s.name === 'express' && s.file === 'package.json'));
  assert.ok(r.offers.help.some(h => /reads a camera feed/.test(h.para) && h.file === 'README.md'));
  // Pinned to the first commit: one day, one commit, and the commit named.
  p.sources[0].at = commits[0];
  await pull(p, { cache, today: T, base });
  assert.equal(p.facts.perDay.v, '2026-12-01:1');
  assert.equal(p.facts.sql.v, 0);
  assert.equal(p.facts.perDay.src.ref, `me/proj main@${commits[0].slice(0, 7)}`);
});

test('a repository source that is not "owner/name branch" is refused before git runs', async () => {
  const p = { facts: { a: { l: 'A', v: 1, tier: 'LEAD', src: { k: 'sample' }, pull: 'git.perDay' } }, sources: [{ k: 'repo', ref: '--upload-pack=touch /tmp/x o/r' }] } as unknown as Project;
  const r = await pull(p, { cache: mkdtempSync(join(tmpdir(), 'vamos-cache-')), today: T });
  assert.match(r.errors[0], /is not "owner\/name branch"/);
});

test('the MCP puller asks tools/list, over JSON or an event stream', async () => {
  for (const stream of [false, true]) {
    const s = createServer((req, res) => {
      let b = ''; req.on('data', c => b += c); req.on('end', () => {
        const m = JSON.parse(b);
        if (!m.id) { res.writeHead(202); return res.end(); }
        const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'x', version: '1' } }
          : m.params?.cursor ? { tools: [{ name: 'c' }] } : { tools: [{ name: 'a' }, { name: 'b' }], nextCursor: 'p2' };
        const msg = JSON.stringify({ jsonrpc: '2.0', id: m.id, result });
        res.writeHead(200, { 'content-type': stream ? 'text/event-stream' : 'application/json', 'mcp-session-id': 's1' });
        res.end(stream ? `event: message\ndata: ${msg}\n\n` : msg);
      });
    });
    const port = await listen(s, stream ? 8350 : 8300);
    try { assert.deepEqual(await readMcp({ k: 'mcp', ref: `http://127.0.0.1:${port}/mcp` }, { cache: '', today: T }), ['a', 'b', 'c']); }
    finally { s.closeAllConnections(); s.close(); }
  }
  await assert.rejects(readMcp({ k: 'mcp', ref: 'http://example.com/mcp' }, { cache: '', today: T }), /must be https/);
});

/* The desk's writes, on a copy of the repository. */
function copy(): string {
  const root = mkdtempSync(join(tmpdir(), 'vamos-root-'));
  for (const d of ['content', 'public', 'img']) cpSync(d, join(root, d), { recursive: true });
  mkdirSync(join(root, 'inbox'));
  writeFileSync(join(root, 'inbox', '2026-12-19-covenant.json'), JSON.stringify({ id: 'c1', project: 'about', what: 'Covenant line', text: 'One covenant to rule it all.', from: 'Shop window chat, 19 Dec 2026', excerpt: 'One covenant to rule it all.', to: 'vow' }));
  writeFileSync(join(root, 'inbox', '2026-12-19-para.json'), JSON.stringify({ id: 'c2', project: 'beuk', what: 'A line', text: 'Hello.', from: 'Chat, 19 Dec 2026', excerpt: 'Hello.' }));
  return root;
}

test('the desk saves, refuses what it should, takes pictures, and settles the inbox', async () => {
  const root = copy();
  const s = app(root), port = await listen(s, 8400);
  const at = (p: string) => `http://127.0.0.1:${port}${p}`;
  const H = { 'x-vamos': '1', 'content-type': 'application/json' };
  try {
    const c = await (await fetch(at('/api/content'))).json() as { projects: Record<string, Project>; numbers: Record<string, Record<string, string[]>>; issues: Record<string, unknown> };
    assert.ok(c.numbers.beuk.beu2.includes('seven'));
    assert.ok(c.issues.about);
    const beuk = c.projects.beuk;
    beuk.dek = 'A new line.';
    beuk.facts.testFiles.v = 600;
    // Without the desk's header, from another site, or with the wrong id: refused, nothing written.
    assert.equal((await fetch(at('/api/project/beuk'), { method: 'PUT', body: JSON.stringify(beuk) })).status, 403);
    assert.equal((await fetch(at('/api/project/beuk'), { method: 'PUT', headers: { ...H, origin: 'https://evil.example' }, body: JSON.stringify(beuk) })).status, 403);
    assert.equal((await fetch(at('/api/project/beuk'), { method: 'PUT', headers: { ...H, 'sec-fetch-site': 'cross-site' }, body: JSON.stringify(beuk) })).status, 403);
    assert.equal((await fetch(at('/api/project/onvify'), { method: 'PUT', headers: H, body: JSON.stringify(beuk) })).status, 400);
    assert.doesNotMatch(readFileSync(join(root, 'content/projects/beuk.json'), 'utf8'), /A new line/);
    // A good save: written, the typed value is now your word, the old file kept in drafts/history.
    const ok = await fetch(at('/api/project/beuk'), { method: 'PUT', headers: H, body: JSON.stringify(beuk) });
    assert.equal(ok.status, 200);
    const saved = JSON.parse(readFileSync(join(root, 'content/projects/beuk.json'), 'utf8')) as Project;
    assert.equal(saved.dek, 'A new line.'); assert.equal(saved.facts.testFiles.src.k, 'v'); assert.match(saved.facts.testFiles.note!, /Was 593/);
    assert.deepEqual(((await ok.json()) as { typed: string[] }).typed, ['testFiles']);
    assert.equal(readdirSync(join(root, 'drafts/history')).filter(f => f.startsWith('content__projects__beuk.json')).length, 1);
    // A save that would break content/ is refused with the reason.
    const bad = structuredClone(saved); bad.blocks.push({ id: 'x', t: 'mix', h: '', fact: 'nope', note: '' });
    const r = await fetch(at('/api/project/beuk'), { method: 'PUT', headers: H, body: JSON.stringify(bad) });
    assert.equal(r.status, 400); assert.match(JSON.stringify(await r.json()), /fact \\"nope\\", which does not exist/);
    // Pictures: stored under img/<project>/, never over another; SVG with script and non-pictures refused.
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const up = async (name: string, body: Buffer) => fetch(at(`/api/picture?project=beuk&name=${encodeURIComponent(name)}`), { method: 'POST', headers: { 'x-vamos': '1' }, body: new Uint8Array(body) });
    const p1 = await (await up('My Shot.PNG', png)).json() as { path: string }, p2 = await (await up('My Shot.PNG', png)).json() as { path: string };
    assert.equal(p1.path, 'img/beuk/my-shot.png'); assert.equal(p2.path, 'img/beuk/my-shot-2.png');
    assert.ok(existsSync(join(root, p1.path)));
    assert.equal((await up('x.svg', Buffer.from('<svg><script>alert(1)</script></svg>'))).status, 400);
    assert.equal((await up('x.html', png)).status, 400);
    assert.match((await fetch(at('/img/beuk/my-shot.png'))).headers.get('content-security-policy') || '', /sandbox/);
    // The inbox: confirm puts V's words where they go, with the chat as the source; dismiss deletes.
    const v = await (await fetch(at('/api/inbox/c1/confirm'), { method: 'POST', headers: H })).json() as { site: { about: { vow: string; src: { k: string }[] } }; inbox: unknown[] };
    assert.equal(v.site.about.vow, 'One covenant to rule it all.'); assert.ok(v.site.about.src.some(x => x.k === 'chat')); assert.equal(v.inbox.length, 1);
    assert.equal((await fetch(at('/api/inbox/c2/dismiss'), { method: 'POST', headers: H })).status, 200);
    assert.deepEqual(readdirSync(join(root, 'inbox')), []);
    assert.match(await (await fetch(at('/site?marks=0'))).text(), /One covenant to rule it all\./);
    // A new project starts outside the contents order.
    const n = await (await fetch(at('/api/project'), { method: 'POST', headers: H, body: JSON.stringify({ id: 'agora', name: 'Agora' }) })).json() as { made: string; site: { order: string[] } };
    assert.equal(n.made, 'agora'); assert.ok(!n.site.order.includes('agora'));
    assert.equal((await fetch(at('/api/project'), { method: 'POST', headers: H, body: JSON.stringify({ id: '../x', name: 'X' }) })).status, 400);

    // Deleting a heavily-referenced base fact (perDay) cleanly detaches derived facts, charts, stats, and résumé, and renders cleanly.
    const d1 = await fetch(at('/api/project/beuk/fact/perDay'), { method: 'DELETE', headers: H });
    assert.equal(d1.status, 200);
    const afterPerDay = JSON.parse(readFileSync(join(root, 'content/projects/beuk.json'), 'utf8')) as Project;
    assert.equal(afterPerDay.facts.perDay, undefined);
    assert.equal(afterPerDay.facts.commits.tier, 'OBSERVED');
    assert.equal(afterPerDay.facts.commits.src.from, undefined);
    assert.equal((await fetch(at('/site?marks=0'))).status, 200);

    // Deleting fileMix cleanly removes the dependent mix block when no replacement file-mix fact exists.
    const d2 = await fetch(at('/api/project/beuk/fact/fileMix'), { method: 'DELETE', headers: H });
    assert.equal(d2.status, 200);
    const afterMix = JSON.parse(readFileSync(join(root, 'content/projects/beuk.json'), 'utf8')) as Project;
    assert.equal(afterMix.facts.fileMix, undefined);
    assert.ok(!afterMix.blocks.some(b => b.t === 'mix'));
    assert.equal((await fetch(at('/site?marks=0'))).status, 200);

    // Deleting an About fact removes it from site.about.facts and site.about.stats.
    const siteBefore = JSON.parse(readFileSync(join(root, 'content/site.json'), 'utf8')) as { about: { facts: Record<string, Fact>; stats: string[] } };
    const aboutKey = Object.keys(siteBefore.about.facts)[0];
    assert.ok(aboutKey);
    const d3 = await fetch(at(`/api/site/fact/${encodeURIComponent(aboutKey)}`), { method: 'DELETE', headers: H });
    assert.equal(d3.status, 200);
    const siteAfter = JSON.parse(readFileSync(join(root, 'content/site.json'), 'utf8')) as { about: { facts: Record<string, Fact>; stats: string[] }; order: string[] };
    assert.equal(siteAfter.about.facts[aboutKey], undefined);
    assert.ok(!siteAfter.about.stats.includes(aboutKey));

    // Deleting a project archives a backup to drafts/history, removes its JSON file, and drops it from site.order.
    const d4 = await fetch(at('/api/project/agora'), { method: 'DELETE', headers: H });
    assert.equal(d4.status, 200);
    assert.ok(!existsSync(join(root, 'content/projects/agora.json')));
    assert.ok(readdirSync(join(root, 'drafts/history')).some(f => f.startsWith('content__projects__agora.json')));
  } finally { s.close(); rmSync(root, { recursive: true, force: true }); }
});

test('typoStyle allowlists fonts and emits clean per-card inline CSS', () => {
  assert.equal(typoStyle(undefined), '');
  assert.equal(typoStyle({}), '');
  assert.equal(typoStyle({ font: 'Comic Sans; background:url(evil)' }), '');
  const s = typoStyle({ font: 'Literata', size: 'lg', weight: 'bold', italic: true });
  assert.match(s, /--body:'Literata',Georgia,serif/);
  assert.match(s, /--disp:'Literata',Georgia,serif/);
  assert.match(s, /font-size:1\.12em/);
  assert.match(s, /font-weight:700/);
  assert.match(s, /font-style:italic/);
  const mono = typoStyle({ font: 'JetBrains Mono', size: 'sm' });
  assert.match(mono, /--mono:'JetBrains Mono',ui-monospace,monospace/);
  assert.match(mono, /font-size:0\.9em/);
});

test('Catalog and Blog renderers emit click-to-focus attributes only in marks mode and apply per-card typography', () => {
  const c = load('tests/fixtures/catalog');
  const site = structuredClone(c.site);
  site.about.typos = { hero: { font: 'Cormorant Garamond', italic: true } };
  const projKey = Object.keys(c.projects).find(k => c.projects[k].blocks.some(b => b.t === 'cards'));
  assert.ok(projKey);
  const proj = structuredClone(c.projects[projKey]);
  const cardsBlk = proj.blocks.find(b => b.t === 'cards');
  assert.ok(cardsBlk);
  cardsBlk.typo = { font: 'Literata', size: 'lg' };
  cardsBlk.itemTypos = { 'card:0': { font: 'IBM Plex Mono', weight: 'bold' } };

  const clean = new Renderer({ ...c, site, projects: { ...c.projects, [projKey]: proj } }, { buildDate: T, css: { shared: '', themes: {} }, marks: false }).page();
  assert.doesNotMatch(clean, /data-about-card=/);
  assert.doesNotMatch(clean, /data-card=/);
  assert.match(clean, /--body:'Cormorant Garamond',Georgia,serif;[^"]*font-style:italic/);
  assert.match(clean, /--mono:'IBM Plex Mono',ui-monospace,monospace;[^"]*font-weight:700/);

  const marked = new Renderer({ ...c, site, projects: { ...c.projects, [projKey]: proj } }, { buildDate: T, css: { shared: '', themes: {} }, marks: true }).page();
  assert.match(marked, /data-about-card="hero"/);
  assert.match(marked, /data-contents-card="cH1"/);
  assert.match(marked, /data-card="card:0"/);

  const post: BlogPost = {
    vamos: 1,
    slug: 'typo-check',
    title: 'Typography test',
    format: 'review',
    category: 'Reviews',
    date: '2026-12-21',
    dek: 'Testing per-card fonts.',
    headTypo: { font: 'Instrument Serif', size: 'lg' },
    blocks: [
      { id: 'b1', t: 'p', text: 'A paragraph.', typo: { font: 'Bitter', italic: true } },
      { id: 'b2', t: 'verdict', subject: 'Book', specs: [{ key: 'Pages', value: '320' }], itemTypos: { 'vsp:0': { font: 'JetBrains Mono', weight: 'bold' } } },
    ],
    sources: [{ id: 's1', title: 'Source one', typo: { font: 'Karla', size: 'sm' } }],
  };
  const entry: BlogPostEntry = { dir: '_draft-typo-check', draft: true, post, words: 25, readMinutes: 1, rules: [], claims: [] };
  const blogClean = renderBlogPostPage(entry, { site, marks: false });
  assert.doesNotMatch(blogClean, /data-bhead=/);
  assert.doesNotMatch(blogClean, /data-bsub=/);
  assert.doesNotMatch(blogClean, /data-bsrc=/);
  assert.match(blogClean, /Instrument Serif/);
  assert.match(blogClean, /--body:'Bitter',Georgia,serif;[^"]*font-style:italic/);
  assert.match(blogClean, /--mono:'JetBrains Mono',ui-monospace,monospace;[^"]*font-weight:700/);
  assert.match(blogClean, /--body:'Karla',system-ui,sans-serif;[^"]*font-size:0\.9em/);

  const blogMarked = renderBlogPostPage(entry, { site, marks: true });
  assert.match(blogMarked, /data-bhead="article"/);
  assert.match(blogMarked, /data-bsub="vsp:0"/);
  assert.match(blogMarked, /data-bsrc="0"/);
});


