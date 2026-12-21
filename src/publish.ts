/* Publish (vamos.spec.md, 6.3 + unified Catalog & Blog pipeline).
   Builds first (refusing while anything holds back publish), then commits content/ (including published
   content/blog/<date>-<slug>/ posts, always excluding local _draft-* folders), img/, and inbox/.
   Supports two modes:
   - mode: 'pr'     (default) — creates branch site/<date>, pushes, and opens a GitHub pull request via gh.
   - mode: 'direct'           — commits directly on the target branch (default main) and pushes to origin. */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, type BuildOptions, type BuildResult } from './build.ts';
import { Refused } from './store.ts';
import type { Item } from './check.ts';
import type { Content } from './types.ts';
import { load } from './content.ts';

export type PublishMode = 'pr' | 'direct';

export interface PublishOptions extends BuildOptions {
  dryRun?: boolean;
  mode?: PublishMode;
  git?: string;
  gh?: string;
  remote?: string;
  base?: string;
  message?: string;
  /** Reuse a BuildResult already produced by the caller (e.g. ship()). */
  prebuilt?: BuildResult;
  /** When true, return cleanly with pushed: false if no content files changed since HEAD. */
  allowEmpty?: boolean;
}

export interface PublishResult {
  mode: PublishMode;
  branch: string;
  base: string;
  remote: string;
  changed: string[];
  body: string;
  built: BuildResult;
  commit?: string;
  url?: string;
  pushed: boolean;
  dryRun: boolean;
}

/* Stage Catalog + published Blog content, images, and inbox — never unfinished _draft-* blog folders. */
export const PUBLISH_PATHSPECS = [
  'content',
  'img',
  'inbox',
  ':(exclude)content/blog/_draft-*',
  ':(exclude)content/blog/_draft-*/**',
] as const;

const SAFE_REMOTE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const SAFE_BRANCH = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/;

export function assertSafeGitRef(val: string, kind: 'remote' | 'branch'): string {
  const s = val.trim();
  const re = kind === 'remote' ? SAFE_REMOTE : SAFE_BRANCH;
  if (!re.test(s) || s.includes('..') || s.startsWith('-') || s.endsWith('/') || s.endsWith('.lock')) {
    throw new Refused(`Invalid git ${kind} name: "${val}"`);
  }
  return s;
}

export function sh(file: string, args: string[], cwd: string): Promise<string> {
  return new Promise((ok, fail) => execFile(file, args, { cwd, windowsHide: true, maxBuffer: 16 * 1048576 }, (e, out, err) => {
    if (e) fail(new Refused(`${file} ${args.slice(0, 2).join(' ')} failed`, String(err || e.message).trim().split('\n').slice(-12)));
    else ok(String(out));
  }));
}

/** Parse `git status --porcelain` lines safely (preserving leading spaces and unquoting paths). */
export function parsePorcelain(out: string): string[] {
  return out
    .split('\n')
    .filter(l => l.length > 3)
    .map(l => {
      let p = l.slice(3).trim();
      if (p.includes(' -> ')) p = p.split(' -> ').pop()!.trim();
      if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1);
      return p;
    })
    .filter(p => !p.startsWith('content/blog/_draft-'));
}

/** The pull request / commit summary text: what changed across Catalog & Blog, and what the check found. */
export function prBody(date: string, stat: string, r: BuildResult, c: Content): string {
  const name = (id: string) => id === 'about' ? 'About' : id === 'contents' ? 'Contents' : c.projects[id]?.name || id;
  const list = (xs: Item[]) => xs.length ? xs.map(x => `- ${name(x.page)}: ${x.msg}`).join('\n') : '- None.';
  const g = (l: string) => r.items.filter(x => x.lvl === l);
  return `Published from Vamos on ${date}.

## What changed

\`\`\`
${stat.trim() || '(no file changes)'}
\`\`\`

## The covenant check

A claim is either observed, or it isn't made.

- Held back: ${g('hold').length}
- Numbers on the built page traced to a passing fact: ${r.traced}

### Rests on your word (${g('word').length})

${list(g('word'))}

### Worth a look (${g('look').length})

${list(g('look'))}

## The build

- ${r.files.length} files; the site links the résumé as ${r.resume}.
- Blog: ${r.blogPosts} published ${r.blogPosts === 1 ? 'post' : 'posts'} built into \`blog/\`${r.blogDrafts ? ` (${r.blogDrafts} local ${r.blogDrafts === 1 ? 'draft' : 'drafts'} excluded)` : ''}.
${r.notes.map(n => `- ${n}`).join('\n')}

dist/ is not committed. Build it with \`npm run site\` where the site is served, or run \`npm run ship\` to push and deploy directly to production.
`;
}

