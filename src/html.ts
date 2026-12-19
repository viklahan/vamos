/* A small HTML reader, enough for the Catalog sample and for the tests. It is not a general HTML parser:
   it expects well-formed markup, as the sample and Vamos's own output are. */

export interface El { tag: string; attrs: Record<string, string>; kids: Node[]; }
export type Node = El | string;

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ldquo: '\u201c', rdquo: '\u201d', lsquo: '\u2018', rsquo: '\u2019', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', middot: '\u00b7', rarr: '\u2192', larr: '\u2190', times: '\u00d7', eacute: '\u00e9' };

export const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m));

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function parse(html: string): El {
  const root: El = { tag: '#root', attrs: {}, kids: [] };
  const stack: El[] = [root];
  const re = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  let last = 0, m: RegExpExecArray | null;
  const top = () => stack[stack.length - 1];
  while ((m = re.exec(html))) {
    if (m.index > last) top().kids.push(decode(html.slice(last, m.index)));
    last = re.lastIndex;
    if (m[0].startsWith('<!')) continue;
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === name) { stack.length = i; break; }
      continue;
    }
    const tag = m[2].toLowerCase(), attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    const el: El = { tag, attrs, kids: [] };
    top().kids.push(el);
    if (RAW.has(tag)) {
      const end = html.indexOf(`</${tag}`, last);
      el.kids.push(html.slice(last, end));
      re.lastIndex = last = html.indexOf('>', end) + 1;
      continue;
    }
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
  if (last < html.length) top().kids.push(decode(html.slice(last)));
  return root;
}

export const isEl = (n: Node): n is El => typeof n !== 'string';
export const els = (n: El): El[] => n.kids.filter(isEl);
export const hasCls = (n: El, c: string) => (n.attrs.class || '').split(/\s+/).includes(c);
export function all(n: El, pred: (e: El) => boolean, out: El[] = []): El[] {
  for (const k of els(n)) { if (pred(k)) out.push(k); all(k, pred, out); }
  return out;
}
export const first = (n: El, pred: (e: El) => boolean): El | undefined => all(n, pred)[0];
export const byCls = (n: El, c: string) => first(n, e => hasCls(e, c));
/** Visible text: scripts and styles left out, white space collapsed. */
export function text(n: Node): string {
  if (!isEl(n)) return n;
  if (RAW.has(n.tag)) return '';
  return n.kids.map(text).join('');
}
export const norm = (s: string) => s.replace(/[\s\u00a0]+/g, ' ').trim();
export const t = (n: El | undefined) => norm(n ? text(n) : '');
