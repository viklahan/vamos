/* The résumé (vamos.spec.md, 6.2): the same facts as the site, laid out for a recruiter and printed to PDF by a
   browser. It never shows a fact that holds back publish, even in a draft build. */
import { esc } from './html.ts';
import { dLabel, fmt, themeRule } from './render.ts';
import type { Content, Fact, Project } from './types.ts';

const OK = (f?: Fact) => !!f && (f.tier === 'OBSERVED' || f.tier === 'DERIVED') && (typeof f.v === 'number' || /^[$\d][\d,.$%+ ]*$/.test(String(f.v)));

/** Up to three numbers for a project: its own pick (resume), else the first of its facts grid that pass. */
export function topFacts(p: Project, held: (p: Project, k: string) => boolean): string[] {
  const grid = p.blocks.flatMap(b => b.t === 'stats' ? b.facts : []);
  /* By default an age ("Days old") is left out: on a résumé it reads as a weakness, not a fact about the work. */
  const pick = p.resume?.length ? p.resume.filter(k => OK(p.facts[k]) && !held(p, k)) : grid.filter(k => OK(p.facts[k]) && !held(p, k) && p.facts[k].src.calc !== 'days');
  return pick.slice(0, 3);
}

/** "Source: repository history and repository file list, read 19 Dec 2026." A worked-out fact speaks for the
 *  fact it was worked out from. */
export function sourceNote(p: Project, keys: string[]): string {
  const at = new Map<string, Set<string>>();
  const walk = (k: string, depth = 0) => {
    const f = p.facts[k]; if (!f || depth > 4) return;
    if (f.tier === 'DERIVED' && f.src.from?.length) return f.src.from.forEach(x => walk(x, depth + 1));
    const label = f.src.label || (f.src.k === 'v' ? 'my own word' : f.src.k === 'mcp' ? 'the MCP server’s tool list' : f.src.ref);
    if (label && f.read) { if (!at.has(f.read)) at.set(f.read, new Set()); at.get(f.read)!.add(label); }
  };
  keys.forEach(k => walk(k));
  const and = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  const parts = [...at].sort().map(([d, ls]) => `${and([...ls])}, read ${dLabel(d)}`);
  return parts.length ? `Source: ${parts.join('; ')}.` : '';
}

export interface ResumeOptions { buildDate: string; fontsHref: string; site?: string; held: (p: Project, k: string) => boolean; aboutHeld: (k: string) => boolean }

export function resume(c: Content, o: ResumeOptions): string {
  const s = c.site, a = s.about;
  const links = a.elsewhere.filter(([, addr, tier]) => addr && tier !== 'BUILD').map(([label, addr]) => {
    const href = /^[^@\s:/]+@[^@\s/]+$/.test(addr) ? 'mailto:' + addr : addr;
    return `<a href="${esc(href)}"><b>${esc(label)}</b> ${esc(addr.replace(/^https?:\/\/(www\.)?|^mailto:/, '').replace(/\/$/, ''))}</a>`;
  });
  if (o.site) links.unshift(`<a href="${esc(o.site)}"><b>Site</b> ${esc(o.site.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`);
  const stats = a.stats.filter(k => a.facts[k] && !o.aboutHeld(k));
  const work = s.order.map(id => c.projects[id]).filter(p => !p.work || p.cleared);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.owner)} · Résumé</title>
