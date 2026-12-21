/* Production deployment & unified ship pipeline for Vamos (Catalog + Blog -> Git Repo -> Hetzner Prod).
   All server credentials stay strictly in environment variables (or local .env, never committed).
   All external commands run via execFile with explicit argument arrays and strict target validation. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build, type BuildOptions, type BuildResult } from './build.ts';
import { listBlogPosts } from './blog.ts';
import { publish, sh, assertSafeGitRef, parsePorcelain, PUBLISH_PATHSPECS, type PublishMode, type PublishResult } from './publish.ts';
import { Refused } from './store.ts';

export interface DeployConfig {
  host: string;
  port: number;
  remotePath: string;
  prodUrl?: string;
  sshKey?: string;
  gitRemote: string;
  gitBranch: string;
}

export interface PipelineStatus {
  gitReady: boolean;
  gitRemote: string;
  gitBranch: string;
  gitCurrentBranch: string;
  gitError?: string;
  pendingFiles: string[];
  catalogPending: number;
  blogPending: number;
  publishedPosts: number;
  draftPosts: number;
  prodConfigured: boolean;
  prodDisplay?: string;
  prodUrl?: string;
  prodIssues: string[];
}

export interface DeployOptions extends BuildOptions {
  dryRun?: boolean;
  skipBuild?: boolean;
  prebuilt?: BuildResult;
  env?: NodeJS.ProcessEnv;
  rsync?: string;
  ssh?: string;
}

export interface DeployResult {
  host: string;
  port: number;
  remotePath: string;
  prodUrl?: string;
  dryRun: boolean;
  built?: BuildResult;
  filesSynced: number;
  summary: string;
}

export interface ShipOptions extends BuildOptions {
  dryRun?: boolean;
  mode?: PublishMode;
  message?: string;
  remote?: string;
  base?: string;
  env?: NodeJS.ProcessEnv;
  git?: string;
  gh?: string;
  rsync?: string;
  ssh?: string;
}

export interface ShipResult {
  built: BuildResult;
  published: PublishResult;
  deployed: DeployResult;
  dryRun: boolean;
}

/* Strict allowlists for SSH / rsync / git targets — prevents option injection and unsafe remote paths. */
const SAFE_HOST = /^(?:[a-zA-Z0-9._-]+@)?[a-zA-Z0-9](?:[a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const SAFE_REMOTE_PATH = /^\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)+$/;
const SAFE_URL = /^https:\/\/[^\s/]+(?::\d+)?(?:\/\S*)?$/;

/** Load local .env into process.env (without overwriting already-set env vars). */
export function loadDotEnv(root: string, target: NodeJS.ProcessEnv = process.env): void {
  const file = join(resolve(root), '.env');
  if (!existsSync(file)) return;
  try {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (!/^[A-Z][A-Z0-9_]*$/.test(key) || target[key]) continue;
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      target[key] = val;
    }
  } catch { /* ignore unreadable .env */ }
}

/** Validate and parse deployment environment variables. Throws Refused if incomplete or unsafe. */
export function readDeployConfig(env: NodeJS.ProcessEnv = process.env): DeployConfig {
  const host = (env.VAMOS_PROD_HOST || '').trim();
  const remotePath = (env.VAMOS_PROD_PATH || '').trim().replace(/\/+$/, '');
  const rawPort = (env.VAMOS_PROD_PORT || '22').trim();
  const prodUrl = (env.VAMOS_PROD_URL || '').trim();
  const sshKey = (env.VAMOS_SSH_KEY || '').trim();
  const gitRemote = assertSafeGitRef(env.VAMOS_GIT_REMOTE || 'origin', 'remote');
  const gitBranch = assertSafeGitRef(env.VAMOS_GIT_BRANCH || 'main', 'branch');

  const problems: string[] = [];
  if (!host) problems.push('VAMOS_PROD_HOST is not set (e.g. deploy@your-hetzner-ip)');
  else if (!SAFE_HOST.test(host) || host.startsWith('-')) problems.push('VAMOS_PROD_HOST must be a valid host or user@host');

  if (!remotePath) problems.push('VAMOS_PROD_PATH is not set (e.g. /var/www/vamos)');
  else if (!SAFE_REMOTE_PATH.test(remotePath) || remotePath.includes('..')) {
    problems.push('VAMOS_PROD_PATH must be an absolute path at least two levels deep (e.g. /var/www/vamos)');
  }

  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('VAMOS_PROD_PORT must be an integer between 1 and 65535');
  }

  if (prodUrl && !SAFE_URL.test(prodUrl)) {
    problems.push('VAMOS_PROD_URL must be a valid https:// address');
  }

  if (sshKey) {
    if (sshKey.startsWith('-') || !/^[a-zA-Z0-9._/:~\\-]+$/.test(sshKey)) problems.push('VAMOS_SSH_KEY path contains unsupported characters');
    else if (!existsSync(sshKey)) problems.push('VAMOS_SSH_KEY file was not found on this machine');
  }

  if (problems.length) {
    throw new Refused('Production deployment is not configured yet. Set VAMOS_PROD_HOST and VAMOS_PROD_PATH in .env (see .env.example).', problems);
  }

  return {
    host,
    port,
    remotePath,
    prodUrl: prodUrl || undefined,
    sshKey: sshKey || undefined,
    gitRemote,
    gitBranch,
  };
}

