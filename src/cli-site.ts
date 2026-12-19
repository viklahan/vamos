/* npm run site: build the public site and résumé into dist/. It refuses while anything holds back publish.
   npm run site:draft: the same, into drafts/site/, with a banner, whatever holds back. For you to look at. */
import { build } from './build.ts';
import { today } from './server.ts';
import { Refused } from './store.ts';

const draft = process.argv.includes('--draft');
try {
  const r = await build('.', { date: today(), draft });
  const n = (l: string) => r.items.filter(x => x.lvl === l).length;
  console.log(`${draft ? 'Draft built' : 'Built'} in ${r.out}: ${r.files.length} files, résumé ${r.resume}, ${r.traced} numbers traced to their facts.`);
  if (draft) console.log(`${n('hold')} things hold back publish (npm run check lists them). This draft is not for publishing.`);
  console.log(`Rests on your word: ${n('word')}. Worth a look: ${n('look')}.`);
  for (const x of r.notes) console.log(`Note: ${x}`);
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  for (const d of e.detail) console.error(`  ${d}`);
  process.exit(1);
}
