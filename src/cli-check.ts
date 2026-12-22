/* npm run check: the covenant check from the command line. Exits 1 while anything holds back publish. */
import { load, validate } from './content.ts';
import { check } from './check.ts';
import { checkPosts } from './claims.ts';
import { listBlogPosts } from './blog.ts';
import { today } from './server.ts';

const c = load();
const problems = validate(c);
if (problems.length) { console.error('content/ has problems:\n' + problems.join('\n')); process.exit(2); }
const items = [...check(c, today()), ...checkPosts(listBlogPosts('.'))];
const name = (id: string) => id === 'about' ? 'About' : id === 'contents' ? 'Contents' : c.projects[id]?.name || id;
for (const [lvl, title] of [['hold', 'Held back'], ['word', 'Rests on your word'], ['look', 'Worth a look']] as const) {
  const xs = items.filter(x => x.lvl === lvl);
  console.log(`\n${title} (${xs.length})`);
  for (const x of xs) console.log(`  ${name(x.page).padEnd(15)} ${x.msg}`);
}
process.exit(items.some(x => x.lvl === 'hold') ? 1 : 0);
