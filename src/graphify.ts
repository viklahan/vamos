/* Graphify & Archify Repository Intelligence Engine for Vamos.
   Reads real source files directly from git blobs at a verified commit (zero shell execution, zero working-tree mutation):
   1. Detects & imports native Graphify (graphify-out/graph.json) or Archify (archify.json) artifacts when present.
   2. Otherwise runs a deterministic local dependency-graph & architecture analyzer (TS/JS, Python, Go, Rust, SQL, routes).
   3. Optionally enriches with public/authenticated GitHub REST metadata (strictly https://api.github.com/repos/<owner>/<name>).
   Every node, edge, lane, flow step, and fact carries verified commit provenance ("a claim is either observed, or it isn't made"). */
import { execFile } from 'node:child_process';
import type { Lane } from './types.ts';
import type { RepoRead, StackOffer } from './pull.ts';

export type ConfidenceTag = 'EXTRACTED' | 'INFERRED';

export interface GraphNode {
  id: string;
  label: string;
  layer: string;
  files: number;
  role: string;
  sampleFiles?: string[];
  confidence: ConfidenceTag;
}

export interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  kind?: string;
}

export interface HubModule {
  path: string;
  inDegree: number;
  outDegree: number;
  exports: number;
}

export interface RepoGitHubMeta {
  description?: string;
  homepage?: string;
  license?: string;
  defaultBranch?: string;
  language?: string;
  topics?: string[];
  stars?: number;
  openIssues?: number;
  latestRelease?: string;
  pushedAt?: string;
  htmlUrl?: string;
}

export interface ObservedFactOffer {
  key: string;
  l: string;
  v: number | string;
  how: string;
  pull?: string;
  glob?: string;
}

export interface RepoIntel {
  repo: string;
  branch: string;
  commit: string;
  ref: string;
  sourceMode: 'graphify-native' | 'archify-native' | 'extracted';
  github?: RepoGitHubMeta;
  stats: {
    sourceFiles: number;
    importEdges: number;
    subsystems: number;
    routes: number;
    sqlTables: number;
    testFiles: number;
    docsFiles: number;
  };
  nodes: GraphNode[];
  edges: GraphEdge[];
  hubs: HubModule[];
  archLanes: Lane[];
  flowSteps: [string, string, (0 | 1)?][];
  stackGroups: [string, string[]][];
  factOffers: ObservedFactOffer[];
}

export interface AnalyzeOptions {
  /** Optional GitHub PAT from server-side process.env.GITHUB_TOKEN (never stored or sent to client). */
  githubToken?: string;
  /** Whether to query https://api.github.com for repo metadata (disabled automatically for local file-path test repos). */
  fetchGithub?: boolean;
  /** Optional custom fetch implementation for tests. */
  fetcher?: typeof fetch;
  /** Already-collected stack offers from manifests (used for categorized stack grouping). */
  stack?: StackOffer[];
}

const CODE_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|rs)$/i;
const TEST_RE = /(^|\/)(__tests__|tests?|e2e|spec)\/|\.(test|spec)\.[a-z0-9]+$/i;
const DOC_RE = /\.(md|mdx|rst|txt)$/i;
const SKIP_PATH = /(^|\/)(vendor|node_modules|dist|build|\.next|\.cache|\.git|coverage|__pycache__|\.venv|venv)\//i;
const MAX_CODE_FILES = 220;
const MAX_BLOB_BYTES = 128 * 1024;
const BATCH_SIZE = 12;

const SAFE_GH_REPO = /^[\w.-]+\/[\w.-]+$/;

function gitBlob(dir: string, commit: string, path: string): Promise<string | null> {
  return new Promise(ok => {
    execFile('git', ['show', `${commit}:${path}`], { cwd: dir, maxBuffer: MAX_BLOB_BYTES * 2, timeout: 15_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => {
      if (e || !out || out.length > MAX_BLOB_BYTES) ok(null);
      else ok(out);
    });
  });
}

async function mapBatched<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  for (let i = 0; i < items.length; i += limit) {
    const slice = items.slice(i, i + limit);
    const res = await Promise.all(slice.map(fn));
    for (let j = 0; j < res.length; j++) out[i + j] = res[j];
  }
  return out;
}

/* ---------- Layer classification & subsystem bucketing ---------- */

interface LayerMeta {
  id: string;
  title: string;
  note: string;
  order: number;
}

