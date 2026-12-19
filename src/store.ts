/* Writing content/, img/ and inbox/: the only places the desk writes (vamos.spec.md, 0 and 2).
   Every save is checked first, written whole (a temporary file, then a rename), and the file it replaces is
   kept in drafts/history/, so nothing is lost even past the desk's own undo. */
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { load, validate } from './content.ts';
import { rederive } from './derive.ts';
import { pull, type PullOptions, type PullResult } from './pull.ts';
import type { Content, Fact, Project, Proposal, Site } from './types.ts';

export class Refused extends Error { constructor(msg: string, public detail: string[] = []) { super(msg); } }

const KEEP = 200;
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function writeJson(root: string, rel: string, data: unknown) {
  const path = join(root, rel);
  mkdirSync(join(path, '..'), { recursive: true });
  if (existsSync(path)) {
    const hist = join(root, 'drafts', 'history');
    mkdirSync(hist, { recursive: true });
    writeFileSync(join(hist, `${rel.replace(/[\\/]/g, '__')}--${stamp()}.json`), readFileSync(path));
    const all = readdirSync(hist).sort();
    for (const f of all.slice(0, Math.max(0, all.length - KEEP))) unlinkSync(join(hist, f));
  }
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, path);
}

const content = (root: string) => load(join(root, 'content'), join(root, 'public'));

function mustBeValid(c: Content) {
  const problems = validate(c);
  if (problems.length) throw new Refused('Not saved: the change would leave content/ with problems', problems);
}

const short = (v: unknown) => { const s = String(v); return s.length > 40 ? s.slice(0, 40) + '…' : s; };

/** The covenant on a save: a value V typed over becomes his word, dated today, and the old value and its
 *  source go into the note. Nothing pulled is silently replaced, and a re-read never overwrites his word. */
export function typedOver(before: Record<string, Fact>, after: Record<string, Fact>, today: string): string[] {
  const out: string[] = [];
  for (const [k, f] of Object.entries(after)) {
    const o = before[k];
    if (!o || o.v === f.v || f.src?.k === 'v') continue;
    if (JSON.stringify(o.src) !== JSON.stringify(f.src) || o.tier !== f.tier) continue;
    f.note = `Was ${short(o.v)} (${o.tier}, ${o.src?.ref || o.src?.label || o.src?.k}) before you typed over it on ${today}.`;
    f.src = { k: 'v', ref: 'your word', label: f.src?.label };
    f.tier = 'OBSERVED'; f.read = today; delete f.pull;
    out.push(k);
  }
  return out;
}

export function saveProject(root: string, p: Project, today: string): { typed: string[] } {
  const c = content(root);
  if (!/^[a-z0-9]+$/.test(p?.id || '')) throw new Refused('Not saved: a project id is lower-case letters and digits');
  const before = c.projects[p.id];
  const typed = before ? typedOver(before.facts, p.facts || {}, today) : [];
  rederive(p.facts || {});
  c.projects[p.id] = p;
  mustBeValid(c);
  writeJson(root, `content/projects/${p.id}.json`, p);
  return { typed };
}

export function saveSite(root: string, site: Site, today: string) {
  const c = content(root);
  typedOver(c.site.about.facts, site.about?.facts || {}, today);
  c.site = site;
  mustBeValid(c);
  writeJson(root, 'content/site.json', site);
}

/** A new project: a header and the links at the foot, in a plain theme. It joins the contents order only when V adds it. */
export function newProject(root: string, id: string, name: string): Project {
  const c = content(root);
  if (!/^[a-z0-9]{2,24}$/.test(id)) throw new Refused('A project id is 2 to 24 lower-case letters and digits');
  if (c.projects[id]) throw new Refused(`There is already a project "${id}"`);
  const p: Project = {
    vamos: 1, id, name: name.trim() || id, kicker: '', dek: '', toc: '', status: 'In progress', tags: [],
    theme: { cls: `t-${id.replace(/\d/g, '') || 'new'}`, bg: '#f6f5f1', ink: '#16171b', mut: '#5b5d66', acc: '#1f3bd6', line: '#d9d7cf', card: '#ffffff', disp: 'Epilogue', body: 'Karla', mono: 'IBM Plex Mono' },
    sources: [], facts: {}, blocks: [{ id: `${id}1`, t: 'header' }, { id: `${id}2`, t: 'links', items: [] }]
  };
  if (Object.values(c.projects).some(x => x.theme.cls === p.theme.cls)) p.theme.cls = `t-${id.replace(/\d/g, '')}x`;
  c.projects[id] = p;
  mustBeValid(c);
  writeJson(root, `content/projects/${id}.json`, p);
  return p;
}

