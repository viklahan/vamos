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
import { fileURLToPath } from 'node:url';
import { load, validate, factKeys } from './content.ts';

const PKG_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
import { check, factIssues, NUM, type Item } from './check.ts';
import { checkPosts } from './claims.ts';
import { Renderer, themeRule } from './render.ts';
import { resume } from './resume.ts';
import { facesIn, selfHost, type Fetcher } from './webfonts.ts';
import { findBrowser, printPdf } from './browser.ts';
import { Refused } from './store.ts';
import { esc, parse, all, hasCls, isEl, type Node } from './html.ts';
import { listBlogPosts, blogPictures, renderBlogIndexPage, renderBlogPostPage } from './blog.ts';
import { getBuildVersion, standaloneLogoSvg } from './brand.ts';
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
  /** Published blog posts included in the build. */
  blogPosts: number;
  /** Draft blog posts kept out of the build. */
  blogDrafts: number;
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
      if (b.t === 'screens') b.items.forEach(s => { if (s.src) out.add(s.src); });
      if ((b.t === 'matrix' || b.t === 'picture') && b.src) out.add(b.src);
    }
  }
  return [...out];
}

/** Where every number shown from a fact should be: the facts grids, charts, file mixes and the landing numbers. */
export function shownFacts(c: Content): string[] {
  const out: string[] = [];
  for (const id of c.site.order) for (const b of c.projects[id].blocks) if (b.t === 'stats' || b.t === 'mix') for (const k of factKeys(b)) out.push(`${id}.${k}`);
  for (const k of [...c.site.about.stats, ...(c.site.about.intro || [])]) if (c.site.about.facts[k]) out.push(`about.${k}`);
  return [...new Set(out)];
}

/** The second pass (6.2): every number the page shows from a fact carries its mark, and every marked fact passes.
 *  The 3D intro's opening line may hold no number of its own: each one there must be a marked fact.
 *  Returns what is wrong, and how many were traced. */
