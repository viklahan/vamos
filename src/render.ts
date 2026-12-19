/* Renders The Catalog from content/. The markup follows V's Catalog sample part for part, so the sample is
   the golden file (tests/render.test.ts). */
import { esc } from './html.ts';
import type { Block, Content, Fact, Project, Site, StatPart, Theme } from './types.ts';

export interface RenderOptions {
  /** The date shown as the build date, YYYY-MM-DD. */
  buildDate: string;
  /** Stylesheets, inline or linked. The desk links them; a build inlines them. */
  css: { shared: string; themes: Record<string, string> };
  /** Add data-fact and data-tier to every number that comes from a fact (the desk shows them as dots). */
  marks?: boolean;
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
<link rel="stylesheet" href="${esc(FONTS_LINK)}">
${css.shared}
<style>
${themes.map(themeRule).join('\n')}
</style>
${this.site.order.map(id => css.themes[id] || '').join('\n')}
</head>
<body class="t-about">
${this.bar()}
${this.about()}
${this.contents()}
${this.site.order.map(id => this.spread(id)).join('\n')}
${this.scripts(ids)}
</body>
</html>
`;
  }

  bar(): string {
    return `<header class="bar">
<div class="wrap">
<a class="home" href="#about">${esc(this.site.title)} · ${esc(this.site.owner)}</a>
<nav aria-label="Pages">
<a href="#${esc(this.site.order[this.site.order.length - 1])}" id="prev" aria-label="Previous page">← Prev</a>
<span class="pos" id="pos">About</span>
<a href="#contents" id="next" aria-label="Next page">Next →</a>
<a href="#contents">Work</a>
</nav>
</div>
</header>`;
  }

  contents(): string {
    const s = this.site, c = s.contents;
    return `<section class="sp t-shell cv" id="contents" data-label="Contents">
<div class="wrap">
<p class="mono">${esc(s.edition)} · ${esc(s.season)} · ${WORD[s.order.length] || s.order.length} works</p>
<h1>${esc(c.h1)}</h1>
<p class="lede">${esc(c.lede)}</p>
<div class="meta mono">${c.meta.map(m => `<span>${esc(m)}</span>`).join('')}<span>${esc(s.buildLabel)} · ${esc(dLabel(this.o.buildDate))}</span></div>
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
    const ap = this.o.marks ? ` data-block="${esc(b.id)}"` : '';
    switch (b.t) {
      case 'header': return `<div class="hd"${ap}>
<div><p class="mono">Catalog No. ${this.no(p.id)} · ${esc(p.kicker)}</p>${p.logo ? `<img class="hlogo" src="${esc(p.logo)}" alt="${esc(p.logoAlt)}" width="84" height="84">` : ''}<h2>${esc(p.title || p.name)}</h2></div>
<div><p class="dek">${esc(p.dek)}</p>
<div class="tags"><span class="tag on">${esc(p.status)}</span>${p.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div></div>
</div>`;
      case 'intro': {
        const st = (b.states || []).map((s, i) => `${i ? `<i>${i === (b.states!.length - 1) && b.states!.length > 3 ? 'or' : '→'}</i>` : ''}<span${s === 'Blocked' ? ' class="x"' : s === 'Ready' ? ' class="y"' : ''}>${esc(s)}</span>`).join('');
        return `<div class="grid"${ap}>
<div>
<h3>${esc(b.h)}</h3>
${b.pull ? `<p class="pull">${esc(b.pull)}</p>` : ''}
${b.verdict ? `<div class="verd" aria-label="The two headline verdicts"><span class="x">${esc(b.verdict[0])}</span><span class="y">${esc(b.verdict[1])}</span></div>` : ''}
${b.paras.map(x => `<p>${esc(x)}</p>`).join('\n')}
${b.states ? `<h3 style="margin-top:26px">${esc(b.statesH)}</h3>\n<div class="states">${st}</div>` : ''}
${b.note ? `<p class="note">${esc(fill(p, b.note, b.noteFacts || []))}</p>` : ''}
${b.plan ? `<div class="plan"><b>${esc(b.plan.h)}</b><p>${esc(b.plan.text)}</p></div>` : ''}
${b.chips ? `<div class="comb">${b.chips.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
</div>
<div>
<h3>${esc(b.stackH)}</h3>
<ul class="stack">
${b.stack.map(r => `<li><b>${esc(r[0])}</b><span>${esc(r[1])}</span></li>`).join('\n')}
</ul>
</div>
</div>`;
      }
      case 'arch': return `<div class="full"${ap}><h3>${esc(b.h)}</h3><div class="arch">${b.lanes.map(l => `<div class="lane ${l[2] ? 'plan' : ''}"><div class="ll"><b>${esc(l[0])}</b><span>${esc(l[1])}</span></div><div class="bx">${l[3].map(c => `<div class="c${c[2] ? ' k' : ''}"><strong>${esc(c[0])}</strong><small>${esc(c[1])}</small></div>`).join('')}</div></div>`).join('')}</div>${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}</div>`;
      case 'flow': return `<div class="full"${ap}>
${b.h ? `<h3>${esc(b.h)}</h3>` : ''}
${this.flow(b.steps)}
${b.pipe ? '<div class="pipe" aria-hidden="true"><i style="left:6%;animation-delay:-4.4s"></i><i style="left:28%;animation-delay:-3.3s"></i><i style="left:50%;animation-delay:-2.2s"></i><i style="left:72%;animation-delay:-1.1s"></i><i style="left:94%"></i></div>' : ''}
${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
</div>`;
      case 'cards': return `<div class="full"${ap}>
<h3>${esc(b.h)}</h3>
<div class="five">
${b.cards.map(c => `<div><b>${esc(c[0])}</b><span>${esc(c[1])}</span></div>`).join('\n')}
</div>
${b.steps ? this.flow(b.steps, ' style="margin-top:14px"') : ''}
</div>`;
      case 'stackfull': return `<div class="full"${ap}><h3>${esc(b.h)}</h3><div class="sb">${b.groups.map(g => `<div><h4>${esc(g[0])}</h4><p>${g[1].map(x => `<span>${esc(x)}</span>`).join('')}</p></div>`).join('')}</div></div>`;
      case 'mcp': return `<div class="full"${ap}><h3>${esc(b.h)}</h3><div class="mcp"><div class="mcpl"><p class="say">${esc(b.say)}</p><p class="note">Example request. The assistant chooses which tools to call.</p><p class="mcpi">${esc(b.intro)}</p></div><ul class="tools">${b.tools.map(x => `<li><code>${esc(x[0])}</code><span>${esc(x[1])}</span></li>`).join('')}</ul></div></div>`;
      case 'mix': {
        const items = String(p.facts[b.fact]?.v || '').split(' ').filter(Boolean).map(x => x.split(':'));
        const o = (i: number) => (1 - i * .11).toFixed(2);
        return `<div class="full"${ap}><h3>${esc(b.h)}</h3><div class="mix"${this.mark(p, b.fact)}>${items.map(([k, n], i) => `<i style="flex:${esc(n)};--o:${o(i)}" title="${esc(k)}: ${esc(n)} files"></i>`).join('')}</div><div class="mixl">${items.map(([k, n], i) => `<span><i style="--o:${o(i)}"></i>${esc(k)} <em>${esc(n)}</em></span>`).join('')}</div><p class="note">${esc(fill(p, b.note, [b.fact]))}</p></div>`;
      }
      case 'stats': return `<div class="full two"${ap}>
<div>
${this.stats(p, b.left)}
</div>
<dl class="facts">${b.facts.map(k => p.facts[k] ? `<div><dt>${esc(p.facts[k].l)}</dt><dd${this.mark(p, k)}>${this.val(p, k)}</dd></div>` : '').join('')}</dl>
</div>`;
      case 'gallery': return `<div class="full"${ap}><h3>${esc(b.h)}</h3>
<div class="gal" tabindex="0" aria-label="${esc(b.h)}, scroll sideways">${b.items.map(g => `<figure><img src="${esc(g.src)}" alt="${esc(g.alt)}" width="${g.w}" height="${g.h}" loading="lazy"><figcaption>${esc(g.cap)}</figcaption></figure>`).join('')}</div>
${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}</div>`;
      case 'matrix': return `<div class="full"${ap}><h3>${esc(b.h)}</h3>
<div class="mxw"><div class="mxh2"><span></span><div>${b.cols.map(x => `<em>${esc(x)}</em>`).join('')}</div></div>
<div class="mxr"><div class="mxl">${b.rows.map(x => `<b>${esc(x)}</b>`).join('')}</div><img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.iw}" height="${b.ih}" loading="lazy"></div></div>
${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}</div>`;
      case 'picture': return `<figure class="full pic"${ap}>${b.src ? `<img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.w || ''}" height="${b.h || ''}" loading="lazy">` : ''}${b.cap ? `<figcaption class="note">${esc(b.cap)}</figcaption>` : ''}</figure>`;
      case 'text': return `<div class="full"${ap}>${b.paras.map(x => `<p>${esc(x)}</p>`).join('')}</div>`;
      case 'pull': return `<div class="full"${ap}><p class="pull">${esc(b.pull)}</p>${b.cite ? `<p class="note">${esc(b.cite)}</p>` : ''}</div>`;
      case 'links': return `<div class="links"${ap}>${this.links(p, b.items)}</div>`;
    }
  }

  private flow(steps: [string, string, (0 | 1)?][], attr = ''): string {
    return `<div class="flow"${attr}>
${steps.map((s, i) => `${i ? '<div class="a">→</div>\n' : ''}<div class="n${s[2] ? ' k' : ''}"><b>${esc(s[0])}</b><span>${esc(s[1])}</span></div>`).join('')}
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

  private links(p: Project, items: [string, string][]): string {
    const o = this.site.order, i = o.indexOf(p.id);
    const next = i < o.length - 1 ? [`#${o[i + 1]}`, `Next: ${this.P(o[i + 1]).name} →`] : ['#about', 'Next: About →'];
    const all: [string, string][] = [...items.map(([l, h]) => [h, l] as [string, string]), next as [string, string]];
    if (!items.length && i > 0) all.push([`#${o[i - 1]}`, `← ${this.P(o[i - 1]).name}`]);
    all.push(['#contents', 'Contents']);
    return all.map(([h, l], k) => `<a${k ? '' : ' class="go"'} href="${esc(h)}">${esc(l)}</a>`).join('');
  }

  about(): string {
    const a = this.site.about, now = Number(this.o.buildDate.slice(0, 4));
    const fact = (k: string) => a.facts[k];
    const mark = (k: string) => this.o.marks && a.facts[k] ? ` data-fact="${esc('about.' + k)}" data-tier="${a.facts[k].tier}"` : '';
    const from = Math.min(...a.career.map(c => c.start)), to = now + 1, span = to - from;
    const pct = (y: number) => ((y - from) / span * 100).toFixed(2);
    const years: number[] = []; for (let y = from; y <= now; y += 2) years.push(y);
    const code = a.elsewhere.find(r => r[0] === 'Code')?.[1];
    return `<section class="sp t-about lp" id="about" data-label="About">
<div class="swarm-runway" id="swarm-runway" data-owner="${esc(this.site.owner)}" data-line="${esc(a.h2)}" data-kicker="${esc(a.kicker)}" data-role="${esc(a.role)} · ${esc(a.employer)}">
<div class="swarm-sticky">
<div class="swarm-canvas-wrap" id="swarm-canvas-wrap" aria-hidden="true"></div>
<div class="swarm-hud">
<div class="swarm-beat swarm-beat-1" id="swarm-beat-1">
<p class="swarm-kicker">${esc(a.kicker)} · ${esc(a.team)}</p>
<p class="swarm-signal-line">15,000 live devices. 3,000 traced on one site. Move to fracture the signal.</p>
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
<div class="hi">
<p class="rec"><i aria-hidden="true"></i>${esc(a.kicker)}</p>
<h1>${esc(this.site.owner)}</h1>
<p class="role">${esc(a.role)} · ${esc(a.employer)}</p>
<p class="say">${esc(a.h2)}</p>
<p class="lede">${esc(a.lede)}</p>
<p class="where">${esc(a.location)} · ${esc(a.team)}</p>
<div class="cta"><a class="go" href="#contents">See the work</a>${code ? `<a href="${esc(code)}">GitHub</a>` : ''}<a href="#career">Career</a><button type="button" class="replay-btn" id="swarm-replay">Replay intro</button></div>
</div>
<figure class="scrub">
<figcaption><span>Career</span><span>${from} to now</span></figcaption>
<div class="track">
${a.career.slice().reverse().map(c => `<div class="lane"><b>${esc(c.where)}</b><div class="rail"><i style="left:${pct(c.start)}%;width:${(+pct(c.end ?? to) - +pct(c.start)).toFixed(2)}%"></i></div></div>`).join('\n')}
<div class="lane ticks"><b></b><div class="rail">${years.map(y => `<em style="left:${pct(y)}%">${y}</em>`).join('')}</div></div>
<div class="over" aria-hidden="true"><div class="head" style="left:${(((now + (Number(this.o.buildDate.slice(5, 7)) - .5) / 12) - from) / span * 100).toFixed(2)}%"></div></div>
</div>
<p class="cap">One bar for each employer. The red line is ${esc(dLabel(this.o.buildDate))}.</p>
</figure>
</div>
<dl class="stats">${a.stats.map(k => fact(k) ? `<div><dd${mark(k)}>${esc(fmt(fact(k).v))}</dd><dt>${esc(fact(k).l)}</dt></div>` : '').join('')}</dl>
<div class="field">
<p class="kick">${esc(a.story.h)}</p>
<h2>${esc(a.story.title)}</h2>
<ol>${a.story.steps.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ol>
</div>
<div class="half">
<div>
<p class="kick">The other half</p>
${a.paras.map(x => `<p>${esc(x)}</p>`).join('\n')}
</div>
<ul class="tiles">${this.site.order.map(id => { const p = this.P(id); return `<li><a class="tile ${p.theme.cls}" href="#${esc(id)}"><span class="no">No. ${this.no(id)}</span><span class="nm">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : ''}${esc(p.name)}</span><span class="ds">${esc(p.toc)}</span><span class="st">${esc(p.tocStatus || p.status)}</span></a></li>`; }).join('')}</ul>
</div>
<div class="career" id="career">
<p class="kick">Career</p>
<ol>${a.career.map(c => `<li><time>${esc(c.when)}</time><div><h3>${esc(c.where)}</h3><p class="rl">${esc(c.role)}</p><ul>${c.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></li>`).join('')}</ol>
</div>
<div class="skills">
<p class="kick">Works with</p>
<dl>${a.works.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v.map(x => `<span>${esc(x)}</span>`).join('')}</dd></div>`).join('')}</dl>
</div>
<div class="contact">
<div>
<p class="kick">Elsewhere</p>
<ul>${a.elsewhere.map(([label, addr, , ph, after]) => `<li><b>${esc(label)}</b><span>${addr ? `<a href="${esc(addr)}">${esc(addr.replace(/^https?:\/\//, ''))}</a>` : `<span class="ph">${esc(ph)}</span>${esc(after)}`}</span></li>`).join('')}</ul>
</div>
<p class="vow">${esc(a.vow || 'Every number on this site names its source. A claim is either observed, or it isn’t made.')}</p>
</div>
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
<script type="module" src="/public/about-swarm.js"></script>`;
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