const PICTURE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);
export const MAX_UPLOAD = 15 * 1024 * 1024;

/** A picture as sent, into img/<project>/. Returns the address the site uses. Never overwrites: a name in use gets a number. */
export function savePicture(root: string, project: string, name: string, body: Buffer): string {
  const c = content(root);
  if (!c.projects[project] && project !== 'about') throw new Refused(`No project "${project}"`);
  const ext = extname(name).toLowerCase();
  if (!PICTURE.has(ext)) throw new Refused('Pictures only: png, jpg, webp, gif, svg or avif');
  if (!body.length || body.length > MAX_UPLOAD) throw new Refused('A picture is up to 15 MB');
  if (ext === '.svg' && /<script|\son\w+\s*=|javascript:/i.test(body.toString('utf8'))) throw new Refused('That SVG carries script; save it without and send it again');
  const base = name.slice(0, -ext.length).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'picture';
  const dir = join(root, 'img', project);
  mkdirSync(dir, { recursive: true });
  let file = `${base}${ext}`;
  for (let i = 2; existsSync(join(dir, file)); i++) file = `${base}-${i}${ext}`;
  writeFileSync(join(dir, file), body);
  return `img/${project}/${file}`;
}

/* The inbox (spec 2.6). */
export function inbox(root: string): (Proposal & { file: string })[] {
  const dir = join(root, 'inbox');
  if (!existsSync(dir)) return [];
  const out: (Proposal & { file: string })[] = [];
  for (const file of readdirSync(dir).filter(f => /^[\w.-]+\.json$/.test(f)).sort()) {
    try {
      const p = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Proposal;
      if (['id', 'project', 'what', 'text', 'from', 'excerpt'].every(k => typeof (p as unknown as Record<string, unknown>)[k] === 'string')) out.push({ ...p, file });
    } catch { /* a broken file is left for V to see in the folder */ }
  }
  return out;
}

export function settle(root: string, id: string, confirm: boolean, today: string): string {
  const item = inbox(root).find(x => x.id === id);
  if (!item) throw new Refused('That proposal is no longer in the inbox');
  if (confirm) {
    const c = content(root);
    const chat = { k: 'chat' as const, ref: item.from, label: 'your words in chat' };
    if (item.project === 'about') {
      const s = c.site;
      if (item.to === 'vow') s.about.vow = item.text;
      else if (item.to === 'fact' && item.fact) s.about.facts[item.fact.key] = { l: item.fact.l, v: item.fact.v, tier: 'OBSERVED', src: chat, read: today, note: `“${item.excerpt}”` };
      else s.about.paras.push(item.text);
      if (!s.about.src.some(x => x.k === 'chat' && x.ref === item.from)) s.about.src.push(chat);
      mustBeValid(c);
      writeJson(root, 'content/site.json', s);
    } else {
      const p = c.projects[item.project];
      if (!p) throw new Refused(`The proposal names a project "${item.project}" that does not exist`);
      if (item.to === 'fact' && item.fact) {
        if (!/^[A-Za-z][\w]*$/.test(item.fact.key)) throw new Refused('The proposal names a fact key Vamos cannot use');
        p.facts[item.fact.key] = { l: item.fact.l, v: item.fact.v, tier: 'OBSERVED', src: chat, read: today, note: `“${item.excerpt}”` };
      } else {
        const at = p.blocks.findIndex(b => b.t === 'links');
        let n = p.blocks.length + 1; while (p.blocks.some(b => b.id === `${p.id}${n}`)) n++;
        p.blocks.splice(at < 0 ? p.blocks.length : at, 0, { id: `${p.id}${n}`, t: 'text', paras: [item.text], origin: [chat] });
      }
      mustBeValid(c);
      writeJson(root, `content/projects/${p.id}.json`, p);
    }
  }
  unlinkSync(join(root, 'inbox', item.file));
  return confirm ? `Added: ${item.what}` : `Dismissed: ${item.what}`;
}

/** Re-read a project's sources, save what changed, and say what it was. */
export async function reread(root: string, id: string, o: Omit<PullOptions, 'cache'>): Promise<PullResult> {
  const c = content(root);
  const p = c.projects[id];
  if (!p) throw new Refused(`No project "${id}"`);
  const r = await pull(p, { ...o, cache: join(root, '.cache', 'repos') });
  mustBeValid(c);
  writeJson(root, `content/projects/${id}.json`, p);
  return r;
}

export const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
