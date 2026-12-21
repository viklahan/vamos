/* The pullers (vamos.spec.md, 5). They run on V's machine with his own git, read his repositories and MCP
   servers, and refresh only the facts whose "pull" names them. A puller writes what it read: the commit goes into
   the fact's ref, today into its read date. It never turns a LEAD into OBSERVED unless it read that value. */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { rederive, pairs, type Change } from './derive.ts';
import { analyzeRepo, type RepoIntel } from './graphify.ts';
import type { Fact, Project, Source } from './types.ts';

export interface PullOptions {
  /** Where repositories are kept between reads. */
  cache: string;
  today: string;
  /** Where repositories are cloned from: "https://github.com/" unless a test says otherwise. */
  base?: string;
  /** A bearer token for MCP servers that want one (VAMOS_MCP_TOKEN). */
  mcpToken?: string;
  /** Optional GitHub token from process.env.GITHUB_TOKEN for private repo metadata / higher rate limits. */
  githubToken?: string;
  /** Whether to query https://api.github.com for repo metadata (auto-enabled for GitHub URLs, disabled for local file bases). */
  fetchGithub?: boolean;
  /** Optional fetch override for tests. */
  fetcher?: typeof fetch;
}

export interface StackOffer { name: string; file: string; ref: string }
export interface HelpOffer { file: string; ref: string; para: string }
export interface PullResult {
  /** Every fact whose value, tier or source changed. */
  changes: Change[];
  /** What was read, one line per source: "viklahan/beuk main@be80d06". */
  reads: string[];
  errors: string[];
  /** Things to pick from, never applied by themselves. */
  offers: { stack: StackOffer[]; help: HelpOffer[]; tools: { ref: string; names: string[] }[]; intel: RepoIntel[] };
}

const SKIP_DIR = /(^|\/)(vendor|node_modules|dist|build)\//;
/** File kinds the file mix counts. Pictures, fonts, documents and plain text are left out. */
export const KINDS: Record<string, string> = {
  ts: 'TypeScript', tsx: 'TSX', mts: 'MTS', cts: 'CTS', js: 'JavaScript', jsx: 'JSX', mjs: 'MJS', cjs: 'CJS',
  py: 'Python', md: 'Markdown', mdx: 'MDX', json: 'JSON', html: 'HTML', css: 'CSS', scss: 'SCSS', sql: 'SQL',
  sh: 'Shell', ps1: 'PowerShell', yml: 'YAML', yaml: 'YAML', toml: 'TOML', go: 'Go', rs: 'Rust', java: 'Java',
  kt: 'Kotlin', swift: 'Swift', cs: 'C#', c: 'C', h: 'C header', cpp: 'C++', rb: 'Ruby', php: 'PHP', vue: 'Vue', svelte: 'Svelte'
};

function git(args: string[], cwd?: string): Promise<string> {
  return new Promise((ok, fail) => execFile('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
    (e, out, err) => e ? fail(new Error(`git ${args[0]}: ${String(err || e.message).trim().split('\n').pop()}`)) : ok(out)));
}

/** "viklahan/beuk main" → owner/name and branch. */
export function repoRef(s: Source): { repo: string; branch: string } {
  const m = /^([\w.-]+\/[\w.-]+)(?: ([\w./-]+))?$/.exec((s.ref || '').trim());
  if (!m || m[1].includes('..')) throw new Error(`"${s.ref}" is not "owner/name branch"`);
  if (m[2] && (m[2].startsWith('-') || m[2].includes('..'))) throw new Error(`"${m[2]}" is not a branch name`);
  return { repo: m[1], branch: m[2] || 'main' };
}

export interface RepoRead { repo: string; branch: string; commit: string; perDay: string; kinds: [string, number][]; files: string[]; dir: string }

