/* Renders The Catalog from content/. The markup follows V's Catalog sample part for part, so the sample is
   the golden file (tests/render.test.ts). */
import { esc } from './html.ts';
import { renderVamosLogoSvg, type VamosLogoId } from './brand.ts';
import { typoStyle } from './fonts.ts';
import { PLATES, plateHtml } from './plates.ts';
import type { Block, CardTypo, Content, Fact, Project, Site, StatPart, Theme } from './types.ts';

export interface RenderOptions {
  /** The date shown as the build date, YYYY-MM-DD. */
  buildDate: string;
  /** Stylesheets, inline or linked. The desk links them; a build inlines them. */
  css: { shared: string; themes: Record<string, string> };
  /** Add data-fact and data-tier to every number that comes from a fact (the desk shows them as dots). */
  marks?: boolean;
  /** The desk only: mark the words V can type on the page (data-ed). A build never sets it. */
  edit?: boolean;
  /** Local stylesheet for self-hosted web fonts (defaults to Google Fonts for the live desk). */
  fontsHref?: string;
  /** Extra head tags for built pages (description, Open Graph, schema.org JSON-LD, robots). */
  head?: string;
  /** Linked résumé file (resume.pdf or resume.html) when building dist/ or drafts/site/. */
  resume?: string;
  /** Banner text shown above the top bar on draft builds. */
  banner?: string;
  /** Path to the 3D About swarm ES module (defaults to /public/about-swarm.js). */
  swarmSrc?: string;
  /** Path to the project cube's ES module (defaults to /public/cube.js). */
  cubeSrc?: string;
  /** Optional href for the Writing / Blog page (omitted when undefined so golden render stays exact). */
  blogHref?: string;
  /** Optional SVG favicon path. */
  faviconHref?: string;
  /** Optional Vamos logo mark id for top bar & colophon. */
  logoId?: VamosLogoId;
  /** Optional Vamos build version label for footer colophon. */
  version?: string;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const SERIF = new Set(['Bitter', 'Literata', 'Cormorant Garamond']);
const MONO = new Set(['IBM Plex Mono', 'JetBrains Mono']);
export const FONTS_LINK = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Bitter:wght@400..800&family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Cormorant+Garamond:ital,wght@0,400..700;1,400..600&family=Epilogue:wght@400..800&family=Fredoka:wght@400..700&family=IBM+Plex+Mono:wght@400;500;600&family=Instrument+Serif:ital@0;1&family=Inter:wght@400..700&family=JetBrains+Mono:wght@400..700&family=Karla:wght@400..800&family=Lato:wght@400;700;900&family=Literata:ital,opsz,wght@0,7..72,400..700;1,7..72,400..600&display=swap';

export const dLabel = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };
export const fmt = (v: number | string) => typeof v === 'number' ? v.toLocaleString('en-US') : v;
const face = (f: string) => `'${f}',${SERIF.has(f) ? 'Georgia,serif' : MONO.has(f) ? 'ui-monospace,monospace' : 'system-ui,sans-serif'}`;
export const themeRule = (t: Theme) => `.${t.cls}{--bg:${t.bg};--ink:${t.ink};--mut:${t.mut};--acc:${t.acc};--line:${t.line};--card:${t.card};--disp:${face(t.disp)};--body:${face(t.body)};--mono:${face(t.mono)}${t.dark ? ';color-scheme:dark' : ''}}`;

export function range(series: string): string {
  const p = String(series).split(' '), a = p[0].split(':')[0], b = p[p.length - 1].split(':')[0];
  const [ay, am, ad] = a.split('-').map(Number), [by, bm, bd] = b.split('-').map(Number);
  if (ay === by && am === bm) return `${ad} to ${bd} ${MON[bm - 1]} ${by}`;
  if (ay === by) return `${ad} ${MON[am - 1]} to ${bd} ${MON[bm - 1]} ${by}`;
  return `${dLabel(a)} to ${dLabel(b)}`;
}

/** Fill {source} and {range} in a note from the facts it speaks for. */
export function fill(p: Project, note: string, keys: string[]): string {
  return note.replace('{source}', () => {
    const f = keys.map(k => p.facts[k]).find(x => x?.src.label && x.read);
    return f ? `Source: ${f.src.label}, read ${dLabel(f.read!)}.` : '';
  }).replace('{range}', () => {
    const f = keys.map(k => p.facts[k]).find(x => typeof x?.v === 'string' && /^\d{4}-\d\d-\d\d:/.test(x.v));
    return f ? range(String(f.v)) : '';
  }).trim();
}

/** Inline marks for paragraphs that V writes: **bold**, *italic*, `code` and [words](https://…). Everything else is
 *  escaped, so a field with no marks renders exactly as before. */