/** Non-secret pipeline readiness readout for the Vamos Desk UI and CLI. */
export function pipelineStatus(root: string, env: NodeJS.ProcessEnv = process.env): PipelineStatus {
  root = resolve(root);
  const allBlog = listBlogPosts(root);
  const publishedPosts = allBlog.filter(e => !e.draft).length;
  const draftPosts = allBlog.length - publishedPosts;

  let gitRemote = 'origin';
  let gitBranch = 'main';
  try { gitRemote = assertSafeGitRef(env.VAMOS_GIT_REMOTE || 'origin', 'remote'); } catch { /* fallback */ }
  try { gitBranch = assertSafeGitRef(env.VAMOS_GIT_BRANCH || 'main', 'branch'); } catch { /* fallback */ }

  let gitReady = false;
  let gitCurrentBranch = '';
  let gitError: string | undefined;
  let pendingFiles: string[] = [];

  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'pipe', windowsHide: true });
    execFileSync('git', ['remote', 'get-url', gitRemote], { cwd: root, stdio: 'pipe', windowsHide: true });
    gitCurrentBranch = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
    const raw = execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', ...PUBLISH_PATHSPECS], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    pendingFiles = parsePorcelain(raw);
    gitReady = true;
  } catch (e) {
    gitError = `Git repository or remote "${gitRemote}" is not ready on this machine`;
    if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') gitError = 'git is not installed on this machine';
  }

  const blogPending = pendingFiles.filter(f => f.startsWith('content/blog/') || f.startsWith('img/blog/')).length;
  const catalogPending = pendingFiles.length - blogPending;

  let prodConfigured = false;
  let prodDisplay: string | undefined;
  let prodUrl: string | undefined;
  let prodIssues: string[] = [];

  try {
    const cfg = readDeployConfig(env);
    prodConfigured = true;
    prodDisplay = `${cfg.host}:${cfg.remotePath}${cfg.port !== 22 ? ` (port ${cfg.port})` : ''}`;
    prodUrl = cfg.prodUrl;
  } catch (e) {
    prodIssues = e instanceof Refused ? e.detail : [String((e as Error).message)];
  }

  return {
    gitReady,
    gitRemote,
    gitBranch,
    gitCurrentBranch,
    gitError,
    pendingFiles,
    catalogPending,
    blogPending,
    publishedPosts,
    draftPosts,
    prodConfigured,
    prodDisplay,
    prodUrl,
    prodIssues,
  };
}

/** Build dist/ (unless prebuilt/skipBuild) and atomically sync it to the Hetzner production server via rsync over SSH. */
export async function deploy(root: string, o: DeployOptions): Promise<DeployResult> {
  root = resolve(root);
  const env = o.env || process.env;
  const cfg = readDeployConfig(env);
  const rsync = o.rsync || 'rsync';
  const ssh = o.ssh || 'ssh';

  const built = o.prebuilt ?? (o.skipBuild ? undefined : await build(root, { ...o, draft: false }));
  const distDir = join(root, 'dist');
  if (!existsSync(join(distDir, 'index.html'))) {
    throw new Refused('dist/index.html does not exist yet. Run a production build first.');
  }

  const sshArgs = ['-p', String(cfg.port), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new'];
  if (cfg.sshKey) sshArgs.push('-i', cfg.sshKey);

  if (!o.dryRun) {
    /* Ensure the validated remote web root exists before rsyncing. */
    await sh(ssh, [...sshArgs, cfg.host, 'mkdir', '-p', '--', cfg.remotePath], root);
  }

  /* Build rsync -e command string safely from validated tokens (no shell metacharacters possible). */
  const sshTransport = [ssh, ...sshArgs].join(' ');
  const rsyncArgs = ['-az', '--delete', '--delay-updates', '--itemize-changes'];
  if (o.dryRun) rsyncArgs.push('--dry-run');
  rsyncArgs.push('-e', sshTransport, `${distDir}/`, `${cfg.host}:${cfg.remotePath}/`);

  const out = await sh(rsync, rsyncArgs, root);
  const changedLines = out.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('sending ') && !l.startsWith('sent ') && !l.startsWith('total '));
  const filesSynced = changedLines.length;
  const summary = o.dryRun
    ? `Dry run: would sync dist/ (${filesSynced} changes) to ${cfg.host}:${cfg.remotePath}`
    : `Deployed dist/ (${built ? `${built.files.length} built files, ` : ''}${filesSynced} synced) to ${cfg.host}:${cfg.remotePath}`;

  return {
    host: cfg.host,
    port: cfg.port,
    remotePath: cfg.remotePath,
    prodUrl: cfg.prodUrl,
    dryRun: !!o.dryRun,
    built,
    filesSynced,
    summary,
  };
}

/** One-shot unified pipeline: Build Catalog + Blog -> Push to Git Repo -> Deploy dist/ to Production. */
export async function ship(root: string, o: ShipOptions): Promise<ShipResult> {
  root = resolve(root);
  const env = o.env || process.env;
  /* Validate prod config up front so we don't push to git and then fail on missing deploy config. */
  const cfg = readDeployConfig(env);
  const built = await build(root, { ...o, draft: false });
  const published = await publish(root, {
    ...o,
    mode: o.mode || 'direct',
    remote: o.remote || cfg.gitRemote,
    base: o.base || cfg.gitBranch,
    prebuilt: built,
    allowEmpty: true,
  });
  const deployed = await deploy(root, {
    ...o,
    env,
    prebuilt: built,
    skipBuild: true,
  });
  return { built, published, deployed, dryRun: !!o.dryRun };
}
