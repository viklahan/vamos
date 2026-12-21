/* npm run deploy: build dist/ (Catalog + published Blog) and sync to Hetzner prod via SSH/rsync.
   npm run ship:   build -> push Catalog & Blog to Git repo -> deploy dist/ to Hetzner prod.
   Flags: --ship, --pr (use PR instead of direct push to main), --dry-run, --message "..." */
import { deploy, loadDotEnv, ship } from './deploy.ts';
import { today } from './server.ts';
import { Refused } from './store.ts';

loadDotEnv('.');

const args = process.argv.slice(2);
const doShip = args.includes('--ship');
const dryRun = args.includes('--dry-run');
const prMode = args.includes('--pr');
const msgIdx = args.indexOf('--message');
const message = msgIdx >= 0 ? args[msgIdx + 1] : undefined;

try {
  if (doShip) {
    const r = await ship('.', { date: today(), dryRun, mode: prMode ? 'pr' : 'direct', message });
    if (r.dryRun) {
      console.log(`Dry run complete:`);
      console.log(`  Build:  ${r.built.files.length} files (${r.built.blogPosts} published blog posts, ${r.built.blogDrafts} drafts excluded)`);
      console.log(`  Repo:   ${r.published.changed.length} changed files -> ${r.published.mode === 'direct' ? `${r.published.remote}/${r.published.base}` : r.published.branch}`);
      console.log(`  Prod:   ${r.deployed.summary}`);
    } else {
      console.log(`Shipped Catalog + Blog (${r.built.files.length} files, ${r.built.blogPosts} blog posts):`);
      if (r.published.pushed) {
        console.log(`  Repo:   pushed ${r.published.changed.length} files (${r.published.commit}) to ${r.published.remote}/${r.published.branch}${r.published.url ? ` — ${r.published.url}` : ''}`);
      } else {
        console.log(`  Repo:   no new content changes to commit (HEAD ${r.published.commit})`);
      }
      console.log(`  Prod:   ${r.deployed.summary}${r.deployed.prodUrl ? ` — ${r.deployed.prodUrl}` : ''}`);
    }
  } else {
    const r = await deploy('.', { date: today(), dryRun });
    console.log(r.summary);
    if (r.prodUrl && !r.dryRun) console.log(`Live at: ${r.prodUrl}`);
  }
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  for (const d of e.detail) console.error(`  ${d}`);
  process.exit(1);
}