export function rich(raw: string): string {
  const tokens: string[] = [];
  const hold = (html: string) => `\u0000${tokens.push(html) - 1}\u0000`;
  let s = String(raw ?? '').replace(/\u0000/g, '');
  s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${esc(code)}</code>`));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|#[a-z0-9_-]+)\)/gi, (_, label, href) =>
    hold(`<a href="${esc(href)}"${/^https?:/i.test(href) ? ' rel="noopener"' : ''}>${marksOnly(esc(label))}</a>`));
  s = marksOnly(esc(s));
  for (let i = 0; i < 4 && s.includes('\u0000'); i++) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => tokens[+n] ?? '');
  return s;
}
const marksOnly = (s: string) => s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

export class Renderer {
  constructor(private c: Content, private o: RenderOptions) {}
  private get site(): Site { return this.c.site; }
  private P = (id: string) => this.c.projects[id];
  private no = (id: string) => String(this.site.order.indexOf(id) + 1).padStart(2, '0');
  private mark(p: Project, k: string): string {
    const f = p.facts[k];
    return this.o.marks && f ? ` data-fact="${esc(p.id + '.' + k)}" data-tier="${f.tier}"` : '';
  }
  private val(p: Project, k: string): string { const f = p.facts[k]; return f ? esc(fmt(f.v)) : ''; }
  /** In the desk only: where a piece of text lives, so V can type on the page (public/desk-inplace.js).
   *  rich: the field takes inline marks. list: Enter starts the next item, Backspace at the start joins the last. */
  private ed(path: (string | number)[], o: { rich?: boolean; list?: boolean } = {}): string {
    if (!this.o.edit) return '';
    return ` data-ed="${esc(JSON.stringify(path))}"${o.rich ? ' data-ed-rich=""' : ''}${o.list ? ' data-ed-list=""' : ''}`;
  }

  page(): string {
    const ids = ['about', 'contents', ...this.site.order];
    const themes = this.site.order.map(id => this.P(id).theme);
    const css = this.o.css;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(this.site.title)} · ${esc(this.site.owner)}</title>
${this.o.faviconHref ? `<link rel="icon" type="image/svg+xml" href="${esc(this.o.faviconHref)}">\n` : ''}${this.o.head || ''}<link rel="stylesheet" href="${esc(this.o.fontsHref || FONTS_LINK)}">
${css.shared}
<style>
${themes.map(themeRule).join('\n')}
</style>
${this.site.order.map(id => css.themes[id] || '').join('\n')}
</head>
<body class="t-about">
${this.o.banner ? `<div class="draftbar">${esc(this.o.banner)}</div>\n` : ''}${this.bar()}
${this.about()}
${this.contents()}
${this.site.order.map(id => this.spread(id)).join('\n')}
${this.scripts(ids)}${this.plates()}
</body>
</html>
`;
  }

  /** The plates' script, on a page that has any; the desk edits them, so it goes without. */
  plates(): string {
    const any = this.site.order.some(id => this.P(id).blocks.some(b => b.t === 'screens'));
    return any && !this.o.edit ? `\n<script>\n${PLATES}\n</script>` : '';
  }

  bar(): string {
    return `<header class="bar">
<div class="wrap">
<a class="home" href="#about">${this.o.logoId ? renderVamosLogoSvg(this.o.logoId, 20, 'vamos-mark') : ''}${esc(this.site.title)} · ${esc(this.site.owner)}</a>
<nav aria-label="Pages">
<a href="#${esc(this.site.order[this.site.order.length - 1])}" id="prev" aria-label="Previous page">← Prev</a>
<span class="pos" id="pos">About</span>
<a href="#contents" id="next" aria-label="Next page">Next →</a>
<a href="#contents">Work</a>${this.o.blogHref ? `\n<a href="${esc(this.o.blogHref)}">Writing</a>` : ''}
</nav>
</div>
</header>`;
  }

  contents(): string {
    const s = this.site, c = s.contents;
    const cc = (k: string) => this.o.marks ? ` data-contents-card="${esc(k)}"` : '';
    return `<section class="sp t-shell cv" id="contents" data-label="Contents">
<div class="wrap"${typoStyle(c.typo)}>
<p class="mono">${esc(s.edition)} · ${esc(s.season)} · ${WORD[s.order.length] || s.order.length} works</p>
<h1${cc('cH1')}${this.ed(['c', 'h1'])}>${esc(c.h1)}</h1>
<p class="lede"${cc('cLede')}${this.ed(['c', 'lede'])}>${esc(c.lede)}</p>
<div class="meta mono"${cc('cMeta')}>${c.meta.map(m => `<span>${esc(m)}</span>`).join('')}<span>${esc(s.buildLabel)} · ${esc(dLabel(this.o.buildDate))}</span></div>
<div class="cube" id="cube"></div>
<ol class="toc">
${s.order.map(id => { const p = this.P(id); return `<li><a class="${p.theme.cls}" href="#${esc(id)}"><span class="no">No. ${this.no(id)}</span><span class="nm">${p.logo ? `<img class="lg" src="${esc(p.logo)}" alt="">` : ''}${esc(p.name)}</span><span class="ds">${esc(p.toc)}</span><span class="st">${esc(p.tocStatus || p.status)}</span></a></li>`; }).join('\n')}
</ol>
</div>
</section>`;
  }

  spread(id: string): string {
    const p = this.P(id);
    return `<section class="sp ${p.theme.cls}" id="${esc(id)}" data-label="No. ${this.no(id)}">
<div class="wrap">
${p.blocks.map(b => this.block(p, b)).join('\n')}
</div>
</section>`;
  }

  block(p: Project, b: Block): string {
    const ap = (this.o.marks ? ` data-block="${esc(b.id)}"` : '') + typoStyle(b.typo);
    const cardAttr = (k: string) => (this.o.marks ? ` data-card="${esc(k)}"` : '') + typoStyle(b.itemTypos?.[k]);
    switch (b.t) {
      case 'header': return `<div class="hd"${ap}>
<div><p class="mono">Catalog No. ${this.no(p.id)} · ${this.o.edit ? `<span${this.ed(['p', p.id, 'kicker'])}>${esc(p.kicker)}</span>` : esc(p.kicker)}</p>${p.logo ? `<img class="hlogo" src="${esc(p.logo)}" alt="${esc(p.logoAlt)}" width="84" height="84">` : ''}<h2${this.ed(['p', p.id, p.title ? 'title' : 'name'])}>${esc(p.title || p.name)}</h2></div>
<div><p class="dek"${this.ed(['p', p.id, 'dek'])}>${esc(p.dek)}</p>
<div class="tags"><span class="tag on">${esc(p.status)}</span>${p.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div></div>
</div>`;
      case 'intro': {
        const st = (b.states || []).map((s, i) => `${i ? `<i>${i === (b.states!.length - 1) && b.states!.length > 3 ? 'or' : '→'}</i>` : ''}<span${s === 'Blocked' ? ' class="x"' : s === 'Ready' ? ' class="y"' : ''}>${esc(s)}</span>`).join('');
        return `<div class="grid"${ap}>
<div>
<h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>
${b.pull ? `<p class="pull"${this.ed(['b', p.id, b.id, 'pull'], { rich: true })}>${rich(b.pull)}</p>` : ''}
${b.verdict ? `<div class="verd" aria-label="The two headline verdicts"><span class="x">${esc(b.verdict[0])}</span><span class="y">${esc(b.verdict[1])}</span></div>` : ''}
${b.paras.map((x, i) => `<p${this.ed(['b', p.id, b.id, 'paras', i], { rich: true, list: true })}>${rich(x)}</p>`).join('\n')}
${b.states ? `<h3 style="margin-top:26px"${this.ed(['b', p.id, b.id, 'statesH'])}>${esc(b.statesH)}</h3>\n<div class="states">${st}</div>` : ''}
${b.note ? `<p class="note">${esc(fill(p, b.note, b.noteFacts || []))}</p>` : ''}
${b.plan ? `<div class="plan"><b${this.ed(['b', p.id, b.id, 'plan', 'h'])}>${esc(b.plan.h)}</b><p${this.ed(['b', p.id, b.id, 'plan', 'text'], { rich: true })}>${rich(b.plan.text)}</p></div>` : ''}
${b.chips ? `<div class="comb">${b.chips.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
</div>
<div>
<h3${this.ed(['b', p.id, b.id, 'stackH'])}>${esc(b.stackH)}</h3>
<ul class="stack">
${b.stack.map((r, i) => `<li><b${this.ed(['b', p.id, b.id, 'stack', i, 0])}>${esc(r[0])}</b><span${this.ed(['b', p.id, b.id, 'stack', i, 1])}>${esc(r[1])}</span></li>`).join('\n')}
</ul>
</div>
</div>`;
      }
      case 'arch': return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3><div class="arch">${b.lanes.map((l, idx) => `<div class="lane ${l[2] ? 'plan' : ''}"${cardAttr(`lane:${idx}`)}><div class="ll"><b${this.ed(['b', p.id, b.id, 'lanes', idx, 0])}>${esc(l[0])}</b><span${this.ed(['b', p.id, b.id, 'lanes', idx, 1])}>${esc(l[1])}</span></div><div class="bx">${l[3].map((c, ci) => `<div class="c${c[2] ? ' k' : ''}"><strong${this.ed(['b', p.id, b.id, 'lanes', idx, 3, ci, 0])}>${esc(c[0])}</strong><small${this.ed(['b', p.id, b.id, 'lanes', idx, 3, ci, 1])}>${esc(c[1])}</small></div>`).join('')}</div></div>`).join('')}</div>${b.note ? `<p class="note"${this.ed(['b', p.id, b.id, 'note'])}>${esc(b.note)}</p>` : ''}</div>`;
      case 'flow': return `<div class="full"${ap}>
${b.h ? `<h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>` : ''}
${this.flow(b.steps, '', b.itemTypos, ['b', p.id, b.id, 'steps'])}
${b.pipe ? '<div class="pipe" aria-hidden="true"><i style="left:6%;animation-delay:-4.4s"></i><i style="left:28%;animation-delay:-3.3s"></i><i style="left:50%;animation-delay:-2.2s"></i><i style="left:72%;animation-delay:-1.1s"></i><i style="left:94%"></i></div>' : ''}
${b.note ? `<p class="note"${this.ed(['b', p.id, b.id, 'note'])}>${esc(b.note)}</p>` : ''}
</div>`;
      case 'cards': return `<div class="full"${ap}>
<h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>
<div class="five">
${b.cards.map((c, idx) => `<div${cardAttr(`card:${idx}`)}><b${this.ed(['b', p.id, b.id, 'cards', idx, 0])}>${esc(c[0])}</b><span${this.ed(['b', p.id, b.id, 'cards', idx, 1])}>${esc(c[1])}</span></div>`).join('\n')}
</div>
${b.steps ? this.flow(b.steps, ' style="margin-top:14px"', b.itemTypos, ['b', p.id, b.id, 'steps']) : ''}
</div>`;
      case 'stackfull': return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3><div class="sb">${b.groups.map((g, idx) => `<div${cardAttr(`sgrp:${idx}`)}><h4${this.ed(['b', p.id, b.id, 'groups', idx, 0])}>${esc(g[0])}</h4><p>${g[1].map(x => `<span>${esc(x)}</span>`).join('')}</p></div>`).join('')}</div></div>`;
      case 'mcp': return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3><div class="mcp"><div class="mcpl"><p class="say"${this.ed(['b', p.id, b.id, 'say'])}>${esc(b.say)}</p><p class="note">Example request. The assistant chooses which tools to call.</p><p class="mcpi"${this.ed(['b', p.id, b.id, 'intro'])}>${esc(b.intro)}</p></div><ul class="tools">${b.tools.map((x, idx) => `<li${cardAttr(`tool:${idx}`)}><code>${esc(x[0])}</code><span${this.ed(['b', p.id, b.id, 'tools', idx, 1])}>${esc(x[1])}</span></li>`).join('')}</ul></div></div>`;
      case 'mix': {
        const items = String(p.facts[b.fact]?.v || '').split(' ').filter(Boolean).map(x => x.split(':'));
        const o = (i: number) => (1 - i * .11).toFixed(2);
        return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3><div class="mix"${this.mark(p, b.fact)}>${items.map(([k, n], i) => `<i style="flex:${esc(n)};--o:${o(i)}" title="${esc(k)}: ${esc(n)} files"></i>`).join('')}</div><div class="mixl">${items.map(([k, n], i) => `<span><i style="--o:${o(i)}"></i>${esc(k)} <em>${esc(n)}</em></span>`).join('')}</div><p class="note">${esc(fill(p, b.note, [b.fact]))}</p></div>`;
      }
      case 'stats': return `<div class="full two"${ap}>
<div>
${this.stats(p, b.left)}
</div>
<dl class="facts">${b.facts.map(k => p.facts[k] ? `<div${this.o.marks ? ` data-card="${esc(`fact:${k}`)}"` : ''}${typoStyle(p.facts[k].typo)}><dt>${esc(p.facts[k].l)}</dt><dd${this.mark(p, k)}>${this.val(p, k)}</dd></div>` : '').join('')}</dl>
</div>`;
      case 'gallery': return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>
<div class="gal" tabindex="0" aria-label="${esc(b.h)}, scroll sideways">${b.items.map((g, idx) => `<figure${cardAttr(`pic:${idx}`)}><img src="${esc(g.src)}" alt="${esc(g.alt)}" width="${g.w}" height="${g.h}" loading="lazy"><figcaption${this.ed(['b', p.id, b.id, 'items', idx, 'cap'])}>${esc(g.cap)}</figcaption></figure>`).join('')}</div>
${b.note ? `<p class="note"${this.ed(['b', p.id, b.id, 'note'])}>${esc(b.note)}</p>` : ''}</div>`;
      case 'matrix': return `<div class="full"${ap}><h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>
<div class="mxw"><div class="mxh2"><span></span><div>${b.cols.map(x => `<em>${esc(x)}</em>`).join('')}</div></div>
<div class="mxr"><div class="mxl">${b.rows.map(x => `<b>${esc(x)}</b>`).join('')}</div><img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.iw}" height="${b.ih}" loading="lazy"></div></div>
${b.note ? `<p class="note"${this.ed(['b', p.id, b.id, 'note'])}>${esc(b.note)}</p>` : ''}</div>`;
      case 'picture': return `<figure class="full pic"${ap}>${b.src ? `<img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.w || ''}" height="${b.h || ''}" loading="lazy">` : ''}${b.cap ? `<figcaption class="note"${this.ed(['b', p.id, b.id, 'cap'])}>${esc(b.cap)}</figcaption>` : ''}</figure>`;
      case 'screens': {
        /* Plates are numbered through the spread, so a second screens block carries on where the first stopped. */
        const before = p.blocks.slice(0, p.blocks.indexOf(b)).reduce((n, x) => n + (x.t === 'screens' ? x.items.length : 0), 0);
        return `<div class="full plates${p.theme.dark ? ' dk' : ''}"${ap}>${b.h ? `<h3${this.ed(['b', p.id, b.id, 'h'])}>${esc(b.h)}</h3>` : ''}
${b.items.map((s, i) => s.src ? plateHtml(s, before + i + 1, {
          title: this.o.edit ? `<span${this.ed(['b', p.id, b.id, 'items', i, 'title'])}>${esc(s.title)}</span>` : esc(s.title),
          text: s.text ? (this.o.edit ? `<span${this.ed(['b', p.id, b.id, 'items', i, 'text'], { rich: true })}>${rich(s.text)}</span>` : rich(s.text)) : '',
          when: esc([s.from && s.on ? (s.added ? `From ${s.from}, added ${dLabel(s.on)}.` : `Captured from ${s.from}, ${dLabel(s.on)}.`) : '', s.sample ? `Shows ${s.sample}.` : ''].filter(Boolean).join(' ')),
          attr: this.o.marks ? ` data-card="pic:${i}"` : '', typo: b.itemTypos?.[`pic:${i}`]
        }) : '').join('\n')}
${b.note ? `<p class="note"${this.ed(['b', p.id, b.id, 'note'])}>${esc(b.note)}</p>` : ''}</div>`;
      }
      case 'text': return `<div class="full"${ap}>${b.paras.map((x, i) => `<p${this.ed(['b', p.id, b.id, 'paras', i], { rich: true, list: true })}>${rich(x)}</p>`).join('')}</div>`;
      case 'pull': return `<div class="full"${ap}><p class="pull"${this.ed(['b', p.id, b.id, 'pull'], { rich: true })}>${rich(b.pull)}</p>${b.cite ? `<p class="note"${this.ed(['b', p.id, b.id, 'cite'])}>${esc(b.cite)}</p>` : ''}</div>`;
      case 'graph': return this.renderGraph(b, ap);
      case 'links': return `<div class="links"${ap}>${this.links(p, b.items, b.itemTypos)}</div>`;
    }
  }

  private renderGraph(b: Extract<Block, { t: 'graph' }>, ap: string): string {
    const LAYER_ORDER = ['client', 'api', 'core', 'data', 'ops'];
    const LAYER_TITLE: Record<string, string> = { client: 'Client', api: 'API', core: 'Core', data: 'Data', ops: 'Ops' };
    const nodes = (b.nodes || []).slice(0, 12);
    const edges = (b.edges || []).slice(0, 20);
    const hubs = (b.hubs || []).slice(0, 6);

    /* Arrange subsystems in horizontal architectural tiers for a clean layered SVG dependency graph. */
    const grouped = new Map<string, typeof nodes>();
    for (const n of nodes) {
      const k = LAYER_ORDER.includes(n.layer) ? n.layer : 'core';
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k)!.push(n);
    }
    const tiers = LAYER_ORDER.filter(k => grouped.has(k));
    const W = 860, padX = 24, padY = 22, nodeW = 178, nodeH = 58, rowGap = 44;
    const H = Math.max(130, padY * 2 + tiers.length * nodeH + Math.max(0, tiers.length - 1) * rowGap);
    const pos = new Map<string, { x: number; y: number; cx: number; cy: number }>();

    tiers.forEach((tier, rIdx) => {
      const row = grouped.get(tier)!;
      const y = padY + rIdx * (nodeH + rowGap);
      const count = row.length;
      const avail = W - padX * 2;
      const gap = count > 1 ? Math.min(24, Math.max(10, (avail - count * nodeW) / (count - 1))) : 0;
      const actualW = Math.min(nodeW, count > 0 ? Math.floor((avail - gap * (count - 1)) / count) : nodeW);
      const totalW = count * actualW + Math.max(0, count - 1) * gap;
      const startX = Math.round((W - totalW) / 2);
      row.forEach((n, cIdx) => {
        const x = Math.round(startX + cIdx * (actualW + gap));
        pos.set(n.id, { x, y, cx: Math.round(x + actualW / 2), cy: Math.round(y + nodeH / 2) });
      });
    });

    const maxW = Math.max(...edges.map(e => e.weight), 1);
    const markerId = `cg-arr-${esc(b.id)}`;
    const edgeSvg = edges.map(e => {
      const a = pos.get(e.from), c = pos.get(e.to);
      if (!a || !c) return '';
      const down = c.y > a.y;
      const sameRow = a.y === c.y;
      const sy = sameRow ? a.cy : down ? a.y + nodeH : a.y;
      const ty = sameRow ? c.cy : down ? c.y - 3 : c.y + nodeH + 3;
      const midY = sameRow ? a.y - 22 : Math.round((sy + ty) / 2);
      const d = sameRow
        ? `M ${a.cx} ${a.y} Q ${Math.round((a.cx + c.cx) / 2)} ${midY} ${c.cx} ${c.y - 2}`
        : `M ${a.cx} ${sy} C ${a.cx} ${midY}, ${c.cx} ${midY}, ${c.cx} ${ty}`;
      const sw = (1.1 + (e.weight / maxW) * 1.9).toFixed(1);
      const op = (0.35 + (e.weight / maxW) * 0.55).toFixed(2);
      return `<path class="cg-edge" d="${d}" stroke-width="${sw}" opacity="${op}" marker-end="url(#${markerId})"><title>${esc(e.from)} → ${esc(e.to)} (${e.weight} imports)</title></path>`;
    }).join('');

    const nodeSvg = tiers.flatMap(tier => {
      const row = grouped.get(tier)!;
      const count = row.length;
      const avail = W - padX * 2;
      const gap = count > 1 ? Math.min(24, Math.max(10, (avail - count * nodeW) / (count - 1))) : 0;
      const actualW = Math.min(nodeW, count > 0 ? Math.floor((avail - gap * (count - 1)) / count) : nodeW);
      return row.map((n, idx) => {
        const pt = pos.get(n.id)!;
        const lbl = n.label.length > 20 ? n.label.slice(0, 19) + '…' : n.label;
        const meta = `${LAYER_TITLE[tier] || tier} · ${n.files} ${n.files === 1 ? 'file' : 'files'}`;
        const nIdx = nodes.indexOf(n);
        const ca = this.o.marks && nIdx >= 0 ? ` data-card="node:${nIdx}"` : '';
        return `<g class="cg-node${idx === 0 ? ' k' : ''}"${ca} transform="translate(${pt.x},${pt.y})">
          <rect width="${actualW}" height="${nodeH}" rx="7"/>
          <text class="cg-k" x="11" y="20">${esc(meta)}</text>
          <text class="cg-l" x="11" y="42">${esc(lbl)}</text>
        </g>`;
      });
    }).join('');

    const badge = b.mode === 'graphify-native' ? 'GRAPHIFY' : b.mode === 'archify-native' ? 'ARCHIFY' : 'EXTRACTED';
    const hubsHtml = hubs.length
      ? `<div class="cg-hubs"><h4>Central hub modules</h4><ul>${hubs.map((h, hi) => `<li${this.o.marks ? ` data-card="hub:${hi}"` : ''}><code>${esc(h.path)}</code><span>${h.inDegree} ${h.inDegree === 1 ? 'import' : 'imports'}</span></li>`).join('')}</ul></div>`
      : '';

    return `<div class="full"${ap}>
<h3>${esc(b.h)}</h3>
<div class="cgraph">
  <div class="cg-head">
    <span class="cg-tag">${esc(badge)}</span>
    <span class="cg-ref">${esc(b.ref || 'repository graph')}</span>
    <span class="cg-cnt">${nodes.length} subsystems · ${edges.length} links</span>
  </div>
  ${nodes.length ? `<div class="cg-svg"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.h)}: ${nodes.length} subsystems and ${edges.length} dependency links">
    <defs><marker id="${markerId}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L7 4 L0 7 z" class="cg-arr"/></marker></defs>
    ${edgeSvg}
    ${nodeSvg}
  </svg></div>` : '<p class="note" style="padding:14px">No subsystems recorded yet.</p>'}
  ${hubsHtml}
</div>
${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
</div>`;
  }

  private flow(steps: [string, string, (0 | 1)?][], attr = '', itemTypos?: Record<string, CardTypo>, at: (string | number)[] = []): string {
    const ed = (i: number, k: number) => at.length ? this.ed([...at, i, k]) : '';
    return `<div class="flow"${attr}>
${steps.map((s, i) => `${i ? '<div class="a">→</div>\n' : ''}<div class="n${s[2] ? ' k' : ''}"${this.o.marks ? ` data-card="step:${i}"` : ''}${typoStyle(itemTypos?.[`step:${i}`])}><b${ed(i, 0)}>${esc(s[0])}</b><span${ed(i, 1)}>${esc(s[1])}</span></div>`).join('')}
</div>`;
  }

  private stats(p: Project, parts: StatPart[]): string {
    let h3s = 0;
    const H = (h: string) => `<h3${h3s++ ? ' style="margin-top:26px"' : ''}>${esc(h)}</h3>`;
    return parts.map(s => {
      switch (s.k) {
        case 'profile': {
          const tot = s.facts.map(k => String(p.facts[k]?.v || '0 of 0').split(' of ').map(Number));
          const max = Math.max(...tot.map(x => x[1]), 1);
          return `${H(s.h)}
<div class="stk">
${s.facts.map((k, i) => `<div class="r"><b>${esc(p.facts[k].l)}</b><div class="t" style="--w:${+(tot[i][1] / max * 100).toFixed(1)}"><i style="--f:${+(tot[i][0] / (tot[i][1] || 1) * 100).toFixed(1)}"></i></div><em${this.mark(p, k)}>${this.val(p, k)}</em></div>`).join('\n')}
</div>
${s.note ? `<p class="note">${esc(fill(p, s.note, s.facts))}</p>` : ''}`;
        }
        case 'bars': {
          const bars = String(p.facts[s.fact]?.v || '').split(' ').map(x => x.split(':'));
          const mx = Math.max(...bars.map(x => +x[1]), 1);
          return `${H(s.h)}
<div class="bars" style="height:120px"${this.mark(p, s.fact)}>${bars.map(x => `<div class="b${+x[1] ? '' : ' z'}" style="--h:${Math.round(+x[1] / mx * 100)}"><em>${esc(x[1])}</em><i></i></div>`).join('')}</div>
<div class="lab">${bars.map(x => `<span>${esc(x[0])}</span>`).join('')}</div>`;
        }
        case 'heat': case 'area': return `${H(s.h)}
<div class="chart" data-chart="${s.k}" data-series="${esc(p.id + '.' + s.fact)}"${this.mark(p, s.fact)}></div>`;
        case 'note': {
          const keys = parts.flatMap(x => 'fact' in x && x.k !== 'bars' ? [x.fact] : []);
          return `<p class="note">${esc(fill(p, s.text, s.facts || keys))}</p>`;
        }
        case 'list': return `${H(s.h)}
<ul class="stack">
${s.rows.map(r => `<li><b>${esc(r[0])}</b><span>${esc(r[1])}</span></li>`).join('\n')}
</ul>`;
        case 'heading': return `${H(s.h)}${s.note ? `<p class="note" style="margin-top:0">${esc(s.note)}</p>` : ''}`;
      }
    }).join('\n');
  }

  private links(p: Project, items: [string, string][], itemTypos?: Record<string, CardTypo>): string {
    const o = this.site.order, i = o.indexOf(p.id);
    const next = i < o.length - 1 ? [`#${o[i + 1]}`, `Next: ${this.P(o[i + 1]).name} →`] : ['#about', 'Next: About →'];
    const all: [string, string][] = [...items.map(([l, h]) => [h, l] as [string, string]), next as [string, string]];
    if (!items.length && i > 0) all.push([`#${o[i - 1]}`, `← ${this.P(o[i - 1]).name}`]);
    all.push(['#contents', 'Contents']);
    return all.map(([h, l], k) => `<a${k ? '' : ' class="go"'}${this.o.marks && k < items.length ? ` data-card="link:${k}"` : ''}${k < items.length ? typoStyle(itemTypos?.[`link:${k}`]) : ''} href="${esc(h)}">${esc(l)}</a>`).join('');
  }

  about(): string {
    const a = this.site.about, now = Number(this.o.buildDate.slice(0, 4));
    const fact = (k: string) => a.facts[k];
    const mark = (k: string) => this.o.marks && a.facts[k] ? ` data-fact="${esc('about.' + k)}" data-tier="${a.facts[k].tier}"` : '';
    /* The 3D intro's opening line. Its numbers are facts, said in the facts' own labels, so it can't claim more than they do. */
    const lower = (l: string) => /^[A-Z][a-z]/.test(l) ? l[0].toLowerCase() + l.slice(1) : l;
    const intro = (a.intro || []).filter(fact).map(k => `<span${mark(k)}>${esc(fmt(fact(k).v))}</span> ${esc(lower(fact(k).l))}. `).join('');
    const from = Math.min(...a.career.map(c => c.start)), to = now + 1, span = to - from;
    const pct = (y: number) => ((y - from) / span * 100).toFixed(2);
    const years: number[] = []; for (let y = from; y <= now; y += 2) years.push(y);
    const code = a.elsewhere.find(r => r[0] === 'Code')?.[1];
    const ac = (k: string) => (this.o.marks ? ` data-about-card="${esc(k)}"` : '') + typoStyle(a.typos?.[k]);
    return `<section class="sp t-about lp" id="about" data-label="About">
<div class="swarm-runway" id="swarm-runway" data-owner="${esc(this.site.owner)}" data-line="${esc(a.h2)}" data-kicker="${esc(a.kicker)}" data-role="${esc(a.role)} · ${esc(a.employer)}">
<div class="swarm-sticky">
<div class="swarm-canvas-wrap" id="swarm-canvas-wrap" aria-hidden="true"></div>
<div class="swarm-hud">
<div class="swarm-beat swarm-beat-1" id="swarm-beat-1">
<p class="swarm-kicker">${esc(a.kicker)} · ${esc(a.team)}</p>
<p class="swarm-signal-line">${intro}Move to fracture the signal.</p>
</div>
<div class="swarm-beat swarm-beat-2" id="swarm-beat-2">
<p class="swarm-role-line">${esc(a.role)} · ${esc(a.employer)}</p>
<p class="swarm-quote">${esc(a.h2)}</p>
</div>
<div class="swarm-dock" role="region" aria-label="Intro controls">
<span class="swarm-progress-track" aria-hidden="true"><i id="swarm-progress-fill"></i></span>
<span class="swarm-cue" id="swarm-cue">Scroll to resolve</span>
<button type="button" class="swarm-btn" id="swarm-pulse">Send pulse</button>
<button type="button" class="swarm-btn swarm-btn-primary" id="swarm-skip">Skip intro</button>
</div>
</div>
</div>
</div>
<div class="about-body" id="about-body">
<div class="wrap">
<div class="hero">
<div class="hi"${ac('hero')}>
<p class="rec"><i aria-hidden="true"></i>${esc(a.kicker)}</p>
<h1>${esc(this.site.owner)}</h1>
<p class="role">${esc(a.role)} · ${esc(a.employer)}</p>
<p class="say"${this.ed(['a', 'h2'])}>${esc(a.h2)}</p>
<p class="lede"${this.ed(['a', 'lede'], { rich: true })}>${rich(a.lede)}</p>
<p class="where">${esc(a.location)} · ${esc(a.team)}</p>
<div class="cta"><a class="go" href="#contents">See the work</a>${this.o.resume ? `<a href="${esc(this.o.resume)}">${this.o.resume.endsWith('.pdf') ? 'Résumé (PDF)' : 'Résumé'}</a>` : ''}${code ? `<a href="${esc(code)}">GitHub</a>` : ''}<a href="#career">Career</a><button type="button" class="replay-btn" id="swarm-replay">Replay intro</button></div>
</div>
<figure class="scrub">
<figcaption><span>Career</span><span>${from} to now</span></figcaption>
<div class="track">
${a.career.slice().reverse().map(c => `<div class="lane"><b>${esc(c.where)}</b><div class="rail"><i style="left:${pct(c.start)}%;width:${(+pct(c.end ?? to) - +pct(c.start)).toFixed(2)}%"></i></div></div>`).join('\n')}
<div class="lane ticks"><b></b><div class="rail">${years.map(y => `<em style="left:${pct(y)}%">${y}</em>`).join('')}</div></div>
<div class="over" aria-hidden="true"><div class="head" style="left:${(((now + (Number(this.o.buildDate.slice(5, 7)) - .5) / 12) - from) / span * 100).toFixed(2)}%"></div></div>
</div>
<p class="cap">One bar for each employer. The blue line is ${esc(dLabel(this.o.buildDate))}.</p>
</figure>
</div>
<dl class="stats">${a.stats.map(k => fact(k) ? `<div${this.o.marks ? ` data-about-card="${esc(`fact:${k}`)}"` : ''}${typoStyle(fact(k).typo)}><dd${mark(k)}>${esc(fmt(fact(k).v))}</dd><dt>${esc(fact(k).l)}</dt></div>` : '').join('')}</dl>
<div class="field"${ac('story')}>
<p class="kick"${this.ed(['a', 'story', 'h'])}>${esc(a.story.h)}</p>
<h2${this.ed(['a', 'story', 'title'])}>${esc(a.story.title)}</h2>
<ol>${a.story.steps.map(([k, v], idx) => `<li${ac(`story:${idx}`)}><b${this.ed(['a', 'story', 'steps', idx, 0])}>${esc(k)}</b><span${this.ed(['a', 'story', 'steps', idx, 1], { rich: true })}>${rich(v)}</span></li>`).join('')}</ol>
</div>
<div class="half">
<div${ac('paras')}>
<p class="kick">The other half</p>
${a.paras.map((x, i) => `<p${this.ed(['a', 'paras', i], { rich: true, list: true })}>${rich(x)}</p>`).join('\n')}
</div>
<ul class="tiles">${this.site.order.map(id => { const p = this.P(id); return `<li><a class="tile ${p.theme.cls}" href="#${esc(id)}"><span class="no">No. ${this.no(id)}</span><span class="nm">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : ''}${esc(p.name)}</span><span class="ds">${esc(p.toc)}</span><span class="st">${esc(p.tocStatus || p.status)}</span></a></li>`; }).join('')}</ul>
</div>
<div class="career" id="career">
<p class="kick">Career</p>
<ol>${a.career.map((c, idx) => `<li${ac(`career:${idx}`)}><time${this.ed(['a', 'career', idx, 'when'])}>${esc(c.when)}</time><div><h3${this.ed(['a', 'career', idx, 'where'])}>${esc(c.where)}</h3><p class="rl"${this.ed(['a', 'career', idx, 'role'])}>${esc(c.role)}</p><ul>${c.points.map((x, pi) => `<li${this.ed(['a', 'career', idx, 'points', pi], { rich: true, list: true })}>${rich(x)}</li>`).join('')}</ul></div></li>`).join('')}</ol>
</div>
<div class="skills"${ac('works')}>
<p class="kick">Works with</p>
<dl>${a.works.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v.map(x => `<span>${esc(x)}</span>`).join('')}</dd></div>`).join('')}</dl>
</div>
<div class="contact">
<div>
<p class="kick">Elsewhere</p>
<ul>${a.elsewhere.map(([label, addr, , ph, after], idx) => {
  const ea = ac(`elsewhere:${idx}`);
  if (label === 'Résumé' && this.o.resume) return `<li${ea}><b>${esc(label)}</b><span><a href="${esc(this.o.resume)}">${esc(this.o.resume)}</a>${esc(after)}</span></li>`;
  if (addr) {
    const href = addr.includes('@') && !/^(https?:|mailto:)/.test(addr) ? `mailto:${addr}` : addr;
    return `<li${ea}><b>${esc(label)}</b><span><a href="${esc(href)}">${esc(addr.replace(/^https?:\/\//, '').replace(/^mailto:/, ''))}</a></span></li>`;
  }
  return `<li${ea}><b>${esc(label)}</b><span><span class="ph">${esc(ph)}</span>${esc(after)}</span></li>`;
}).join('')}</ul>
</div>
<p class="vow"${ac('vow')}>${esc(a.vow || 'Every number on this site names its source. A claim is either observed, or it isn’t made.')}</p>
</div>${this.o.version ? `\n<p class="vamos-colophon">${renderVamosLogoSvg(this.o.logoId || 'aperture', 16, 'vamos-mark')}<span>Set with Vamos ${esc(this.o.version)}</span></p>` : ''}
</div>
</div>
</section>`;
  }

  scripts(ids: string[]): string {
    const series: Record<string, string> = {};
    for (const id of this.site.order) {
      const p = this.P(id);
      for (const b of p.blocks) if (b.t === 'stats') for (const s of b.left) if (s.k === 'heat' || s.k === 'area') series[`${id}.${s.fact}`] = String(p.facts[s.fact].v);
    }
    return `<script>
