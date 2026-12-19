/* Publish (vamos.spec.md, 6.3). It builds first, and the build refuses while anything holds back publish. Then,
   with your own git and gh: a new branch site/<date>, a commit of content/, img/ and inbox/ (never drafts/ or
   dist/), a push, and a pull request on the vamos repository that lists what changed and the check's result.
   It ends there. Merging and deploying are yours. */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, type BuildOptions, type BuildResult } from './build.ts';
import { Refused } from './store.ts';
import type { Item } from './check.ts';
import type { Content } from './types.ts';
import { load } from './content.ts';

export interface PublishOptions extends BuildOptions {
  dryRun?: boolean;
  git?: string;
  gh?: string;
  base?: string;
}

export interface PublishResult { branch: string; base: string; changed: string[]; body: string; built: BuildResult; url?: string; dryRun: boolean }

const PATHS = ['content', 'img', 'inbox'];

function sh(file: string, args: string[], cwd: string): Promise<string> {
  return new Promise((ok, fail) => execFile(file, args, { cwd, windowsHide: true, maxBuffer: 16 * 1048576 }, (e, out, err) => {
    if (e) fail(new Refused(`${file} ${args.slice(0, 2).join(' ')} failed`, String(err || e.message).trim().split('\n').slice(-12)));
    else ok(String(out));
  }));
}

/** The pull request's text: what changed, and what the check found. */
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
${r.notes.map(n => `- ${n}`).join('\n')}

dist/ is not committed. Build it with \`npm run site\` where the site is served. Merging and deploying are yours.
`;
}

export async function publish(root: string, o: PublishOptions): Promise<PublishResult> {
  root = resolve(root);
  const git = o.git || 'git', gh = o.gh || 'gh', base = o.base || 'main';
  const built = await build(root, { ...o, draft: false });
  await sh(git, ['rev-parse', '--is-inside-work-tree'], root);
  await sh(git, ['remote', 'get-url', 'origin'], root);
  const status = (await sh(git, ['status', '--porcelain', '--untracked-files=all', '--', ...PATHS], root)).split('\n').filter(Boolean);
  if (!status.length) throw new Refused('Nothing in content/, img/ or inbox/ has changed since the last commit, so there is nothing to publish.');
  const changed = status.map(l => l.slice(3));

  let branch = `site/${o.date}`;
  for (let n = 2; ; n++) {
    const local = await sh(git, ['branch', '--list', branch], root);
    const remote = await sh(git, ['ls-remote', '--heads', 'origin', branch], root);
    if (!local.trim() && !remote.trim()) break;
    branch = `site/${o.date}-${n}`;
  }

  const c = load(join(root, 'content'), join(root, 'public'));
  if (o.dryRun) {
    const body = prBody(o.date, status.join('\n'), built, c);
    return { branch, base, changed, body, built, dryRun: true };
  }
  await sh(git, ['switch', '-c', branch], root);
  await sh(git, ['add', '-A', '--', ...PATHS], root);
  const stat = await sh(git, ['diff', '--cached', '--stat'], root);
  const body = prBody(o.date, stat, built, c);
  await sh(git, ['commit', '-m', `Site: ${o.date}`, '-m', `Published from Vamos. ${built.items.filter(x => x.lvl === 'word').length} things rest on your word; nothing is held back.`], root);
  await sh(git, ['push', '-u', 'origin', branch], root);
  const tmp = mkdtempSync(join(tmpdir(), 'vamos-pr-'));
  try {
    writeFileSync(join(tmp, 'body.md'), body);
    const out = await sh(gh, ['pr', 'create', '--base', base, '--head', branch, '--title', `Site: ${o.date}`, '--body-file', join(tmp, 'body.md')], root);
    const url = out.trim().split('\n').reverse().find(l => /^https:\/\//.test(l.trim()))?.trim();
    return { branch, base, changed, body, built, url, dryRun: false };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