/** A glob over repository paths: ** crosses folders, * and ? stay inside one, {a,b} is either. */
export function globRe(glob: string): RegExp {
  let re = '', i = 0;
  while (i < glob.length) {
    const c = glob[i];
    if (glob.startsWith('**/', i)) { re += '(?:.*/)?'; i += 3; continue; }
    if (glob.startsWith('**', i)) { re += '.*'; i += 2; continue; }
    if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') { const j = glob.indexOf('}', i); if (j < 0) throw new Error(`"${glob}" has an open {`); re += '(?:' + glob.slice(i + 1, j).split(',').map(x => x.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|') + ')'; i = j + 1; continue; }
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
    i++;
  }
  return new RegExp(`^${re}$`);
}

/** Clone once (history and trees, no file contents), fetch after, and read the branch head or the pinned commit. */
export async function readRepo(s: Source, o: PullOptions): Promise<RepoRead> {
  const { repo, branch } = repoRef(s);
  const dir = join(o.cache, repo.replace('/', '__'));
  mkdirSync(o.cache, { recursive: true });
  const url = (o.base ?? 'https://github.com/') + repo;
  if (!existsSync(join(dir, 'HEAD')) && !existsSync(join(dir, '.git'))) await git(['clone', '--quiet', '--bare', '--filter=blob:none', '--', url, dir]);
  await git(['fetch', '--quiet', '--filter=blob:none', 'origin', `+refs/heads/${branch}:refs/heads/${branch}`], dir);
  const want = s.at ? s.at : `refs/heads/${branch}`;
  const commit = (await git(['rev-parse', '--verify', `${want}^{commit}`], dir)).trim();
  const days = new Map<string, number>();
  for (const d of (await git(['log', '--format=%as', commit], dir)).split('\n').filter(Boolean)) days.set(d, (days.get(d) || 0) + 1);
  const perDay = [...days].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, n]) => `${d}:${n}`).join(' ');
  const count = new Map<string, number>();
  const files = (await git(['ls-tree', '-r', '--name-only', '-z', commit], dir)).split('\0').filter(Boolean);
  for (const f of files) {
    if (SKIP_DIR.test(f)) continue;
    const name = f.split('/').pop()!, dot = name.lastIndexOf('.');
    const kind = dot > 0 ? KINDS[name.slice(dot + 1).toLowerCase()] : undefined;
    if (kind) count.set(kind, (count.get(kind) || 0) + 1);
  }
  return { repo, branch, commit, perDay, kinds: [...count].sort((a, b) => b[1] - a[1]), files, dir };
}

