/* Blog posts & general writing for Vamos / The Catalog.
   Adapts Beuk's structured editorial block engine into a general-purpose publication studio with
   4 post formats (Thought, Essay, Deep Dive, Review), adaptive editorial rules, 21 structured block
   types (including gallery, reflection note, bookmark card, timeline beats, and review verdict card),
   5 font pairings, and 5 quote styles in Vamos's Warm Archival Paper + Cobalt Ink aesthetic. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { extname, join } from 'node:path';
import { esc } from './html.ts';
import { FONTS_LINK, dLabel } from './render.ts';
import { typoStyle } from './fonts.ts';
import { Refused, MAX_UPLOAD } from './store.ts';
import { renderVamosLogoSvg, type VamosLogoId } from './brand.ts';
import { claimsIn, covenantRule, postHolds, type Claim } from './claims.ts';
import type { CardTypo, Site } from './types.ts';

export type BlogPostFormat = 'thought' | 'essay' | 'deep-dive' | 'review';

export const BLOG_FORMATS: readonly {
  id: BlogPostFormat;
  name: string;
  plural: string;
  desc: string;
  defaultCategory: string;
  ruleSummary: string;
}[] = [
  {
    id: 'thought',
    name: 'Thought',
    plural: 'Thoughts',
    desc: 'Short reflection, observation, or quick dispatch — lightweight rules.',
    defaultCategory: 'Life & Reflections',
    ruleSummary: 'Front matter + valid citations only',
  },
  {
    id: 'essay',
    name: 'Essay',
    plural: 'Essays',
    desc: 'Personal story, travel piece, or cultural argument — balanced editorial pacing.',
    defaultCategory: 'Ideas & Craft',
    ruleSummary: 'Front matter, citations, clean closing + advisory pull quote',
  },
  {
    id: 'deep-dive',
    name: 'Deep Dive',
    plural: 'Deep Dives',
    desc: 'Long-form research investigation with full Beuk editorial discipline.',
    defaultCategory: 'Systems & Tech',
    ruleSummary: 'Strict Beuk rules: 1 pull quote, 10+ sources, closing list',
  },
  {
    id: 'review',
    name: 'Review',
    plural: 'Reviews',
    desc: 'Books, films, places, albums, or gear — anchored by a Verdict & Spec card.',
    defaultCategory: 'Reviews',
    ruleSummary: 'Front matter, Verdict card, citations, clean closing',
  },
] as const;

export const BLOG_CATEGORIES: readonly string[] = [
  'Life & Reflections',
  'Books & Culture',
  'Ideas & Craft',
  'Travel & Places',
  'Reviews',
  'Systems & Tech',
  'Journal',
] as const;

export const BLOG_NOTE_KICKERS: readonly string[] = [
  'Reflection',
  'Takeaway',
  'Field Note',
  'Open Question',
  'Sidebar',
] as const;

export type BlogBlockType =
  | 'p' | 'lede' | 'h2' | 'h3' | 'label'
  | 'pull' | 'quote' | 'excerpt'
  | 'ul' | 'ol' | 'ul-check' | 'ol-check'
  | 'example' | 'table'
  | 'pic' | 'gallery' | 'hr'
  | 'note' | 'bookmark' | 'timeline' | 'verdict';

export const BLOG_BLOCK_TYPES: readonly BlogBlockType[] = [
  'p', 'lede', 'h2', 'h3', 'label',
  'pull', 'quote', 'excerpt',
  'ul', 'ol', 'ul-check', 'ol-check',
  'example', 'table',
  'pic', 'gallery', 'hr',
  'note', 'bookmark', 'timeline', 'verdict',
] as const;

export interface BlogTableRow {
  /** Group header row (renders as <tr class="grp">). */
  group?: boolean;
  cells: string[];
}

export interface BlogGalleryImage {
  src: string;
  alt: string;
  decorative?: boolean;
  caption?: string;
}

export interface BlogTimelineEntry {
  label: string;
  heading: string;
  text?: string;
}

export interface BlogSpecRow {
  key: string;
  value: string;
}

export type BlogFontPreset = 'editorial' | 'book' | 'technical' | 'literary' | 'swiss';
export type BlogQuoteStyle = 'cobalt' | 'editorial' | 'card' | 'mono' | 'centered';

export const BLOG_FONT_PRESETS: readonly { id: BlogFontPreset; name: string; desc: string }[] = [
  { id: 'editorial', name: 'Editorial Archival', desc: 'Literata + Karla + IBM Plex Mono' },
  { id: 'book', name: 'Classic Book Serif', desc: 'Cormorant Garamond + Literata + IBM Plex Mono' },
  { id: 'technical', name: 'Modern Technical', desc: 'Bricolage Grotesque + Inter + JetBrains Mono' },
  { id: 'literary', name: 'Literary Slab', desc: 'Cormorant Garamond + Bitter + IBM Plex Mono' },
  { id: 'swiss', name: 'Swiss Studio', desc: 'Archivo + Karla + JetBrains Mono' },
] as const;

export const BLOG_QUOTE_STYLES: readonly { id: BlogQuoteStyle; name: string; desc: string }[] = [
  { id: 'cobalt', name: 'Cobalt Rule', desc: 'Classic cobalt hairline framing' },
  { id: 'editorial', name: 'Editorial Drop-Mark', desc: 'Oversized serif quotation glyph & generous margins' },
  { id: 'card', name: 'Archival Card', desc: 'Crisp framed archival card with mono attribution' },
  { id: 'mono', name: 'Field Log Mono', desc: 'Typewriter transcript aesthetic for logs & notes' },
  { id: 'centered', name: 'Centered Epigraph', desc: 'Classical book centerpiece with em-dash credit' },
] as const;

export interface BlogBlock {
  id: string;
  t: BlogBlockType;
  /** Primary text (p, lede, h2, h3, label, pull, quote, excerpt, note, bookmark, verdict). */
  text?: string;
  /** Attribution line (pull, quote, excerpt). */
  cite?: string;
  /** Optional visual quote styling variant for pull, quote, and excerpt blocks. */
  quoteStyle?: BlogQuoteStyle;
  /** List items (ul, ol, ul-check, ol-check) or paragraphs in an example box. */
  items?: string[];
  /** Optional starting number for ordered lists. */
  start?: number;
  /** Optional heading / label (example, note, bookmark, timeline). */
  title?: string;
  /** Table caption, column headers, and rows. */
  caption?: string;
  headers?: string[];
  rows?: BlogTableRow[];
  /** Picture fields. */
  src?: string;
  alt?: string;
  decorative?: boolean;
  captionText?: string;
  position?: 'wide' | 'inline' | 'full';
  /** Photo pair & inline gallery fields. */
  layout?: 'pair' | 'strip';
  images?: BlogGalleryImage[];
  /** Reflection / takeaway note box kicker label. */
  kicker?: string;
  /** Bookmark link card fields. */
  url?: string;
  meta?: string;
  thumb?: string;
  /** Timeline / chapter beats entries. */
  entries?: BlogTimelineEntry[];
  /** Review Verdict & Spec rating card fields. */
  subject?: string;
  subtitle?: string;
  score?: string;
  specs?: BlogSpecRow[];
  /** Optional per-block and per-sub-card typography overrides. */
  typo?: CardTypo;
  itemTypos?: Record<string, CardTypo>;
}

