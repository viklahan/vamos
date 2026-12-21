/* The faces a theme or editable card can use (vamos.spec.md, 2.3): the ten the Catalog sample loads, plus the curated additions. */
import type { CardTypo } from './types.ts';

export const FONTS = ['Archivo', 'Bitter', 'Bricolage Grotesque', 'Cormorant Garamond', 'Epilogue', 'Fredoka', 'IBM Plex Mono', 'Instrument Serif', 'Inter', 'JetBrains Mono', 'Karla', 'Lato', 'Literata'] as const;

const FONT_SET = new Set<string>(FONTS);
const SERIF = new Set<string>(['Bitter', 'Literata', 'Cormorant Garamond', 'Instrument Serif']);
const MONO = new Set<string>(['IBM Plex Mono', 'JetBrains Mono']);

export function fontStack(f: string): string {
  return `'${f}',${SERIF.has(f) ? 'Georgia,serif' : MONO.has(f) ? 'ui-monospace,monospace' : 'system-ui,sans-serif'}`;
}

/** Sanitize and serialize an optional per-card typography override into an inline style attribute (empty string when unset). */
export function typoStyle(t?: CardTypo): string {
  if (!t || typeof t !== 'object') return '';
  const decls: string[] = [];
  if (t.font && FONT_SET.has(t.font)) {
    const stack = fontStack(t.font);
    decls.push(`--body:${stack}`, `--disp:${stack}`, `font-family:${stack}`);
    if (MONO.has(t.font)) decls.push(`--mono:${stack}`);
  }
  if (t.size === 'sm') decls.push('font-size:0.9em');
  else if (t.size === 'lg') decls.push('font-size:1.12em');
  if (t.weight === 'bold') decls.push('font-weight:700');
  if (t.italic) decls.push('font-style:italic');
  return decls.length ? ` style="${decls.join(';')}"` : '';
}

/** Merge an optional style attribute from typoStyle() with an existing inline style string. */
export function mergeStyle(existing: string, t?: CardTypo): string {
  const extra = typoStyle(t).replace(/^ style="/, '').replace(/"$/, '');
  const combined = [existing, extra].filter(Boolean).join(';');
  return combined ? ` style="${combined}"` : '';
}