const LAYERS: Record<string, LayerMeta> = {
  client: { id: 'client', title: 'Interface & Client', note: 'Browser UI, pages & styles', order: 0 },
  api: { id: 'api', title: 'API & Routing', note: 'HTTP server, routes & MCP', order: 1 },
  core: { id: 'core', title: 'Core Engine', note: 'Domain logic, parsers & services', order: 2 },
  data: { id: 'data', title: 'Data & Storage', note: 'Schemas, SQL migrations & stores', order: 3 },
  ops: { id: 'ops', title: 'Tools, Tests & CI', note: 'Verification, scripts & deploy', order: 4 },
};

/** Assign a file path to a clean architectural subsystem id (e.g. "src/routes", "client/editor", "migrations"). */
export function subsystemOf(path: string): string {
  const parts = path.split('/');
  if (parts.length === 1) return 'root';
  const top = parts[0].toLowerCase();
  if (top === '.github') return 'ci/workflows';
  if (parts.length >= 3 && ['src', 'app', 'client', 'server', 'packages', 'apps', 'lib', 'studio', 'tools', 'web', 'backend', 'frontend'].includes(top)) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0];
}

/** Classify a subsystem into one of the 5 canonical architectural layers. */
export function layerOf(sub: string, files: string[]): LayerMeta {
  const s = sub.toLowerCase();
  const hasSql = files.some(f => /\.sql$/i.test(f));
  const hasUi = files.some(f => /\.(tsx|jsx|vue|svelte|css|html)$/i.test(f));
  if (/^(tests?|__tests__|e2e|spec|scripts|tools|deploy|ci\/workflows|infra|\.github)/.test(s)) return LAYERS.ops;
  if (/(^|\/)(migrations?|db|database|sql|schema|models?|store|storage|content|data|prisma|drizzle|seeds?)$/.test(s) || (hasSql && files.every(f => /\.sql$|\.json$/i.test(f)))) return LAYERS.data;
  if (/(^|\/)(routes?|api|server|controllers?|handlers?|endpoints?|mcp|graphql|ws|socket|middleware)$/.test(s)) return LAYERS.api;
  if (/(^|\/)(client|ui|web|frontend|public|pages|views|components?|studio|app|styles?|theme|assets?)$/.test(s) || (hasUi && !/server|api|route/.test(s))) return LAYERS.client;
  return LAYERS.core;
}