export interface BlogSource {
  id: string;
  title: string;
  url?: string;
  pub?: string;
  note?: string;
  typo?: CardTypo;
}

export interface BlogPost {
  vamos: 1;
  slug: string;
  title: string;
  /** Post format controlling adaptive editorial rules and reader cadence (defaults to 'deep-dive' when omitted). */
  format?: BlogPostFormat;
  category: string;
  date: string;
  dek: string;
  /** Optional typography pairing preset for this article. */
  fontPreset?: BlogFontPreset;
  /** Optional typography override for the article header card. */
  headTypo?: CardTypo;
  leadPic?: { src: string; alt: string; decorative?: boolean; caption?: string };
  blocks: BlogBlock[];
  sources: BlogSource[];
  /** Claims V marked as his word: block id (or "head" for the title and summary), then the number, or "quote". */
  ties?: Record<string, Record<string, 'v'>>;
}

export interface BlogPostEntry {
  /** Folder name under content/blog/: "_draft-<slug>" or "<YYYY-MM-DD>-<slug>". */
  dir: string;
  draft: boolean;
  post: BlogPost;
  words: number;
  readMinutes: number;
  rules: BlogRuleResult[];
  /** Every number and quotation in the post, and how each is backed (claims.ts). */
  claims: Claim[];
}

export interface BlogRuleResult {
  id: string;
  ok: boolean;
  severity: 'required' | 'advisory';
  label: string;
  detail: string;
}

export interface BlogRenderOptions {
  site: Site;
  basePath?: string;
  fontsHref?: string;
  cssHref?: string;
  catalogHref?: string;
  blogHref?: string;
  draftBanner?: boolean;
  marks?: boolean;
  /** Optional Vamos build version label & logo mark id for colophon & favicon. */
  version?: string;
  logoId?: VamosLogoId;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PICTURE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);
const FORMAT_IDS = new Set<string>(BLOG_FORMATS.map(f => f.id));

/** Resolve a post's format, defaulting legacy posts without `format` to 'deep-dive' for backward compatibility. */
export function resolveFormat(p: Pick<BlogPost, 'format'>): BlogPostFormat {
  return p.format && FORMAT_IDS.has(p.format) ? p.format : 'deep-dive';
}

export function formatLabel(f: BlogPostFormat): string {
  return BLOG_FORMATS.find(x => x.id === f)?.name || 'Essay';
}

export function slugify(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'untitled-post';
}