(function(){
  var ids=${JSON.stringify(ids)};
  var secs=ids.map(function(i){return document.getElementById(i)});
  var prev=document.getElementById('prev'),next=document.getElementById('next'),pos=document.getElementById('pos');
  document.documentElement.classList.add('js');
  function show(){
    var h=(location.hash||'').slice(1), i=ids.indexOf(h); if(i<0)i=0;
    secs.forEach(function(s,k){s.classList.toggle('on',k===i)});
    var theme=(secs[i].className.match(/t-[a-z]+/)||['t-about'])[0];
    document.body.className=theme;
    pos.textContent=secs[i].getAttribute('data-label');
    prev.setAttribute('href','#'+ids[(i+ids.length-1)%ids.length]);
    next.setAttribute('href','#'+ids[(i+1)%ids.length]);
    window.scrollTo(0,0);
  }
  addEventListener('hashchange',show);
  addEventListener('keydown',function(e){
    if(e.target.closest&&e.target.closest('input,textarea,select'))return;
    if(e.key==='ArrowRight')location.hash=next.getAttribute('href');
    if(e.key==='ArrowLeft')location.hash=prev.getAttribute('href');
  });
  show();
})();
</script>
<script>
${CHARTS.replace('__SERIES__', JSON.stringify(series).replace(/</g, '\\u003c'))}
</script>
<script type="module" src="${esc(this.o.swarmSrc || '/public/about-swarm.js')}"></script>
<script type="module" src="${esc(this.o.cubeSrc || '/public/cube.js')}"></script>`;
  }
}

/* The sample's chart code, unchanged but for where the series come from. */
const CHARTS = `(function(){
  var NS='http://www.w3.org/2000/svg',uid=0;
  var S=__SERIES__;
  var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function days(k){
    var m={},keys=[];S[k].split(' ').forEach(function(p){var a=p.split(':');m[a[0]]=+a[1];keys.push(a[0])});
    var out=[],d=new Date(keys[0]+'T00:00:00Z'),e=new Date(keys[keys.length-1]+'T00:00:00Z');
    for(;d<=e;d=new Date(d.getTime()+864e5)){var iso=d.toISOString().slice(0,10);out.push({d:new Date(d),n:m[iso]||0})}
    return out;
  }
  function el(n,a,t){var x=document.createElementNS(NS,n);for(var k in a)x.setAttribute(k,a[k]);if(t!=null)x.textContent=t;return x}
  function lab(d){return d.getUTCDate()+' '+MON[d.getUTCMonth()]}
  function area(box,k){
    var ds=days(k),W=640,H=230,l=6,r=58,t=20,b=26,sum=0,pts=ds.map(function(x){sum+=x.n;return sum}),max=sum;
    var X=function(i){return l+(W-l-r)*(ds.length>1?i/(ds.length-1):0)},Y=function(v){return t+(H-t-b)*(1-v/max)};
    var id='g'+(++uid),svg=el('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'Cumulative commits rising to '+max.toLocaleString()});
    var df=el('defs',{}),g=el('linearGradient',{id:id,x1:0,y1:0,x2:0,y2:1});
    g.appendChild(el('stop',{offset:'0','stop-color':'var(--acc)','stop-opacity':'.38'}));g.appendChild(el('stop',{offset:'1','stop-color':'var(--acc)','stop-opacity':'0'}));df.appendChild(g);svg.appendChild(df);
    [0,.5,1].forEach(function(f){var y=Y(max*f);svg.appendChild(el('line',{x1:l,x2:W-r,y1:y,y2:y,class:'gr'}));if(f===.5)svg.appendChild(el('text',{x:l+2,y:y-5},Math.round(max*f).toLocaleString()))});
    var dd='M'+X(0)+' '+Y(0)+pts.map(function(v,i){return' L'+X(i).toFixed(1)+' '+Y(v).toFixed(1)}).join('');
    svg.appendChild(el('path',{d:dd+' L'+X(ds.length-1)+' '+Y(0)+' Z',fill:'url(#'+id+')',class:'ar'}));
    svg.appendChild(el('path',{d:dd,class:'ln',pathLength:1}));
    var ex=X(ds.length-1),ey=Y(max);
    svg.appendChild(el('circle',{cx:ex,cy:ey,r:9,fill:'var(--acc)','fill-opacity':'.25'}));svg.appendChild(el('circle',{cx:ex,cy:ey,r:4.5,fill:'var(--acc)'}));
    svg.appendChild(el('text',{x:ex+12,y:ey+5,class:'end'},max.toLocaleString()));
    svg.appendChild(el('text',{x:l,y:H-6},lab(ds[0].d)));svg.appendChild(el('text',{x:W-r,y:H-6,'text-anchor':'end'},lab(ds[ds.length-1].d)));
    box.appendChild(svg);
  }
  function heat(box,k){
    var ds=days(k),c=15,gap=3,off=22,top=16,max=Math.max.apply(null,ds.map(function(x){return x.n}));
    var first=(ds[0].d.getUTCDay()+6)%7,cols=Math.ceil((first+ds.length)/7),W=off+cols*(c+gap),H=top+7*(c+gap);
    var svg=el('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'Commits per day as a calendar. Busiest day '+max+' commits.'});
    svg.style.maxWidth=Math.min(Math.max(W*2.3,300),560)+'px';
    ['Mon','Wed','Fri'].forEach(function(w,i){svg.appendChild(el('text',{x:0,y:top+(i*2)*(c+gap)+11},w))});
    var lastM=-1;
    ds.forEach(function(x,i){
      var p=first+i,col=Math.floor(p/7),row=p%7,xx=off+col*(c+gap),yy=top+row*(c+gap);
      var m=x.d.getUTCMonth();if(m!==lastM&&(row===0||i===0)){svg.appendChild(el('text',{x:xx,y:10},MON[m]));lastM=m}
      var rc=el('rect',{x:xx,y:yy,width:c,height:c,rx:3,class:'hc',fill:x.n?'var(--acc)':'var(--line)','fill-opacity':x.n?(.18+.82*Math.sqrt(x.n/max)).toFixed(2):'.7'});
      rc.style.animationDelay=(col*18)+'ms';rc.style.transformOrigin=(xx+c/2)+'px '+(yy+c/2)+'px';
      rc.appendChild(el('title',{},lab(x.d)+': '+x.n+' commit'+(x.n===1?'':'s')));svg.appendChild(rc);
    });
    box.appendChild(svg);
  }
  document.querySelectorAll('[data-chart]').forEach(function(b){var k=b.getAttribute('data-series');if(S[k])(b.getAttribute('data-chart')==='heat'?heat:area)(b,k)});
})();`;

export type { Fact };