export function trace(html: string, c: Content, date: string): { wrong: string[]; traced: number } {
  const wrong: string[] = [];
  const marked = new Set<string>();
  const about = { facts: c.site.about.facts } as unknown as Project;
  const page = parse(html);
  const unmarked = (n: Node): string => !isEl(n) ? n : 'data-fact' in n.attrs ? ' ' : n.kids.map(unmarked).join('');
  for (const e of all(page, x => hasCls(x, 'swarm-signal-line'))) {
    for (const m of unmarked(e).matchAll(NUM)) wrong.push(`The 3D intro shows "${m[0]}", which is not tied to a fact`);
  }
  for (const e of all(page, x => 'data-fact' in x.attrs)) {
    const ref = e.attrs['data-fact'], i = ref.indexOf('.'), id = ref.slice(0, i), key = ref.slice(i + 1);
    marked.add(ref);
    const p = id === 'about' ? about : c.projects[id], f = p?.facts[key];
    if (!f) { wrong.push(`${ref}: shown, but there is no such fact`); continue; }
    if (id === 'about' && f.src.from?.includes('@order')) { if (f.v !== c.site.order.length) wrong.push(`${f.l}: does not match the contents order`); continue; }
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
  /* Published posts go out with the site, so they are held to the same check as the spreads. */
  const allBlog = listBlogPosts(root);
  const items = [...check(c, o.date), ...checkPosts(allBlog)];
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
  const shared = readFileSync(join(root, 'public', 'catalog.css'), 'utf8') + '\n' + readFileSync(join(root, 'public', 'landing.css'), 'utf8') + (existsSync(join(root, 'public', 'cube.css')) ? '\n' + readFileSync(join(root, 'public', 'cube.css'), 'utf8') : '');
  write('css/site.css', shared);
  const blogCssFile = existsSync(join(root, 'public', 'blog.css')) ? join(root, 'public', 'blog.css') : join(PKG_ROOT, 'public', 'blog.css');
  const blogCssText = existsSync(blogCssFile) ? readFileSync(blogCssFile, 'utf8') : '';
  if (blogCssText) write('css/blog.css', blogCssText);
  for (const id of c.site.order) if (c.themeCss[id]) write(`css/themes/${id}.css`, c.themeCss[id]);
  const used = facesIn([shared, blogCssText, ...Object.values(c.themeCss), ...c.site.order.map(id => themeRule(c.projects[id].theme))].join('\n'));
  const fonts = await selfHost(used, join(root, '.cache', 'fonts'), o.fetcher);
  write('css/fonts.css', fonts.css);
  for (const [name, b] of Object.entries(fonts.files)) write(`fonts/${name}`, b);
  write('fonts/LICENSES.txt', fonts.licences);
  notes.push(...fonts.notes);

  /* Vamos vector logo & favicon for static builds. */
  const logoId = c.site.logo || 'aperture';
  const ver = getBuildVersion(PKG_ROOT).label;
  write('img/vamos-logo.svg', standaloneLogoSvg(logoId));

  /* Pictures: only those the site and published blog posts show, and only from img/. */
  const imgRoot = join(root, 'img');
  const allPics = [...new Set([...pictures(c), ...blogPictures(root, false)])];
  for (const src of allPics) {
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

  /* 3D About Signal Swarm and self-hosted Three.js ES modules (relative paths so dist/ works anywhere). */
  const swarmSrcFile = join(root, 'public', 'about-swarm.js');
  let swarmRel: string | undefined;
  if (existsSync(swarmSrcFile)) {
    const swarmCode = readFileSync(swarmSrcFile, 'utf8').replace(
      "'/vendor/three/three.module.js'",
      "'../vendor/three/three.module.js'",
    );
    write('js/about-swarm.js', swarmCode);
    for (const f of ['three.module.js', 'three.core.js']) {
      const from = join(PKG_ROOT, 'node_modules', 'three', 'build', f);
      if (existsSync(from)) write(`vendor/three/${f}`, readFileSync(from));
    }
    swarmRel = 'js/about-swarm.js';
  }

  /* The project cube on Contents: one small script, no library. Without it the list stands alone. */
  const cubeFile = join(root, 'public', 'cube.js');
  if (existsSync(cubeFile)) write('js/cube.js', readFileSync(cubeFile));

  /* The site, rendered with marks, traced, then stripped of them. */
  const banner = draft ? `Draft build, ${o.date}. ${holds.length} ${holds.length === 1 ? 'thing holds' : 'things hold'} back publish. Not for publishing.` : undefined;
  const marked = new Renderer(c, {
    buildDate: o.date, marks: true, fontsHref: 'css/fonts.css', head: head(c, draft), resume: resumeHref, banner, swarmSrc: swarmRel, cubeSrc: 'js/cube.js', blogHref: 'blog/',
    faviconHref: 'img/vamos-logo.svg', logoId, version: ver,
    css: { shared: '<link rel="stylesheet" href="css/site.css">', themes: Object.fromEntries(c.site.order.map(id => [id, c.themeCss[id] ? `<link rel="stylesheet" href="css/themes/${id}.css">` : ''])) }
  }).page();
  const t = trace(marked, c, o.date);
  if (t.wrong.length && !draft) throw new Refused('The built page shows numbers that do not trace to a passing fact, so nothing was written', t.wrong);
  const html = marked.replace(MARK, '');
  if (/data-(fact|tier|block|ed)=/.test(html)) throw new Refused('The build could not take its marks off the page');
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) throw new Refused('The built page still asks Google Fonts for its faces');
  write('index.html', html);

  /* Static Writing / Blog pages (drafts with "_" prefix are always excluded from static builds). */
  const posts = allBlog.filter(e => !e.draft);
  const blogDrafts = allBlog.length - posts.length;
  write('blog/index.html', renderBlogIndexPage(posts, {
    site: c.site, basePath: '../', fontsHref: '../css/fonts.css', cssHref: '../css/site.css',
    catalogHref: '../index.html#about', blogHref: './', logoId, version: ver,
  }));
  for (const e of posts) {
    write(`blog/${e.post.slug}/index.html`, renderBlogPostPage(e, {
      site: c.site, basePath: '../../', fontsHref: '../../css/fonts.css', cssHref: '../../css/site.css',
      catalogHref: '../../index.html#about', blogHref: '../', logoId, version: ver,
    }));
  }

  /* Production web essentials: robots.txt, sitemap.xml, and RSS 2.0 feed for published blog posts. */
  const envUrl = (process.env.VAMOS_PROD_URL || '').trim();
  const rawBase = (c.site.url && /^https:\/\//.test(c.site.url) ? c.site.url : /^https:\/\//.test(envUrl) ? envUrl : '').replace(/\/+$/, '');
  if (draft) {
    write('robots.txt', 'User-agent: *\nDisallow: /\n');
  } else {
    write('robots.txt', `User-agent: *\nAllow: /\n${rawBase ? `Sitemap: ${rawBase}/sitemap.xml\n` : ''}`);
  }
  const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  if (rawBase && !draft) {
    const urls = [
      `<url><loc>${xmlEsc(rawBase)}/</loc><lastmod>${xmlEsc(o.date)}</lastmod></url>`,
      `<url><loc>${xmlEsc(rawBase)}/blog/</loc><lastmod>${xmlEsc(posts[0]?.post.date || o.date)}</lastmod></url>`,
      ...posts.map(e => `<url><loc>${xmlEsc(`${rawBase}/blog/${e.post.slug}/`)}</loc><lastmod>${xmlEsc(e.post.date)}</lastmod></url>`),
    ];
    write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  }
  const feedBase = rawBase || 'https://example.com';
  const rssItems = posts.map(e => {
    const link = `${feedBase}/blog/${e.post.slug}/`;
    const pubDate = new Date(`${e.post.date}T12:00:00Z`);
    const rfc = Number.isNaN(pubDate.getTime()) ? '' : `<pubDate>${pubDate.toUTCString()}</pubDate>`;
    return `  <item>\n    <title>${xmlEsc(e.post.title)}</title>\n    <link>${xmlEsc(link)}</link>\n    <guid isPermaLink="true">${xmlEsc(link)}</guid>\n    <description>${xmlEsc(e.post.dek || '')}</description>\n    <category>${xmlEsc(e.post.category)}</category>\n    ${rfc}\n  </item>`;
  }).join('\n');
  write('blog/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n<channel>\n  <title>${xmlEsc(`${c.site.owner} — Writing`)}</title>\n  <link>${xmlEsc(`${feedBase}/blog/`)}</link>\n  <description>${xmlEsc(`Essays, thoughts, deep dives, and reviews by ${c.site.owner}.`)}</description>\n  <lastBuildDate>${new Date(`${o.date}T12:00:00Z`).toUTCString()}</lastBuildDate>\n${rssItems}\n</channel>\n</rss>\n`);

  return { out, draft, items, files: files.sort(), resume: resumeHref, traced: t.traced, blogPosts: posts.length, blogDrafts, notes };
  }
}