function safeUrl(raw?: string): string {
  const s = String(raw || '').trim();
  if (/^(https?:\/\/|mailto:)/i.test(s)) return s;
  return '';
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Collect all prose strings from a block (for word count and citation validation). */
function blockStrings(b: BlogBlock): string[] {
  const out: string[] = [];
  if (b.text) out.push(b.text);
  if (b.cite) out.push(b.cite);
  if (b.title) out.push(b.title);
  if (b.kicker) out.push(b.kicker);
  if (b.meta) out.push(b.meta);
  if (b.subject) out.push(b.subject);
  if (b.subtitle) out.push(b.subtitle);
  if (b.score) out.push(b.score);
  if (b.items) out.push(...b.items);
  if (b.caption) out.push(b.caption);
  if (b.captionText) out.push(b.captionText);
  if (b.headers) out.push(...b.headers);
  if (b.rows) for (const r of b.rows) out.push(...r.cells);
  if (b.images) for (const img of b.images) if (img.caption) out.push(img.caption);
  if (b.entries) for (const e of b.entries) out.push(e.label || '', e.heading || '', e.text || '');
  if (b.specs) for (const s of b.specs) out.push(s.key || '', s.value || '');
  return out;
}

/** Count readable words across title, dek, and all text-bearing blocks. */
export function countWords(p: BlogPost): number {
  const parts: string[] = [p.title, p.dek];
  for (const b of p.blocks) parts.push(...blockStrings(b));
  const clean = parts.join(' ').replace(/<[^>]+>/g, ' ').replace(/\[\^\d+\]/g, ' ').trim();
  return clean ? clean.split(/\s+/).length : 0;
}

export function readMinutes(words: number): number {
  return Math.max(1, Math.round(words / 220));
}

/** Safe inline markup renderer supporting Beuk's whitelist: strong/b, em/i, a, code, small, sup, sub, br,
 *  plus markdown-style shorthand (**bold**, *italic*, `code`, [label](https://...), [^1] source notes). */
export function renderInline(raw: string, sourceCount = 0): string {
  let s = String(raw ?? '');
  const tokens: string[] = [];
  const hold = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000T${idx}\u0000`;
  };

  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|#[a-z0-9_-]+)\)/gi, (_, label, href) =>
    hold(`<a href="${esc(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}</a>`),
  );

  s = s.replace(/\[\^(\d+)\]/g, (_, n) => {
    const num = Number(n);
    const missing = sourceCount > 0 ? (num < 1 || num > sourceCount) : true;
    return hold(`<sup class="fn${missing ? ' fn-missing' : ''}"><a href="#s${num}" aria-label="Source ${num}">${num}</a></sup>`);
  });

  s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${esc(code)}</code>`));

  s = esc(s);

  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\{\{([^}]+)\}\}/g, '<small>$1</small>');
  s = s.replace(/\^([^^\s]+)\^/g, '<sup>$1</sup>');
  s = s.replace(/~([^~\s]+)~/g, '<sub>$1</sub>');
  s = s.replace(/\n/g, '<br>');

  return s.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
}

/** Split blocks into sections by h2 so the renderer can wrap the final h2 section in the closing card
 *  and the checker can inspect the last section's blocks. */
export function splitSections(blocks: BlogBlock[]): { heading: BlogBlock | null; blocks: BlogBlock[] }[] {
  const sections: { heading: BlogBlock | null; blocks: BlogBlock[] }[] = [];
  let cur: { heading: BlogBlock | null; blocks: BlogBlock[] } = { heading: null, blocks: [] };
  for (const b of blocks) {
    if (b.t === 'h2') {
      if (cur.heading || cur.blocks.length) sections.push(cur);
      cur = { heading: b, blocks: [] };
    } else {
      cur.blocks.push(b);
    }
  }
  if (cur.heading || cur.blocks.length) sections.push(cur);
  return sections;
}

/** Adaptive Beuk editorial rules scoped per post format (strict on Deep Dives, balanced on Essays/Reviews, light on Thoughts). */
export function checkBlogPost(p: BlogPost): BlogRuleResult[] {
  const format = resolveFormat(p);
  const rules: BlogRuleResult[] = [];

  // 1. Front matter (required on every format)
  const missingMeta: string[] = [];
  if (!p.title?.trim()) missingMeta.push('title');
  if (!p.category?.trim()) missingMeta.push('category');
  if (!DATE_RE.test(p.date || '')) missingMeta.push('date');
  if (!p.dek?.trim()) missingMeta.push('summary');
  rules.push({
    id: 'front-matter',
    ok: missingMeta.length === 0,
    severity: 'required',
    label: 'Front matter complete',
    detail: missingMeta.length === 0 ? `${formatLabel(format)} · ${p.category} · ${p.date}` : `Missing: ${missingMeta.join(', ')}`,
  });

  // Citation check shared across all formats
  const srcCount = (p.sources || []).length;
  const allText = p.blocks.flatMap(blockStrings).join(' ');
  const cited = [...allText.matchAll(/\[\^(\d+)\]/g)].map(m => Number(m[1]));
  const brokenCites = [...new Set(cited.filter(n => n < 1 || n > srcCount))];

  const h2Sections = splitSections(p.blocks).filter(s => s.heading !== null);
  const last = h2Sections.at(-1);
  const lastHasList = !!last && last.blocks.some(b => b.t === 'ul' || b.t === 'ol' || b.t === 'ul-check' || b.t === 'ol-check');
  const lastHasPic = !!last && last.blocks.some(b => b.t === 'pic' || b.t === 'gallery');

  if (format === 'thought') {
    rules.push({
      id: 'citations',
      ok: brokenCites.length === 0,
      severity: 'required',
      label: 'Footnote references valid',
      detail: brokenCites.length
        ? `Missing source for: ${brokenCites.map(n => `[^${n}]`).join(', ')}`
        : cited.length
          ? `${cited.length} citation${cited.length === 1 ? '' : 's'} linked`
          : 'No broken footnotes (sources optional on Thoughts)',
    });
    return rules;
  }

  if (format === 'essay') {
    const pulls = p.blocks.filter(b => b.t === 'pull').length;
    rules.push({
      id: 'pull-quote',
      ok: pulls === 1,
      severity: 'advisory',
      label: 'Pull quote for pacing (advisory)',
      detail: pulls === 1
        ? '1 pull quote placed'
        : pulls === 0
          ? 'Optional: add 1 pull quote to break up long prose'
          : `Found ${pulls} pull quotes; 1 is usually cleanest`,
    });
    rules.push({
      id: 'citations',
      ok: brokenCites.length === 0,
      severity: 'required',
      label: 'Footnote references valid',
      detail: brokenCites.length
        ? `Missing source for: ${brokenCites.map(n => `[^${n}]`).join(', ')}`
        : srcCount
          ? `${srcCount} source${srcCount === 1 ? '' : 's'} listed`
          : 'No broken footnotes (sources optional on Essays)',
    });
    rules.push({
      id: 'closing-no-pic',
      ok: !lastHasPic,
      severity: 'required',
      label: 'No picture in closing section',
      detail: !lastHasPic ? 'Closing section is clear of pictures' : 'Move pictures out of the final section',
    });
    return rules;
  }

  if (format === 'review') {
    const verdicts = p.blocks.filter(b => b.t === 'verdict');
    const validVerdict = verdicts.some(v => (v.subject || '').trim().length > 0 && (v.score || '').trim().length > 0);
    rules.push({
      id: 'verdict-card',
      ok: validVerdict,
      severity: 'required',
      label: 'Verdict & Spec card included',
      detail: validVerdict
        ? `${verdicts[0].subject} · ${verdicts[0].score}`
        : verdicts.length
          ? 'Fill in the subject and rating/verdict stamp on your Verdict card'
          : 'Add a Verdict & Spec card block to anchor this review',
    });
    rules.push({
      id: 'citations',
      ok: brokenCites.length === 0,
      severity: 'required',
      label: 'Footnote references valid',
      detail: brokenCites.length
        ? `Missing source for: ${brokenCites.map(n => `[^${n}]`).join(', ')}`
        : srcCount
          ? `${srcCount} reference${srcCount === 1 ? '' : 's'} listed`
          : 'No broken footnotes',
    });
    rules.push({
      id: 'closing-no-pic',
      ok: !lastHasPic,
      severity: 'required',
      label: 'No picture in closing section',
      detail: !lastHasPic ? 'Closing section is clear of pictures' : 'Move pictures out of the final section',
    });
    return rules;
  }

  // Deep Dive — full Beuk editorial rigor
  const pulls = p.blocks.filter(b => b.t === 'pull').length;
  rules.push({
    id: 'pull-quote',
    ok: pulls === 1,
    severity: 'required',
    label: 'Exactly one pull quote',
    detail: pulls === 1 ? '1 pull quote placed' : pulls === 0 ? 'Add 1 pull quote (aside.pull)' : `Found ${pulls} pull quotes; keep only 1`,
  });

  rules.push({
    id: 'sources',
    ok: srcCount >= 10 && brokenCites.length === 0,
    severity: 'required',
    label: 'Sources (10+ target)',
    detail: brokenCites.length
      ? `Broken note citations: ${brokenCites.map(n => `[^${n}]`).join(', ')} (only ${srcCount} sources listed)`
      : srcCount >= 10
        ? `${srcCount} sources listed`
        : `${srcCount} of 10 sources listed`,
  });

  rules.push({
    id: 'closing-list',
    ok: lastHasList,
    severity: 'required',
    label: 'Closing section holds a list',
    detail: !last
      ? 'Add at least one Heading (h2) section'
      : lastHasList
        ? `Closing section "${last.heading!.text || 'Untitled'}" includes a list`
        : `Add a bullet, numbered, or check list to "${last.heading!.text || 'last section'}"`,
  });

  rules.push({
    id: 'closing-no-pic',
    ok: !lastHasPic,
    severity: 'required',
    label: 'No picture in closing section',
    detail: !lastHasPic ? 'Closing section is clear of pictures' : 'Move the picture out of the final section',
  });

  return rules;
}

/** Validate structural integrity before saving to content/blog/. */
export function validateBlogPost(p: BlogPost): string[] {
  const out: string[] = [];
  if (p.vamos !== 1) out.push('Post must have vamos: 1');
  if (p.format && !FORMAT_IDS.has(p.format)) out.push(`Unknown post format "${p.format}"`);
  if (!SLUG_RE.test(p.slug || '')) out.push(`Slug must be lower-case words with hyphens, not "${p.slug}"`);
  if (!DATE_RE.test(p.date || '')) out.push(`Date must be YYYY-MM-DD, not "${p.date}"`);
  if (!Array.isArray(p.blocks)) out.push('blocks must be an array');
  else {
    const ids = new Set<string>();
    for (const b of p.blocks) {
      if (!BLOG_BLOCK_TYPES.includes(b.t)) out.push(`Unknown block type "${b.t}"`);
      if (!b.id || ids.has(b.id)) out.push(`Duplicate or missing block id "${b.id}"`);
      ids.add(b.id);
    }
  }
  if (!Array.isArray(p.sources)) out.push('sources must be an array');
  return out;
}

function imgHref(src: string, basePath: string): string {
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) return src;
  const clean = src.replace(/^\/+/, '');
  return basePath ? `${basePath}${clean}` : `/${clean}`;
}

/** Render one structured editorial block to semantic HTML. */
function renderBlock(b: BlogBlock, sourceCount: number, basePath: string, marks: boolean): string {
  const ap = (marks ? ` data-bblock="${esc(b.id)}"` : '') + typoStyle(b.typo);
  const subAttr = (k: string) => (marks ? ` data-bsub="${esc(k)}"` : '') + typoStyle(b.itemTypos?.[k]);
  const inl = (s?: string) => renderInline(s || '', sourceCount);
  /* In the desk only: where the words live, so V can type on the page (public/desk-inplace.js). Every field here
     takes inline marks; split: Enter starts a new paragraph block; list: Enter starts the next item. */
  const ed = (path: (string | number)[], o: { split?: boolean; list?: boolean; plain?: boolean } = {}) => marks
    ? ` data-ed="${esc(JSON.stringify(['b', b.id, ...path]))}"${o.plain ? '' : ' data-ed-rich=""'}${o.split ? ' data-ed-split=""' : ''}${o.list ? ' data-ed-list=""' : ''}`
    : '';
  const items = (x: string, i: number) => `<li${ed(['items', i], { list: true })}>${inl(x)}</li>`;
  const cite = (c?: string) => c ? `\n<cite${ed(['cite'])}>${inl(c)}</cite>` : '';
  switch (b.t) {
    case 'p':
      return `<p${ap}${ed(['text'], { split: true })}>${inl(b.text)}</p>`;
    case 'lede':
      return `<p class="lede"${ap}${ed(['text'], { split: true })}>${inl(b.text)}</p>`;
    case 'h2':
      return `<h2${ap}${ed(['text'])}>${inl(b.text)}</h2>`;
    case 'h3':
      return `<h3${ap}${ed(['text'])}>${inl(b.text)}</h3>`;
    case 'label':
      return `<p class="label"${ap}${ed(['text'])}>${inl(b.text)}</p>`;
    case 'pull': {
      const qCls = b.quoteStyle && b.quoteStyle !== 'cobalt' ? ` q-${esc(b.quoteStyle)}` : '';
      return `<aside class="pull${qCls}"${ap}>\n<p${ed(['text'])}>${inl(b.text)}</p>${cite(b.cite)}\n</aside>`;
    }
    case 'quote': {
      const qCls = b.quoteStyle && b.quoteStyle !== 'cobalt' ? ` class="q-${esc(b.quoteStyle)}"` : '';
      return `<blockquote${qCls}${ap}>\n<p${ed(['text'])}>${inl(b.text)}</p>${cite(b.cite)}\n</blockquote>`;
    }
    case 'excerpt': {
      const qCls = b.quoteStyle && b.quoteStyle !== 'cobalt' ? ` q-${esc(b.quoteStyle)}` : '';
      return `<blockquote class="excerpt${qCls}"${ap}>\n<p${ed(['text'])}>${inl(b.text)}</p>${cite(b.cite)}\n</blockquote>`;
    }
    case 'ul':
      return `<ul${ap}>\n${(b.items || []).map(items).join('\n')}\n</ul>`;
    case 'ol':
      return `<ol${b.start && b.start !== 1 ? ` start="${Math.max(1, Math.floor(b.start))}"` : ''}${ap}>\n${(b.items || []).map(items).join('\n')}\n</ol>`;
    case 'ul-check':
      return `<ul class="check"${ap}>\n${(b.items || []).map(items).join('\n')}\n</ul>`;
    case 'ol-check':
      return `<ol class="check"${b.start && b.start !== 1 ? ` start="${Math.max(1, Math.floor(b.start))}"` : ''}${ap}>\n${(b.items || []).map(items).join('\n')}\n</ol>`;
    case 'example': {
      const paras = (b.items && b.items.length ? b.items : (b.text ? b.text.split(/\n\s*\n/).filter(Boolean) : []));
      const exEd = (i: number) => b.items && b.items.length ? ed(['items', i], { list: true }) : '';
      return `<div class="example"${ap}>${b.title ? `\n<p class="label"${ed(['title'])}>${inl(b.title)}</p>` : ''}\n${paras.map((x, i) => `<p${exEd(i)}>${inl(x)}</p>`).join('\n')}\n</div>`;
    }
    case 'table': {
      const headers = b.headers || [];
      const rows = b.rows || [];
      const cols = Math.max(headers.length, ...rows.map(r => r.cells.length), 1);
      const thead = headers.length
        ? `\n<thead>\n<tr>${headers.map(h => `<th scope="col">${inl(h)}</th>`).join('')}</tr>\n</thead>`
        : '';
      const tbody = rows.length
        ? `\n<tbody>\n${rows.map(r => r.group
          ? `<tr class="grp"><th scope="colgroup" colspan="${cols}">${inl(r.cells[0] || '')}</th></tr>`
          : `<tr>${r.cells.map((c, idx) => idx === 0 ? `<th scope="row">${inl(c)}</th>` : `<td>${inl(c)}</td>`).join('')}</tr>`,
        ).join('\n')}\n</tbody>`
        : '';
      return `<div class="tablewrap"${ap}>\n<table>${b.caption ? `\n<caption>${inl(b.caption)}</caption>` : ''}${thead}${tbody}\n</table>\n</div>`;
    }
    case 'pic': {
      const alt = b.decorative ? '' : (b.alt || '');
      const posCls = b.position === 'wide' ? ' pic-wide' : b.position === 'full' ? ' pic-full' : '';
      return `<figure class="pic${posCls}"${ap}>${b.src ? `\n<img src="${esc(imgHref(b.src, basePath))}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">` : '\n<div class="pic-empty">Drop or upload a picture in the inspector</div>'}${b.captionText ? `\n<figcaption${ed(['captionText'])}>${inl(b.captionText)}</figcaption>` : ''}\n</figure>`;
    }
    case 'gallery': {
      const layout = b.layout === 'strip' ? 'strip' : 'pair';
      const imgs = b.images && b.images.length ? b.images : [];
      const itemsHtml = imgs.length
        ? imgs.map((img, i) => {
          const alt = img.decorative ? '' : (img.alt || '');
          const media = img.src
            ? `<img src="${esc(imgHref(img.src, basePath))}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">`
            : `<div class="gallery-empty">Photo ${i + 1} · upload in inspector</div>`;
          return `<figure class="gallery-item"${subAttr(`gal:${i}`)}>${media}${img.caption ? `<figcaption${ed(['images', i, 'caption'])}>${inl(img.caption)}</figcaption>` : ''}</figure>`;
        }).join('\n')
        : `<div class="gallery-empty">Add two or more photos in the inspector</div>`;
      return `<figure class="gallery gallery-${layout}"${ap}>\n<div class="gallery-grid">\n${itemsHtml}\n</div>${b.captionText ? `\n<figcaption class="gallery-cap"${ed(['captionText'])}>${inl(b.captionText)}</figcaption>` : ''}\n</figure>`;
    }
    case 'note': {
      const kicker = (b.kicker || 'Reflection').trim();
      const paras = (b.text || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
      return `<aside class="note"${ap}>\n<p class="note-kicker">${esc(kicker)}</p>${b.title ? `\n<p class="note-title"${ed(['title'])}>${inl(b.title)}</p>` : ''}${paras.length ? '\n' + paras.map(x => `<p>${inl(x)}</p>`).join('\n') : '\n<p></p>'}\n</aside>`;
    }
    case 'bookmark': {
      const href = safeUrl(b.url);
      const dom = href ? domainOf(href) : '';
      const metaText = (b.meta || '').trim() || dom;
      const titleText = (b.title || '').trim() || dom || 'Add bookmark title & link';
      const monoLetter = titleText.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || '↗';
      const thumbHtml = b.thumb
        ? `<div class="bookmark-thumb"><img src="${esc(imgHref(b.thumb, basePath))}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`
        : `<div class="bookmark-monogram" aria-hidden="true">${esc(monoLetter)}</div>`;
      const headingHtml = href
        ? `<a class="bookmark-title" href="${esc(href)}" target="_blank" rel="noopener">${esc(titleText)}<span class="bookmark-arrow" aria-hidden="true">↗</span></a>`
        : `<span class="bookmark-title">${esc(titleText)}</span>`;
      return `<aside class="bookmark"${ap}>\n${thumbHtml}\n<div class="bookmark-body">${metaText ? `\n<p class="bookmark-meta">${esc(metaText)}</p>` : ''}\n${headingHtml}${b.text ? `\n<p class="bookmark-note"${ed(['text'])}>${inl(b.text)}</p>` : ''}\n</div>\n</aside>`;
    }
    case 'timeline': {
      const entries = b.entries || [];
      const rowsHtml = entries.map((e, i) =>
        `<li${subAttr(`tl:${i}`)}><span class="tl-label"${ed(['entries', i, 'label'], { plain: true })}>${esc(e.label || '')}</span><div class="tl-body"><strong class="tl-head"${ed(['entries', i, 'heading'])}>${inl(e.heading || '')}</strong>${e.text ? `<p${ed(['entries', i, 'text'])}>${inl(e.text)}</p>` : ''}</div></li>`
      ).join('\n');
      return `<section class="timeline"${ap}>${b.title ? `\n<p class="label"${ed(['title'])}>${inl(b.title)}</p>` : ''}\n<ol class="timeline-list">\n${rowsHtml}\n</ol>\n</section>`;
    }
    case 'verdict': {
      const specs = (b.specs || []).filter(s => s.key || s.value);
      const specsHtml = specs.length
        ? `\n<dl class="verdict-specs">\n${specs.map((s, i) => `<div${subAttr(`vsp:${i}`)}><dt>${esc(s.key)}</dt><dd${(b.specs || []).indexOf(s) === i ? ed(['specs', i, 'value']) : ''}>${inl(s.value)}</dd></div>`).join('\n')}\n</dl>`
        : '';
      return `<section class="verdict"${ap}>\n<div class="verdict-head"><div><p class="verdict-kicker">Verdict &amp; Details</p><h3 class="verdict-subject">${esc(b.subject || 'Subject title')}</h3>${b.subtitle ? `<p class="verdict-sub">${esc(b.subtitle)}</p>` : ''}</div>${b.score ? `<div class="verdict-score">${esc(b.score)}</div>` : ''}</div>${specsHtml}${b.text ? `\n<p class="verdict-summary"${ed(['text'])}>${inl(b.text)}</p>` : ''}\n</section>`;
    }
    case 'hr':
      return `<hr${ap} />`;
  }
}