export async function publish(root: string, o: PublishOptions): Promise<PublishResult> {
  root = resolve(root);
  const git = o.git || 'git';
  const gh = o.gh || 'gh';
  const mode: PublishMode = o.mode || 'pr';
  const remote = assertSafeGitRef(o.remote || process.env.VAMOS_GIT_REMOTE || 'origin', 'remote');
  const base = assertSafeGitRef(o.base || process.env.VAMOS_GIT_BRANCH || 'main', 'branch');

  const built = o.prebuilt ?? await build(root, { ...o, draft: false });
  await sh(git, ['rev-parse', '--is-inside-work-tree'], root);
  await sh(git, ['remote', 'get-url', remote], root);

  const rawStatus = await sh(git, ['status', '--porcelain', '--untracked-files=all', '--', ...PUBLISH_PATHSPECS], root);
  const changed = parsePorcelain(rawStatus);
  const c = load(join(root, 'content'), join(root, 'public'));

  if (!changed.length) {
    if (o.allowEmpty) {
      const head = (await sh(git, ['rev-parse', '--short', 'HEAD'], root)).trim();
      const curBranch = (await sh(git, ['branch', '--show-current'], root)).trim() || base;
      return { mode, branch: curBranch, base, remote, changed: [], body: prBody(o.date, '', built, c), built, commit: head, pushed: false, dryRun: !!o.dryRun };
    }
    throw new Refused('Nothing in content/ (excluding local blog drafts), img/ or inbox/ has changed since the last commit, so there is nothing to publish.');
  }

  const subject = (o.message || '').trim().replace(/[\r\n]+/g, ' ').slice(0, 120) || `Site & blog: ${o.date}`;
  const commitDesc = `Published from Vamos. ${built.items.filter(x => x.lvl === 'word').length} things rest on your word; ${built.blogPosts} published blog ${built.blogPosts === 1 ? 'post' : 'posts'}; nothing is held back.`;

  if (mode === 'direct') {
    const current = (await sh(git, ['branch', '--show-current'], root)).trim();
    if (!current) throw new Refused('Git is in detached HEAD state. Switch to your main branch before pushing directly.');
    const targetBranch = current === base ? base : base;
    if (o.dryRun) {
      const body = prBody(o.date, changed.join('\n'), built, c);
      return { mode, branch: targetBranch, base, remote, changed, body, built, pushed: false, dryRun: true };
    }
    if (current !== base) {
      await sh(git, ['switch', base], root);
    }
    await sh(git, ['add', '-A', '--', ...PUBLISH_PATHSPECS], root);
    const stat = await sh(git, ['diff', '--cached', '--stat'], root);
    const body = prBody(o.date, stat, built, c);
    await sh(git, ['commit', '-m', subject, '-m', commitDesc], root);
    const commit = (await sh(git, ['rev-parse', '--short', 'HEAD'], root)).trim();
    await sh(git, ['push', remote, base], root);
    return { mode, branch: base, base, remote, changed, body, built, commit, pushed: true, dryRun: false };
  }

  /* PR mode (default): create a fresh site/<date> branch, push, and open a PR via gh. */
  let branch = `site/${o.date}`;
  for (let n = 2; ; n++) {
    const local = await sh(git, ['branch', '--list', branch], root);
    const remoteRef = await sh(git, ['ls-remote', '--heads', remote, branch], root);
    if (!local.trim() && !remoteRef.trim()) break;
    branch = `site/${o.date}-${n}`;
  }

  if (o.dryRun) {
    const body = prBody(o.date, changed.join('\n'), built, c);
    return { mode, branch, base, remote, changed, body, built, pushed: false, dryRun: true };
  }
  await sh(git, ['switch', '-c', branch], root);
  await sh(git, ['add', '-A', '--', ...PUBLISH_PATHSPECS], root);
  const stat = await sh(git, ['diff', '--cached', '--stat'], root);
  const body = prBody(o.date, stat, built, c);
  await sh(git, ['commit', '-m', subject, '-m', commitDesc], root);
  const commit = (await sh(git, ['rev-parse', '--short', 'HEAD'], root)).trim();
  await sh(git, ['push', '-u', remote, branch], root);
  const tmp = mkdtempSync(join(tmpdir(), 'vamos-pr-'));
  try {
    writeFileSync(join(tmp, 'body.md'), body);
    const out = await sh(gh, ['pr', 'create', '--base', base, '--head', branch, '--title', subject, '--body-file', join(tmp, 'body.md')], root);
    const url = out.trim().split('\n').reverse().find(l => /^https:\/\//.test(l.trim()))?.trim();
    return { mode, branch, base, remote, changed, body, built, commit, url, pushed: true, dryRun: false };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