/** The file mix to store: the kinds the fact already shows (V's pick), or the eight largest. */
export function mixValue(kinds: [string, number][], old?: number | string): string {
  const keep = old ? pairs(old).map(([k]) => k) : [];
  const m = new Map(kinds);
  const pick: [string, number][] = keep.length ? keep.map(k => [k, m.get(k) || 0]) : kinds.slice(0, 8);
  return pick.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}:${n}`).join(' ');
}

async function show(dir: string, commit: string, path: string): Promise<string | null> {
  try { return await git(['show', `${commit}:${path}`], dir); } catch { return null; }
}

/** Stack chips: package.json, requirements.txt, pyproject.toml, Dockerfile FROM lines, compose images. Offered, never applied. */
export async function readStack(r: RepoRead): Promise<StackOffer[]> {
  const files = (await git(['ls-tree', '-r', '--name-only', '-z', r.commit], r.dir)).split('\0')
    .filter(f => !SKIP_DIR.test(f) && f.split('/').length <= 3 && /(^|\/)(package\.json|requirements\.txt|pyproject\.toml|Dockerfile|docker-compose\.ya?ml|compose\.ya?ml)$/.test(f)).slice(0, 12);
  const out: StackOffer[] = [], seen = new Set<string>();
  const ref = `${r.repo} ${r.branch}@${r.commit.slice(0, 7)}`;
  const add = (name: string, file: string) => { name = name.trim(); if (name && !seen.has(name.toLowerCase()) && out.length < 80) { seen.add(name.toLowerCase()); out.push({ name, file, ref }); } };
  for (const f of files) {
    const body = await show(r.dir, r.commit, f);
    if (!body) continue;
    if (f.endsWith('package.json')) { try { const j = JSON.parse(body); for (const k of Object.keys({ ...j.dependencies, ...j.devDependencies })) add(k, f); } catch { /* not JSON */ } }
    else if (f.endsWith('requirements.txt')) for (const l of body.split('\n')) { const m = /^\s*([A-Za-z0-9_.-]+)/.exec(l); if (m && !l.trim().startsWith('#')) add(m[1], f); }
    else if (f.endsWith('pyproject.toml')) for (const m of body.matchAll(/^\s*"([A-Za-z0-9_.-]+)[^"]*",?\s*$/gm)) add(m[1], f);
    else if (/Dockerfile$/.test(f)) for (const m of body.matchAll(/^\s*FROM\s+(\S+)/gim)) add(m[1].split(':')[0], f);
    else for (const m of body.matchAll(/^\s*image:\s*["']?([^\s"':]+)/gm)) add(m[1], f);
  }
  return out;
}

/** Paragraphs from the README and docs/ or help/, at the same commit. Offered for prose blocks. */
export async function readHelp(r: RepoRead): Promise<HelpOffer[]> {
  const files = (await git(['ls-tree', '-r', '--name-only', '-z', r.commit], r.dir)).split('\0')
    .filter(f => /^readme\.md$/i.test(f) || /^(docs|help)\/[^/]+\.md$/i.test(f)).sort((a, b) => (/^readme/i.test(a) ? -1 : 0) - (/^readme/i.test(b) ? -1 : 0)).slice(0, 12);
  const out: HelpOffer[] = [];
  const ref = `${r.repo} ${r.branch}@${r.commit.slice(0, 7)}`;
  for (const f of files) {
    const body = (await show(r.dir, r.commit, f)) || '';
    const noCode = body.replace(/```[\s\S]*?```/g, '');
    for (const raw of noCode.split(/\n\s*\n/)) {
      const flat = raw.replace(/\s+/g, ' ').trim();
      if (/^(#|\||<|!\[|[-*] |\d+\. |>)/.test(flat) || (flat.match(/\]\(/g) || []).length > 2) continue;
      const para = flat.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)/g, '').trim();
      if (para.length < 80 || para.length > 700) continue;
      out.push({ file: f, ref, para });
      if (out.length >= 40) return out;
    }
  }
  return out;
}

/** An MCP server's tool names, by tools/list over streamable HTTP. */
export async function readMcp(s: Source, o: PullOptions): Promise<string[]> {
  const url = new URL(s.ref || '');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) throw new Error(`${s.ref}: an MCP server must be https`);
  let session = '', id = 0;
  const call = async (method: string, params: object = {}, note = false) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (session) headers['mcp-session-id'] = session;
    if (o.mcpToken) headers.authorization = `Bearer ${o.mcpToken}`;
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(note ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++id, method, params }), signal: AbortSignal.timeout(30_000) });
    if (res.headers.get('mcp-session-id')) session = res.headers.get('mcp-session-id')!;
    if (!res.ok) throw new Error(`${s.ref}: ${method} answered ${res.status}`);
    if (note) return null;
    const text = await res.text();
    const body = (res.headers.get('content-type') || '').includes('text/event-stream')
      ? text.split('\n').filter(l => l.startsWith('data:')).map(l => JSON.parse(l.slice(5))).find(m => m.id === id) : JSON.parse(text);
    if (!body || body.error) throw new Error(`${s.ref}: ${method}: ${body?.error?.message || 'no answer'}`);
    return body.result;
  };
  await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'vamos', version: '0.2.0' } });
  await call('notifications/initialized', {}, true);
  const names: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const r = await call('tools/list', cursor ? { cursor } : {});
    names.push(...(r.tools || []).map((t: { name: string }) => String(t.name)));
    if (!(cursor = r.nextCursor)) break;
  }
  return names;
}

const SHORT = (c: string) => c.slice(0, 7);

/** Put a read value into a fact. Keeps the old value and source in the note when either changes. */
function put(f: Fact, v: number | string, src: Source, today: string, why: string, out: Change[], key: string) {
  const derived = f.tier === 'DERIVED';
  const same = f.v === v && f.src?.ref === src.ref && f.tier === (derived ? 'DERIVED' : 'OBSERVED');
  if (same) { f.read = today; return; }
  const oldV = f.v, oldWhere = f.src?.ref || f.src?.label || f.src?.k;
  if (f.v !== v || f.tier !== 'OBSERVED') f.note = `Was ${String(oldV).length > 40 ? String(oldV).slice(0, 40) + '…' : oldV} (${f.tier}, ${oldWhere}) before the read on ${today}.`;
  f.v = v; f.src = { ...src }; f.read = today;
  if (!derived) f.tier = 'OBSERVED';
  out.push({ key, l: f.l, old: oldV, now: v, why });
}

/** Run every puller the project's facts name, plus the offers, and change the project in place. */
export async function pull(p: Project, o: PullOptions): Promise<PullResult> {
  const r: PullResult = { changes: [], reads: [], errors: [], offers: { stack: [], help: [], tools: [], intel: [] } };
  const repos = new Map<string, RepoRead>();
  const repoSources = (p.sources || []).filter(s => s.k === 'repo');
  const allowGithubApi = o.fetchGithub ?? (!o.base || o.base.startsWith('https://github.com'));
  for (const s of repoSources) {
    try {
      const rr = await readRepo(s, o);
      repos.set(rr.repo, rr);
      r.reads.push(`${rr.repo} ${rr.branch}@${SHORT(rr.commit)}${s.at ? ' (pinned)' : ''}`);
      const stack = await readStack(rr);
      r.offers.stack.push(...stack);
      r.offers.help.push(...await readHelp(rr));
      r.offers.intel.push(await analyzeRepo(rr, { githubToken: o.githubToken, fetchGithub: allowGithubApi, fetcher: o.fetcher, stack }));
    } catch (e) { r.errors.push((e as Error).message); }
  }
  for (const s of (p.sources || []).filter(s => s.k === 'mcp')) {
    try {
      const names = await readMcp(s, o);
      r.reads.push(`${s.ref}: ${names.length} tools`);
      r.offers.tools.push({ ref: s.ref!, names });
      for (const [k, f] of Object.entries(p.facts)) if (f.pull === 'mcp.tools' && (!f.src?.ref || f.src.ref === s.ref || f.src.k !== 'mcp'))
        put(f, names.length, { k: 'mcp', ref: s.ref, label: 'MCP server, tool list', how: 'tools/list' }, o.today, 'tools/list', r.changes, k);
    } catch (e) { r.errors.push((e as Error).message); }
  }
  for (const [k, f] of Object.entries(p.facts)) {
    if (!f.pull?.startsWith('git.')) continue;
    const named = /^([\w.-]+\/[\w.-]+)/.exec(f.src?.ref || '')?.[1];
    const rr = (named && repos.get(named)) || (repoSources.length === 1 ? repos.values().next().value : undefined);
    if (!rr) { if (!repoSources.length) r.errors.push(`${f.l}: the project has no repository source to read`); continue; }
    const ref = `${rr.repo} ${rr.branch}@${SHORT(rr.commit)}`;
    if (f.pull === 'git.perDay') put(f, rr.perDay, { k: 'repo', ref, label: f.src?.label || 'repository history', how: 'git log --format=%as, counted per day' }, o.today, 'git log', r.changes, k);
    if (f.pull === 'git.count') {
      if (!f.src?.glob) { r.errors.push(`${f.l}: a file count needs its glob (which files to count)`); continue; }
      let re: RegExp;
      try { re = globRe(f.src.glob); } catch (e) { r.errors.push(`${f.l}: ${(e as Error).message}`); continue; }
      put(f, rr.files.filter(x => re.test(x)).length, { k: 'repo', ref, label: f.src.label || 'repository file list', how: `files matching ${f.src.glob}`, glob: f.src.glob }, o.today, 'git ls-tree', r.changes, k);
    }
    if (f.pull === 'git.fileMix') put(f, mixValue(rr.kinds, f.v), { k: 'repo', ref, label: f.src?.label || 'repository file list', how: 'git ls-tree -r, by extension; vendor, node_modules, dist, build, pictures and fonts left out' }, o.today, 'git ls-tree', r.changes, k);
  }
  r.changes.push(...rederive(p.facts));
  return r;
}
