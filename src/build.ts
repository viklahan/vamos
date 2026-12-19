/* Build (vamos.spec.md, 6.1 and 6.2). The covenant check runs first and a build refuses while anything holds
   back publish. A draft build (--draft) goes to drafts/site/ instead, carries a banner on every page and asks
   search engines to keep out: it is for you to look at, never to publish.

   dist/
     index.html        About first, then Contents and every spread, as the desk shows them
     css/              the shared sheet, one sheet per theme, and the faces' own sheet
     fonts/            the faces, self-hosted, with their licences
     img/              the pictures the site shows, nothing else
     resume.html       the résumé, from the same facts
     resume.pdf        printed by Edge or Chrome on this machine (browser.ts), when one is found */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { load, validate, factKeys } from './content.ts';
import { check, factIssues, type Item } from './check.ts';
import { Renderer, themeRule } from './render.ts';
import { resume } from './resume.ts';
import { facesIn, selfHost, type Fetcher } from './webfonts.ts';
import { findBrowser, printPdf } from './browser.ts';
import { Refused } from './store.ts';
import { esc, parse, all } from './html.ts';
import type { Content, Project } from './types.ts';

export interface BuildOptions {
  date: string;
  draft?: boolean;
  /** The browser that prints the résumé. Left out, one is looked for; null skips the PDF. */
  browser?: string | null;
  fetcher?: Fetcher;
}

export interface BuildResult {
  out: string;
  draft: boolean;
  items: Item[];
  /** Files written, relative to out. */
  files: string[];
  /** The résumé the site links: resume.pdf, or resume.html when no PDF could be printed. */
  resume: string;
  /** How many numbers on the built page were traced to a fact. */
  traced: number;
  notes: string[];
}

const MARK = / data-(fact|tier|block)="[^"]*"/g;

/** Every picture the site shows, as stored paths. */
export function pictures(c: Content): string[] {
  const out = new Set<string>();
  for (const id of c.site.order) {
    const p = c.projects[id];
    if (p.logo) out.add(p.logo);
    for (const b of p.blocks) {
      if (b.t === 'gallery') b.items.forEach(g => out.add(g.src));
      if ((b.t === 'matrix' || b.t === 'picture') && b.src) out.add(b.src);
    }
  }
  return [...out];
}

/** Where every number shown from a fact should be: the facts grids, charts, file mixes and the landing numbers. */
export function shownFacts(c: Content): string[] {
  const out: string[] = [];
  for (const id of c.site.order) for (const b of c.projects[id].blocks) if (b.t === 'stats' || b.t === 'mix') for (const k of factKeys(b)) out.push(`${id}.${k}`);
  for (const k of c.site.about.stats) if (c.site.about.facts[k]) out.push(`about.${k}`);
  return [...new Set(out)];
}

/** The second pass (6.2): every number the page shows from a fact carries its mark, and every marked fact passes.
 *  Returns what is wrong, and how many were traced. */
export function trace(html: string, c: Content, date: string): { wrong: string[]; traced: number } {
  const wrong: string[] = [];
  const marked = new Set<string>();
  const about = { facts: c.site.about.facts } as unknown as Project;
  for (const e of all(parse(html), x => 'data-fact' in x.attrs)) {
    const ref = e.attrs['data-fact'], i = ref.indexOf('.'), page = ref.slice(0, i), key = ref.slice(i + 1);
    marked.add(ref);
    const p = page === 'about' ? about : c.projects[page], f = p?.facts[key];
    if (!f) { wrong.push(`${ref}: shown, but there is no such fact`); continue; }
    if (page === 'about' && f.src.from?.includes('@order')) { if (f.v !== c.site.order.length) wrong.push(`${f.l}: does not match the contents order`); continue; }
    if (f.tier !== 'OBSERVED' && f.tier !== 'DERIVED') wrong.push(`${f.l} (${ref}): shown, but it is ${f.tier}`);
    for (const [lvl, msg] of factIssues(p, key, f, date)) if (lvl === 'hold') wrong.push(msg);
  }
  for (const ref of shownFacts(c)) if (!marked.has(ref)) wrong.push(`${ref}: shown with no mark, so it cannot be traced`);
  return { wrong, traced: marked.size };
}