/** Render the semantic article body HTML (stored beside post.json as post.html too). */
export function renderBlogBody(p: BlogPost, basePath = '', marks = false): string {
  const sections = splitSections(p.blocks);
  const h2Count = sections.filter(s => s.heading !== null).length;
  let seenH2 = 0;
  const srcCount = (p.sources || []).length;
  const out: string[] = [];

  for (const sec of sections) {
    if (sec.heading) {
      seenH2++;
      const isClosing = h2Count >= 1 && seenH2 === h2Count;
      const inner = [
        renderBlock(sec.heading, srcCount, basePath, marks),
        ...sec.blocks.map(b => renderBlock(b, srcCount, basePath, marks)),
      ].join('\n');
      out.push(isClosing ? `<section class="closing">\n${inner}\n</section>` : inner);
    } else {
      out.push(sec.blocks.map(b => renderBlock(b, srcCount, basePath, marks)).join('\n'));
    }
  }

  if (srcCount > 0) {
    const items = p.sources.map((s, idx) => {
      const n = idx + 1;
      const title = s.url
        ? `<a class="src-title" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`
        : `<span class="src-title">${esc(s.title)}</span>`;
      const pub = s.pub ? ` <span class="src-pub">${esc(s.pub)}</span>` : '';
      const note = s.note ? `<span class="src-note">${renderInline(s.note, srcCount)}</span>` : '';
      return `<li id="s${n}"${marks ? ` data-bsrc="${idx}"` : ''}${typoStyle(s.typo)}><span class="src-no">${n}.</span><div>${title}${pub}${note}</div></li>`;
    }).join('\n');
    out.push(`<section class="sources" id="sources">\n<details open>\n<summary>Sources (${srcCount})</summary>\n<ol>\n${items}\n</ol>\n</details>\n</section>`);
  }

  return out.filter(Boolean).join('\n') + '\n';
}

