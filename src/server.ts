/* The desk, slice 1: read-only. npm run vamos, then open the address it prints.
   It answers on 127.0.0.1 only, reads content/ fresh on every request, and writes nothing. */
import { createServer, type Server } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, validate } from './content.ts';
import { Renderer } from './render.ts';
import { check } from './check.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES: Record<string, string> = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8' };

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** A file inside one of the folders the desk may serve, or null. */
function safe(dir: string, rel: string): string | null {
  if (!/^[\w.\-/]+$/.test(rel) || rel.includes('..')) return null;
  const p = resolve(dir, rel);
  return p.startsWith(dir + sep) && existsSync(p) && statSync(p).isFile() ? p : null;
}

export function app(root = ROOT) {
  return createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const send = (code: number, type: string, body: string | Buffer) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'The desk is read-only in this slice.');
    try {
      const c = load(join(root, 'content'), join(root, 'public'));
      const problems = validate(c);
      if (url.pathname === '/api/content') {
        return send(200, TYPES['.json'], JSON.stringify({ site: c.site, projects: c.projects, problems, items: problems.length ? [] : check(c, today()), today: today() }));
      }
      if (url.pathname === '/site') {
        if (problems.length) return send(500, 'text/plain; charset=utf-8', 'content/ has problems:\n' + problems.join('\n'));
        const html = new Renderer(c, {
          buildDate: today(), marks: url.searchParams.get('marks') !== '0',
          css: { shared: '<link rel="stylesheet" href="/public/catalog.css"><link rel="stylesheet" href="/public/landing.css"><link rel="stylesheet" href="/public/marks.css">', themes: Object.fromEntries(c.site.order.map(id => [id, `<link rel="stylesheet" href="/themes/${id}.css">`])) }
        }).page();
        return send(200, TYPES['.html'], html);
      }
      if (url.pathname === '/' || url.pathname === '/desk') return send(200, TYPES['.html'], readFileSync(join(root, 'public', 'desk.html')));
      const m = /^\/(img|public|themes)\/(.+)$/.exec(url.pathname);
      if (m) {
        const base = m[1] === 'themes' ? 'content/themes' : m[1];
        const p = safe(resolve(root, base), decodeURIComponent(m[2]));
        if (p) return send(200, TYPES[extname(p).toLowerCase()] || 'application/octet-stream', readFileSync(p));
      }
      return send(404, 'text/plain', 'Not on the desk.');
    } catch (e) {
      return send(500, 'text/plain; charset=utf-8', String((e as Error).message));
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
  listen(s, port, host).then(p => console.log(`Vamos desk: http://${host}:${p}/  (read-only; Ctrl+C to stop)`));
}
