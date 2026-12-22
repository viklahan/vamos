/* The covenant on blog posts: "a claim is either observed, or it isn't made". vamos.spec.md, 1 and 14.
   A post has no facts of its own, so a claim passes one of two ways: the sentence that makes it cites a source in
   the post's own list ([^1]), or V marks it as his word (post.ties), as he does for the numbers on a spread. */
import { claimedNumbers, type Item, type Level } from './check.ts';
import { checkBlogPost, validateBlogPost, type BlogBlock, type BlogPost, type BlogPostEntry, type BlogRuleResult } from './blog.ts';

/** Where a claim sits: a block id, or "head" for the title, summary and lead picture. */
export const HEAD = 'head';
/** The key in ties that marks a whole quotation as V's word. */
export const QUOTE = 'quote';

export interface Claim { block: string; key: string; ok: '' | 'cited' | 'v'; msg: string }

/** Code samples show characters, not claims or citations. */
const noCode = (s: string) => s.replace(/`[^`\n]*`/g, ' ');
/** Marks and links off, words kept: what a reader sees. */
const plain = (s: string) => noCode(s).replace(/\[\^\d+\]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/\*\*|\{\{|\}\}/g, '');
/** A citation sits in or right after its sentence ("… forty cameras.[^1] Next"). */
const sentences = (s: string) => noCode(s).split(/(?<=[.!?…]["”’)]*(?:\[\^\d+\])*)\s+|\n+/).filter(x => x.trim());

function citesSource(s: string, p: BlogPost): boolean {
  return [...noCode(s).matchAll(/\[\^(\d+)\]/g)].some(m => names(p.sources[Number(m[1]) - 1]));
}
/** A source a reader can find: a title, and an address or who published it. */
export function names(s: BlogPost['sources'][number] | undefined): boolean {
  return !!s?.title?.trim() && (/^https?:\/\//i.test(s.url?.trim() || '') || !!s.pub?.trim());
}

/** Text that makes claims, in the pieces a citation can speak for: a sentence, or one table row or spec row.
 *  The score on a verdict card is V's opinion and not a claim; a row is one piece, so a note in any cell covers it. */
function pieces(b: BlogBlock): string[] {
  const out: string[] = [];
  const add = (...xs: (string | undefined)[]) => { for (const x of xs) if (x) out.push(...sentences(x)); };
  add(b.title, b.text, b.kicker, b.meta, b.subject, b.subtitle, b.caption, b.captionText, ...(b.items || []));
  if (b.t === 'pull') add(b.cite);
  if (b.headers?.length) out.push(b.headers.join(' | '));
  for (const r of b.rows || []) out.push(r.cells.join(' | '));
  for (const i of b.images || []) add(i.caption);
  for (const e of b.entries || []) { add(e.heading, e.text); if (e.label) out.push(e.label); }
  for (const s of b.specs || []) out.push(`${s.key || ''} | ${s.value || ''}`);
  return out;
}

/** Every claim in a post, and how each one passes ('' when it does not). */
export function claimsIn(p: BlogPost): Claim[] {
  const out: Claim[] = [];
  const ties = p.ties || {};
  const backed = new Set<string>();
  const take = (block: string, text: string[]) => {
    const seen = new Map<string, Claim>();
    for (const s of text) for (const n of claimedNumbers(plain(s))) {
      const ok: Claim['ok'] = citesSource(s, p) ? 'cited' : ties[block]?.[n] === 'v' ? 'v' : '';
      const old = seen.get(n);
      /* The same number twice in a block passes only if each place it is said passes. */
      if (!old) seen.set(n, { block, key: n, ok, msg: '' }); else if (old.ok && !ok) old.ok = '';
    }
    for (const c of seen.values()) {
      c.msg = c.ok === 'v' ? `"${c.key}" in the text rests on your word` : `"${c.key}" has no source. Cite one in the same sentence ([^1]) or mark it as your word`;
      out.push(c);
      if (c.ok) backed.add(c.key);
    }
  };
  for (const b of p.blocks) {
    if (b.t === 'quote' || b.t === 'excerpt') {
      if (!(b.text || '').trim()) continue;
      const ok: Claim['ok'] = citesSource(`${b.text || ''} ${b.cite || ''}`, p) ? 'cited' : ties[b.id]?.[QUOTE] === 'v' ? 'v' : '';
      const who = plain(b.text!).trim().replace(/\s+/g, ' ');
      const short = who.length > 48 ? who.slice(0, 48).trimEnd() + '…' : who;
      out.push({ block: b.id, key: QUOTE, ok, msg: ok === 'v' ? `The quotation "${short}" rests on your word` : `The quotation "${short}" names no listed source. Cite one ([^1]) or mark it as your word` });
    } else take(b.id, pieces(b));
  }
  /* The title and summary can't carry a citation, so a number there passes when the article backs the same number. */
  const at = out.length;
  take(HEAD, [p.title || '', p.dek || '', ...sentences(p.leadPic?.caption || '')]);
  for (const c of out.slice(at)) if (!c.ok) {
    if (backed.has(c.key)) c.ok = 'cited';
    else c.msg = `"${c.key}" in the title, summary or lead caption has no source. Back it in the article or mark it as your word`;
  }
  return out;
}

/** What else holds a post back: a source nobody could find, a picture with no alt text, a picture block with none. */
function gaps(p: BlogPost): { block: string; msg: string }[] {
  const out: { block: string; msg: string }[] = [];
  p.sources.forEach((s, i) => { if (!names(s)) out.push({ block: '', msg: `Source ${i + 1} (${s.title?.trim() || 'untitled'}) needs a title, and an address or a publisher` }); });
  const alt = (block: string, what: string, x: { src?: string; alt?: string; decorative?: boolean }) => { if (x.src && !x.decorative && !x.alt?.trim()) out.push({ block, msg: `${what} has no alt text` }); };
  if (p.leadPic) alt(HEAD, 'The lead picture', p.leadPic);
  for (const b of p.blocks) {
    if (b.t === 'pic') { if (!b.src) out.push({ block: b.id, msg: 'A picture block has no picture yet' }); alt(b.id, 'A picture', b); }
    if (b.t === 'gallery') (b.images || []).forEach((g, i) => { if (!g.src) out.push({ block: b.id, msg: `Gallery photo ${i + 1} has no picture yet` }); alt(b.id, `Gallery photo ${i + 1}`, g); });
  }
  return out;
}

/** The covenant as one more rule beside the editorial ones, so the desk shows it with them. */
export function covenantRule(p: BlogPost): BlogRuleResult {
  const claims = claimsIn(p), open = [...claims.filter(c => !c.ok).map(c => c.msg), ...gaps(p).map(g => g.msg)];
  const word = claims.filter(c => c.ok === 'v').length, cited = claims.filter(c => c.ok === 'cited').length;
  return {
    id: 'covenant', ok: !open.length, severity: 'required', label: 'Every claim names its source',
    detail: open.length ? open.join('. ') : claims.length ? `${cited} cited, ${word} on your word` : 'No numbers or quotations to back'
  };
}

/** Everything that keeps a post from going public. Empty means it may. */
export function postHolds(p: BlogPost): { block: string; msg: string }[] {
  return [
    ...validateBlogPost(p).map(msg => ({ block: '', msg })),
    ...checkBlogPost(p).filter(r => !r.ok && r.severity === 'required').map(r => ({ block: '', msg: `${r.label}: ${r.detail}` })),
    ...claimsIn(p).filter(c => !c.ok).map(c => ({ block: c.block, msg: c.msg })),
    ...gaps(p)
  ];
}

/** The covenant check over published posts. Drafts never leave the desk, so they hold nothing back. */
export function checkPosts(posts: BlogPostEntry[]): Item[] {
  const items: Item[] = [];
  const add = (e: BlogPostEntry, lvl: Level, block: string, msg: string) => items.push({ lvl, page: `blog/${e.dir}`, ...(block ? { block } : {}), msg });
  for (const e of posts) if (!e.draft) {
    for (const h of postHolds(e.post)) add(e, 'hold', h.block, h.msg);
    for (const c of claimsIn(e.post)) if (c.ok === 'v') add(e, 'word', c.block, c.msg);
  }
  return items;
}
