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
import { Refused, saveProject, saveSite, newProject, savePicture, inbox, settle, reread, isFile, MAX_UPLOAD } from './store.ts';
import { FONTS } from './fonts.ts';
import { build, type BuildOptions } from './build.ts';
import type { Project } from './types.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES: Record<string, string> = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8' };

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** A file inside one of the folders the desk may serve, or null. */
function safe(dir: string, rel: string): string | null {
  if (!/^[\w.\-/]+$/.test(rel) || rel.includes('..')) return null;
  const p = resolve(dir, rel);
  return p.startsWith(dir + sep) && isFile(p) ? p : null;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** Who may change content: a request from this machine (or from anywhere, if VAMOS_EDIT_FROM_ANYWHERE=1 says so),
 *  carrying the desk's own header, and not sent by another site open in the same browser. */
export function allowWrite(req: IncomingMessage, env = process.env): string | null {
  if (!LOOPBACK.has(req.socket.remoteAddress || '') && env.VAMOS_EDIT_FROM_ANYWHERE !== '1') return 'The desk only takes changes from this machine. Set VAMOS_EDIT_FROM_ANYWHERE=1 to allow others on your network.';
  if (req.headers['x-vamos'] !== '1') return 'Changes come from the desk page only.';
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}`) return 'Changes come from the desk page only.';
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return 'Changes come from the desk page only.';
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
  ['PUT', /^\/api\/project\/([a-z0-9]+)$/], ['PUT', /^\/api\/site$/], ['POST', /^\/api\/project$/], ['POST', /^\/api\/picture$/],
  ['POST', /^\/api\/pull\/([a-z0-9]+)$/], ['POST', /^\/api\/build$/], ['POST', /^\/api\/inbox\/([\w.-]+)\/(confirm|dismiss)$/]
];

/** The desk. buildWith passes a font fetcher or browser to the build (tests use stand-ins). */
export function app(root = ROOT, buildWith: Partial<BuildOptions> = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const send = (code: number, type: string, b: string | Buffer, extra: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); res.end(b); };
    const sendJson = (code: number, data: unknown) => send(code, TYPES['.json'], JSON.stringify(data));
    const state = () => {
      const c = load(join(root, 'content'), join(root, 'public'));
      const problems = validate(c);
      const t = today();
      /* What the inspector shows beside each field: the numbers each block's text holds, and each fact's issues. */
      const numbers = problems.length ? {} : Object.fromEntries(Object.values(c.projects).map(p => [p.id, Object.fromEntries(p.blocks.map(b => [b.id, numbersIn(p, b)]))]));
      const issues = problems.length ? {} : Object.fromEntries([...Object.values(c.projects).map(p => [p.id, p] as const), ['about', { facts: c.site.about.facts } as unknown as Project] as const]
        .map(([id, p]) => [id, Object.fromEntries(Object.entries(p.facts).map(([k, f]) => [k, factIssues(p, k, f, t)]))]));
      return { site: c.site, projects: c.projects, problems, items: problems.length ? [] : check(c, t), today: t, inbox: inbox(root), fonts: FONTS, blocks: BLOCK_TYPES, numbers, issues };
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
        } else if (url.pathname === '/api/site') saveSite(root, await json(req), today());
        else if (url.pathname === '/api/project') { const b = await json<{ id: string; name: string }>(req); extra = { made: newProject(root, String(b?.id || ''), String(b?.name || '')).id }; }
        else if (url.pathname === '/api/picture') extra = { path: savePicture(root, url.searchParams.get('project') || '', url.searchParams.get('name') || '', await body(req, MAX_UPLOAD)) };
        else if (url.pathname.startsWith('/api/pull/')) extra = { pull: await reread(root, m[1], { today: today(), mcpToken: process.env.VAMOS_MCP_TOKEN }) };
        else if (url.pathname === '/api/build') {
          const r = await build(root, { ...buildWith, date: today(), draft: url.searchParams.get('draft') === '1' });
          extra = { built: { draft: r.draft, files: r.files.length, resume: r.resume, traced: r.traced, notes: r.notes, open: r.draft ? '/built/draft/' : '/built/site/' } };
        }
        else extra = { said: settle(root, m[1], m[2] === 'confirm', today()) };
        return sendJson(200, { ...state(), ...extra });
      }
      if (url.pathname === '/api/content') return sendJson(200, state());
      if (url.pathname === '/site') {
        const c = load(join(root, 'content'), join(root, 'public'));
        const problems = validate(c);
        if (problems.length) return send(500, 'text/plain; charset=utf-8', 'content/ has problems:\n' + problems.join('\n'));
        const html = new Renderer(c, {
          buildDate: today(), marks: url.searchParams.get('marks') !== '0',
          css: { shared: '<link rel="stylesheet" href="/public/catalog.css"><link rel="stylesheet" href="/public/landing.css"><link rel="stylesheet" href="/public/marks.css">', themes: Object.fromEntries(c.site.order.map(id => [id, `<link rel="stylesheet" href="/themes/${id}.css">`])) }
        }).page();
        return send(200, TYPES['.html'], html);
      }
      if (url.pathname === '/' || url.pathname === '/desk') return send(200, TYPES['.html'], readFileSync(join(root, 'public', 'desk.html')));
      /* What a build wrote, to look at before publishing: /built/site/ is dist/, /built/draft/ is drafts/site/. */
      const bm = /^\/built\/(site|draft)\/(.*)$/.exec(url.pathname);
      if (bm) {
        const p = safe(resolve(root, bm[1] === 'site' ? 'dist' : 'drafts/site'), decodeURIComponent(bm[2]) || 'index.html');
        if (p) return send(200, TYPES[extname(p).toLowerCase()] || 'application/octet-stream', readFileSync(p));
        return send(404, 'text/plain', 'Not built yet. Build from Publish… first.');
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