function topBar(site: Site, catalogHref: string, blogHref: string, posLabel: string, logoId: VamosLogoId = 'aperture'): string {
  return `<header class="bar">
<div class="wrap">
<a class="home" href="${esc(catalogHref)}">${renderVamosLogoSvg(logoId, 20, 'vamos-mark')}<span>${esc(site.title)} · ${esc(site.owner)}</span></a>
<nav aria-label="Pages">
<a href="${esc(catalogHref)}">About</a>
<a href="${esc(catalogHref.includes('#') ? catalogHref.replace(/#.*$/, '#contents') : `${catalogHref}#contents`)}">Work</a>
<a href="${esc(blogHref)}" aria-current="page">Writing</a>
<span class="pos">${esc(posLabel)}</span>
</nav>
</div>
</header>`;
}

/** Render a single blog article page in the Vamos Warm Archival Paper + Cobalt Ink theme. */
export function renderBlogPostPage(entry: BlogPostEntry, o: BlogRenderOptions): string {
  const { post } = entry;
  const format = resolveFormat(post);
  const basePath = o.basePath ?? '';
  const fontsHref = o.fontsHref || FONTS_LINK;
  const catalogCss = o.cssHref || '/public/catalog.css';
  const blogCss = basePath ? `${basePath}css/blog.css` : '/public/blog.css';
  const catalogHref = o.catalogHref || '/site#about';
  const blogHref = o.blogHref || '/blog';
  const faviconHref = basePath ? `${basePath}img/vamos-logo.svg` : '/public/vamos-logo.svg';
  const logoId: VamosLogoId = o.logoId || 'aperture';
  const fontCls = post.fontPreset && post.fontPreset !== 'editorial' ? ` font-${esc(post.fontPreset)}` : '';

  const leadHtml = post.leadPic?.src
    ? `<figure class="pic pic-lead"${o.marks ? ' data-bhead="lead"' : ''}><img src="${esc(imgHref(post.leadPic.src, basePath))}" alt="${esc(post.leadPic.decorative ? '' : (post.leadPic.alt || ''))}" referrerpolicy="no-referrer">${post.leadPic.caption ? `<figcaption>${renderInline(post.leadPic.caption, post.sources.length)}</figcaption>` : ''}</figure>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(post.title)} · ${esc(o.site.owner)}</title>
