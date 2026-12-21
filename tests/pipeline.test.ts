/* Unified Catalog + Blog -> Git Repo -> Hetzner Production pipeline tests.
   Uses local bare git remotes and stubbed ssh/rsync scripts so no network or real server is touched. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from '../src/build.ts';
import { createBlogDraft, publishBlogDraft } from '../src/blog.ts';
import { load } from '../src/content.ts';
import { numbersIn } from '../src/check.ts';
import { publish } from '../src/publish.ts';
import { deploy, loadDotEnv, pipelineStatus, readDeployConfig, ship } from '../src/deploy.ts';
import { app, listen } from '../src/server.ts';

const DATE = '2026-12-19';
const WIN = process.platform === 'win32';

const fetcher = async (url: string): Promise<Buffer> => {
  if (url.startsWith('https://fonts.googleapis.com/')) {
    const fams = new URL(url).searchParams.getAll('family').map(f => f.split(':')[0]);
    return Buffer.from(fams.map(f => `/* latin */\n@font-face {\n  font-family: '${f}';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/${f.replace(/ /g, '')}/latin.woff2) format('woff2');\n  unicode-range: U+0000-00FF;\n}\n`).join(''));
  }
  if (url.endsWith('.woff2')) return Buffer.from('wOF2' + url);
  if (url.endsWith('OFL.txt')) return Buffer.from('Copyright the authors. SIL Open Font License, Version 1.1');
  throw new Error('unexpected fetch ' + url);
};

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vamos-pipe-'));
  for (const d of ['content', 'public', 'img', 'inbox']) cpSync(d, join(dir, d), { recursive: true });
  return dir;
}

function settleAll(dir: string, siteUrl = 'https://vamos.example.com'): void {
  const c = load(join(dir, 'content'), join(dir, 'public'));
  for (const p of Object.values(c.projects)) {
    for (const f of Object.values(p.facts)) {
      if (f.tier === 'LEAD' || f.tier === 'REQUEST') Object.assign(f, { tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: DATE });
    }
    p.ties = Object.fromEntries(p.blocks.map(b => [b.id, Object.fromEntries(numbersIn(p, b).map(n => [n, 'v']))]));
    writeFileSync(join(dir, 'content', 'projects', `${p.id}.json`), JSON.stringify(p, null, 2));
  }
  c.site.url = siteUrl;
  c.site.about.drafted = [];
  c.site.about.elsewhere = c.site.about.elsewhere.map(r => r[2] === 'REQUEST' ? [r[0], r[0] === 'Email' ? 'me@example.com' : 'https://www.linkedin.com/in/example', 'OBSERVED', '', ''] : r);
  writeFileSync(join(dir, 'content', 'site.json'), JSON.stringify(c.site, null, 2));
}

function initGit(dir: string): { origin: string; g: (...a: string[]) => string } {
  const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  const origin = mkdtempSync(join(tmpdir(), 'vamos-origin-'));
  execFileSync('git', ['init', '--bare', '-q', '-b', 'main', origin]);
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'test@example.com');
  g('config', 'user.name', 'Test');
  writeFileSync(join(dir, '.gitignore'), 'dist/\ndrafts/\n.cache/\n.env\n');
  g('add', '-A');
  g('commit', '-qm', 'initial');
  g('remote', 'add', 'origin', origin);
  g('push', '-q', 'origin', 'main');
  return { origin, g };
}

function stub(dir: string, name: string, body: string): string {
  const p = join(dir, name);
  writeFileSync(p, `#!/bin/sh\n${body}\n`);
  chmodSync(p, 0o755);
  return p;
}

