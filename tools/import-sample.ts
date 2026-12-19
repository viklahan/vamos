/* One-off: turn V's Catalog sample (tests/golden/catalog-sample.html) into content/.
   Run: npm run import-sample. It overwrites content/site.json, content/projects/*.json and content/themes/*.css,
   so run it again only to start over from the sample.

   Provenance rules (the covenant, vamos.spec.md section 1):
   - A number the sample shows with no source becomes a LEAD: "Catalog sample, no source named".
   - A note that says "Source: X, read D" gives its facts that source and date. They are OBSERVED only when the
     repository is known (beuk: the sample itself links github.com/viklahan/beuk). Otherwise they stay LEADs,
     because the sample does not say which repository was read.
   - A grid number that the sample's own series reproduces (commits = sum, busiest day = max) is DERIVED from it.
   - Nothing is re-read here. Re-reading is the pullers' job (slice 2). */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { parse, els, hasCls, byCls, first, all, t, text, norm, type El } from '../src/html.ts';
import type { Block, Fact, Lane, Project, Site, StatPart, Theme } from '../src/types.ts';

const SAMPLE = 'tests/golden/catalog-sample.html';
const READ_RE = /Source: ([^.]+?), read (\d{1,2}) (\w{3}) (\d{4})\./;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KNOWN_REPO: Record<string, string> = { beuk: 'viklahan/beuk main' };
const SAMPLE_SRC = { k: 'sample' as const, ref: 'Catalog sample, no source named' };

const html = readFileSync(SAMPLE, 'utf8');
const root = parse(html);
const sections = all(root, e => e.tag === 'section');
const script = all(root, e => e.tag === 'script').map(e => e.kids.join('')).join('\n');
const SERIES: Record<string, string> = {};
for (const m of script.matchAll(/(\w+):"(\d{4}-[^"]+)"/g)) SERIES[m[1]] = m[2];

/* ---- styles: shared parts, and one theme file per project ---- */
const themeCss: Record<string, string> = {};
let shared = '';
for (const m of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
  const after = html.slice(m.index! + m[0].length, m.index! + m[0].length + 120);
  const sec = /^\s*<section class="sp (t-[a-z]+)" id="([a-z]+)"/.exec(after);
  if (sec && sec[1] !== 't-shell') themeCss[sec[2]] = m[1].trim(); else shared += m[1].trim() + '\n';
}

function themeOf(id: string, css: string, tocStyle: string): { theme: Theme; extra: string } {
  const m = /^\.(t-[a-z]+)\{([^}]*)\}/.exec(css)!;
  const v: Record<string, string> = {};
  for (const d of m[2].split(';')) { const [k, ...r] = d.split(':'); if (k) v[k.trim()] = r.join(':').trim(); }
  const fam = (s: string) => /'([^']+)'/.exec(s)![1];
  const theme: Theme = { cls: m[1], bg: v['--bg'], ink: v['--ink'], mut: v['--mut'], acc: v['--acc'], line: v['--line'], card: v['--card'],
    disp: fam(v['--disp']), body: fam(v['--body']), mono: fam(v['--mono']), ...(v['color-scheme'] === 'dark' ? { dark: true } : {}) };
  const extra = `/* ${id}: what the theme adds beyond its colours and faces. The colours and faces live in projects/${id}.json. */\n`
    + css.slice(m[0].length).trim() + `\n.toc a.${m[1]} .nm{${tocStyle}}\n`;
  return { theme, extra };
}

