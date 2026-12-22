/* The covenant check: "a claim is either observed, or it isn't made". vamos.spec.md, section 1. */
import { factKeys } from './content.ts';
import { fmt, dLabel } from './render.ts';
import { mismatch } from './derive.ts';
import type { Block, Content, Fact, Project } from './types.ts';

export type Level = 'hold' | 'word' | 'look';
export interface Item { lvl: Level; page: string; block?: string; fact?: string; msg: string }

export const NUM = /\b(\d[\d,.]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b/gi;
const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const STALE_DAYS = 30;

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function factIssues(p: Project, k: string, f: Fact, today: string): [Level, string][] {
  const out: [Level, string][] = [];
  const where = f.src?.ref || f.src?.label || 'no source';
  if (f.tier === 'LEAD') out.push(['hold', `${f.l}: ${f.note || 'no source the site can name'} (${where})`]);
  if (f.tier === 'REQUEST') out.push(['hold', `${f.l}: waiting on a value from you`]);
  if (f.tier === 'OBSERVED') {
    if (!f.src?.ref) out.push(['hold', `${f.l}: observed, but what was read is not recorded`]);
    else if (!f.read) out.push(['hold', `${f.l}: no read date`]);
    else {
      if (f.src.k === 'v') out.push(['word', `${f.l}: ${fmt(f.v)} rests on your word (${dLabel(f.read)})`]);
      if (f.src.k === 'repo' && !/@[0-9a-f]{7,}/.test(f.src.ref)) out.push(['look', `${f.l}: no commit recorded for the read on ${dLabel(f.read)}`]);
      if (days(f.read, today) > STALE_DAYS) out.push(['look', `${f.l}: read ${days(f.read, today)} days ago`]);
    }
  }
  if (f.tier === 'DERIVED') {
    if (!f.src?.from?.length) out.push(['hold', `${f.l}: worked out, but from what is not recorded`]);
    for (const from of f.src?.from || []) {
      const b = p.facts[from];
      if (!b || b.tier === 'LEAD' || b.tier === 'REQUEST') out.push(['hold', `${f.l}: worked out from ${b?.l || from}, which is not observed`]);
    }
    const n = mismatch(f, p.facts);
    if (n !== undefined) out.push(['hold', `${f.l}: shows ${fmt(f.v)}, but ${f.src.calc} of ${p.facts[f.src.from![0]].l} gives ${fmt(n)}`]);
  }
  return out;
}

/** All the prose in a block: what the number check reads. */
export function prose(b: Block, p?: Project): string {
  const t: (string | undefined)[] = [];
  switch (b.t) {
    case 'header': if (p) t.push(p.kicker, p.dek, p.toc, p.status, p.tocStatus, ...p.tags); break;
    case 'intro': t.push(b.pull, ...b.paras, b.note, b.plan?.text, ...(b.chips || [])); break;
    case 'arch': t.push(...b.lanes.flatMap(l => [l[0], l[1], ...l[3].flatMap(c => [c[0], c[1]])]), b.note); break;
    case 'flow': t.push(...b.steps.flatMap(s => [s[0], s[1]]), b.note); break;
    case 'cards': t.push(...b.cards.flat(), ...(b.steps || []).flatMap(s => [s[0], s[1]])); break;
    case 'mcp': t.push(b.intro); break;
    case 'gallery': t.push(b.note); break;
    case 'matrix': t.push(b.note); break;
    case 'picture': t.push(b.cap); break;
    case 'screens': t.push(b.h, ...b.items.flatMap(s => [s.title, s.text, s.sample]), b.note); break;
    case 'text': t.push(...b.paras); break;
    case 'pull': t.push(b.pull); break;
    case 'graph': t.push(b.note); break;
    case 'stats': t.push(...b.left.flatMap(s => s.k === 'note' ? [s.text] : s.k === 'heading' ? [s.note] : s.k === 'profile' ? [s.note] : [])); break;
  }
  /* Inline marks are read as their words: a link's address is not prose, so a number in it makes no claim. */
  return t.filter(Boolean).join(' \n ').replace(/\{source\}|\{range\}/g, ' ')
    .replace(/\]\((?:https?:\/\/|mailto:|#)[^)\s]*\)/gi, ']').replace(/\*\*|`/g, '');
}

/** Capitalised only because they open a sentence, so a number after one is a claim ("In 40 cases") and not a name ("Node 22"). */
const OPENERS = new Set('A About Across After All Almost An And Another Around As At Before Between But By Every First For From Having In Into Its Just Last Less Like More Most My Nearly No Of On Only Or Our Out Over Roughly Since So Some Than That The Their Then There These They This Those To Under Until Up We When With Within'.split(' '));

/** Numbers that make a claim. Left out: a version after a name ("Node 22", "OAuth 2.1"), a number joined to a
 *  word ("two-step"), a date ("12 Nov 2026"), a ratio ("4:5"), and numbers that the block's own facts show (numbersIn). */
export function claimedNumbers(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(NUM)) {
    const before = text.slice(Math.max(0, m.index! - 24), m.index!), after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 2);
    const name = /([A-Z][\w./]*)\s$/.exec(before)?.[1];
    if (name && !OPENERS.has(name) && /\d/.test(m[0])) continue;
    if (/^-[a-z]/i.test(after)) continue;
    if (/^\d+$/.test(m[0]) && (/^\s?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/.test(text.slice(m.index! + m[0].length, m.index! + m[0].length + 5)) || /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) $/.test(before) || /^(19|20)\d\d$/.test(m[0]))) continue;
    if (/:$/.test(before) || /^:\d/.test(after)) continue;
    found.add(m[0].toLowerCase().replace(/[.,]$/, ''));
  }
  return [...found];
}

