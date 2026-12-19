/* npm run publish: build, then open a pull request on the vamos repository with content/, img/ and inbox/.
   npm run publish -- --dry-run: say what it would do, and change nothing in git. */
import { publish } from './publish.ts';
import { today } from './server.ts';
import { Refused } from './store.ts';

const dryRun = process.argv.includes('--dry-run');
try {
  const r = await publish('.', { date: today(), dryRun });
  if (r.dryRun) {
    console.log(`Would commit ${r.changed.length} changed files to a new branch ${r.branch}, push it, and open a pull request into ${r.base}:\n`);
    console.log(r.changed.map(f => `  ${f}`).join('\n'));
    console.log(`\nThe pull request would read:\n\n${r.body}`);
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