/* ---- helpers ---- */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((w, i) => i ? w[0].toUpperCase() + w.slice(1) : w).join('');
const iso = (d: string, mon: string, y: string) => `${y}-${String(MON.indexOf(mon) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
const num = (s: string): number | string => /^[\d,]+$/.test(s) ? Number(s.replace(/,/g, '')) : s;
const seriesSum = (s: string) => s.split(' ').reduce((a, x) => a + Number(x.split(':')[1]), 0);
const seriesMax = (s: string) => Math.max(...s.split(' ').map(x => Number(x.split(':')[1])));
const seriesDays = (s: string) => { const p = s.split(' '); return Math.round((Date.parse(p[p.length - 1].split(':')[0]) - Date.parse(p[0].split(':')[0])) / 864e5) + 1; };

function sourced(pid: string, note: string, facts: Record<string, Fact>, keys: string[]): string {
  const m = READ_RE.exec(note);
  if (!m) return note;
  const read = iso(m[2], m[3], m[4]), label = m[1], repo = KNOWN_REPO[pid];
  for (const k of keys) {
    const f = facts[k];
    f.read = read;
    if (repo) Object.assign(f, { tier: 'OBSERVED', src: { k: 'repo', ref: repo, label } });
    else Object.assign(f, { tier: 'LEAD', src: { k: 'repo', label }, note: 'The sample does not say which repository or file was read.' });
  }
  return note.replace(m[0], '{source}');
}

/* ---- the contents page ---- */
const cv = sections.find(s => s.attrs.id === 'contents')!;
const [edition, season] = t(byCls(cv, 'mono')).split(' · ');
const metas = els(byCls(cv, 'meta')!).map(t);
const tocs = all(cv, e => e.tag === 'a' && /^#/.test(e.attrs.href || ''));
const tocInfo: Record<string, { toc: string; tocStatus: string; tocStyle: string; name: string }> = {};
for (const a of tocs) {
  const id = a.attrs.href.slice(1), nm = byCls(a, 'nm')!;
  tocInfo[id] = { name: t(nm), toc: t(byCls(a, 'ds')), tocStatus: t(byCls(a, 'st')), tocStyle: nm.attrs.style || '' };
}

/* ---- the About page ---- */
const ab = sections.find(s => s.attrs.id === 'about')!;
const abGrid = byCls(ab, 'grid')!;
const [abL, abR] = els(abGrid);
const abParas = els(abL).filter(e => e.tag === 'p').map(t);
const career = all(abL, e => e.tag === 'li').map(li => [t(first(li, e => e.tag === 'time')), t(first(li, e => e.tag === 'b')), t(first(li, e => e.tag === 'span'))] as [string, string, string]);
const [works, elsewhere] = all(abR, e => hasCls(e, 'stack'));
const site = {
  vamos: 1, title: 'The Catalog', owner: t(first(abL, e => e.tag === 'h3')), edition, season,
  buildLabel: metas[2].split(' · ')[0],
  order: tocs.map(a => a.attrs.href.slice(1)),
  contents: { h1: t(first(cv, e => e.tag === 'h1')), lede: t(byCls(cv, 'lede')), meta: metas.slice(0, 2), src: [{ k: 'v', ref: "V's own words" }] },
  about: {
    kicker: t(byCls(ab, 'mono')), h2: t(first(ab, e => e.tag === 'h2')), paras: abParas, src: [{ k: 'v', ref: "V's own words" }],
    works: els(works).map(li => [t(first(li, e => e.tag === 'b')), t(first(li, e => e.tag === 'span'))] as [string, string]),
    career,
    elsewhere: els(elsewhere).map(li => {
      const label = t(first(li, e => e.tag === 'b')), a = first(li, e => e.tag === 'a'), ph = byCls(li, 'ph');
      if (a) return [label, a.attrs.href, 'OBSERVED', '', ''] as Site['about']['elsewhere'][number];
      const rest = norm(text(els(li)[1])).replace(t(ph), '');
      return [label, '', label === 'Résumé' ? 'BUILD' : 'REQUEST', t(ph), rest.trim() ? ' ' + rest.trim() : ''] as Site['about']['elsewhere'][number];
    })
  }
} as unknown as Site;

/* ---- the spreads ---- */
const projects: Record<string, Project> = {};
for (const sec of sections) {
  const id = sec.attrs.id;
  if (id === 'contents' || id === 'about') continue;
  const wrap = byCls(sec, 'wrap')!;
  const facts: Record<string, Fact> = {};
  const blocks: Block[] = [];
  const fact = (label: string, v: number | string, key = slug(label)) => { if (!facts[key]) facts[key] = { l: label, v, tier: 'LEAD', src: { ...SAMPLE_SRC } }; return key; };
  let n = 0; const bid = () => `${id.slice(0, 3)}${++n}`;
  const hd = byCls(wrap, 'hd')!, [hl, hr] = els(hd);
  const logo = first(hl, e => e.tag === 'img');
  const tagsEl = els(byCls(hr, 'tags')!);
  const p: Project = {
    vamos: 1, id, name: tocInfo[id].name, kicker: t(byCls(hl, 'mono')).replace(/^Catalog No\. \d+ · /, ''),
    dek: t(byCls(hr, 'dek')), toc: tocInfo[id].toc, status: t(tagsEl.find(e => hasCls(e, 'on'))), tags: tagsEl.filter(e => !hasCls(e, 'on')).map(t),
    theme: null as unknown as Theme, sources: [], facts, blocks
  };
  const title = t(first(hl, e => e.tag === 'h2'));
  if (title !== p.name) (p as Project & { title?: string }).title = title;
  if (tocInfo[id].tocStatus !== p.status) (p as Project & { tocStatus?: string }).tocStatus = tocInfo[id].tocStatus;
  if (logo) { p.logo = logo.attrs.src; p.logoAlt = logo.attrs.alt; }
  if (KNOWN_REPO[id]) p.sources.push({ k: 'repo', ref: KNOWN_REPO[id] });
  const { theme, extra } = themeOf(id, themeCss[id], tocInfo[id].tocStyle);
  p.theme = theme; themeCss[id] = extra;
  blocks.push({ id: bid(), t: 'header' });

  for (const part of els(wrap).slice(1)) {
    if (hasCls(part, 'grid')) {
      const [l, r] = els(part);
      const b: Extract<Block, { t: 'intro' }> = { id: bid(), t: 'intro', h: '', paras: [], stackH: t(first(r, e => e.tag === 'h3')), stack: els(byCls(r, 'stack')!).map(li => [t(first(li, e => e.tag === 'b')), t(first(li, e => e.tag === 'span'))]) };
      let hs = 0;
      for (const e of els(l)) {
        if (e.tag === 'h3') { if (!hs++) b.h = t(e); else b.statesH = t(e); }
        else if (hasCls(e, 'pull')) b.pull = t(e);
        else if (hasCls(e, 'verd')) b.verdict = els(e).map(t) as [string, string];
        else if (hasCls(e, 'states')) b.states = els(e).filter(x => x.tag === 'span').map(t);
        else if (hasCls(e, 'note')) b.note = t(e);
        else if (hasCls(e, 'plan')) b.plan = { h: t(first(e, x => x.tag === 'b')), text: t(first(e, x => x.tag === 'p')) };
        else if (hasCls(e, 'comb')) b.chips = els(e).map(t);
        else if (e.tag === 'p') b.paras.push(t(e));
      }
      blocks.push(b);
    } else if (hasCls(part, 'links')) {
      blocks.push({ id: bid(), t: 'links', items: els(part).filter(a => /^https?:/.test(a.attrs.href)).map(a => [t(a), a.attrs.href]) });
    } else if (hasCls(part, 'two')) {
      const [l, r] = els(part);
      const left: StatPart[] = [];
      let h = '';
      for (const e of els(l)) {
        if (e.tag === 'h3') { h = t(e); continue; }
        if (hasCls(e, 'stk')) left.push({ k: 'profile', h, facts: els(e).map(row => fact(t(first(row, x => x.tag === 'b')), t(first(row, x => x.tag === 'em')))) });
        else if (hasCls(e, 'bars')) {
          const vals = els(e).map(b => t(first(b, x => x.tag === 'em'))), labs = els(els(l)[els(l).indexOf(e) + 1]).map(t);
          left.push({ k: 'bars', h, fact: fact(h, labs.map((x, i) => `${x}:${vals[i]}`).join(' ')) });
        } else if (hasCls(e, 'chart')) {
          const s = e.attrs['data-series'], key = 'perDay';
          if (!facts[key]) facts[key] = { l: 'Commits per day', v: SERIES[s], tier: 'LEAD', src: { ...SAMPLE_SRC } };
          left.push({ k: e.attrs['data-chart'] === 'heat' ? 'heat' : 'area', h, fact: key });
        } else if (hasCls(e, 'stack')) left.push({ k: 'list', h, rows: els(e).map(li => [t(first(li, x => x.tag === 'b')), t(first(li, x => x.tag === 'span'))]) });
        else if (hasCls(e, 'note')) {
          const prev = left[left.length - 1];
          if (!prev) { left.push({ k: 'heading', h, note: t(e) }); continue; }
          const keys = prev.k === 'profile' ? prev.facts : left.filter(x => 'fact' in x && x.k !== 'bars').map(x => (x as { fact: string }).fact);
          let note = sourced(id, t(e), facts, [...new Set(keys)]);
          if (/^\d{1,2}( \w{3})? to \d{1,2} \w{3} \d{4}/.test(note) && facts.perDay) note = note.replace(/^\d{1,2}( \w{3})? to \d{1,2} \w{3} \d{4}/, '{range}');
          if (prev.k === 'profile') prev.note = note; else left.push({ k: 'note', text: note });
        }
        else if (hasCls(e, 'lab')) continue;
        h = '';
      }
      const keys = all(r, e => e.tag === 'div').map(d => fact(t(first(d, x => x.tag === 'dt')), num(t(first(d, x => x.tag === 'dd')))));
      blocks.push({ id: bid(), t: 'stats', left, facts: keys });
    } else if (hasCls(part, 'full')) {
      const h3 = t(first(part, e => e.tag === 'h3')), note = byCls(part, 'note');
      if (byCls(part, 'arch')) {
        const lanes: Lane[] = els(byCls(part, 'arch')!).map(lane => {
          const ll = byCls(lane, 'll')!;
          return [t(first(ll, e => e.tag === 'b')), t(first(ll, e => e.tag === 'span')), hasCls(lane, 'plan') ? 1 : 0,
            els(byCls(lane, 'bx')!).map(c => [t(first(c, e => e.tag === 'strong')), t(first(c, e => e.tag === 'small')), ...(hasCls(c, 'k') ? [1] : [])] as [string, string, (0 | 1)?])];
        });
        const nt = els(part).find(e => hasCls(e, 'note'));
        blocks.push({ id: bid(), t: 'arch', h: h3, lanes, ...(nt ? { note: t(nt) } : {}) });
      } else if (byCls(part, 'sb')) {
        blocks.push({ id: bid(), t: 'stackfull', h: h3, groups: els(byCls(part, 'sb')!).map(g => [t(first(g, e => e.tag === 'h4')), els(first(g, e => e.tag === 'p')!).map(t)]) });
      } else if (byCls(part, 'mcp')) {
        const tools = all(part, e => e.tag === 'li').map(li => [t(first(li, e => e.tag === 'code')), t(first(li, e => e.tag === 'span'))] as [string, string]);
        blocks.push({ id: bid(), t: 'mcp', h: h3, say: t(byCls(part, 'say')), intro: t(byCls(part, 'mcpi')), tools });
      } else if (byCls(part, 'mix')) {
        const v = els(byCls(part, 'mix')!).map(i => /^(.+): (\d+) files$/.exec(i.attrs.title)!).map(m => `${m[1]}:${m[2]}`).join(' ');
        facts.fileMix = { l: 'Files by type', v, tier: 'LEAD', src: { ...SAMPLE_SRC } };
        blocks.push({ id: bid(), t: 'mix', h: h3, fact: 'fileMix', note: sourced(id, t(note), facts, ['fileMix']) });
      } else if (byCls(part, 'five')) {
        blocks.push({ id: bid(), t: 'cards', h: h3, cards: els(byCls(part, 'five')!).map(d => [t(first(d, e => e.tag === 'b')), t(first(d, e => e.tag === 'span'))]),
          steps: all(byCls(part, 'flow')!, e => hasCls(e, 'n')).map(n => [t(first(n, e => e.tag === 'b')), t(first(n, e => e.tag === 'span')), ...(hasCls(n, 'k') ? [1] : [])] as [string, string, (0 | 1)?]) });
      } else if (byCls(part, 'flow')) {
        blocks.push({ id: bid(), t: 'flow', h: h3, steps: all(byCls(part, 'flow')!, e => hasCls(e, 'n')).map(n => [t(first(n, e => e.tag === 'b')), t(first(n, e => e.tag === 'span')), ...(hasCls(n, 'k') ? [1] : [])] as [string, string, (0 | 1)?]),
          pipe: !!byCls(part, 'pipe'), ...(note ? { note: t(note) } : {}) });
      } else if (byCls(part, 'gal')) {
        blocks.push({ id: bid(), t: 'gallery', h: h3, items: all(part, e => e.tag === 'figure').map(f => { const i = first(f, e => e.tag === 'img')!; return { src: i.attrs.src, alt: i.attrs.alt, cap: t(first(f, e => e.tag === 'figcaption')), w: +i.attrs.width, h: +i.attrs.height }; }), ...(note ? { note: t(note) } : {}) });
      } else if (byCls(part, 'mxw')) {
        const i = first(part, e => e.tag === 'img')!;
        blocks.push({ id: bid(), t: 'matrix', h: h3, cols: all(byCls(part, 'mxh2')!, e => e.tag === 'em').map(t), rows: all(byCls(part, 'mxl')!, e => e.tag === 'b').map(t), src: i.attrs.src, alt: i.attrs.alt, iw: +i.attrs.width, ih: +i.attrs.height, ...(note ? { note: t(note) } : {}) });
      } else throw new Error(`${id}: a part the importer does not know: ${part.attrs.class}`);
    } else throw new Error(`${id}: a part the importer does not know: ${part.attrs.class}`);
  }

  /* Grid numbers that the sample's own series reproduces become DERIVED from it. */
  const ps = facts.perDay;
  if (ps) {
    const derive = (key: string | undefined, val: number, how: string) => {
      if (!key || !facts[key]) return;
      if (facts[key].v === val) facts[key] = { ...facts[key], tier: 'DERIVED', src: { k: 'derived', ref: how, from: ['perDay'] } };
      else facts[key].note = `The series gives ${val}; the sample shows ${facts[key].v}.`;
    };
    const find = (l: string) => Object.keys(facts).find(k => facts[k].l === l);
    derive(find('Commits'), seriesSum(String(ps.v)), 'sum of commits per day');
    derive(find('Busiest day'), seriesMax(String(ps.v)), 'most commits on one day');
    derive(find('Days old'), seriesDays(String(ps.v)), 'days from the first commit to the last read');
  }
  if (facts.fileMix && facts.typescriptFiles) {
    const m = Object.fromEntries(String(facts.fileMix.v).split(' ').map(x => x.split(':')));
    if (+m.TypeScript + +m.TSX === facts.typescriptFiles.v) facts.typescriptFiles = { ...facts.typescriptFiles, tier: 'DERIVED', src: { k: 'derived', ref: 'TypeScript and TSX in the file mix', from: ['fileMix'] } };
  }
  projects[id] = p;
}

/* ---- write ---- */
mkdirSync('content/projects', { recursive: true }); mkdirSync('content/themes', { recursive: true }); mkdirSync('public', { recursive: true });
/* The landing page (About) was rewritten by hand after the import (19 Dec 2026). Keep it. */
if (existsSync('content/site.json')) (site as { about: unknown }).about = JSON.parse(readFileSync('content/site.json', 'utf8')).about;
writeFileSync('content/site.json', JSON.stringify(site, null, 2) + '\n');
for (const [id, p] of Object.entries(projects)) {
  writeFileSync(`content/projects/${id}.json`, JSON.stringify(p, null, 2) + '\n');
  writeFileSync(`content/themes/${id}.css`, themeCss[id]);
}
writeFileSync('public/catalog.css', '/* The Catalog\'s shared parts, from V\'s Catalog sample (artifact 1BGMNJcA6vcZiJh937EXwt, version 1797671193-2715). */\n' + shared);
console.log('imported', Object.keys(projects).join(', '));
