/* npm run publish: build Catalog + Blog, commit content/ (excluding local _draft-*), img/ and inbox/,
   and either open a PR (default) or push directly to main (--direct).
   Supports --dry-run, --direct, and --message "Commit summary". */
import { loadDotEnv } from './deploy.ts';
import { publish } from './publish.ts';
import { today } from './server.ts';
import { Refused } from './store.ts';

loadDotEnv('.');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const direct = args.includes('--direct');
const msgIdx = args.indexOf('--message');
const message = msgIdx >= 0 ? args[msgIdx + 1] : undefined;

try {
  const r = await publish('.', { date: today(), dryRun, mode: direct ? 'direct' : 'pr', message });
  if (r.dryRun) {
    const dest = r.mode === 'direct' ? `directly onto ${r.remote}/${r.base}` : `to a new branch ${r.branch} and open a pull request into ${r.base}`;
    console.log(`Would commit ${r.changed.length} changed files ${dest}:\n`);
    console.log(r.changed.map(f => `  ${f}`).join('\n'));
    console.log(`\nSummary:\n\n${r.body}`);
  } else if (r.mode === 'direct') {
    console.log(`Pushed ${r.changed.length} files to ${r.remote}/${r.branch} (${r.commit}).`);
    console.log(`Built ${r.built.files.length} files (${r.built.blogPosts} published blog posts).`);
  } else {
    console.log(`Pull request opened: ${r.url || '(gh did not print its address)'}`);
    console.log(`You are now on ${r.branch}. Once you merge it: git switch ${r.base} && git pull`);
  }
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  for (const d of e.detail) console.error(`  ${d}`);
  process.exit(1);
}
