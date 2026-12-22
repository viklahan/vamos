/* Blog Desk & Writing tests: Beuk structured block rendering, live article rules, draft/publish/import lifecycle,
   live server routes, write protection, and static dist/ blog build output. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkBlogPost,
  createBlogDraft,
  deleteBlogPost,
  getBlogPost,
  importPostToDraft,
  listBlogPosts,
  publishBlogDraft,
  renderBlogBody,
  renderInline,
  saveBlogPicture,
  saveBlogPost,
  type BlogPost,
} from '../src/blog.ts';
import { app, listen } from '../src/server.ts';
import { build } from '../src/build.ts';
import { load } from '../src/content.ts';
import { numbersIn } from '../src/check.ts';

const DATE = '2026-12-19';

const fetcher = async (url: string): Promise<Buffer> => {
  if (url.startsWith('https://fonts.googleapis.com/')) {
    const fams = new URL(url).searchParams.getAll('family').map(f => f.split(':')[0]);
    return Buffer.from(fams.map(f => `/* latin */\n@font-face {\n  font-family: '${f}';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/${f.replace(/ /g, '')}/latin.woff2) format('woff2');\n  unicode-range: U+0000-00FF;\n}\n`).join(''));
  }
  if (url.endsWith('.woff2')) return Buffer.from('wOF2' + url);
  if (url.endsWith('OFL.txt')) return Buffer.from('SIL Open Font License 1.1');
  throw new Error('unexpected fetch ' + url);
};

function freshRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vamos-blog-'));
  for (const d of ['content', 'public', 'img', 'inbox']) cpSync(d, join(dir, d), { recursive: true });
  rmSync(join(dir, 'content', 'blog'), { recursive: true, force: true });
  return dir;
}

function settleAll(dir: string) {
  const c = load(join(dir, 'content'), join(dir, 'public'));
  for (const p of Object.values(c.projects)) {
    for (const f of Object.values(p.facts)) {
      if (f.tier === 'LEAD' || f.tier === 'REQUEST') Object.assign(f, { tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: DATE });
    }
    p.ties = Object.fromEntries(p.blocks.map(b => [b.id, Object.fromEntries(numbersIn(p, b).map(n => [n, 'v']))]));
    writeFileSync(join(dir, 'content', 'projects', `${p.id}.json`), JSON.stringify(p, null, 2));
  }
  c.site.about.drafted = [];
  c.site.about.elsewhere = c.site.about.elsewhere.map(r =>
    r[2] === 'REQUEST' ? [r[0], r[0] === 'Email' ? 'me@example.com' : 'https://www.linkedin.com/in/example', 'OBSERVED', '', ''] : r
  );
  writeFileSync(join(dir, 'content', 'site.json'), JSON.stringify(c.site, null, 2));
}

test('renderInline formats bold, italic, code, links, sup/sub, small, and #sN citation footnotes safely', () => {
  const html = renderInline('**Bold** *italic* `cmd` [spec](https://example.com) ^2^ ~i~ {{note}} [^1] <script>x</script>', 2);
  assert.match(html, /<strong>Bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<code>cmd<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.com" target="_blank" rel="noopener">spec<\/a>/);
  assert.match(html, /<sup>2<\/sup>/);
  assert.match(html, /<sub>i<\/sub>/);
  assert.match(html, /<small>note<\/small>/);
  assert.match(html, /<sup class="fn"><a href="#s1" aria-label="Source 1">1<\/a><\/sup>/);
  assert.doesNotMatch(html, /<script>/);
});

test('renderBlogBody emits all Beuk semantic blocks, closing card wrapper, and numbered sources', () => {
  const post: BlogPost = {
    vamos: 1,
    slug: 'full-blocks',
    title: 'All Blocks',
    category: 'Systems',
    date: DATE,
    dek: 'Testing every Beuk block type.',
    blocks: [
      { id: 'b1', t: 'lede', text: 'Opening lede.[^1]' },
      { id: 'b2', t: 'label', text: 'Label kicker' },
      { id: 'b3', t: 'p', text: 'Plain body paragraph.' },
      { id: 'b4', t: 'h2', text: 'First section' },
      { id: 'b5', t: 'h3', text: 'Sub heading' },
      { id: 'b6', t: 'pull', text: 'One pulled line.', cite: 'Field log' },
      { id: 'b7', t: 'quote', text: 'Direct quote.', cite: 'Engineer' },
      { id: 'b8', t: 'excerpt', text: 'Excerpt text.', cite: 'Ticket #42' },
      { id: 'b9', t: 'ul', items: ['One', 'Two'] },
      { id: 'b10', t: 'ol', start: 3, items: ['Three', 'Four'] },
      { id: 'b11', t: 'ol-check', start: 2, items: ['Check two'] },
      { id: 'b12', t: 'example', title: 'Case A', items: ['First para', 'Second para'] },
      {
        id: 'b13',
        t: 'table',
        caption: 'Timings',
        headers: ['Part', 'Ms'],
        rows: [
          { group: true, cells: ['Ingest'] },
          { cells: ['Parser', '12'] },
        ],
      },
      { id: 'b14', t: 'pic', src: 'img/blog/full-blocks/shot.png', alt: 'A diagram', captionText: 'Figure 1', position: 'wide' },
      { id: 'b15', t: 'hr' },
      { id: 'b16', t: 'h2', text: 'Closing checklist' },
      { id: 'b17', t: 'ul-check', items: ['Done'] },
    ],
    sources: Array.from({ length: 10 }, (_, i) => ({
      id: `s${i + 1}`,
      title: `Source ${i + 1}`,
      url: `https://example.com/${i + 1}`,
      pub: 'Spec',
      note: 'Checked.',
    })),
  };

  // the type-on-the-page markers (data-ed) are checked in tests/inplace.test.ts
  const html = renderBlogBody(post, '', true).replace(/ data-ed(?:-\w+)?="[^"]*"/g, '');
  assert.match(html, /<p class="lede" data-bblock="b1">/);
  assert.match(html, /<p class="label" data-bblock="b2">/);
  assert.match(html, /<aside class="pull" data-bblock="b6">.*<cite>Field log<\/cite>\s*<\/aside>/s);
  assert.match(html, /<blockquote data-bblock="b7">/);
  assert.match(html, /<blockquote class="excerpt" data-bblock="b8">/);
  assert.match(html, /<ol start="3" data-bblock="b10">/);
  assert.match(html, /<ol class="check" start="2" data-bblock="b11">/);
  assert.match(html, /<div class="example" data-bblock="b12">/);
  assert.match(html, /<div class="tablewrap" data-bblock="b13">\n<table>\n<caption>Timings<\/caption>/);
  assert.match(html, /<tr class="grp"><th scope="colgroup" colspan="2">Ingest<\/th><\/tr>/);
  assert.match(html, /<figure class="pic pic-wide" data-bblock="b14">/);
  assert.match(html, /<hr data-bblock="b15" \/>/);
  assert.match(html, /<section class="closing">\s*<h2 data-bblock="b16">Closing checklist<\/h2>\s*<ul class="check" data-bblock="b17">/s);
  assert.match(html, /<section class="sources" id="sources">.*<summary>Sources \(10\)<\/summary>.*<li id="s1" data-bsrc="0">/s);

  const rules = checkBlogPost(post);
  assert.ok(rules.every(r => r.ok), `Expected all rules to pass, got: ${JSON.stringify(rules)}`);
});