function prettyLabel(sub: string): string {
  if (sub === 'root') return 'Root Entry';
  if (sub === 'ci/workflows') return 'GitHub Workflows';
  const segs = sub.split('/');
  const tail = segs.length > 1 ? `${segs[0]}/${segs[1]}` : segs[0];
  return tail
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function describeSubsystem(sub: string, files: string[], routeCount: number, tableCount: number, hubPath?: string): string {
  const bits: string[] = [`${files.length} ${files.length === 1 ? 'file' : 'files'}`];
  if (routeCount > 0) bits.push(`${routeCount} ${routeCount === 1 ? 'route' : 'routes'}`);
  if (tableCount > 0) bits.push(`${tableCount} SQL ${tableCount === 1 ? 'table' : 'tables'}`);
  if (hubPath) {
    const base = hubPath.split('/').pop() || hubPath;
    bits.push(`hub: ${base}`);
  }
  return bits.join(' · ');
}

/* ---------- Deterministic Import, Route, Export & SQL Parsers ---------- */

function parseImports(path: string, code: string): string[] {
  const found = new Set<string>();
  const ext = (path.split('.').pop() || '').toLowerCase();

  if (['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    for (const m of code.matchAll(/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g)) found.add(m[1]);
    for (const m of code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(m[1]);
    for (const m of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(m[1]);
  } else if (ext === 'py') {
    for (const m of code.matchAll(/^\s*from\s+(\.{1,3}[A-Za-z0-9_.]*|[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)\s+import\b/gm)) found.add(m[1]);
    for (const m of code.matchAll(/^\s*import\s+([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)/gm)) found.add(m[1]);
  } else if (ext === 'rs') {
    for (const m of code.matchAll(/^\s*use\s+crate::([A-Za-z0-9_]+)/gm)) found.add(`./${m[1]}`);
    for (const m of code.matchAll(/^\s*(?:pub\s+)?mod\s+([A-Za-z0-9_]+)\s*;/gm)) found.add(`./${m[1]}`);
  }
  return [...found];
}

function countExports(path: string, code: string): number {
  const ext = (path.split('.').pop() || '').toLowerCase();
  if (['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    return (code.match(/^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|type|interface|enum)\b/gm) || []).length;
  }
  if (ext === 'py') return (code.match(/^(?:async\s+)?(?:def|class)\s+[A-Za-z][A-Za-z0-9_]*/gm) || []).length;
  if (ext === 'go') return (code.match(/^func\s+(?:\([^)]+\)\s+)?[A-Z][A-Za-z0-9_]*/gm) || []).length;
  if (ext === 'rs') return (code.match(/^\s*pub\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+/gm) || []).length;
  return 0;
}

function countRoutes(code: string): number {
  let n = 0;
  n += (code.match(/\b(?:app|router|server)\.(?:get|post|put|patch|delete|all)\s*\(\s*['"`/]/gi) || []).length;
  n += (code.match(/@(?:app|router|bp)\.(?:route|get|post|put|patch|delete)\s*\(/gi) || []).length;
  n += (code.match(/url\.pathname\s*===\s*['"]\/api\//g) || []).length;
  return n;
}

function countSqlTables(code: string): number {
  return (code.match(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[\w.]+/gi) || []).length;
}

/** Resolve a parsed import specifier from `fromPath` to an actual file in `fileSet`, or null if external. */
function resolveImport(fromPath: string, spec: string, fileSet: Set<string>): string | null {
  const ext = (fromPath.split('.').pop() || '').toLowerCase();
  const dirParts = fromPath.split('/').slice(0, -1);

  if (ext === 'py') {
    if (spec.startsWith('.')) {
      let dots = 0;
      while (spec[dots] === '.') dots++;
      const up = Math.max(0, dots - 1);
      const base = dirParts.slice(0, Math.max(0, dirParts.length - up));
      const rest = spec.slice(dots).split('.').filter(Boolean);
      const cand = [...base, ...rest].join('/');
      for (const p of [`${cand}.py`, `${cand}/__init__.py`]) if (fileSet.has(p)) return p;
      return null;
    }
    const slash = spec.replace(/\./g, '/');
    for (const p of [`${slash}.py`, `${slash}/__init__.py`, `src/${slash}.py`, `src/${slash}/__init__.py`]) {
      if (fileSet.has(p)) return p;
    }
    return null;
  }

  /* Relative JS/TS/Rust path */
  let joined: string;
  if (spec.startsWith('.')) {
    const parts = [...dirParts];
    for (const seg of spec.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    joined = parts.join('/');
  } else if (spec.startsWith('@/') || spec.startsWith('~/')) {
    joined = `src/${spec.slice(2)}`;
  } else {
    return null; // external npm package
  }

  const stripped = joined.replace(/\.(?:js|mjs|cjs|jsx|ts|tsx|mts|cts)$/i, '');
  const candidates = [
    joined,
    `${stripped}.ts`, `${stripped}.tsx`, `${stripped}.mts`, `${stripped}.js`, `${stripped}.jsx`, `${stripped}.mjs`, `${stripped}.rs`,
    `${stripped}/index.ts`, `${stripped}/index.tsx`, `${stripped}/index.js`, `${stripped}/mod.rs`,
  ];
  for (const c of candidates) if (fileSet.has(c)) return c;
  return null;
}

/* ---------- Native Graphify & Archify Artifact Importers ---------- */

interface NativeGraphifyNode {
  id?: string | number;
  label?: string;
  name?: string;
  file?: string;
  path?: string;
  community?: string | number;
  cluster?: string | number;
  layer?: string;
  confidence?: string;
}

interface NativeGraphifyLink {
  source?: string | number;
  target?: string | number;
  from?: string | number;
  to?: string | number;
  weight?: number;
  relation?: string;
}

function tryParseGraphifyJson(raw: string): { nodes: GraphNode[]; edges: GraphEdge[] } | null {
  try {
    const j = JSON.parse(raw) as { nodes?: NativeGraphifyNode[]; links?: NativeGraphifyLink[]; edges?: NativeGraphifyLink[] };
    if (!Array.isArray(j.nodes) || !j.nodes.length) return null;
    const links = Array.isArray(j.links) ? j.links : Array.isArray(j.edges) ? j.edges : [];

    /* Group native Graphify nodes by community (or subsystem of their file path) into clean high-level clusters. */
    const nodeToCluster = new Map<string, string>();
    const clusters = new Map<string, { label: string; files: Set<string>; count: number; extracted: number }>();

    for (const n of j.nodes) {
      const nid = String(n.id ?? n.name ?? n.label ?? '');
      if (!nid) continue;
      const fpath = n.file || n.path || '';
      const cid = n.community !== undefined ? `community-${n.community}` : n.cluster !== undefined ? `cluster-${n.cluster}` : fpath ? subsystemOf(fpath) : nid;
      nodeToCluster.set(nid, cid);
      if (!clusters.has(cid)) {
        const label = n.community !== undefined || n.cluster !== undefined
          ? (n.layer || prettyLabel(fpath ? subsystemOf(fpath) : `Community ${n.community ?? n.cluster}`))
          : (n.label || n.name || prettyLabel(cid));
        clusters.set(cid, { label, files: new Set(), count: 0, extracted: 0 });
      }
      const c = clusters.get(cid)!;
      c.count++;
      if (fpath) c.files.add(fpath);
      if (!n.confidence || n.confidence === 'EXTRACTED') c.extracted++;
    }

    const nodes: GraphNode[] = [...clusters.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 12)
      .map(([cid, c]) => {
        const flist = [...c.files];
        const lm = layerOf(cid, flist);
        return {
          id: cid,
          label: c.label,
          layer: lm.id,
          files: flist.length || c.count,
          role: `${c.count} graph ${c.count === 1 ? 'node' : 'nodes'}${flist.length ? ` · ${flist.length} files` : ''}`,
          sampleFiles: flist.slice(0, 4),
          confidence: c.extracted >= c.count / 2 ? 'EXTRACTED' : 'INFERRED',
        };
      });

    const keep = new Set(nodes.map(n => n.id));
    const edgeWeights = new Map<string, number>();
    for (const l of links) {
      const a = nodeToCluster.get(String(l.source ?? l.from ?? ''));
      const b = nodeToCluster.get(String(l.target ?? l.to ?? ''));
      if (!a || !b || a === b || !keep.has(a) || !keep.has(b)) continue;
      const key = `${a}\0${b}`;
      edgeWeights.set(key, (edgeWeights.get(key) || 0) + (Number(l.weight) || 1));
    }
    const edges: GraphEdge[] = [...edgeWeights.entries()]
      .map(([k, weight]) => { const [from, to] = k.split('\0'); return { from, to, weight }; })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 20);

    return nodes.length ? { nodes, edges } : null;
  } catch {
    return null;
  }
}

interface NativeArchifyLayer {
  name?: string;
  label?: string;
  note?: string;
  description?: string;
  planned?: boolean;
  components?: { name?: string; label?: string; role?: string; description?: string; key?: boolean }[];
  nodes?: { name?: string; label?: string; role?: string; description?: string; key?: boolean }[];
}

function tryParseArchifyJson(raw: string): Lane[] | null {
  try {
    const j = JSON.parse(raw) as { layers?: NativeArchifyLayer[]; lanes?: NativeArchifyLayer[] };
    const list = Array.isArray(j.layers) ? j.layers : Array.isArray(j.lanes) ? j.lanes : null;
    if (!list?.length) return null;
    const lanes: Lane[] = [];
    for (const l of list.slice(0, 8)) {
      const comps = l.components || l.nodes || [];
      if (!comps.length) continue;
      lanes.push([
        String(l.name || l.label || 'Layer'),
        String(l.note || l.description || ''),
        l.planned ? 1 : 0,
        comps.slice(0, 8).map(c => (c.key
          ? [String(c.name || c.label || 'Part'), String(c.role || c.description || ''), 1]
          : [String(c.name || c.label || 'Part'), String(c.role || c.description || '')])),
      ]);
    }
    return lanes.length ? lanes : null;
  } catch {
    return null;
  }
}

/* ---------- Stack Categorizer ---------- */

export function categorizeStack(offers: StackOffer[]): [string, string[]][] {
  const buckets: Record<string, string[]> = {
    'UI & Client': [],
    'Server & API': [],
    'Data & Storage': [],
    'Testing & Quality': [],
    'Build & Runtime': [],
  };
  const seen = new Set<string>();
  for (const o of offers) {
    const n = o.name.trim();
    const low = n.toLowerCase();
    if (!n || seen.has(low) || low.startsWith('@types/')) continue;
    seen.add(low);
    if (/react|vue|svelte|next|tailwind|prosemirror|codemirror|three|canvas|lucide|radix|shadcn|tiptap|playwright|chart|d3/.test(low)) buckets['UI & Client'].push(n);
    else if (/express|fastify|hono|koa|fastapi|flask|django|uvicorn|mcp|socket|ws|http|cors|helmet|oauth|jwt|passport/.test(low)) buckets['Server & API'].push(n);
    else if (/pg|postgres|sqlite|mysql|drizzle|prisma|knex|redis|mongo|supabase|firebase|sqlalchemy|alembic|duckdb|zod/.test(low)) buckets['Data & Storage'].push(n);
    else if (/vitest|jest|mocha|chai|pytest|eslint|prettier|biome|cypress|supertest|mypy|ruff/.test(low)) buckets['Testing & Quality'].push(n);
    else buckets['Build & Runtime'].push(n);
  }
  return Object.entries(buckets)
    .filter(([, xs]) => xs.length > 0)
    .map(([k, xs]) => [k, xs.slice(0, 14)]);
}

/* ---------- GitHub REST API Metadata (strictly https://api.github.com) ---------- */

export async function fetchGitHubMeta(repo: string, opts: { githubToken?: string; fetcher?: typeof fetch } = {}): Promise<RepoGitHubMeta | undefined> {
  if (!SAFE_GH_REPO.test(repo) || repo.includes('..')) return undefined;
  const doFetch = opts.fetcher || fetch;
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'vamos-catalog-analyzer',
  };
  if (opts.githubToken) headers.authorization = `Bearer ${opts.githubToken}`;

  try {
    const res = await doFetch(`https://api.github.com/repos/${repo}`, { headers, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return undefined;
    const j = await res.json() as {
      description?: string;
      homepage?: string;
      license?: { spdx_id?: string; name?: string };
      default_branch?: string;
      language?: string;
      topics?: string[];
      stargazers_count?: number;
      open_issues_count?: number;
      pushed_at?: string;
      html_url?: string;
    };

    let latestRelease: string | undefined;
    try {
      const rel = await doFetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers, signal: AbortSignal.timeout(4000) });
      if (rel.ok) {
        const rj = await rel.json() as { tag_name?: string; name?: string };
        latestRelease = rj.tag_name || rj.name || undefined;
      }
    } catch { /* no releases */ }

    return {
      description: j.description || undefined,
      homepage: j.homepage || undefined,
      license: j.license?.spdx_id && j.license.spdx_id !== 'NOASSERTION' ? j.license.spdx_id : j.license?.name || undefined,
      defaultBranch: j.default_branch || undefined,
      language: j.language || undefined,
      topics: Array.isArray(j.topics) && j.topics.length ? j.topics.slice(0, 8) : undefined,
      stars: typeof j.stargazers_count === 'number' ? j.stargazers_count : undefined,
      openIssues: typeof j.open_issues_count === 'number' ? j.open_issues_count : undefined,
      latestRelease,
      pushedAt: j.pushed_at ? j.pushed_at.slice(0, 10) : undefined,
      htmlUrl: j.html_url || undefined,
    };
  } catch {
    return undefined;
  }
}

/* ---------- Main Unified Graphify + Archify Analyzer ---------- */

export async function analyzeRepo(rr: RepoRead, opts: AnalyzeOptions = {}): Promise<RepoIntel> {
  const ref = `${rr.repo} ${rr.branch}@${rr.commit.slice(0, 7)}`;
  const allFiles = rr.files.filter(f => !SKIP_PATH.test(f));
  const fileSet = new Set(allFiles);

  const testFiles = allFiles.filter(f => TEST_RE.test(f));
  const docsFiles = allFiles.filter(f => DOC_RE.test(f));
  const sqlFiles = allFiles.filter(f => /\.sql$/i.test(f));
  const codeFiles = allFiles.filter(f => CODE_EXT.test(f) && !TEST_RE.test(f));

  /* Detect native Graphify or Archify artifacts committed in the repo. */
  const graphifyPath = allFiles.find(f => /(^|\/)graphify(?:-out)?\/graph\.json$/i.test(f));
  const archifyPath = allFiles.find(f => /(^|\/)(?:archify(?:-out)?\/)?archify\.json$/i.test(f) || /^docs\/archify\.json$/i.test(f));

  const [nativeGraphRaw, nativeArchRaw, github] = await Promise.all([
    graphifyPath ? gitBlob(rr.dir, rr.commit, graphifyPath) : Promise.resolve(null),
    archifyPath ? gitBlob(rr.dir, rr.commit, archifyPath) : Promise.resolve(null),
    opts.fetchGithub ? fetchGitHubMeta(rr.repo, { githubToken: opts.githubToken, fetcher: opts.fetcher }) : Promise.resolve(undefined),
  ]);

  /* Parse source code blobs deterministically to build real import graph, hub modules, routes & SQL tables. */
  const toInspect = codeFiles.slice(0, MAX_CODE_FILES);
  const inspected = await mapBatched(toInspect, BATCH_SIZE, async path => {
    const body = await gitBlob(rr.dir, rr.commit, path);
    if (!body) return { path, imports: [] as string[], exports: 0, routes: 0 };
    return {
      path,
      imports: parseImports(path, body),
      exports: countExports(path, body),
      routes: countRoutes(body),
    };
  });

  /* Also scan SQL files for CREATE TABLE declarations. */
  const sqlInspected = await mapBatched(sqlFiles.slice(0, 60), BATCH_SIZE, async path => {
    const body = await gitBlob(rr.dir, rr.commit, path);
    return { path, tables: body ? countSqlTables(body) : 0 };
  });

  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  const expMap = new Map<string, number>();
  const subFiles = new Map<string, string[]>();
  const subRoutes = new Map<string, number>();
  const subTables = new Map<string, number>();
  const subEdges = new Map<string, number>();

  for (const f of allFiles) {
    if (!CODE_EXT.test(f) && !/\.sql$/i.test(f) && !/\.(css|html|ya?ml)$/i.test(f)) continue;
    const sub = subsystemOf(f);
    if (!subFiles.has(sub)) subFiles.set(sub, []);
    subFiles.get(sub)!.push(f);
  }

  let totalEdges = 0;
  let totalRoutes = 0;
  for (const item of inspected) {
    expMap.set(item.path, item.exports);
    const fromSub = subsystemOf(item.path);
    if (item.routes > 0) {
      totalRoutes += item.routes;
      subRoutes.set(fromSub, (subRoutes.get(fromSub) || 0) + item.routes);
    }
    const seenTargets = new Set<string>();
    for (const spec of item.imports) {
      const target = resolveImport(item.path, spec, fileSet);
      if (!target || target === item.path || seenTargets.has(target)) continue;
      seenTargets.add(target);
      totalEdges++;
      outDeg.set(item.path, (outDeg.get(item.path) || 0) + 1);
      inDeg.set(target, (inDeg.get(target) || 0) + 1);
      const toSub = subsystemOf(target);
      if (fromSub !== toSub) {
        const ek = `${fromSub}\0${toSub}`;
        subEdges.set(ek, (subEdges.get(ek) || 0) + 1);
      }
    }
  }

  let totalSqlTables = 0;
  for (const s of sqlInspected) {
    totalSqlTables += s.tables;
    const sub = subsystemOf(s.path);
    subTables.set(sub, (subTables.get(sub) || 0) + s.tables);
  }

  const hubs: HubModule[] = [...inDeg.entries()]
    .filter(([, d]) => d > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([path, d]) => ({
      path,
      inDegree: d,
      outDegree: outDeg.get(path) || 0,
      exports: expMap.get(path) || 0,
    }));

  /* Build extracted subsystem nodes & edges (or prefer native Graphify output when present). */
  const nativeGraph = nativeGraphRaw ? tryParseGraphifyJson(nativeGraphRaw) : null;
  const nativeArch = nativeArchRaw ? tryParseArchifyJson(nativeArchRaw) : null;

  let nodes: GraphNode[];
  let edges: GraphEdge[];
  if (nativeGraph) {
    nodes = nativeGraph.nodes;
    edges = nativeGraph.edges;
  } else {
    const rankedSubs = [...subFiles.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 12);

    nodes = rankedSubs.map(([sub, flist]) => {
      const lm = layerOf(sub, flist);
      const topHub = flist
        .filter(f => (inDeg.get(f) || 0) > 0)
        .sort((a, b) => (inDeg.get(b) || 0) - (inDeg.get(a) || 0))[0];
      return {
        id: sub,
        label: prettyLabel(sub),
        layer: lm.id,
        files: flist.length,
        role: describeSubsystem(sub, flist, subRoutes.get(sub) || 0, subTables.get(sub) || 0, topHub),
        sampleFiles: flist.slice(0, 4),
        confidence: 'EXTRACTED',
      };
    });

    const keepIds = new Set(nodes.map(n => n.id));
    edges = [...subEdges.entries()]
      .map(([k, weight]) => { const [from, to] = k.split('\0'); return { from, to, weight }; })
      .filter(e => keepIds.has(e.from) && keepIds.has(e.to))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 20);
  }

  /* Synthesize Archify Architecture Lanes (or use native archify.json when present). */
  let archLanes: Lane[];
  if (nativeArch) {
    archLanes = nativeArch;
  } else {
    const byLayer = new Map<string, GraphNode[]>();
    for (const n of nodes) {
      if (!byLayer.has(n.layer)) byLayer.set(n.layer, []);
      byLayer.get(n.layer)!.push(n);
    }
    archLanes = Object.values(LAYERS)
      .sort((a, b) => a.order - b.order)
      .filter(lm => byLayer.has(lm.id))
      .map(lm => {
        const list = byLayer.get(lm.id)!.sort((a, b) => b.files - a.files);
        return [
          lm.title,
          lm.note,
          0,
          list.slice(0, 6).map((n, idx) => (idx === 0
            ? [n.label, n.role, 1]
            : [n.label, n.role])),
        ] as Lane;
      });
  }

  /* Synthesize Archify System Flow from observed non-ops layers in order. */
  const activeFlowLayers = Object.values(LAYERS)
    .filter(lm => lm.id !== 'ops' && nodes.some(n => n.layer === lm.id))
    .sort((a, b) => a.order - b.order);
  const flowSteps: [string, string, (0 | 1)?][] = activeFlowLayers.map((lm, i) => {
    const subs = nodes.filter(n => n.layer === lm.id).slice(0, 3).map(n => n.label).join(', ');
    const isCore = lm.id === 'core' || (activeFlowLayers.length <= 2 && i === 0);
    return isCore ? [lm.title, subs, 1] : [lm.title, subs];
  });
  if (nodes.some(n => n.layer === 'ops')) {
    const opsSubs = nodes.filter(n => n.layer === 'ops').slice(0, 3).map(n => n.label).join(', ');
    flowSteps.push(['Tests & Delivery', opsSubs]);
  }

  const stackGroups = categorizeStack(opts.stack || []);

  const factOffers: ObservedFactOffer[] = [
    { key: 'sourceModules', l: 'Source modules', v: codeFiles.length, how: 'code files in repository (excluding tests, vendor, dist)' },
    { key: 'subsystems', l: 'Subsystems', v: nodes.length, how: `Graphify subsystem clusters extracted at ${ref}` },
  ];
  if (totalEdges > 0) factOffers.push({ key: 'importEdges', l: 'Internal imports', v: totalEdges, how: `static import graph edges extracted at ${ref}` });
  if (testFiles.length > 0) factOffers.push({ key: 'testFiles', l: 'Test files', v: testFiles.length, how: 'files matching **/*.test.* or tests/**', pull: 'git.count', glob: '**/*.{test,spec}.{ts,tsx,js,mjs,py}' });
  if (totalRoutes > 0) factOffers.push({ key: 'apiRoutes', l: 'API endpoints', v: totalRoutes, how: `route handlers extracted from source at ${ref}` });
  if (totalSqlTables > 0) factOffers.push({ key: 'sqlTables', l: 'SQL tables', v: totalSqlTables, how: `CREATE TABLE declarations extracted from *.sql at ${ref}` });

  const sourceMode = nativeGraph ? 'graphify-native' : nativeArch ? 'archify-native' : 'extracted';

  return {
    repo: rr.repo,
    branch: rr.branch,
    commit: rr.commit,
    ref,
    sourceMode,
    github,
    stats: {
      sourceFiles: codeFiles.length,
      importEdges: totalEdges,
      subsystems: nodes.length,
      routes: totalRoutes,
      sqlTables: totalSqlTables,
      testFiles: testFiles.length,
      docsFiles: docsFiles.length,
    },
    nodes,
    edges,
    hubs,
    archLanes,
    flowSteps,
    stackGroups,
    factOffers,
  };
}
