/* Tests for the Graphify & Archify Repository Intelligence Engine, GitHub metadata puller,
   themed SVG graph renderer, and pull() integration. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeRepo, categorizeStack, fetchGitHubMeta } from '../src/graphify.ts';
import { pull, readRepo, readStack } from '../src/pull.ts';
import { check } from '../src/check.ts';
import { load } from '../src/content.ts';
import { Renderer } from '../src/render.ts';
import type { Project } from '../src/types.ts';

function makeTempRepo(files: Record<string, string>): { root: string; remoteBase: string; cache: string } {
  const root = mkdtempSync(join(tmpdir(), 'vamos-graphify-'));
  const remoteBase = join(root, 'remotes');
  const repoDir = join(remoteBase, 'acme', 'demo');
  const cache = join(root, 'cache');
  mkdirSync(repoDir, { recursive: true });
  mkdirSync(cache, { recursive: true });

  execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repoDir, stdio: 'ignore' });

  for (const [rel, body] of Object.entries(files)) {
    const full = join(repoDir, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, body);
  }
  execFileSync('git', ['add', '-A'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'Initial commit'], { cwd: repoDir, stdio: 'ignore' });
  return { root, remoteBase: `${remoteBase}/`, cache };
}

test('analyzeRepo extracts subsystems, import edges, hubs, routes, SQL tables, and Archify lanes from git blobs', async () => {
  const { root, remoteBase, cache } = makeTempRepo({
    'package.json': JSON.stringify({
      name: 'demo',
      dependencies: { react: '^19.0.0', express: '^5.0.0', pg: '^8.13.0', zod: '^3.24.0' },
      devDependencies: { vitest: '^2.0.0', typescript: '^5.8.0' },
    }),
    'client/app.tsx': `import { fetchItems } from './api';\nexport function App() { return fetchItems(); }\n`,
    'client/api.ts': `import type { Item } from '../src/core/model';\nexport async function fetchItems(): Promise<Item[]> { return []; }\n`,
    'src/routes/items.ts': `import { loadItems } from '../core/engine';\nimport type { Item } from '../core/model';\napp.get('/api/items', () => loadItems());\napp.post('/api/items', () => ({}));\n`,
    'src/core/engine.ts': `import { queryAll } from '../db/store';\nimport type { Item } from './model';\nexport function loadItems(): Item[] { return queryAll(); }\n`,
    'src/core/model.ts': `export interface Item { id: string; name: string; }\nexport const VERSION = 1;\n`,
    'src/db/store.ts': `import type { Item } from '../core/model';\nexport function queryAll(): Item[] { return []; }\n`,
    'migrations/001_init.sql': `CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT);\nCREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY);\n`,
    'tests/engine.test.ts': `import { loadItems } from '../src/core/engine';\nloadItems();\n`,
  });

  try {
    const rr = await readRepo({ k: 'repo', ref: 'acme/demo main' }, { cache, today: '2026-12-20', base: remoteBase });
    const stack = await readStack(rr);
    const intel = await analyzeRepo(rr, { fetchGithub: false, stack });

    assert.equal(intel.sourceMode, 'extracted');
    assert.equal(intel.stats.sourceFiles, 6);
    assert.equal(intel.stats.routes, 2);
    assert.equal(intel.stats.sqlTables, 2);
    assert.equal(intel.stats.testFiles, 1);
    assert.ok(intel.stats.importEdges >= 5, `expected >= 5 import edges, got ${intel.stats.importEdges}`);

    /* src/core/model.ts is imported by 4 modules, so it must rank as the top hub. */
    assert.equal(intel.hubs[0]?.path, 'src/core/model.ts');
    assert.equal(intel.hubs[0]?.inDegree, 4);

    /* Archify lanes should cover Interface & Client -> API & Routing -> Core Engine -> Data & Storage -> Tools, Tests & CI. */
    const laneNames = intel.archLanes.map(l => l[0]);
    assert.ok(laneNames.includes('Interface & Client'));
    assert.ok(laneNames.includes('API & Routing'));
    assert.ok(laneNames.includes('Core Engine'));
    assert.ok(laneNames.includes('Data & Storage'));

    /* System flow steps should be synthesized across layers. */
    assert.ok(intel.flowSteps.length >= 4);

    /* Stack categorizer should cleanly group React, Express, pg/zod, Vitest, TypeScript. */
    const groupMap = Object.fromEntries(intel.stackGroups);
    assert.deepEqual(groupMap['UI & Client'], ['react']);
    assert.deepEqual(groupMap['Server & API'], ['express']);
    assert.ok(groupMap['Data & Storage']?.includes('pg'));
    assert.ok(groupMap['Testing & Quality']?.includes('vitest'));

    /* Fact offers should include sourceModules, subsystems, importEdges, testFiles, apiRoutes, sqlTables. */
    const factKeys = intel.factOffers.map(f => f.key);
    assert.ok(factKeys.includes('sourceModules'));
    assert.ok(factKeys.includes('apiRoutes'));
    assert.ok(factKeys.includes('sqlTables'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('analyzeRepo automatically imports native graphify-out/graph.json and archify.json when present', async () => {
  const { root, remoteBase, cache } = makeTempRepo({
    'src/index.ts': `export const hello = 'world';\n`,
    'graphify-out/graph.json': JSON.stringify({
      nodes: [
        { id: 'n1', label: 'Parser', file: 'src/parser/a.ts', community: 0, confidence: 'EXTRACTED' },
        { id: 'n2', label: 'Tokenizer', file: 'src/parser/b.ts', community: 0, confidence: 'EXTRACTED' },
        { id: 'n3', label: 'Renderer', file: 'src/render/out.ts', community: 1, confidence: 'EXTRACTED' },
      ],
      links: [
        { source: 'n1', target: 'n3', weight: 3 },
      ],
    }),
    'archify.json': JSON.stringify({
      layers: [
        {
          name: 'Frontend Studio',
          note: 'Interactive editor',
          components: [{ name: 'Canvas', role: 'Draws spreads', key: true }],
        },
        {
          name: 'Compiler',
          note: 'Static output',
          components: [{ name: 'Emitter', role: 'Generates HTML' }],
        },
      ],
    }),
  });

  try {
    const rr = await readRepo({ k: 'repo', ref: 'acme/demo main' }, { cache, today: '2026-12-20', base: remoteBase });
    const intel = await analyzeRepo(rr, { fetchGithub: false });

    assert.equal(intel.sourceMode, 'graphify-native');
    assert.equal(intel.nodes.length, 2);
    assert.equal(intel.edges.length, 1);
    assert.equal(intel.edges[0].weight, 3);
    assert.equal(intel.archLanes.length, 2);
    assert.equal(intel.archLanes[0][0], 'Frontend Studio');
    assert.equal(intel.archLanes[0][3][0][0], 'Canvas');
    assert.equal(intel.archLanes[0][3][0][2], 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fetchGitHubMeta validates repo slug strictly and parses GitHub REST metadata safely', async () => {
  /* Reject path traversal or invalid slugs before calling fetch. */
  let called = 0;
  const fakeFetch = (async (input: string | URL) => {
    called++;
    const u = String(input);
    if (u.endsWith('/releases/latest')) {
      return new Response(JSON.stringify({ tag_name: 'v2.4.0' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      description: 'An interactive editorial publishing engine',
      license: { spdx_id: 'MIT' },
      default_branch: 'main',
      language: 'TypeScript',
      topics: ['publishing', 'typesetting'],
      stargazers_count: 42,
      pushed_at: '2026-12-19T10:00:00Z',
      html_url: 'https://github.com/viklahan/beuk',
    }), { status: 200 });
  }) as typeof fetch;

  const bad = await fetchGitHubMeta('../etc/passwd', { fetcher: fakeFetch });
  assert.equal(bad, undefined);
  assert.equal(called, 0);

  const meta = await fetchGitHubMeta('viklahan/beuk', { fetcher: fakeFetch });
  assert.ok(meta);
  assert.equal(meta.description, 'An interactive editorial publishing engine');
  assert.equal(meta.license, 'MIT');
  assert.equal(meta.latestRelease, 'v2.4.0');
  assert.equal(meta.stars, 42);
  assert.equal(meta.pushedAt, '2026-12-19');
  assert.deepEqual(meta.topics, ['publishing', 'typesetting']);
});

test('pull() surfaces offers.intel and Renderer renders a themed SVG graph block cleanly', async () => {
  const { root, remoteBase, cache } = makeTempRepo({
    'package.json': JSON.stringify({ dependencies: { express: '^5.0.0' } }),
    'src/server.ts': `import { run } from './core/run';\napp.get('/api/health', () => run());\n`,
    'src/core/run.ts': `export function run() { return 'ok'; }\n`,
  });

  try {
    const p: Project = {
      vamos: 1,
      id: 'demo',
      name: 'Demo',
      kicker: 'Tool',
      dek: 'A demo app',
      toc: 'A demo app',
      status: 'Active',
      tags: ['TypeScript'],
      theme: { cls: 't-demo', bg: '#f4f2ec', ink: '#1c1917', mut: '#5c5851', acc: '#a16207', line: '#ded8cb', card: '#faf8f3', disp: 'Literata', body: 'Karla', mono: 'IBM Plex Mono' },
      sources: [{ k: 'repo', ref: 'acme/demo main' }],
      facts: {},
      blocks: [
        { id: 'd1', t: 'header' },
        { id: 'd2', t: 'links', items: [] },
      ],
    };

    const res = await pull(p, { cache, today: '2026-12-20', base: remoteBase });
    assert.equal(res.errors.length, 0);
    assert.equal(res.offers.intel.length, 1);

    const intel = res.offers.intel[0];
    p.blocks.splice(1, 0, {
      id: 'd3',
      t: 'graph',
      h: 'Codebase structure & dependency graph',
      ref: intel.ref,
      mode: 'EXTRACTED',
      nodes: intel.nodes.map(n => ({ id: n.id, label: n.label, layer: n.layer, files: n.files, role: n.role })),
      edges: intel.edges.map(e => ({ from: e.from, to: e.to, weight: e.weight })),
      hubs: intel.hubs.map(h => ({ path: h.path, inDegree: h.inDegree, exports: h.exports })),
      note: 'Extracted directly from repository imports.',
      origin: [{ k: 'repo', ref: intel.ref }],
    });

    const c = load('content', 'public');
    c.projects.demo = p;
    c.site.order.push('demo');

    const html = new Renderer(c, { buildDate: '2026-12-20', css: { shared: '', themes: {} } }).page();
    assert.ok(html.includes('class="cgraph"'), 'rendered HTML should include .cgraph wrapper');
    assert.ok(html.includes('class="cg-svg"'), 'rendered HTML should include .cg-svg diagram');
    assert.ok(html.includes('class="cg-node'), 'rendered HTML should include subsystem nodes');
    assert.ok(html.includes('class="cg-hubs"'), 'rendered HTML should include hub modules strip');
    assert.ok(html.includes('EXTRACTED'), 'rendered HTML should include provenance badge');

    /* Verify no covenant holds are triggered by the new graph block. */
    const holds = check(c, '2026-12-20').filter(i => i.page === 'demo' && i.lvl === 'hold');
    assert.equal(holds.length, 0, `unexpected holds: ${holds.map(h => h.msg).join('; ')}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('categorizeStack omits @types packages and deduplicates cleanly', () => {
  const groups = categorizeStack([
    { name: '@types/node', file: 'package.json', ref: 'a/b main@1234567' },
    { name: 'React', file: 'package.json', ref: 'a/b main@1234567' },
    { name: 'react', file: 'web/package.json', ref: 'a/b main@1234567' },
    { name: 'drizzle-orm', file: 'package.json', ref: 'a/b main@1234567' },
  ]);
  const map = Object.fromEntries(groups);
  assert.deepEqual(map['UI & Client'], ['React']);
  assert.deepEqual(map['Data & Storage'], ['drizzle-orm']);
  assert.equal(map['Build & Runtime'], undefined);
});