test('build emits robots.txt, sitemap.xml and blog/feed.xml while excluding private blog drafts', async () => {
  const dir = repo();
  settleAll(dir, 'https://vik.example.com');
  createBlogDraft(dir, 'Secret Private Draft', 'Notes', DATE, 'thought');
  const pubDraft = createBlogDraft(dir, 'Public Dispatch', 'Field Notes', DATE, 'thought');
  publishBlogDraft(dir, pubDraft.dir);

  const draft = await build(dir, { date: DATE, draft: true, fetcher, browser: null });
  assert.ok(draft.blogDrafts >= 1);
  assert.match(readFileSync(join(draft.out, 'robots.txt'), 'utf8'), /Disallow: \//);

  const prod = await build(dir, { date: DATE, draft: false, fetcher, browser: null });
  assert.ok(prod.blogPosts >= 1);
  assert.ok(prod.blogDrafts >= 1);
  assert.ok(prod.files.includes('robots.txt'));
  assert.ok(prod.files.includes('sitemap.xml'));
  assert.ok(prod.files.includes('blog/feed.xml'));

  const robots = readFileSync(join(prod.out, 'robots.txt'), 'utf8');
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Sitemap: https:\/\/vik\.example\.com\/sitemap\.xml/);

  const sitemap = readFileSync(join(prod.out, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/vik\.example\.com\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/vik\.example\.com\/blog\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/vik\.example\.com\/blog\/public-dispatch\/<\/loc>/);
  assert.doesNotMatch(sitemap, /secret-private-draft/);

  const feed = readFileSync(join(prod.out, 'blog/feed.xml'), 'utf8');
  assert.match(feed, /<rss version="2\.0"/);
  assert.match(feed, /<title>Public Dispatch<\/title>/);
  assert.doesNotMatch(feed, /Secret Private Draft/);
});

test('readDeployConfig validates Hetzner targets strictly and loadDotEnv respects existing env', () => {
  assert.throws(() => readDeployConfig({}), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: '-oProxyCommand=id', VAMOS_PROD_PATH: '/var/www/vamos' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4;rm -rf /', VAMOS_PROD_PATH: '/var/www/vamos' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/var' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/var/www/../etc' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/var/www/vamos', VAMOS_PROD_PORT: '99999' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/var/www/vamos', VAMOS_PROD_URL: 'http://insecure.example.com' }), /not configured yet/);
  assert.throws(() => readDeployConfig({ VAMOS_PROD_HOST: 'deploy@1.2.3.4', VAMOS_PROD_PATH: '/var/www/vamos', VAMOS_SSH_KEY: '/tmp/key with spaces' }), /not configured yet/);

  const dir = mkdtempSync(join(tmpdir(), 'vamos-env-'));
  const fakeKey = join(dir, 'id_ed25519');
  writeFileSync(fakeKey, 'test-key-placeholder');
  writeFileSync(join(dir, '.env'), `VAMOS_PROD_HOST=deploy@hetzner.example.com\nVAMOS_PROD_PATH="/var/www/vamos"\nVAMOS_PROD_PORT=2222\nVAMOS_PROD_URL=https://vamos.example.com\nVAMOS_SSH_KEY=${fakeKey}\n`);

  const targetEnv: NodeJS.ProcessEnv = { VAMOS_PROD_PORT: '2200' };
  loadDotEnv(dir, targetEnv);
  assert.equal(targetEnv.VAMOS_PROD_PORT, '2200', 'existing env var is not overwritten');

  const cfg = readDeployConfig(targetEnv);
  assert.equal(cfg.host, 'deploy@hetzner.example.com');
  assert.equal(cfg.remotePath, '/var/www/vamos');
  assert.equal(cfg.port, 2200);
  assert.equal(cfg.prodUrl, 'https://vamos.example.com');
  assert.equal(cfg.sshKey, fakeKey);
});

test('publish in direct mode commits Catalog + published Blog directly to main while keeping _draft-* local', { skip: WIN }, async () => {
  const dir = repo();
  settleAll(dir);
  const { g } = initGit(dir);

  /* Create both a private draft (must stay local) and a newly published blog post (must be committed). */
  createBlogDraft(dir, 'Unfinished Secret Note', 'Notes', DATE, 'thought');
  const toPub = createBlogDraft(dir, 'First Direct Ship', 'Field Notes', DATE, 'thought');
  publishBlogDraft(dir, toPub.dir);

  /* Also make a Catalog edit. */
  const sitePath = join(dir, 'content', 'site.json');
  const site = JSON.parse(readFileSync(sitePath, 'utf8'));
  site.tagline = 'Updated for direct push';
  writeFileSync(sitePath, JSON.stringify(site, null, 2));

  const dry = await publish(dir, { date: DATE, mode: 'direct', dryRun: true, fetcher, browser: null });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.pushed, false);
  assert.ok(dry.changed.some(f => f === 'content/site.json'));
  assert.ok(dry.changed.some(f => f.includes('first-direct-ship')));
  assert.ok(dry.changed.every(f => !f.includes('_draft-')), 'dry run excludes _draft-*');

  const res = await publish(dir, { date: DATE, mode: 'direct', message: 'Ship catalog + post', fetcher, browser: null });
  assert.equal(res.mode, 'direct');
  assert.equal(res.branch, 'main');
  assert.equal(res.pushed, true);
  assert.ok(res.commit);
  assert.equal(g('branch', '--show-current'), 'main');

  const committed = g('show', '--name-only', '--format=', 'HEAD').split('\n');
  assert.ok(committed.includes('content/site.json'));
  assert.ok(committed.some(f => f.includes('first-direct-ship')));
  assert.ok(committed.every(f => !f.includes('_draft-')), 'commit must never include _draft-*');
  assert.equal(g('rev-parse', 'HEAD'), g('rev-parse', 'origin/main'), 'origin/main updated');
});

test('deploy and ship invoke ssh/rsync safely and handle dry-run and clean git trees', { skip: WIN }, async () => {
  const dir = repo();
  settleAll(dir);
  initGit(dir);

  const sshLog = join(dir, 'ssh.log');
  const rsyncLog = join(dir, 'rsync.log');
  const ssh = stub(dir, 'ssh', `printf '%s\\n' "$@" >> "${sshLog}"`);
  const rsync = stub(dir, 'rsync', `printf '%s\\n' "$@" > "${rsyncLog}"; echo ">f+++++++++ index.html"; echo ">f+++++++++ blog/index.html"`);
  const env: NodeJS.ProcessEnv = {
    VAMOS_PROD_HOST: 'deploy@prod.example.com',
    VAMOS_PROD_PATH: '/var/www/vamos',
    VAMOS_PROD_PORT: '2222',
    VAMOS_PROD_URL: 'https://vamos.example.com',
  };

  /* Deploy dry run: rsync gets --dry-run, ssh mkdir is skipped. */
  const dry = await deploy(dir, { date: DATE, dryRun: true, env, ssh, rsync, fetcher, browser: null });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.filesSynced, 2);
  assert.equal(existsSync(sshLog), false);
  assert.match(readFileSync(rsyncLog, 'utf8'), /--dry-run/);

  /* Modify content and run full ship(). */
  const toPub = createBlogDraft(dir, 'Shipped To Hetzner', 'Journal', DATE, 'thought');
  publishBlogDraft(dir, toPub.dir);

  const shipped = await ship(dir, { date: DATE, mode: 'direct', env, ssh, rsync, fetcher, browser: null });
  assert.equal(shipped.published.pushed, true);
  assert.equal(shipped.deployed.filesSynced, 2);
  assert.equal(shipped.deployed.prodUrl, 'https://vamos.example.com');
  assert.match(readFileSync(sshLog, 'utf8'), /mkdir\n-p\n--\n\/var\/www\/vamos/);
  assert.match(readFileSync(rsyncLog, 'utf8'), /deploy@prod\.example\.com:\/var\/www\/vamos\//);

  /* Re-running ship() when git is already clean still builds & deploys without throwing. */
  const reshipped = await ship(dir, { date: DATE, mode: 'direct', env, ssh, rsync, fetcher, browser: null });
  assert.equal(reshipped.published.pushed, false);
  assert.equal(reshipped.deployed.filesSynced, 2);
});

test('desk pipeline endpoints enforce allowWrite, hide secrets in status, and ship via /api/pipeline/ship', { skip: WIN }, async () => {
  const dir = repo();
  settleAll(dir);
  initGit(dir);

  const fakeKey = join(dir, 'deploy_key');
  writeFileSync(fakeKey, 'PRIVATE-KEY-DO-NOT-EXPOSE');
  const ssh = stub(dir, 'ssh', 'exit 0');
  const rsync = stub(dir, 'rsync', 'echo ">f+++++++++ index.html"');
  const env: NodeJS.ProcessEnv = {
    VAMOS_PROD_HOST: 'deploy@prod.example.com',
    VAMOS_PROD_PATH: '/var/www/vamos',
    VAMOS_PROD_URL: 'https://vamos.example.com',
    VAMOS_SSH_KEY: fakeKey,
  };

  /* Verify pipelineStatus never leaks VAMOS_SSH_KEY path or contents. */
  const st = pipelineStatus(dir, env);
  assert.equal(st.gitReady, true);
  assert.equal(st.prodConfigured, true);
  assert.equal(JSON.stringify(st).includes('deploy_key'), false);

  const toPub = createBlogDraft(dir, 'Desk Ship Test', 'Notes', DATE, 'thought');
  publishBlogDraft(dir, toPub.dir);

  const s = app(dir, { fetcher, browser: null }, { env, ssh, rsync });
  const port = await listen(s, 8480);
  try {
    const H = { 'x-vamos': '1', 'content-type': 'application/json' };
    const at = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${p}`, init);

    /* Unauthenticated/missing x-vamos header is blocked with 403. */
    assert.equal((await at('/api/pipeline/ship', { method: 'POST', body: '{}' })).status, 403);

    /* /api/content includes pipeline status without secrets. */
    const contentRes = await (await at('/api/content')).json() as { pipeline: { prodConfigured: boolean; blogPending: number } };
    assert.equal(contentRes.pipeline.prodConfigured, true);
    assert.ok(contentRes.pipeline.blogPending >= 1);
    assert.equal(JSON.stringify(contentRes.pipeline).includes('deploy_key'), false);

    /* Full ship via desk API succeeds and serves built XML/robots files. */
    const shipRes = await at('/api/pipeline/ship', { method: 'POST', headers: H, body: JSON.stringify({ mode: 'direct', message: 'Desk ship' }) });
    assert.equal(shipRes.status, 200);
    const data = await shipRes.json() as { pipelineResult: { action: string; pushed: boolean; filesSynced: number; prodUrl: string } };
    assert.equal(data.pipelineResult.action, 'ship');
    assert.equal(data.pipelineResult.pushed, true);
    assert.equal(data.pipelineResult.filesSynced, 1);
    assert.equal(data.pipelineResult.prodUrl, 'https://vamos.example.com');

    const feedRes = await at('/built/site/blog/feed.xml');
    assert.equal(feedRes.status, 200);
    assert.match(feedRes.headers.get('content-type') || '', /application\/xml/);
  } finally {
    s.close();
  }
});

test('allowWrite accepts proxied/iframe same-origin desk requests and blocks cross-site origins', async () => {
  const { allowWrite } = await import('../src/server.ts');
  const mkReq = (headers: Record<string, string>, remoteAddress = '127.0.0.1') =>
    ({ headers, socket: { remoteAddress } }) as unknown as import('node:http').IncomingMessage;

  /* Direct localhost request */
  assert.equal(allowWrite(mkReq({ 'x-vamos': '1', host: 'localhost:3000', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' })), null);

  /* Reverse-proxied preview iframe request (X-Forwarded-Host matches Origin even when Sec-Fetch-Site is cross-site) */
  assert.equal(allowWrite(mkReq({
    'x-vamos': '1',
    host: '127.0.0.1:3000',
    'x-forwarded-host': 'ais-dev-example.us-east1.run.app',
    origin: 'https://ais-dev-example.us-east1.run.app',
    'sec-fetch-site': 'cross-site',
  })), null);

  /* Reverse-proxied request matched via APP_URL */
  assert.equal(allowWrite(mkReq({
    'x-vamos': '1',
    host: '127.0.0.1:3000',
    origin: 'https://ais-dev-example.us-east1.run.app',
    'sec-fetch-site': 'cross-site',
  }), { APP_URL: 'https://ais-dev-example.us-east1.run.app' }), null);

  /* Cross-site attacker origin must be rejected */
  assert.ok(allowWrite(mkReq({
    'x-vamos': '1',
    host: '127.0.0.1:3000',
    'x-forwarded-host': 'ais-dev-example.us-east1.run.app',
    origin: 'https://evil.example',
    'sec-fetch-site': 'cross-site',
  })));

  /* Missing Origin with cross-site Sec-Fetch-Site must be rejected */
  assert.ok(allowWrite(mkReq({
    'x-vamos': '1',
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'cross-site',
  })));

  /* Missing x-vamos header must be rejected even with matching Origin */
  assert.ok(allowWrite(mkReq({
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    'sec-fetch-site': 'same-origin',
  })));
});