<meta name="description" content="${esc(post.dek || post.title)}">
<link rel="icon" type="image/svg+xml" href="${esc(faviconHref)}">
${entry.draft ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="stylesheet" href="${esc(fontsHref)}">
<link rel="stylesheet" href="${esc(catalogCss)}">
<link rel="stylesheet" href="${esc(blogCss)}">
</head>
<body class="t-about blog-page fmt-${esc(format)}${fontCls}">
${o.draftBanner && entry.draft ? '<div class="draftbar">Draft — not published yet (' + esc(formatLabel(format)) + '). Saved in content/blog/' + esc(entry.dir) + '/</div>' : ''}
${topBar(o.site, catalogHref, blogHref, 'Writing', logoId)}
<main class="blog-wrap">
<article class="blog-article">
<header class="blog-head"${o.marks ? ' data-bhead="article"' : ''}${typoStyle(post.headTypo)}>
<p class="blog-meta"><span class="blog-fmt-label">${esc(formatLabel(format))}</span><span aria-hidden="true">·</span><span>${esc(post.category || 'Journal')}</span><span aria-hidden="true">·</span><time datetime="${esc(post.date)}">${esc(dLabel(post.date))}</time><span aria-hidden="true">·</span><span>${entry.readMinutes} min read</span></p>
<h1${o.marks ? ` data-ed='["post","title"]'` : ''}>${esc(post.title)}</h1>
${post.dek ? `<p class="blog-dek"${o.marks ? ` data-ed='["post","dek"]'` : ''}>${esc(post.dek)}</p>` : ''}
</header>
${leadHtml}
<div class="blog-body">
${renderBlogBody(post, basePath, !!o.marks)}
</div>
<footer class="blog-foot">
<div class="blog-foot-links">
<a href="${esc(blogHref)}">← All writing</a>
<a href="${esc(catalogHref)}">Back to ${esc(o.site.title)}</a>
</div>
${o.version ? `<p class="blog-colophon">${renderVamosLogoSvg(logoId, 16, 'vamos-mark')}<span>Set with Vamos ${esc(o.version)}</span></p>` : ''}
</footer>
</article>
</main>
</body>
</html>
`;
}

/** Render the public Writing / Blog index page with format & topic filtering in Warm Archival Paper. */
export function renderBlogIndexPage(entries: BlogPostEntry[], o: BlogRenderOptions): string {
  const basePath = o.basePath ?? '';
  const fontsHref = o.fontsHref || FONTS_LINK;
  const catalogCss = o.cssHref || '/public/catalog.css';
  const blogCss = basePath ? `${basePath}css/blog.css` : '/public/blog.css';
  const catalogHref = o.catalogHref || '/site#about';
  const blogHref = o.blogHref || '/blog';
  const faviconHref = basePath ? `${basePath}img/vamos-logo.svg` : '/public/vamos-logo.svg';
  const logoId: VamosLogoId = o.logoId || 'aperture';

  const pub = entries.filter(e => !e.draft);
  const categories = [...new Set(pub.map(e => e.post.category).filter(Boolean))];
  const presentFormats = BLOG_FORMATS.filter(f => pub.some(e => resolveFormat(e.post) === f.id));
  const postHref = (slug: string) => basePath ? `${slug}/` : `/blog/${encodeURIComponent(slug)}`;

  const listHtml = pub.length
    ? `<ol class="blog-list">${pub.map(e => {
      const fmt = resolveFormat(e.post);
      return `<li data-fmt="${esc(fmt)}" data-cat="${esc(e.post.category)}"><a href="${esc(postHref(e.post.slug))}"><span class="blog-list-meta"><span class="blog-fmt-label">${esc(formatLabel(fmt))}</span><span aria-hidden="true">·</span><span>${esc(e.post.category || 'Journal')}</span><span aria-hidden="true">·</span><time datetime="${esc(e.post.date)}">${esc(dLabel(e.post.date))}</time><span aria-hidden="true">·</span><span>${e.readMinutes} min read</span></span><h2>${esc(e.post.title)}</h2>${e.post.dek ? `<p>${esc(e.post.dek)}</p>` : ''}</a></li>`;
    }).join('\n')}</ol>`
    : `<div class="blog-empty"><p>No published pieces yet. Drafts stay private inside the Vamos Writing desk until you publish them.</p><p><a href="${esc(catalogHref)}">Return to ${esc(o.site.title)}</a></p></div>`;

  const fmtFilterHtml = pub.length > 0
    ? `<div class="blog-filters blog-fmt-filters" role="group" aria-label="Filter by format"><button type="button" class="on" data-fmt="">All <span class="cnt">(${pub.length})</span></button>${(presentFormats.length ? presentFormats : BLOG_FORMATS).map(f => {
      const count = pub.filter(e => resolveFormat(e.post) === f.id).length;
      return `<button type="button" data-fmt="${esc(f.id)}">${esc(f.plural)} <span class="cnt">(${count})</span></button>`;
    }).join('')}</div>`
    : '';

  const catFilterHtml = categories.length > 1
    ? `<div class="blog-filters blog-cat-filters" role="group" aria-label="Filter by topic"><button type="button" class="on" data-cat="">All topics</button>${categories.map(c => `<button type="button" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
    : '';

  const hasFilters = pub.length > 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Writing · ${esc(o.site.owner)}</title>
<meta name="description" content="Essays, thoughts, reviews, and field observations by ${esc(o.site.owner)}.">
<link rel="icon" type="image/svg+xml" href="${esc(faviconHref)}">
<link rel="stylesheet" href="${esc(fontsHref)}">
<link rel="stylesheet" href="${esc(catalogCss)}">
<link rel="stylesheet" href="${esc(blogCss)}">
</head>
<body class="t-about blog-page">
${topBar(o.site, catalogHref, blogHref, 'Writing', logoId)}
<main class="blog-wrap blog-index">
<header class="blog-index-head">
<p class="mono">${esc(o.site.title)} · Writing</p>
<h1>Essays, thoughts, reviews, and field notes.</h1>
<p class="blog-dek">Writing on books, places, craft, life, and systems — shaped by format and kept in one calm archival journal.</p>
${fmtFilterHtml}
${catFilterHtml}
</header>
${listHtml}
${o.version ? `<footer class="blog-foot"><p class="blog-colophon">${renderVamosLogoSvg(logoId, 16, 'vamos-mark')}<span>Published with Vamos ${esc(o.version)}</span></p></footer>` : ''}
</main>
${hasFilters ? `<script>
(function(){
  var curFmt='', curCat='';
  function apply(){
    document.querySelectorAll('.blog-list li').forEach(function(li){
      var okFmt = !curFmt || li.getAttribute('data-fmt') === curFmt;
      var okCat = !curCat || li.getAttribute('data-cat') === curCat;
      li.hidden = !(okFmt && okCat);
    });
  }
  document.querySelectorAll('.blog-fmt-filters button').forEach(function(b){
    b.addEventListener('click', function(){
      curFmt = b.getAttribute('data-fmt') || '';
      document.querySelectorAll('.blog-fmt-filters button').forEach(function(x){ x.classList.toggle('on', x === b); });
      apply();
    });
  });
  document.querySelectorAll('.blog-cat-filters button').forEach(function(b){
    b.addEventListener('click', function(){
      curCat = b.getAttribute('data-cat') || '';
      document.querySelectorAll('.blog-cat-filters button').forEach(function(x){ x.classList.toggle('on', x === b); });
      apply();
    });
  });
})();
</script>` : ''}
</body>
</html>
`;
}

/* ---------- Disk storage under content/blog/ ---------- */

export function listBlogPosts(root: string): BlogPostEntry[] {
  const base = join(root, 'content', 'blog');
  if (!existsSync(base)) return [];
  const entries: BlogPostEntry[] = [];
  for (const dir of readdirSync(base)) {
    const jsonPath = join(base, dir, 'post.json');
    if (!existsSync(jsonPath)) continue;
    try {
      const post = JSON.parse(readFileSync(jsonPath, 'utf8')) as BlogPost;
      const draft = dir.startsWith('_');
      const words = countWords(post);
      entries.push({ dir, draft, post, words, readMinutes: readMinutes(words), rules: [...checkBlogPost(post), covenantRule(post)], claims: claimsIn(post) });
    } catch { /* ignore unreadable folder */ }
  }
  entries.sort((a, b) => {
    if (a.draft !== b.draft) return a.draft ? -1 : 1;
    return (b.post.date || '').localeCompare(a.post.date || '') || a.post.slug.localeCompare(b.post.slug);
  });
  return entries;
}

export function getBlogPost(root: string, key: string): BlogPostEntry | null {
  const all = listBlogPosts(root);
  return all.find(e => e.dir === key) || all.find(e => !e.draft && e.post.slug === key) || null;
}

function writePostFolder(root: string, dirName: string, post: BlogPost) {
  const dir = join(root, 'content', 'blog', dirName);
  mkdirSync(dir, { recursive: true });
  const tmpJson = join(dir, `post.${process.pid}.json.tmp`);
  writeFileSync(tmpJson, JSON.stringify(post, null, 2) + '\n');
  renameSync(tmpJson, join(dir, 'post.json'));
  const tmpHtml = join(dir, `post.${process.pid}.html.tmp`);
  writeFileSync(tmpHtml, renderBlogBody(post, '', false));
  renameSync(tmpHtml, join(dir, 'post.html'));
}

function starterScaffold(format: BlogPostFormat): { dek: string; blocks: BlogBlock[]; sources: BlogSource[] } {
  switch (format) {
    case 'thought':
      return {
        dek: 'A brief observation worth setting down before it fades.',
        blocks: [
          { id: 'b1', t: 'lede', text: 'Start with the moment, question, or small realization that sparked this note.' },
          { id: 'b2', t: 'p', text: 'Expand the thought in a short paragraph. Use **bold**, *italic*, or [links](https://example.com) naturally.' },
          { id: 'b3', t: 'note', kicker: 'Reflection', title: 'Open question', text: 'What still feels unresolved or worth returning to later?' },
        ],
        sources: [],
      };
    case 'review':
      return {
        dek: 'A clear-eyed look at what worked, what lingered, and who will appreciate it.',
        blocks: [
          { id: 'b1', t: 'lede', text: 'Open with the impression that stayed with you after finishing or visiting.' },
          {
            id: 'b2',
            t: 'verdict',
            subject: 'Work, book, film, or place title',
            subtitle: 'Creator · Year · Medium',
            score: '8.5 / 10',
            specs: [
              { key: 'Medium', value: 'Book / Film / Place' },
              { key: 'Pacing', value: 'Unrushed and atmospheric' },
              { key: 'Best for', value: 'Quiet Sunday afternoons' },
            ],
            text: 'A concise verdict summarizing why this is worth your time.',
          },
          { id: 'b3', t: 'h2', text: 'What stood out' },
          { id: 'b4', t: 'p', text: 'Walk through the craft, atmosphere, or ideas that made the piece memorable.' },
          { id: 'b5', t: 'bookmark', title: 'Reference link or edition', url: 'https://example.com', meta: 'Publisher · Edition', text: 'Where to find or read more about it.' },
          { id: 'b6', t: 'h2', text: 'Who it is for' },
          { id: 'b7', t: 'ul', items: ['Readers who appreciate slow-burn craft', 'Skip if you want a brisk plot summary'] },
        ],
        sources: [],
      };
    case 'deep-dive':
      return {
        dek: 'One-sentence summary of what this investigation examines and proves.',
        blocks: [
          { id: 'b1', t: 'lede', text: 'Start with the concrete anomaly, question, or finding at the heart of this piece.' },
          { id: 'b2', t: 'p', text: 'Lay out your first verified observation here. Use **bold**, *italic*, `code`, or [^1] to cite a source.' },
          { id: 'b3', t: 'pull', text: 'One sharp line worth pulling out into the margin.', cite: '' },
          { id: 'b4', t: 'h2', text: 'What to take away' },
          { id: 'b5', t: 'ul-check', items: ['First concrete takeaway or check', 'Second concrete takeaway'] },
        ],
        sources: [
          { id: 's1', title: 'Primary source or observation log', url: '', pub: 'Field notes', note: 'Replace with the real source.' },
        ],
      };
    case 'essay':
    default:
      return {
        dek: 'A personal essay exploring an idea, a place, or a thread of craft.',
        blocks: [
          { id: 'b1', t: 'lede', text: 'Open with a concrete scene, memory, or question that pulls the reader in.' },
          { id: 'b2', t: 'p', text: 'Develop the story or argument in clear, unhurried prose. Mix in a photo pair, timeline, or bookmark whenever it deepens the narrative.' },
          { id: 'b3', t: 'pull', quoteStyle: 'editorial', text: 'A single sentence that captures the heart of the essay.', cite: '' },
          { id: 'b4', t: 'h2', text: 'What lingered afterward' },
          { id: 'b5', t: 'p', text: 'Bring the thread home with what changed in how you see the subject.' },
          { id: 'b6', t: 'note', kicker: 'Takeaway', text: 'One quiet takeaway to leave on the reader’s desk.' },
        ],
        sources: [],
      };
  }
}

export function createBlogDraft(
  root: string,
  title: string,
  category: string,
  today: string,
  format: BlogPostFormat = 'essay',
): BlogPostEntry {
  const fmt: BlogPostFormat = FORMAT_IDS.has(format) ? format : 'essay';
  const fmtMeta = BLOG_FORMATS.find(f => f.id === fmt)!;
  const slug = slugify(title || 'untitled');
  const existing = listBlogPosts(root);
  let finalSlug = slug;
  for (let i = 2; existing.some(e => e.dir === `_draft-${finalSlug}` || e.post.slug === finalSlug); i++) {
    finalSlug = `${slug}-${i}`;
  }
  const scaffold = starterScaffold(fmt);
  const post: BlogPost = {
    vamos: 1,
    slug: finalSlug,
    title: (title || 'Untitled post').trim(),
    format: fmt,
    category: (category || fmtMeta.defaultCategory).trim(),
    date: today,
    dek: scaffold.dek,
    blocks: scaffold.blocks,
    sources: scaffold.sources,
  };
  const dir = `_draft-${finalSlug}`;
  writePostFolder(root, dir, post);
  return getBlogPost(root, dir)!;
}

/** "My word" is for the claim it was given to: once that number or quotation leaves the block, the mark goes too. */
function pruneTies(p: BlogPost): void {
  if (!p.ties) return;
  const claims = claimsIn(p), kept: Record<string, Record<string, 'v'>> = {};
  for (const [block, map] of Object.entries(p.ties)) for (const [key, by] of Object.entries(map || {}))
    if (by === 'v' && claims.some(c => c.block === block && c.key === key)) (kept[block] ||= {})[key] = 'v';
  if (Object.keys(kept).length) p.ties = kept; else delete p.ties;
}

/** Save a post, draft or published. A published post may be saved with something open, as a spread may: the check
 *  then lists it (claims.ts, checkPosts) and nothing builds, publishes or deploys until it is settled. */
export function saveBlogPost(root: string, dirKey: string, post: BlogPost): BlogPostEntry {
  const cur = getBlogPost(root, dirKey);
  if (!cur) throw new Refused(`No blog post "${dirKey}"`);
  const clean: BlogPost = {
    ...post,
    vamos: 1,
    slug: slugify(post.slug || cur.post.slug),
    blocks: Array.isArray(post.blocks) ? post.blocks : [],
    sources: Array.isArray(post.sources) ? post.sources.map((s, i) => ({ ...s, id: `s${i + 1}` })) : [],
  };
  const problems = validateBlogPost(clean);
  if (problems.length) throw new Refused('Not saved: the post has problems', problems);
  pruneTies(clean);

  let targetDir = cur.dir;
  const desired = cur.draft ? `_draft-${clean.slug}` : `${clean.date}-${clean.slug}`;
  if (desired !== cur.dir) {
    const dest = join(root, 'content', 'blog', desired);
    if (existsSync(dest)) throw new Refused(`Another post already uses "${desired}"`);
    renameSync(join(root, 'content', 'blog', cur.dir), dest);
    targetDir = desired;
  }
  writePostFolder(root, targetDir, clean);
  return getBlogPost(root, targetDir)!;
}

export function publishBlogDraft(root: string, dirKey: string): BlogPostEntry {
  const cur = getBlogPost(root, dirKey);
  if (!cur) throw new Refused(`No blog post "${dirKey}"`);
  if (!cur.draft) return cur;
  const holds = postHolds(cur.post);
  if (holds.length) throw new Refused(`Not published: ${holds.length} ${holds.length === 1 ? 'thing holds' : 'things hold'} this post back`, holds.map(h => h.msg));
  const targetDir = `${cur.post.date}-${cur.post.slug}`;
  const dest = join(root, 'content', 'blog', targetDir);
  if (existsSync(dest)) throw new Refused(`A published post already exists at "${targetDir}"`);
  renameSync(join(root, 'content', 'blog', cur.dir), dest);
  writePostFolder(root, targetDir, cur.post);
  return getBlogPost(root, targetDir)!;
}

/** Import a published post into a fresh _draft-<slug> folder without touching the live folder (Beuk workflow). */
export function importPostToDraft(root: string, dirKey: string): BlogPostEntry {
  const cur = getBlogPost(root, dirKey);
  if (!cur) throw new Refused(`No blog post "${dirKey}"`);
  let slug = cur.post.slug;
  let targetDir = `_draft-${slug}`;
  for (let i = 2; existsSync(join(root, 'content', 'blog', targetDir)); i++) {
    slug = `${cur.post.slug}-${i}`;
    targetDir = `_draft-${slug}`;
  }
  const copy: BlogPost = { ...JSON.parse(JSON.stringify(cur.post)), slug };
  cpSync(join(root, 'content', 'blog', cur.dir), join(root, 'content', 'blog', targetDir), { recursive: true });
  writePostFolder(root, targetDir, copy);
  return getBlogPost(root, targetDir)!;
}

export function deleteBlogPost(root: string, dirKey: string) {
  const cur = getBlogPost(root, dirKey);
  if (!cur) throw new Refused(`No blog post "${dirKey}"`);
  rmSync(join(root, 'content', 'blog', cur.dir), { recursive: true, force: true });
}

export function saveBlogPicture(root: string, slug: string, name: string, body: Buffer): string {
  const cleanSlug = slugify(slug || 'post');
  const ext = extname(name).toLowerCase();
  if (!PICTURE_EXT.has(ext)) throw new Refused('Pictures only: png, jpg, webp, gif, svg or avif');
  if (!body.length || body.length > MAX_UPLOAD) throw new Refused('A picture is up to 15 MB');
  if (ext === '.svg' && /<script|\son\w+\s*=|javascript:/i.test(body.toString('utf8'))) {
    throw new Refused('That SVG carries script; save it without and send it again');
  }
  const base = name.slice(0, -ext.length).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'pic';
  const dir = join(root, 'img', 'blog', cleanSlug);
  mkdirSync(dir, { recursive: true });
  let file = `${base}${ext}`;
  for (let i = 2; existsSync(join(dir, file)); i++) file = `${base}-${i}${ext}`;
  writeFileSync(join(dir, file), body);
  return `img/blog/${cleanSlug}/${file}`;
}

/** Collect every image path used across published blog posts (leadPic, pic, gallery images, and bookmark thumbnails). */
export function blogPictures(root: string, includeDrafts = false): string[] {
  const out = new Set<string>();
  for (const e of listBlogPosts(root)) {
    if (e.draft && !includeDrafts) continue;
    if (e.post.leadPic?.src) out.add(e.post.leadPic.src);
    for (const b of e.post.blocks) {
      if (b.t === 'pic' && b.src) out.add(b.src);
      if (b.t === 'gallery' && Array.isArray(b.images)) {
        for (const img of b.images) if (img.src) out.add(img.src);
      }
      if (b.t === 'bookmark' && b.thumb) out.add(b.thumb);
    }
  }
  return [...out];
}
