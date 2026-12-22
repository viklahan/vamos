/* Reads content/ and says plainly what is wrong with it. */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CALCS } from './derive.ts';
import { PULLS } from './pullnames.ts';
import { SOURCE_KINDS, TIERS, type Block, type Content, type Project, type Site } from './types.ts';

export const BLOCK_TYPES = ['header', 'intro', 'arch', 'flow', 'graph', 'cards', 'stackfull', 'mcp', 'mix', 'stats', 'gallery', 'matrix', 'picture', 'screens', 'text', 'pull', 'links'] as const;

export interface Loaded extends Content { themeCss: Record<string, string>; sharedCss: string; dir: string }

export function load(dir = 'content', publicDir = 'public'): Loaded {
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8')) as Site;
  const projects: Record<string, Project> = {};
  const themeCss: Record<string, string> = {};
  for (const f of readdirSync(join(dir, 'projects')).filter(f => f.endsWith('.json')).sort()) {
    const p = JSON.parse(readFileSync(join(dir, 'projects', f), 'utf8')) as Project;
    projects[p.id] = p;
    const css = join(dir, 'themes', `${p.id}.css`);
    themeCss[p.id] = existsSync(css) ? readFileSync(css, 'utf8') : '';
  }
  return { site, projects, themeCss, sharedCss: readFileSync(join(publicDir, 'catalog.css'), 'utf8'), dir };
}

/** Problems that stop Vamos from loading the content at all. The covenant check is separate (check.ts). */
export function validate(c: Content): string[] {
  const out: string[] = [];
  const { site, projects } = c;
  if (site.vamos !== 1) out.push('site.json: "vamos" must be 1');
  for (const id of site.order) if (!projects[id]) out.push(`site.json: the contents order names "${id}", which has no projects/${id}.json`);
  if (new Set(site.order).size !== site.order.length) out.push('site.json: a project is in the contents order twice');
  if (site.url !== undefined && !/^https:\/\/[^\s/]+(\/\S*)?$/.test(site.url)) out.push(`site.json: url must be an https address, not "${site.url}"`);
  for (const p of Object.values(projects)) {
    const at = `projects/${p.id}.json`;
    if (p.vamos !== 1) out.push(`${at}: "vamos" must be 1`);
    if (!/^[a-z0-9]+$/.test(p.id)) out.push(`${at}: id must be lower-case letters and digits`);
    for (const s of p.sources || []) {
      if (s.k === 'repo' && !/^[\w.-]+\/[\w.-]+( [\w./-]+)?$/.test(s.ref || '')) out.push(`${at}: a repository source must read "owner/name branch", not "${s.ref}"`);
      if (s.at && !/^[0-9a-f]{7,40}$/.test(s.at)) out.push(`${at}: a pinned commit must be a commit id, not "${s.at}"`);
    }
    if (!/^t-[a-z]+$/.test(p.theme?.cls || '')) out.push(`${at}: theme.cls must look like t-name`);
    for (const k of ['bg', 'ink', 'mut', 'acc', 'line', 'card'] as const) if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(p.theme?.[k] || '')) out.push(`${at}: theme.${k} is not a colour`);
    for (const [k, f] of Object.entries(p.facts)) {
      if (!TIERS.includes(f.tier)) out.push(`${at}: fact ${k} has tier "${f.tier}"`);
      if (!SOURCE_KINDS.includes(f.src?.k)) out.push(`${at}: fact ${k} has source kind "${f.src?.k}"`);
      if (f.read && !/^\d{4}-\d\d-\d\d$/.test(f.read)) out.push(`${at}: fact ${k} read date "${f.read}" is not YYYY-MM-DD`);
      for (const from of f.src?.from || []) if (!p.facts[from]) out.push(`${at}: fact ${k} is worked out from "${from}", which does not exist`);
      if (f.src?.calc && !CALCS.some(c => c.endsWith(':') ? f.src.calc!.startsWith(c) : f.src.calc === c)) out.push(`${at}: fact ${k} has a rule "${f.src.calc}" Vamos does not know`);
      if (f.pull && !(PULLS as readonly string[]).includes(f.pull)) out.push(`${at}: fact ${k} names a puller "${f.pull}" Vamos does not have`);
    }
    const ids = new Set<string>();
    p.blocks.forEach((b, i) => {
      if (!(BLOCK_TYPES as readonly string[]).includes(b.t)) out.push(`${at}: block ${i + 1} has type "${b.t}"`);
      if (ids.has(b.id)) out.push(`${at}: two blocks have id "${b.id}"`);
      ids.add(b.id);
      for (const k of factKeys(b)) if (!p.facts[k]) out.push(`${at}: block ${b.id} shows fact "${k}", which does not exist`);
    });
    for (const k of p.resume || []) if (!p.facts[k]) out.push(`${at}: the résumé shows fact "${k}", which does not exist`);
    if (p.blocks[0]?.t !== 'header') out.push(`${at}: the first block must be the header`);
    if (p.blocks.filter(b => b.t === 'header').length > 1) out.push(`${at}: only one header`);
  }
  return out;
}

/** Every fact a block shows. */
export function factKeys(b: Block): string[] {
  switch (b.t) {
    case 'intro': return b.noteFacts || [];
    case 'mcp': return b.toolsFact ? [b.toolsFact] : [];
    case 'mix': return [b.fact];
    case 'stats': return [...b.left.flatMap(s => 'fact' in s ? [s.fact] : 'facts' in s ? s.facts || [] : []), ...b.facts];
    default: return [];
  }
}
