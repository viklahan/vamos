/* Typing on the page (V, 22 Dec 2026: "improve vamos as or better than beuk editor"). The renderer marks the text
   that comes straight from one field with data-ed, in the desk only; paragraphs take inline marks; and the covenant
   check reads marked-up words as words. The typing itself was checked in a real Chromium (35 steps, see the PR). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../src/content.ts';
import { Renderer, rich } from '../src/render.ts';
import { renderBlogBody, renderBlogPostPage, type BlogPost, type BlogPostEntry } from '../src/blog.ts';
import { claimedNumbers, numbersIn, prose } from '../src/check.ts';

const T = '2026-12-22';
const css = { shared: '', themes: {} };

test('data-ed marks the words in the desk and never in a built page', () => {
  const c = load('tests/fixtures/catalog');
  const built = new Renderer(c, { buildDate: T, css, marks: false }).page();
  assert.doesNotMatch(built, /data-ed/);
  assert.doesNotMatch(built, /contenteditable/);
  // a build renders with marks to trace its numbers, then strips them: the words are never marked there
  assert.doesNotMatch(new Renderer(c, { buildDate: T, css, marks: true }).page(), /data-ed/);
  const desk = new Renderer(c, { buildDate: T, css, marks: true, edit: true }).page();
  const paths = [...desk.matchAll(/data-ed="([^"]+)"/g)].map(m => JSON.parse(m[1].replace(/&quot;/g, '"')));
  assert.ok(paths.length > 20, `expected many editable texts, got ${paths.length}`);
  assert.ok(paths.some(p => p[0] === 'a' && p[1] === 'lede'), 'About lede');
  assert.ok(paths.some(p => p[0] === 'c' && p[1] === 'h1'), 'Contents heading');
  const id = c.site.order[0];
  assert.ok(paths.some(p => p[0] === 'p' && p[1] === id && p[2] === 'dek'), 'a project dek, named with its project');
  // every block path names its project and a block that exists there
  for (const p of paths.filter(x => x[0] === 'b')) assert.ok(c.projects[p[1]]?.blocks.some(b => b.id === p[2]), JSON.stringify(p));
  // a fact's value is never typed over: it keeps its source
  assert.doesNotMatch(desk, /data-fact="[^"]*"[^>]*data-ed=|data-ed="[^"]*"[^>]*data-fact=/);
});

test('every data-ed path leads to a string field', () => {
  const c = load('tests/fixtures/catalog');
  const desk = new Renderer(c, { buildDate: T, css, marks: true, edit: true }).page();
  const paths = [...desk.matchAll(/data-ed="([^"]+)"/g)].map(m => JSON.parse(m[1].replace(/&quot;/g, '"')));
  const dig = (o: unknown, keys: (string | number)[]) => keys.reduce<any>((x, k) => x?.[k], o);
  for (const p of paths) {
    const [r, ...rest] = p;
    const v = r === 'a' ? dig(c.site.about, rest) : r === 'c' ? dig(c.site.contents, rest)
      : r === 'p' ? dig(c.projects[rest[0]], rest.slice(1))
      : dig(c.projects[rest[0]].blocks.find(b => b.id === rest[1]), rest.slice(2));
    assert.equal(typeof v, 'string', JSON.stringify(p));
  }
});

test('paragraph marks: bold, italic, code and links; anything else is escaped as before', () => {
  assert.equal(rich('Plain words, as before.'), 'Plain words, as before.');
  assert.equal(rich('a <b> & "c"'), 'a &lt;b&gt; &amp; &quot;c&quot;');
  assert.equal(rich('**Bold** and *italic*'), '<strong>Bold</strong> and <em>italic</em>');
  assert.equal(rich('Run `npm test` now'), 'Run <code>npm test</code> now');
  assert.equal(rich('[the docs](https://beuk.studio/docs)'), '<a href="https://beuk.studio/docs" rel="noopener">the docs</a>');
  assert.equal(rich('**[bold link](#about)**'), '<strong><a href="#about">bold link</a></strong>');
  assert.equal(rich('[bad](javascript:alert(1))'), '[bad](javascript:alert(1))');
  assert.equal(rich('`[^1]` stays code'), '<code>[^1]</code> stays code');
  assert.doesNotMatch(rich('`a` [b](https://x.y) `c`'), /\u0000/);
});

test('the covenant reads marked-up words as words: a number in bold is a claim, a number in a link address is not', () => {
  const c = load('tests/fixtures/catalog');
  const p = structuredClone(c.projects[c.site.order[0]]);
  p.blocks.push({ id: 'zz1', t: 'text', paras: ['Used in **37** schools. See [the 2026 notes](https://example.com/2026/12/notes).'] });
  const b = p.blocks.at(-1)!;
  assert.doesNotMatch(prose(b, p), /example\.com/);
  assert.deepEqual(numbersIn(p, b), ['37']);
  assert.deepEqual(claimedNumbers('In 40 cases'), ['40']);
});

test('blog posts mark their words in the desk only; paragraphs split, list items continue', () => {
  const post: BlogPost = {
    vamos: 1, slug: 'ip', title: 'In place', format: 'essay', category: 'Journal', date: T, dek: 'Dek.',
    blocks: [
      { id: 'b1', t: 'p', text: 'One [^1].' },
      { id: 'b2', t: 'ul', items: ['a', 'b'] },
      { id: 'b3', t: 'timeline', entries: [{ label: 'Age 12', heading: 'Start', text: 'Then.' }] },
    ],
    sources: [{ id: 's1', title: 'S' }],
  };
  assert.doesNotMatch(renderBlogBody(post, '', false), /data-ed/);
  const desk = renderBlogBody(post, '', true);
  assert.match(desk, /<p data-bblock="b1" data-ed="\[&quot;b&quot;,&quot;b1&quot;,&quot;text&quot;\]" data-ed-rich="" data-ed-split="">/);
  assert.match(desk, /<li data-ed="\[&quot;b&quot;,&quot;b2&quot;,&quot;items&quot;,1\]" data-ed-rich="" data-ed-list="">b<\/li>/);
  assert.match(desk, /<span class="tl-label" data-ed="[^"]+">Age 12<\/span>/);  // a label is plain words
  const entry: BlogPostEntry = { dir: '_draft-ip', draft: true, post, words: 3, readMinutes: 1, rules: [], claims: [] };
  assert.match(renderBlogPostPage(entry, { site: load('tests/fixtures/catalog').site, marks: true }), /<h1 data-ed='\["post","title"\]'>In place<\/h1>/);
  assert.doesNotMatch(renderBlogPostPage(entry, { site: load('tests/fixtures/catalog').site, marks: false }), /data-ed/);
});
