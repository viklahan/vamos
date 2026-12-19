/* Self-hosted faces (vamos.spec.md, 2.3). The public site asks no font host: at build time Vamos fetches the
   faces the site uses from Google Fonts once, keeps them in .cache/fonts/, and writes them into dist/fonts/
   with a stylesheet of its own. Only the Latin and Latin Extended subsets are kept: that is all the site's
   words need, and it cuts the files to a fraction. Each face's licence (all are SIL Open Font License) goes
   alongside them. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FONTS_LINK } from './render.ts';
import { FONTS } from './fonts.ts';

/** A Chrome of today, so Google answers with woff2. */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const KEEP = new Set(['latin', 'latin-ext']);

export type Fetcher = (url: string) => Promise<Buffer>;
export const httpFetch: Fetcher = async url => {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

const sha = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const slug = (f: string) => f.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The faces named anywhere in the CSS the site uses, from the ones Vamos offers. */
export function facesIn(css: string): string[] {
  return FONTS.filter(f => css.includes(`'${f}'`) || css.includes(`"${f}"`));
}

/** The Google Fonts address for just these faces, with the same axes the desk loads. */
export function cssUrl(faces: string[]): string {
  const u = new URL(FONTS_LINK);
  const fams = u.searchParams.getAll('family').filter(f => faces.includes(f.split(':')[0]));
  return `${u.origin}${u.pathname}?${fams.map(f => 'family=' + f.replace(/ /g, '+')).join('&')}&display=swap`;
}

export interface FontFace { family: string; subset: string; url: string; block: string }

/** The @font-face blocks Google sent, each with the subset its comment names. Only latin and latin-ext kept. */
export function faces(css: string): FontFace[] {
  const out: FontFace[] = [];
  for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)) {
    if (!KEEP.has(m[1])) continue;
    const family = /font-family:\s*'([^']+)'/.exec(m[2])?.[1], url = /url\(([^)]+)\)/.exec(m[2])?.[1];
    if (family && url) out.push({ family, subset: m[1], url, block: m[2] });
  }
  return out;
}

export interface Fonts { css: string; files: Record<string, Buffer>; licences: string; notes: string[] }

/** Fetch (or take from the cache) every face, and return the stylesheet and files the build writes. */
export async function selfHost(used: string[], cacheDir: string, get: Fetcher = httpFetch): Promise<Fonts> {
  mkdirSync(cacheDir, { recursive: true });
  const cached = async (key: string, url: string): Promise<Buffer> => {
    const p = join(cacheDir, key);
    if (existsSync(p)) return readFileSync(p);
    const b = await get(url);
    writeFileSync(p, b);
    return b;
  };
  const notes: string[] = [];
  if (!used.length) return { css: '', files: {}, licences: '', notes };
  const url = cssUrl(used);
  let sheet: string;
  try { sheet = (await cached(`css-${sha(url)}.css`, url)).toString('utf8'); }
  catch (e) { throw new Error(`Could not fetch the faces from Google Fonts, and none are cached yet (${(e as Error).message}). Connect to the internet and build again: after one good build they are kept in ${cacheDir}.`); }
  const files: Record<string, Buffer> = {};
  const css: string[] = ['/* The site\'s own copies of its faces, Latin and Latin Extended only. Licences: LICENSES.txt */'];
  for (const f of faces(sheet)) {
    const name = `${slug(f.family)}-${f.subset}-${sha(f.url)}.woff2`;
    files[name] ??= await cached(`${sha(f.url)}.woff2`, f.url);
    css.push(f.block.replace(f.url, `../fonts/${name}`).replace(/\s+/g, ' '));
  }
  const missing = used.filter(u => !faces(sheet).some(f => f.family === u));
  if (missing.length) notes.push(`Google Fonts sent no Latin files for ${missing.join(', ')}; the site falls back to the next face in the theme`);
  const lic: string[] = ['The faces in this folder come from Google Fonts. Each is licensed under the SIL Open Font License, Version 1.1; each licence follows in full.\n'];
  for (const fam of used) {
    try { lic.push(`==== ${fam} ====\n` + (await cached(`ofl-${slug(fam)}.txt`, `https://raw.githubusercontent.com/google/fonts/main/ofl/${slug(fam)}/OFL.txt`)).toString('utf8').trim() + '\n'); }
    catch { lic.push(`==== ${fam} ====\nSIL Open Font License, Version 1.1. The full text could not be fetched at build time: https://openfontlicense.org\n`); notes.push(`The licence text for ${fam} could not be fetched; LICENSES.txt names the licence only`); }
  }
  return { css: css.join('\n') + '\n', files, licences: lic.join('\n'), notes };
}