export function numbersIn(p: Project, b: Block): string[] {
  const found = claimedNumbers(prose(b, p));
  const known = new Set(factKeys(b).flatMap(k => { const f = p.facts[k]; return f ? String(f.v).toLowerCase().split(/[\s:]+/).concat([String(fmt(f.v)).toLowerCase()]) : []; }));
  return found.filter(n => { const d = String(WORDS[n] ?? n.replace(/,/g, '')); return !known.has(d) && !known.has(n); });
}

export function check(c: Content, today: string): Item[] {
  const items: Item[] = [];
  const add = (i: Item) => items.push(i);
  for (const id of c.site.order) {
    const p = c.projects[id];
    if (p.work && !p.cleared) add({ lvl: 'hold', page: id, msg: `${p.name} is marked as your employer's work and not cleared to show` });
    const shown = new Map<string, string>();
    for (const b of p.blocks) {
      for (const k of factKeys(b)) if (!shown.has(k)) shown.set(k, b.id);
      const ties = p.ties?.[b.id] || {};
      for (const n of numbersIn(p, b)) {
        const tie = ties[n];
        if (!tie) add({ lvl: 'hold', page: id, block: b.id, msg: `"${n}" in the text has no source. Tie it to a fact or mark it as your word` });
        else if (tie === 'v') add({ lvl: 'word', page: id, block: b.id, msg: `"${n}" in the text rests on your word` });
        else if (!p.facts[tie]) add({ lvl: 'hold', page: id, block: b.id, msg: `"${n}" is tied to a fact "${tie}" that does not exist` });
        else if (factIssues(p, tie, p.facts[tie], today).some(x => x[0] === 'hold')) add({ lvl: 'hold', page: id, block: b.id, msg: `"${n}" is tied to ${p.facts[tie].l}, which is held back` });
      }
      if (b.t === 'gallery') b.items.forEach((g, i) => { if (!g.alt) add({ lvl: 'hold', page: id, block: b.id, msg: `Gallery picture ${i + 1} has no alt text` }); });
      if (b.t === 'screens') {
        if (!b.items.length) add({ lvl: 'hold', page: id, block: b.id, msg: 'The screens block has no screen yet' });
        b.items.forEach((s, i) => {
          const n = `Screen ${i + 1}${s.title ? ` (${s.title})` : ''}`;
          if (!s.src) add({ lvl: 'hold', page: id, block: b.id, msg: `${n} has no picture yet` });
          if (!s.alt) add({ lvl: 'hold', page: id, block: b.id, msg: `${n} has no alt text` });
          if (!s.title) add({ lvl: 'hold', page: id, block: b.id, msg: `${n} has no title` });
          if (!s.from || !/^\d{4}-\d\d-\d\d$/.test(s.on || '')) add({ lvl: 'hold', page: id, block: b.id, msg: `${n} does not say where and when it was taken` });
        });
      }
      if (b.t === 'matrix' && !b.alt) add({ lvl: 'hold', page: id, block: b.id, msg: 'The matrix picture has no alt text' });
      if (b.t === 'picture' && !b.src) add({ lvl: 'hold', page: id, block: b.id, msg: 'The picture block has no picture yet' });
      if (b.t === 'picture' && b.src && !b.alt) add({ lvl: 'hold', page: id, block: b.id, msg: 'The picture has no alt text' });
    }
    for (const [k, bid] of shown) {
      const f = p.facts[k];
      if (f) for (const [lvl, msg] of factIssues(p, k, f, today)) add({ lvl, page: id, block: bid, fact: k, msg });
    }
    if (p.logo && !p.logoAlt) add({ lvl: 'hold', page: id, block: p.blocks[0]?.id, msg: 'The logo has no alt text' });
    const contrast = ratio(p.theme.ink, p.theme.bg);
    if (contrast < 4.5) add({ lvl: 'look', page: id, msg: `Ink on ground is ${contrast.toFixed(1)} to 1, below 4.5` });
  }
  const a = c.site.about;
  const fakeP = { facts: a.facts } as unknown as Project;
  for (const k of new Set([...a.stats, ...(a.intro || [])])) {
    const f = a.facts[k];
    if (!f) { add({ lvl: 'hold', page: 'about', msg: `The landing page shows a fact "${k}" that does not exist` }); continue; }
    if (f.src.from?.includes('@order')) {
      if (f.v !== c.site.order.length) add({ lvl: 'hold', page: 'about', fact: k, msg: `${f.l}: shows ${f.v}, but the contents order has ${c.site.order.length}` });
      continue;
    }
    for (const [lvl, msg] of factIssues(fakeP, k, f, today)) add({ lvl, page: 'about', fact: k, msg });
  }
  const PART: Record<string, string> = { lede: 'The opening paragraph', story: 'The field story', career: 'The career details', works: 'The skills list' };
  for (const part of a.drafted || []) add({ lvl: 'hold', page: 'about', msg: `${PART[part] || part} on the landing page is drafted by Claude from your notes. Read it and confirm the words before it goes public` });
  for (const [label, addr, tier, ph] of c.site.about.elsewhere) if (tier === 'REQUEST' && !addr) add({ lvl: 'hold', page: 'about', msg: `${label}: ${ph || 'waiting on you'}` });
  if (c.site.about.src.some(s => s.k === 'v')) add({ lvl: 'word', page: 'about', msg: 'The About text and career rows rest on your word' });
  if (c.site.contents.src.some(s => s.k === 'v')) add({ lvl: 'word', page: 'contents', msg: 'The contents lede rests on your word' });
  return items;
}

export function ratio(a: string, b: string): number {
  const L = (h: string) => { const x = h.length === 4 ? [...h.slice(1)].map(c => c + c).join('') : h.slice(1); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0); };
  const [x, y] = [L(a), L(b)].sort((m, n) => n - m);
  return (x + .05) / (y + .05);
}
