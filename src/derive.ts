/* Worked-out (DERIVED) facts, worked out again whenever what they rest on changes. vamos.spec.md, 1.1 and 5.1.
   A derived fact names its rule in src.calc and the facts it rests on in src.from. */
import type { Fact } from './types.ts';

export const CALCS = ['sum', 'max', 'count', 'days', 'mix:'] as const;

/** A series "2026-10-24:83 2026-10-25:145" or a file mix "TypeScript:899 Markdown:435" as [key, number] pairs. */
export function pairs(v: number | string): [string, number][] {
  return String(v).split(/\s+/).filter(Boolean).map(x => { const i = x.lastIndexOf(':'); return [x.slice(0, i), Number(x.slice(i + 1))] as [string, number]; })
    .filter(([k, n]) => k && Number.isFinite(n));
}

/** The value the rule gives, or undefined when the rule or what it rests on is missing. */
export function work(f: Fact, facts: Record<string, Fact>): number | undefined {
  const calc = f.src?.calc, base = facts[f.src?.from?.[0] ?? ''];
  if (!calc || !base) return undefined;
  const ps = pairs(base.v);
  if (!ps.length) return undefined;
  if (calc === 'sum') return ps.reduce((s, [, n]) => s + n, 0);
  if (calc === 'max') return Math.max(...ps.map(([, n]) => n));
  if (calc === 'count') return ps.length;
  if (calc === 'days') {
    if (!base.read) return undefined;
    return Math.round((Date.parse(base.read) - Date.parse(ps[0][0])) / 864e5) + 1;
  }
  if (calc.startsWith('mix:')) {
    const want = new Set(calc.slice(4).split('+'));
    return ps.filter(([k]) => want.has(k)).reduce((s, [, n]) => s + n, 0);
  }
  return undefined;
}

export interface Change { key: string; l: string; old: number | string; now: number | string; why: string }

/** Work every derived fact out again, in place. Returns what changed. */
export function rederive(facts: Record<string, Fact>): Change[] {
  const out: Change[] = [];
  for (const [key, f] of Object.entries(facts)) {
    if (f.tier !== 'DERIVED') continue;
    const n = work(f, facts);
    if (n === undefined || n === f.v) continue;
    out.push({ key, l: f.l, old: f.v, now: n, why: `worked out again (${f.src.calc}) from ${facts[f.src.from![0]].l}` });
    f.v = n;
    const base = facts[f.src.from![0]];
    if (base.read) f.read = base.read;
  }
  return out;
}

/** A derived fact whose stored value disagrees with its rule. The check holds it back. */
export function mismatch(f: Fact, facts: Record<string, Fact>): number | undefined {
  if (f.tier !== 'DERIVED') return undefined;
  const n = work(f, facts);
  return n !== undefined && n !== f.v ? n : undefined;
}