function head(c: Content, draft: boolean): string {
  const s = c.site, a = s.about;
  const desc = `${s.owner}: ${a.role}, ${a.employer}. ${a.h2}`;
  const url = s.url && /^https:\/\//.test(s.url) ? s.url : '';
  const same = a.elsewhere.map(r => r[1]).filter(x => /^https:\/\//.test(x));
  const person = { '@context': 'https://schema.org', '@type': 'Person', name: s.owner, jobTitle: a.role, worksFor: { '@type': 'Organization', name: a.employer }, homeLocation: { '@type': 'Place', name: a.location }, description: a.lede, ...(url ? { url } : {}), ...(same.length ? { sameAs: same } : {}) };
  return [
    `<meta name="description" content="${esc(desc)}">`,
    draft ? '<meta name="robots" content="noindex, nofollow">' : '',
    url ? `<link rel="canonical" href="${esc(url)}">` : '',
    '<meta property="og:type" content="profile">',
    `<meta property="og:title" content="${esc(`${s.owner} · ${a.role}`)}">`,
    `<meta property="og:description" content="${esc(a.h2 + ' ' + a.lede)}">`,
    url ? `<meta property="og:url" content="${esc(url)}">` : '',
    '<meta name="twitter:card" content="summary">',
    `<script type="application/ld+json">${JSON.stringify(person).replace(/</g, '\\u003c')}</script>`
  ].filter(Boolean).join('\n') + '\n';
}

export async function build(root: string, o: BuildOptions): Promise<BuildResult> {
  root = resolve(root);
  const draft = !!o.draft;
  const c = load(join(root, 'content'), join(root, 'public'));
  const problems = validate(c);
  if (problems.length) throw new Refused('content/ has problems, so nothing was built', problems);
  const items = check(c, o.date);
  const holds = items.filter(x => x.lvl === 'hold');
  if (holds.length && !draft) throw new Refused(`${holds.length} ${holds.length === 1 ? 'thing holds' : 'things hold'} back publish, so nothing was built. A draft build (npm run site:draft) shows the site as it stands.`, holds.map(h => `${h.page}: ${h.msg}`));
  const notes: string[] = [];

  /* Everything is written to a staging folder first, and takes the place of dist/ only once the build is whole. */
  const out = join(root, draft ? join('drafts', 'site') : 'dist');
  const stage = join(root, '.cache', `stage-${process.pid}-${Date.now()}`);
  try {
    const r = await into(stage);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(dirname(out), { recursive: true });
    renameSync(stage, out);
    return { ...r, out };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }

  async function into(out: string): Promise<BuildResult> {
  const files: string[] = [];
  const write = (rel: string, data: string | Buffer) => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); files.push(rel.split(sep).join('/')); };

  /* Stylesheets and faces. */
  const shared = readFileSync(join(root, 'public', 'catalog.css'), 'utf8') + '\n' + readFileSync(join(root, 'public', 'landing.css'), 'utf8');
  write('css/site.css', shared);
  for (const id of c.site.order) if (c.themeCss[id]) write(`css/themes/${id}.css`, c.themeCss[id]);
  const used = facesIn([shared, ...Object.values(c.themeCss), ...c.site.order.map(id => themeRule(c.projects[id].theme))].join('\n'));
  const fonts = await selfHost(used, join(root, '.cache', 'fonts'), o.fetcher);
  write('css/fonts.css', fonts.css);
  for (const [name, b] of Object.entries(fonts.files)) write(`fonts/${name}`, b);
  write('fonts/LICENSES.txt', fonts.licences);
  notes.push(...fonts.notes);

  /* Pictures: only those the site shows, and only from img/. */
  const imgRoot = join(root, 'img');
  for (const src of pictures(c)) {
    const rel = src.replace(/^\//, ''), from = resolve(root, rel);
    if (!rel.startsWith('img/') || !from.startsWith(imgRoot + sep)) { if (draft) { notes.push(`${src} is not in img/, so it was left out`); continue; } throw new Refused(`The picture ${src} is not in img/, so nothing was built`); }
    if (!existsSync(from)) { if (draft) { notes.push(`${src} is missing`); continue; } throw new Refused(`The picture ${src} is missing, so nothing was built`); }
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    copyFileSync(from, join(out, rel));
    files.push(rel);
  }

  /* The résumé first, so the site knows whether it links a PDF. */
  const about = { facts: c.site.about.facts } as unknown as Project;
  const held = (p: Project, k: string) => factIssues(p, k, p.facts[k], o.date).some(x => x[0] === 'hold');
  write('resume.html', resume(c, { buildDate: o.date, fontsHref: 'css/fonts.css', site: c.site.url, held, aboutHeld: k => !!c.site.about.facts[k] && !c.site.about.facts[k].src.from?.includes('@order') && held(about, k) }));
  let resumeHref = 'resume.html';
  const browser = o.browser === undefined ? findBrowser() : o.browser;
  if (!browser) notes.push('No Edge or Chrome was found on this machine, so resume.pdf was not made and the site links resume.html. Set VAMOS_BROWSER to a browser to print it.');
  else {
    try { await printPdf(browser, join(out, 'resume.html'), join(out, 'resume.pdf')); files.push('resume.pdf'); resumeHref = 'resume.pdf'; }
    catch (e) { notes.push(`The browser could not print resume.pdf, so the site links resume.html: ${(e as Error).message}`); }
  }

  /* The site, rendered with marks, traced, then stripped of them. */
  const banner = draft ? `Draft build, ${o.date}. ${holds.length} ${holds.length === 1 ? 'thing holds' : 'things hold'} back publish. Not for publishing.` : undefined;
  const marked = new Renderer(c, {
    buildDate: o.date, marks: true, fontsHref: 'css/fonts.css', head: head(c, draft), resume: resumeHref, banner,
    css: { shared: '<link rel="stylesheet" href="css/site.css">', themes: Object.fromEntries(c.site.order.map(id => [id, c.themeCss[id] ? `<link rel="stylesheet" href="css/themes/${id}.css">` : ''])) }
  }).page();
  const t = trace(marked, c, o.date);
  if (t.wrong.length && !draft) throw new Refused('The built page shows numbers that do not trace to a passing fact, so nothing was written', t.wrong);
  const html = marked.replace(MARK, '');
  if (/data-(fact|tier|block)=/.test(html)) throw new Refused('The build could not take its marks off the page');
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) throw new Refused('The built page still asks Google Fonts for its faces');
  write('index.html', html);
  return { out, draft, items, files: files.sort(), resume: resumeHref, traced: t.traced, notes };
  }
}