test('checkBlogPost catches multiple pull quotes, broken citations, missing closing list, and picture in closing section', () => {
  const bad: BlogPost = {
    vamos: 1,
    slug: 'bad-rules',
    title: 'Bad',
    category: 'Notes',
    date: DATE,
    dek: 'Dek',
    blocks: [
      { id: 'b1', t: 'p', text: 'Cites missing [^9].' },
      { id: 'b2', t: 'pull', text: 'First pull.' },
      { id: 'b3', t: 'pull', text: 'Second pull.' },
      { id: 'b4', t: 'h2', text: 'Ending' },
      { id: 'b5', t: 'pic', src: 'img/blog/x/a.png', alt: 'Diagram' },
    ],
    sources: [{ id: 's1', title: 'Only one' }],
  };
  const rules = Object.fromEntries(checkBlogPost(bad).map(r => [r.id, r]));
  assert.equal(rules['pull-quote'].ok, false);
  assert.equal(rules.sources.ok, false);
  assert.match(rules.sources.detail, /\[\^9\]/);
  assert.equal(rules['closing-list'].ok, false);
  assert.equal(rules['closing-no-pic'].ok, false);
});

test('draft -> save -> publish -> import to draft -> delete lifecycle and picture upload guardrails', () => {
  const dir = freshRepo();
  try {
    const draft = createBlogDraft(dir, 'Clock Drift Notes', 'Systems', DATE);
    assert.equal(draft.draft, true);
    assert.equal(draft.dir, '_draft-clock-drift-notes');
    assert.ok(existsSync(join(dir, 'content/blog/_draft-clock-drift-notes/post.json')));
    assert.ok(existsSync(join(dir, 'content/blog/_draft-clock-drift-notes/post.html')));

    draft.post.slug = 'clock-drift';
    const renamed = saveBlogPost(dir, draft.dir, draft.post);
    assert.equal(renamed.dir, '_draft-clock-drift');

    const pic = saveBlogPicture(dir, 'clock-drift', 'Diagram.PNG', Buffer.from('89504e470d0a1a0a', 'hex'));
    assert.equal(pic, 'img/blog/clock-drift/diagram.png');
    assert.ok(existsSync(join(dir, pic)));
    assert.throws(() => saveBlogPicture(dir, 'clock-drift', 'bad.svg', Buffer.from('<svg><script>alert(1)</script></svg>')));

    const published = publishBlogDraft(dir, renamed.dir);
    assert.equal(published.draft, false);
    assert.equal(published.dir, `${DATE}-clock-drift`);
    assert.equal(existsSync(join(dir, 'content/blog/_draft-clock-drift')), false);

    // Import published post into a fresh draft without touching live folder
    const imported = importPostToDraft(dir, published.dir);
    assert.equal(imported.draft, true);
    assert.equal(imported.dir, '_draft-clock-drift');
    assert.ok(getBlogPost(dir, published.dir), 'live post remains untouched');
    assert.equal(listBlogPosts(dir).length, 2);

    deleteBlogPost(dir, imported.dir);
    assert.equal(listBlogPosts(dir).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server serves /blog, /blog/<slug>, /blog-preview/<dir>, enforces write checks, and build() outputs static dist/blog/', async () => {
  const dir = freshRepo();
  settleAll(dir);
  const s = app(dir, { fetcher, browser: null });
  const port = await listen(s, 8490);
  const at = (p: string) => `http://127.0.0.1:${port}${p}`;
  const H = { 'x-vamos': '1', 'content-type': 'application/json' };
  try {
    // Write protection without header
    assert.equal((await fetch(at('/api/blog'), { method: 'POST', body: JSON.stringify({ title: 'No' }) })).status, 403);

    // Create draft via API
    const created = await (await fetch(at('/api/blog'), { method: 'POST', headers: H, body: JSON.stringify({ title: 'Live Field Log', category: 'Field Notes' }) })).json() as { blogPost: { dir: string; post: BlogPost } };
    assert.equal(created.blogPost.dir, '_draft-live-field-log');

    // Draft is visible in preview, hidden on public /blog/<slug>
    assert.equal((await fetch(at('/blog/live-field-log'))).status, 404);
    const prevHtml = await (await fetch(at('/blog-preview/_draft-live-field-log'))).text();
    assert.match(prevHtml, /Live Field Log/);
    assert.match(prevHtml, /Draft — not published yet/);

    // Publish draft via API
    const pub = await (await fetch(at('/api/blog/_draft-live-field-log/publish'), { method: 'POST', headers: H })).json() as { blogPost: { dir: string; draft: boolean } };
    assert.equal(pub.blogPost.draft, false);

    // Now live at /blog and /blog/live-field-log
    const indexHtml = await (await fetch(at('/blog'))).text();
    assert.match(indexHtml, /Live Field Log/);
    const postHtml = await (await fetch(at('/blog/live-field-log'))).text();
    assert.match(postHtml, /<h1>Live Field Log<\/h1>/);
    assert.match(await (await fetch(at('/site'))).text(), /href="\/blog">Writing<\/a>/);

    // Also add a second unpublished draft to prove static dist/ skips drafts
    await fetch(at('/api/blog'), { method: 'POST', headers: H, body: JSON.stringify({ title: 'Private Draft Only', category: 'Notes' }) });

    // Static dist/ build includes published post and blog.css, excludes draft, and has no Google Fonts links
    const built = await build(dir, { date: DATE, fetcher, browser: null });
    assert.ok(built.files.includes('css/blog.css'));
    assert.ok(built.files.includes('blog/index.html'));
    assert.ok(built.files.includes('blog/live-field-log/index.html'));
    assert.ok(!built.files.some(f => f.includes('private-draft-only')));

    const distBlogIndex = readFileSync(join(built.out, 'blog/index.html'), 'utf8');
    assert.match(distBlogIndex, /Live Field Log/);
    assert.doesNotMatch(distBlogIndex, /Private Draft Only/);
    assert.doesNotMatch(distBlogIndex, /fonts\.(googleapis|gstatic)\.com/);

    const distBlogPost = readFileSync(join(built.out, 'blog/live-field-log/index.html'), 'utf8');
    assert.match(distBlogPost, /<h1>Live Field Log<\/h1>/);
    assert.match(distBlogPost, /\.\.\/\.\.\/css\/blog\.css/);
    assert.doesNotMatch(distBlogPost, /fonts\.(googleapis|gstatic)\.com/);
    assert.ok(built.files.includes('img/vamos-logo.svg'));
    assert.match(distBlogPost, /Set with Vamos v/);

    // Verify /api/content exposes version, 4 Vamos logos, blog font presets, and quote styles
    const api = await (await fetch(at('/api/content'))).json() as {
      version: { version: string; label: string };
      logos: { id: string }[];
      blogFontPresets: { id: string }[];
      blogQuoteStyles: { id: string }[];
    };
    assert.match(api.version.label, /^v\d+\.\d+\.\d+/);
    assert.equal(api.logos.length, 4);
    assert.equal(api.blogFontPresets.length, 5);
    assert.equal(api.blogQuoteStyles.length, 5);

    // Verify dynamic /vamos-logo.svg endpoint renders valid SVG for each sample
    for (const l of api.logos) {
      const svg = await (await fetch(at(`/vamos-logo.svg?id=${l.id}`))).text();
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    }
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('blog posts support per-post font presets and 5 editorial quote styles', () => {
  const post: BlogPost = {
    vamos: 1,
    slug: 'styled-quotes',
    title: 'Styled Quotes',
    category: 'Essays',
    date: DATE,
    dek: 'Checking font presets and quote styles.',
    fontPreset: 'book',
    blocks: [
      { id: 'b1', t: 'pull', quoteStyle: 'centered', text: 'Centered epigraph pull.', cite: 'Author' },
      { id: 'b2', t: 'quote', quoteStyle: 'editorial', text: 'Editorial drop-mark quote.' },
      { id: 'b3', t: 'excerpt', quoteStyle: 'mono', text: '00:01:02 log line' },
      { id: 'b4', t: 'quote', quoteStyle: 'card', text: 'Archival card quote.' },
    ],
    sources: [],
  };
  const body = renderBlogBody(post, '', false);
  assert.match(body, /<aside class="pull q-centered">/);
  assert.match(body, /<blockquote class="q-editorial">/);
  assert.match(body, /<blockquote class="excerpt q-mono">/);
  assert.match(body, /<blockquote class="q-card">/);
});

test('all 5 new general-writing blocks render semantically and adaptive rules scope per format', () => {
  const review: BlogPost = {
    vamos: 1,
    slug: 'past-lives-review',
    title: 'Past Lives, Two Years Later',
    format: 'review',
    category: 'Books & Culture',
    date: DATE,
    dek: 'A quiet film about distance, memory, and the choices we never walk back.',
    blocks: [
      { id: 'b1', t: 'lede', text: 'Some films stay quieter than the room you watched them in.' },
      {
        id: 'b2',
        t: 'verdict',
        subject: 'Past Lives',
        subtitle: 'Celine Song · 2023 · Film',
        score: '9 / 10',
        specs: [
          { key: 'Runtime', value: '106 minutes' },
          { key: 'Best watched', value: 'Late evening, unhurried' },
        ],
        text: 'Restrained, generous, and deeply human.',
      },
      {
        id: 'b3',
        t: 'gallery',
        layout: 'pair',
        images: [
          { src: 'img/blog/past-lives-review/a.png', alt: 'Frame A', caption: 'Seoul childhood' },
          { src: 'img/blog/past-lives-review/b.png', alt: 'Frame B', caption: 'East Village bar' },
        ],
        captionText: 'Two bookends across twenty-four years.',
      },
      {
        id: 'b4',
        t: 'note',
        kicker: 'Reflection',
        title: 'What lingered',
        text: 'The restraint of the final walk says more than any monologue could.',
      },
      {
        id: 'b5',
        t: 'bookmark',
        title: 'A24 Screenplay Book',
        url: 'https://a24films.com',
        meta: 'A24 · 2024',
        text: 'Worth flipping through for the stage directions alone.',
        thumb: 'img/blog/past-lives-review/thumb.png',
      },
      {
        id: 'b6',
        t: 'timeline',
        title: 'Three meetings',
        entries: [
          { label: 'Age 12', heading: 'Seoul', text: 'Two classmates walking home uphill.' },
          { label: 'Age 36', heading: 'New York', text: 'A brief week that settles an old question.' },
        ],
      },
    ],
    sources: [],
  };

  const html = renderBlogBody(review, '', true).replace(/ data-ed(?:-\w+)?="[^"]*"/g, '');
  assert.match(html, /<section class="verdict" data-bblock="b2">.*<div class="verdict-score">9 \/ 10<\/div>/s);
  assert.match(html, /<figure class="gallery gallery-pair" data-bblock="b3">.*gallery-cap/s);
  assert.match(html, /<aside class="note" data-bblock="b4">.*<p class="note-kicker">Reflection<\/p>/s);
  assert.match(html, /<aside class="bookmark" data-bblock="b5">.*bookmark-thumb.*href="https:\/\/a24films\.com"/s);
  assert.match(html, /<section class="timeline" data-bblock="b6">.*<span class="tl-label">Age 12<\/span>/s);

  // Review rules pass without needing 10 sources or a pull quote
  const revRules = checkBlogPost(review);
  assert.ok(revRules.every(r => r.ok), `Expected review rules to pass: ${JSON.stringify(revRules)}`);

  // Thought format passes with just front matter + valid citations
  const thought: BlogPost = {
    vamos: 1,
    slug: 'morning-note',
    title: 'Morning Note',
    format: 'thought',
    category: 'Life & Reflections',
    date: DATE,
    dek: 'A brief thought.',
    blocks: [{ id: 'b1', t: 'p', text: 'Just a short reflection.' }],
    sources: [],
  };
  const thoughtRules = checkBlogPost(thought);
  assert.equal(thoughtRules.length, 2);
  assert.ok(thoughtRules.every(r => r.ok));

  // Essay format marks pull quote as advisory (not required)
  const essay: BlogPost = {
    vamos: 1,
    slug: 'rainy-essay',
    title: 'Rainy Essay',
    format: 'essay',
    category: 'Travel & Places',
    date: DATE,
    dek: 'Walking in the rain.',
    blocks: [{ id: 'b1', t: 'p', text: 'No pull quote yet.' }],
    sources: [],
  };
  const essayRules = Object.fromEntries(checkBlogPost(essay).map(r => [r.id, r]));
  assert.equal(essayRules['pull-quote'].severity, 'advisory');
  assert.equal(essayRules['pull-quote'].ok, false);
  assert.equal(essayRules['front-matter'].ok, true);
  assert.equal(essayRules.citations.ok, true);
});

test('API creates format-specific drafts, exposes formats/categories, and dist/ bundles gallery & bookmark images', async () => {
  const dir = freshRepo();
  settleAll(dir);
  const s = app(dir, { fetcher, browser: null });
  const port = await listen(s, 8496);
  const at = (p: string) => `http://127.0.0.1:${port}${p}`;
  const H = { 'x-vamos': '1', 'content-type': 'application/json' };
  try {
    const api = await (await fetch(at('/api/content'))).json() as {
      blogFormats: { id: string }[];
      blogCategories: string[];
      blogNoteKickers: string[];
    };
    assert.deepEqual(api.blogFormats.map(f => f.id), ['thought', 'essay', 'deep-dive', 'review']);
    assert.ok(api.blogCategories.includes('Books & Culture'));
    assert.ok(api.blogNoteKickers.includes('Reflection'));

    const created = await (await fetch(at('/api/blog'), {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ title: 'Kyoto Tea House', category: 'Travel & Places', format: 'review' }),
    })).json() as { blogPost: { dir: string; post: BlogPost } };
    assert.equal(created.blogPost.post.format, 'review');
    assert.ok(created.blogPost.post.blocks.some(b => b.t === 'verdict'));

    // Upload a photo for gallery and a thumb for bookmark, save & publish
    const galImg = saveBlogPicture(dir, 'kyoto-tea-house', 'tea.png', Buffer.from('89504e470d0a1a0a', 'hex'));
    const bmImg = saveBlogPicture(dir, 'kyoto-tea-house', 'book.png', Buffer.from('89504e470d0a1a0a', 'hex'));
    const post = created.blogPost.post;
    /* Before the closing section: a picture inside it holds a review back. */
    post.blocks.splice(2, 0,
      { id: 'bgal', t: 'gallery', layout: 'pair', images: [{ src: galImg, alt: 'Tea' }] },
      { id: 'bbm', t: 'bookmark', title: 'Guide', url: 'https://example.com', thumb: bmImg },
    );
    await fetch(at(`/api/blog/${encodeURIComponent(created.blogPost.dir)}`), { method: 'PUT', headers: H, body: JSON.stringify(post) });
    await fetch(at(`/api/blog/${encodeURIComponent(created.blogPost.dir)}/publish`), { method: 'POST', headers: H });

    const built = await build(dir, { date: DATE, fetcher, browser: null });
    assert.ok(built.files.includes(galImg), 'gallery image bundled in dist/');
    assert.ok(built.files.includes(bmImg), 'bookmark thumbnail bundled in dist/');
    const distIdx = readFileSync(join(built.out, 'blog/index.html'), 'utf8');
    assert.match(distIdx, /data-fmt="review"/);
    assert.match(distIdx, /Essays, thoughts, reviews, and field notes\./);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
