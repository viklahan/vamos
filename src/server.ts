/* The desk. npm run vamos, then open the address it prints.
   It reads content/ fresh on every request. From slice 2 it also writes: content/, img/ and inbox/ only, and only
   for a request from this machine that the desk page itself made (see allowWrite). */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, validate, BLOCK_TYPES } from './content.ts';
import { Renderer } from './render.ts';
import { check, numbersIn, factIssues } from './check.ts';
import { checkPosts } from './claims.ts';
import { Refused, saveProject, saveSite, newProject, deleteProject, deleteProjectFact, deleteSiteFact, savePicture, inbox, settle, reread, isFile, MAX_UPLOAD } from './store.ts';
import { FONTS } from './fonts.ts';
import { build, type BuildOptions } from './build.ts';
import {
  listBlogPosts, getBlogPost, createBlogDraft, saveBlogPost, publishBlogDraft,
  importPostToDraft, deleteBlogPost, saveBlogPicture, renderBlogIndexPage,
  renderBlogPostPage, BLOG_BLOCK_TYPES, BLOG_FONT_PRESETS, BLOG_QUOTE_STYLES,
  BLOG_FORMATS, BLOG_CATEGORIES, BLOG_NOTE_KICKERS, type BlogPost, type BlogPostFormat
} from './blog.ts';
import { VAMOS_LOGOS, PROJECT_LOGOS, getBuildVersion, standaloneLogoSvg } from './brand.ts';
import { publish, type PublishMode } from './publish.ts';
import { deploy, ship, loadDotEnv, pipelineStatus, type ShipOptions } from './deploy.ts';
import type { Project } from './types.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
loadDotEnv(ROOT);
const TYPES: Record<string, string> = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8' };

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** A file inside one of the folders the desk may serve, or null. */
function safe(dir: string, rel: string): string | null {
  if (!/^[\w.\-/]+$/.test(rel) || rel.includes('..')) return null;
  const p = resolve(dir, rel);
  return p.startsWith(dir + sep) && isFile(p) ? p : null;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const SAFE_HOST_HEADER = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

/** Build the set of origins that belong to this desk server (direct Host, loopback proxy X-Forwarded-Host, or APP_URL). */
function allowedOrigins(req: IncomingMessage, env: NodeJS.ProcessEnv, isLoopback: boolean): Set<string> {
  const out = new Set<string>();
  const addHost = (raw: string | string[] | undefined) => {
    const val = (Array.isArray(raw) ? raw[0] : raw || '').split(',')[0].trim();
    if (!val || !SAFE_HOST_HEADER.test(val)) return;
    out.add(`http://${val}`);
    out.add(`https://${val}`);
  };
  addHost(req.headers.host);
  if (isLoopback) addHost(req.headers['x-forwarded-host']);
  if (env.APP_URL) {
    try {
      const u = new URL(env.APP_URL);
      if (u.protocol === 'http:' || u.protocol === 'https:') out.add(u.origin);
    } catch { /* ignore malformed APP_URL */ }
  }
  return out;
}

/** Who may change content: a request from this machine (or from anywhere, if VAMOS_EDIT_FROM_ANYWHERE=1 says so),
 *  carrying the desk's own header, and originating from the desk's own host (including when proxied or embedded in an iframe). */
export function allowWrite(req: IncomingMessage, env = process.env): string | null {
  const isLoopback = LOOPBACK.has(req.socket.remoteAddress || '');
  if (!isLoopback && env.VAMOS_EDIT_FROM_ANYWHERE !== '1') return 'The desk only takes changes from this machine. Set VAMOS_EDIT_FROM_ANYWHERE=1 to allow others on your network.';
  if (req.headers['x-vamos'] !== '1') return 'Changes come from the desk page only.';
  const allowed = allowedOrigins(req, env, isLoopback);
  const origin = req.headers.origin;
  const originMatches = !!(origin && allowed.has(origin));
  if (origin && !originMatches) return 'Changes come from the desk page only.';
  const site = req.headers['sec-fetch-site'];
  /* Same-origin fetches inside a cross-site iframe (e.g. preview pane) still carry a verified same-origin Origin header. */
  if (site && site !== 'same-origin' && !originMatches) return 'Changes come from the desk page only.';
  return null;
}

function body(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((ok, fail) => {
    const parts: Buffer[] = []; let n = 0;
    req.on('data', (b: Buffer) => { n += b.length; if (n > max) { fail(new Refused(`Too large: the desk takes up to ${Math.round(max / 1048576)} MB`)); req.destroy(); } else parts.push(b); });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', fail);
  });
}
async function json<T>(req: IncomingMessage): Promise<T> {
  const b = await body(req, 5 * 1048576);
  try { return JSON.parse(b.toString('utf8')) as T; } catch { throw new Refused('That was not JSON'); }
}

const WRITES: [string, RegExp][] = [
  ['PUT', /^\/api\/project\/([a-z0-9]+)$/], ['DELETE', /^\/api\/project\/([a-z0-9]+)$/],
  ['DELETE', /^\/api\/project\/([a-z0-9]+)\/fact\/([A-Za-z][A-Za-z0-9]*)$/],
  ['DELETE', /^\/api\/site\/fact\/([A-Za-z][A-Za-z0-9]*)$/],
  ['PUT', /^\/api\/site$/], ['POST', /^\/api\/project$/], ['POST', /^\/api\/picture$/],
  ['POST', /^\/api\/pull\/([a-z0-9]+)$/], ['POST', /^\/api\/inbox\/([\w.-]+)\/(confirm|dismiss)$/], ['POST', /^\/api\/build$/],
  ['POST', /^\/api\/pipeline\/(push|deploy|ship)$/],
  ['POST', /^\/api\/blog$/], ['PUT', /^\/api\/blog\/([\w.-]+)$/], ['POST', /^\/api\/blog\/([\w.-]+)\/(publish|import)$/],
  ['DELETE', /^\/api\/blog\/([\w.-]+)$/], ['POST', /^\/api\/blog-picture$/]
];

export type PipelineServerOptions = Pick<ShipOptions, 'env' | 'git' | 'gh' | 'rsync' | 'ssh'>;

export function app(root = ROOT, buildOpts: Partial<BuildOptions> = {}, pipeOpts: PipelineServerOptions = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const send = (code: number, type: string, b: string | Buffer, extra: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); res.end(b); };
    const sendJson = (code: number, data: unknown) => send(code, TYPES['.json'], JSON.stringify(data));
    const state = () => {
      const c = load(join(root, 'content'), join(root, 'public'));
      const problems = validate(c);
      const t = today();
      const blog = listBlogPosts(root);
      /* What the inspector shows beside each field: the numbers each block's text holds, and each fact's issues. */
      const numbers = problems.length ? {} : Object.fromEntries(Object.values(c.projects).map(p => [p.id, Object.fromEntries(p.blocks.map(b => [b.id, numbersIn(p, b)]))]));
      const issues = problems.length ? {} : Object.fromEntries([...Object.values(c.projects).map(p => [p.id, p] as const), ['about', { facts: c.site.about.facts } as unknown as Project] as const]
        .map(([id, p]) => [id, Object.fromEntries(Object.entries(p.facts).map(([k, f]) => [k, factIssues(p, k, f, t)]))]));
      return { site: c.site, projects: c.projects, problems, items: problems.length ? [] : [...check(c, t), ...checkPosts(blog)], today: t, inbox: inbox(root), fonts: FONTS, blocks: BLOCK_TYPES, blog, blogBlocks: BLOG_BLOCK_TYPES, blogFormats: BLOG_FORMATS, blogCategories: BLOG_CATEGORIES, blogNoteKickers: BLOG_NOTE_KICKERS, blogFontPresets: BLOG_FONT_PRESETS, blogQuoteStyles: BLOG_QUOTE_STYLES, logos: VAMOS_LOGOS, projectLogos: PROJECT_LOGOS, version: getBuildVersion(ROOT), pipeline: pipelineStatus(root, pipeOpts.env), numbers, issues };
    };
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const w = WRITES.find(([m, re]) => m === req.method && re.test(url.pathname));
        if (!w) return send(405, 'text/plain', 'Not something the desk can change.');
        const no = allowWrite(req);
        if (no) return sendJson(403, { error: no });
        const m = w[1].exec(url.pathname)!;
        let extra: Record<string, unknown> = {};
        if (req.method === 'PUT' && url.pathname.startsWith('/api/project/')) {
          const p = await json<Project>(req);
          if (p?.id !== m[1]) throw new Refused('The project in the body is not the one in the address');
          extra = saveProject(root, p, today());
        } else if (req.method === 'DELETE' && /^\/api\/project\/([a-z0-9]+)\/fact\/([A-Za-z][A-Za-z0-9]*)$/.test(url.pathname)) {
          extra = { ...deleteProjectFact(root, m[1], m[2], today()), said: `Deleted fact ${m[2]}` };
        } else if (req.method === 'DELETE' && /^\/api\/site\/fact\/([A-Za-z][A-Za-z0-9]*)$/.test(url.pathname)) {
          deleteSiteFact(root, m[1]);
          extra = { said: `Deleted fact ${m[1]}` };
        } else if (req.method === 'DELETE' && /^\/api\/project\/([a-z0-9]+)$/.test(url.pathname)) {
          deleteProject(root, m[1]);
          extra = { deletedProject: m[1], said: `Deleted project ${m[1]}` };
        } else if (url.pathname === '/api/site') saveSite(root, await json(req), today());
        else if (url.pathname === '/api/project') { const b = await json<{ id: string; name: string }>(req); extra = { made: newProject(root, String(b?.id || ''), String(b?.name || '')).id }; }
        else if (url.pathname === '/api/picture') extra = { path: savePicture(root, url.searchParams.get('project') || '', url.searchParams.get('name') || '', await body(req, MAX_UPLOAD)) };
        else if (url.pathname.startsWith('/api/pull/')) extra = { pull: await reread(root, m[1], { today: today(), mcpToken: process.env.VAMOS_MCP_TOKEN, githubToken: process.env.GITHUB_TOKEN }) };
        else if (url.pathname === '/api/build') {
          const draft = url.searchParams.get('draft') === '1';
          const r = await build(root, { date: today(), draft, ...buildOpts });
          extra = { built: { draft: r.draft, files: r.files.length, resume: r.resume, traced: r.traced, blogPosts: r.blogPosts, blogDrafts: r.blogDrafts, notes: r.notes, open: r.draft ? '/built/draft/' : '/built/site/' } };
        } else if (url.pathname.startsWith('/api/pipeline/')) {
          const action = m[1] as 'push' | 'deploy' | 'ship';
          const raw = await body(req, 65536);
          const payload = raw.length ? (() => { try { return JSON.parse(raw.toString('utf8')) as { mode?: string; message?: string; dryRun?: boolean }; } catch { throw new Refused('That was not JSON'); } })() : {};
          const mode: PublishMode = payload.mode === 'pr' ? 'pr' : 'direct';
          const message = typeof payload.message === 'string' ? payload.message : undefined;
          const dryRun = !!payload.dryRun;
          if (action === 'push') {
            const r = await publish(root, { date: today(), mode, message, dryRun, remote: pipeOpts.env?.VAMOS_GIT_REMOTE, base: pipeOpts.env?.VAMOS_GIT_BRANCH, ...buildOpts, ...pipeOpts });
            extra = { pipelineResult: { action: 'push', dryRun: r.dryRun, mode: r.mode, branch: r.branch, remote: r.remote, commit: r.commit, url: r.url, changed: r.changed.length, pushed: r.pushed, files: r.built.files.length, blogPosts: r.built.blogPosts, open: '/built/site/' }, said: r.dryRun ? 'Push dry run complete' : `Pushed to ${r.remote}/${r.branch}` };
          } else if (action === 'deploy') {
            const r = await deploy(root, { date: today(), dryRun, ...buildOpts, ...pipeOpts });
            extra = { pipelineResult: { action: 'deploy', dryRun: r.dryRun, summary: r.summary, filesSynced: r.filesSynced, prodUrl: r.prodUrl, files: r.built?.files.length, blogPosts: r.built?.blogPosts, open: '/built/site/' }, said: r.dryRun ? 'Deploy dry run complete' : 'Deployed to production' };
          } else {
            const r = await ship(root, { date: today(), mode, message, dryRun, ...buildOpts, ...pipeOpts });
            extra = { pipelineResult: { action: 'ship', dryRun: r.dryRun, mode: r.published.mode, branch: r.published.branch, remote: r.published.remote, commit: r.published.commit, url: r.published.url, changed: r.published.changed.length, pushed: r.published.pushed, summary: r.deployed.summary, filesSynced: r.deployed.filesSynced, prodUrl: r.deployed.prodUrl, files: r.built.files.length, blogPosts: r.built.blogPosts, open: '/built/site/' }, said: r.dryRun ? 'Ship dry run complete' : 'Shipped to repo and production' };
          }
        } else if (url.pathname === '/api/blog') {
          const b = await json<{ title?: string; category?: string; format?: BlogPostFormat }>(req);
          extra = { blogPost: createBlogDraft(root, String(b?.title || ''), String(b?.category || ''), today(), b?.format || 'essay'), said: 'Draft created' };
        } else if (req.method === 'PUT' && url.pathname.startsWith('/api/blog/')) {
          const post = await json<BlogPost>(req);
          extra = { blogPost: saveBlogPost(root, m[1], post), said: 'Saved' };
        } else if (req.method === 'POST' && /^\/api\/blog\/([\w.-]+)\/(publish|import)$/.test(url.pathname)) {
          if (m[2] === 'publish') {
            const pub = publishBlogDraft(root, m[1]);
            extra = { blogPost: pub, said: `Published to content/blog/${pub.dir}` };
          } else {
            const imp = importPostToDraft(root, m[1]);
            extra = { blogPost: imp, said: `Copied to draft ${imp.dir}` };
          }
        } else if (req.method === 'DELETE' && url.pathname.startsWith('/api/blog/')) {
          deleteBlogPost(root, m[1]);
          extra = { deleted: m[1], said: 'Post deleted' };
        } else if (url.pathname === '/api/blog-picture') {
          extra = { path: saveBlogPicture(root, url.searchParams.get('slug') || '', url.searchParams.get('name') || '', await body(req, MAX_UPLOAD)) };
        } else extra = { said: settle(root, m[1], m[2] === 'confirm', today()) };
        return sendJson(200, { ...state(), ...extra });
      }
      if (url.pathname === '/api/content') return sendJson(200, state());
      if (url.pathname === '/api/blog') return sendJson(200, { blog: listBlogPosts(root), blogBlocks: BLOG_BLOCK_TYPES });
      if (url.pathname === '/vamos-logo.svg') {
        let logoId = url.searchParams.get('id') || undefined;
        if (!logoId) {
          try { logoId = load(join(root, 'content'), join(root, 'public')).site.logo; } catch { /* fallback */ }
        }
        return send(200, TYPES['.svg'], standaloneLogoSvg(logoId as 'aperture' | 'folio' | 'seal' | 'signal' | undefined));
      }
      if (url.pathname === '/site') {
        const c = load(join(root, 'content'), join(root, 'public'));
        const problems = validate(c);
        if (problems.length) return send(500, 'text/plain; charset=utf-8', 'content/ has problems:\n' + problems.join('\n'));
        const html = new Renderer(c, {
          buildDate: today(), marks: url.searchParams.get('marks') !== '0', edit: url.searchParams.get('marks') !== '0', blogHref: '/blog',
          faviconHref: '/vamos-logo.svg', logoId: c.site.logo || 'aperture', version: getBuildVersion(ROOT).label,
          css: { shared: '<link rel="stylesheet" href="/public/catalog.css"><link rel="stylesheet" href="/public/landing.css"><link rel="stylesheet" href="/public/cube.css"><link rel="stylesheet" href="/public/marks.css">', themes: Object.fromEntries(c.site.order.map(id => [id, `<link rel="stylesheet" href="/themes/${id}.css">`])) }
        }).page();
        return send(200, TYPES['.html'], html);
      }
      if (url.pathname === '/blog' || url.pathname === '/blog/') {
        const c = load(join(root, 'content'), join(root, 'public'));
        return send(200, TYPES['.html'], renderBlogIndexPage(listBlogPosts(root), { site: c.site, logoId: c.site.logo || 'aperture', version: getBuildVersion(ROOT).label }));
      }
      const blogPostMatch = /^\/blog\/([a-z0-9-]+)\/?$/.exec(url.pathname);
      if (blogPostMatch) {
        const entry = getBlogPost(root, blogPostMatch[1]);
        if (!entry || entry.draft) return send(404, 'text/plain', 'Post not found.');
        const c = load(join(root, 'content'), join(root, 'public'));
        return send(200, TYPES['.html'], renderBlogPostPage(entry, { site: c.site, logoId: c.site.logo || 'aperture', version: getBuildVersion(ROOT).label }));
      }
      const blogPreviewMatch = /^\/blog-preview\/([\w.-]+)\/?$/.exec(url.pathname);
      if (blogPreviewMatch) {
        const entry = getBlogPost(root, blogPreviewMatch[1]);
        if (!entry) return send(404, 'text/plain', 'Draft or post not found.');
        const c = load(join(root, 'content'), join(root, 'public'));
        return send(200, TYPES['.html'], renderBlogPostPage(entry, { site: c.site, draftBanner: true, marks: url.searchParams.get('marks') !== '0', logoId: c.site.logo || 'aperture', version: getBuildVersion(ROOT).label }));
      }
      if (url.pathname === '/' || url.pathname === '/desk') return send(200, TYPES['.html'], readFileSync(join(root, 'public', 'desk.html')));
      const builtMatch = /^\/built\/(draft|site)\/(.*)$/.exec(url.pathname);
      if (builtMatch) {
        const dir = resolve(root, builtMatch[1] === 'draft' ? 'drafts/site' : 'dist');
        let rel = decodeURIComponent(builtMatch[2] || '') || 'index.html';
        if (rel.endsWith('/')) rel += 'index.html';
        const p = safe(dir, rel);
        if (p) return send(200, TYPES[extname(p).toLowerCase()] || 'application/octet-stream', readFileSync(p));
        return send(404, 'text/plain', 'Not built yet.');
      }
      const threeMatch = /^\/vendor\/three\/(three\.(?:module|core)\.js)$/.exec(url.pathname);
      if (threeMatch) {
        const p = safe(resolve(ROOT, 'node_modules/three/build'), threeMatch[1]);
        if (p) return send(200, TYPES['.js'], readFileSync(p), { 'cache-control': 'public, max-age=3600' });
      }
      const m = /^\/(img|public|themes)\/(.+)$/.exec(url.pathname);
      if (m) {
        const base = m[1] === 'themes' ? 'content/themes' : m[1];
        const p = safe(resolve(root, base), decodeURIComponent(m[2]));
        if (p) return send(200, TYPES[extname(p).toLowerCase()] || 'application/octet-stream', readFileSync(p), m[1] === 'img' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {});
      }
      return send(404, 'text/plain', 'Not on the desk.');
    } catch (e) {
      if (e instanceof Refused) return sendJson(400, { error: e.message, detail: e.detail });
      return sendJson(500, { error: String((e as Error).message) });
    }
  });
}

/** Listen on the first free port from `port` up on `host` (defaults to 127.0.0.1:8120). */
export function listen(server: Server, port = 8120, host = '127.0.0.1'): Promise<number> {
  return new Promise((ok, fail) => {
    const maxPort = port + 80;
    const tryPort = (p: number) => {
      server.once('error', (e: NodeJS.ErrnoException) => e.code === 'EADDRINUSE' && p < maxPort ? tryPort(p + 1) : fail(e));
      server.listen(p, host, () => ok(p));
    };
    tryPort(port);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = app();
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  listen(s, port, host).then(p => console.log(`Vamos desk: http://${host === '0.0.0.0' ? 'localhost' : host}:${p}/  (it takes changes from this machine only; Ctrl+C to stop)`));
}