<link rel="stylesheet" href="${esc(o.fontsHref)}">
<style>
${CSS}
${work.map(p => themeRule(p.theme)).join('\n')}
</style>
</head>
<body>
<main class="sheet">
<header class="top">
<div>
<h1>${esc(s.owner)}</h1>
<p class="role">${esc(a.role)} · ${esc(a.employer)} · ${esc(a.location)}</p>
</div>
<p class="links">${links.join('')}</p>
</header>
<p class="say">${esc(a.h2)}</p>
<p class="lede">${esc(a.lede)}</p>
${stats.length ? `<dl class="nums">${stats.map(k => `<div><dd>${esc(fmt(a.facts[k].v))}</dd><dt>${esc(a.facts[k].l)}</dt></div>`).join('')}</dl>` : ''}
<section>
<h2>Experience</h2>
${a.career.map(r => `<article class="job"><time>${esc(r.when)}</time><div><h3>${esc(r.where)}</h3><p class="rl">${esc(r.role)}</p><ul>${r.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></article>`).join('\n')}
</section>
<section class="field">
<h2>${esc(a.story.h)}: ${esc(a.story.title)}</h2>
<ol>${a.story.steps.map(([k, v]) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`).join('')}</ol>
</section>
<section class="skillsec">
<h2>Works with</h2>
<dl class="skills">${a.works.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v.map(esc).join(' · ')}</dd></div>`).join('')}</dl>
</section>
<section class="built">
<h2>Built and run on the side</h2>
<div class="works">
${work.map(p => {
  const keys = topFacts(p, o.held), note = sourceNote(p, keys);
  return `<article class="w ${p.theme.cls}"><h3>${esc(p.name)}</h3><p class="toc">${esc(p.toc)}</p><p class="dek">${esc(p.dek)}</p>${keys.length ? `<dl>${keys.map(k => `<div><dd>${esc(fmt(p.facts[k].v))}</dd><dt>${esc(p.facts[k].l)}</dt></div>`).join('')}</dl>` : ''}${note ? `<p class="src">${esc(note)}</p>` : ''}</article>`;
}).join('\n')}
</div>
</section>
<footer><p>${esc(a.vow || 'Every number on this site names its source. A claim is either observed, or it isn’t made.')}</p><p>Built by Vamos from the same facts as the site, ${esc(dLabel(o.buildDate))}.</p></footer>
</main>
</body>
</html>
`;
}

/* Letter paper, as a US recruiter prints it. On screen it shows as one sheet. */
const CSS = `
@page{size:Letter;margin:0.5in 0.55in}
:root{--ink:#1c1917;--mut:#5c5851;--acc:#a16207;--line:#ded8cb;--disp:'Literata',Georgia,serif;--body:'Karla',system-ui,sans-serif;--mono:'IBM Plex Mono',ui-monospace,monospace}
*{box-sizing:border-box}
html{background:#e9e6de}
body{margin:0;font-family:var(--body);color:var(--ink);font-size:9.6pt;line-height:1.42;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{max-width:8.5in;margin:24px auto;background:#fff;padding:0.5in 0.55in;box-shadow:0 2px 18px rgba(0,0,0,.12)}
@media print{html{background:none}.sheet{margin:0;padding:0;box-shadow:none;max-width:none}}
a{color:inherit;text-decoration:none}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;border-bottom:2px solid var(--ink);padding-bottom:8px}
h1{font-family:var(--disp);font-weight:600;font-size:27pt;line-height:1.04;letter-spacing:-.02em;margin:0}
.role{margin:5px 0 0;color:var(--mut);font-size:9.5pt}
.links{margin:0;display:flex;flex-direction:column;align-items:flex-end;gap:1px;font-size:8.6pt}
.links b{font-family:var(--mono);font-weight:500;color:var(--mut);font-size:7.6pt;margin-right:4px}
.say{font-family:var(--disp);font-style:italic;font-size:16pt;line-height:1.15;margin:12px 0 4px;color:var(--acc)}
.lede{margin:0 0 10px;max-width:46em}
.nums{display:grid;grid-template-columns:repeat(6,1fr);gap:0;margin:0 0 6px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.nums div{padding:6px 8px 6px 0}
.nums dd{margin:0;font-family:var(--disp);font-size:17pt;line-height:1}
.nums dt{font-size:7.4pt;color:var(--mut);line-height:1.25;margin-top:2px}
h2{font-family:var(--mono);font-size:8pt;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);margin:12px 0 5px}
.job{display:grid;grid-template-columns:1.5in 1fr;gap:10px;padding:5px 0;border-top:1px solid var(--line);break-inside:avoid}
.job time{font-family:var(--mono);font-size:8pt;color:var(--mut);padding-top:2px}
.job h3{margin:0;font-size:10.5pt}
.rl{margin:0 0 2px;color:var(--mut)}
.job ul{margin:2px 0 0;padding-left:1.1em}
.job li{margin:1px 0}
.field ol{margin:0;padding-left:1.2em;columns:2;column-gap:22px}
.field li{break-inside:avoid;margin:0 0 3px}
.skillsec{break-inside:avoid}
h2{break-after:avoid}
.skills{display:grid;grid-template-columns:repeat(2,1fr);gap:3px 22px;margin:0}
.skills div{display:grid;grid-template-columns:.85in 1fr;gap:8px;break-inside:avoid}
.skills dt{font-family:var(--mono);font-size:8pt;color:var(--mut)}
.skills dd{margin:0}
.built{break-before:auto}
.sub{margin:0 0 6px;color:var(--mut);max-width:52em}
.works{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.w{border:1px solid #d8d3c6;border-left:5px solid var(--acc);border-radius:4px;padding:7px 9px;break-inside:avoid;background:#fff}
.w h3{margin:0;font-family:var(--disp);font-size:13pt;font-weight:600;color:#121417}
.w .toc{margin:1px 0 2px;font-weight:600;font-size:9pt}
.w .dek{margin:0;color:#585d64;font-size:8.6pt}
.w dl{display:flex;gap:16px;margin:5px 0 0}
.w dd{margin:0;font-family:'IBM Plex Mono',ui-monospace,monospace;font-weight:600;font-size:10pt;color:#121417}
.w dt{font-size:7.4pt;color:#585d64}
.w .src{margin:3px 0 0;font-size:7pt;color:#585d64}
footer{margin-top:12px;padding-top:6px;border-top:2px solid var(--ink);display:flex;justify-content:space-between;gap:20px;font-size:7.8pt;color:var(--mut)}
footer p{margin:0}
footer p:first-child{font-family:var(--disp);font-style:italic;font-size:10pt;color:var(--ink)}
`;
