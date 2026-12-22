/* Blog Desk module for Vamos — general-purpose editorial studio adapting Beuk's structured format.
   Supports 4 post formats (Thought, Essay, Deep Dive, Review), adaptive editorial rules, 21 structured
   block types (including Photo Pair / Gallery, Reflection Note, Bookmark Card, Timeline Beats, and
   Verdict & Spec Card), 5 font pairings, 5 quote styles, numbered sources, and Desktop/Phone preview. */
(function () {
  const GROUPS = [
    {
      label: 'Text',
      items: [
        ['p', 'Paragraph', 'Standard body paragraph'],
        ['lede', 'Lede', 'Opening standfirst paragraph'],
        ['h2', 'Section heading', 'Starts a section (last = closing card)'],
        ['h3', 'Sub-heading', 'Subsection inside an h2'],
        ['label', 'Label', 'Small uppercase section kicker'],
      ],
    },
    {
      label: 'Story & Notes',
      items: [
        ['note', 'Reflection note', 'Takeaway, reflection, or open question box'],
        ['bookmark', 'Bookmark card', 'Book, film, article, or place link card'],
        ['timeline', 'Timeline beats', 'Chronological chapter or journey sequence'],
        ['verdict', 'Verdict & specs', 'Rating stamp and spec card for reviews'],
      ],
    },
    {
      label: 'Visuals & Breaks',
      items: [
        ['pic', 'Single picture', 'Upload, alt text, decorative toggle, caption'],
        ['gallery', 'Photo pair / gallery', '2-up diptych or horizontal photo strip'],
        ['hr', 'Section break', 'Centered typographic ornament'],
      ],
    },
    {
      label: 'Quotes',
      items: [
        ['pull', 'Pull quote', 'Editorial highlight line — 5 visual styles'],
        ['quote', 'Quote', 'Blockquote with attribution'],
        ['excerpt', 'Excerpt', 'Quoted passage from a book, letter, or log'],
      ],
    },
    {
      label: 'Lists',
      items: [
        ['ul', 'Bullet list', 'Unordered list'],
        ['ol', 'Numbered list', 'Ordered list with optional start'],
        ['ul-check', 'Check list', 'Checklist items with ticks'],
        ['ol-check', 'Numbered checks', 'Step-by-step numbered checks'],
      ],
    },
    {
      label: 'Boxes & Data',
      items: [
        ['example', 'Example box', 'Worked example or sidebar case'],
        ['table', 'Table', 'Caption, headers, and group rows'],
      ],
    },
  ];

  const DEFAULT_FORMATS = [
    { id: 'thought', name: 'Thought', plural: 'Thoughts', desc: 'Short reflection or quick dispatch', defaultCategory: 'Life & Reflections', ruleSummary: 'Front matter + valid citations only' },
    { id: 'essay', name: 'Essay', plural: 'Essays', desc: 'Personal story, travel, or culture', defaultCategory: 'Ideas & Craft', ruleSummary: 'Balanced: front matter, citations, advisory pull quote' },
    { id: 'deep-dive', name: 'Deep Dive', plural: 'Deep Dives', desc: 'Research piece with full Beuk rigor', defaultCategory: 'Systems & Tech', ruleSummary: 'Strict Beuk: 1 pull quote, 10+ sources, closing list' },
    { id: 'review', name: 'Review', plural: 'Reviews', desc: 'Books, films, places, or gear', defaultCategory: 'Reviews', ruleSummary: 'Verdict & Spec card + front matter + citations' },
  ];

  const DEFAULT_CATEGORIES = [
    'Life & Reflections',
    'Books & Culture',
    'Ideas & Craft',
    'Travel & Places',
    'Reviews',
    'Systems & Tech',
    'Journal',
  ];

  const DEFAULT_KICKERS = ['Reflection', 'Takeaway', 'Field Note', 'Open Question', 'Sidebar'];

  const BLOCK_META = Object.fromEntries(GROUPS.flatMap(g => g.items.map(([t, n, s]) => [t, { name: n, desc: s }])));

  let ctx = null;
  let active = false;
  let curDir = null;        // currently selected post folder (e.g., "_draft-..." or "2026-12-19-...")
  let curBlockId = null;    // selected block id
  let activeSub = null;     // 'block' | 'gal:i' | 'tl:i' | 'vsp:i' | 'article' | 'lead' | 'src:i'
  let btab = 'block';       // 'block' | 'article' | 'sources'
  let viewport = 'desktop'; // 'desktop' | 'phone'
  let railFmt = '';         // '' | 'thought' | 'essay' | 'deep-dive' | 'review'
  let showNewForm = false;  // toggles inline New Post panel in left rail
  let newFmt = 'essay';     // selected format in New Post panel
  let newTitleDraft = '';
  let newCatDraft = '';
  let confirmDelete = false;
  let bSetters = {};
  let bPending = null;
  let bInflight = false;
  let bBurst = null;
  let bTimer = null;
  let lastFocusId = null;
  const bUndo = [];         // { dir, json }
  const bRedo = [];         // what Undo took back; any new change empties it
  let ipAt = null;          // the caret to put back once the frame reloads
  let ipRedraw = null;
  const syncUndo = () => { $('#undo').disabled = !bUndo.length; const r = $('#redo'); if (r) r.disabled = !bRedo.length; };

  const $ = s => ctx.$(s);
  const esc = s => ctx.esc(s);
  const clone = o => ctx.clone(o);
  const bReg = (fid, fn) => { bSetters[fid] = { set: fn, typing: false }; };
  const bTypoBar = (id, typo, onUpdate) => ctx.typoBar ? ctx.typoBar(id, typo, onUpdate, bReg) : '';
  const bTypoAttr = typo => ctx.typoPreviewAttr ? ctx.typoPreviewAttr(typo) : '';

  const formats = () => ctx.getD()?.blogFormats || DEFAULT_FORMATS;
  const categories = () => ctx.getD()?.blogCategories || DEFAULT_CATEGORIES;
  const kickers = () => ctx.getD()?.blogNoteKickers || DEFAULT_KICKERS;
  const fmtInfo = id => formats().find(f => f.id === id) || formats().find(f => f.id === 'deep-dive') || DEFAULT_FORMATS[2];
  const postFmt = post => (post?.format && formats().some(f => f.id === post.format) ? post.format : 'deep-dive');

  const posts = () => ctx.getD()?.blog || [];
  const currentEntry = () => {
    const list = posts();
    if (!list.length) return null;
    return list.find(e => e.dir === curDir) || list[0];
  };
  const currentPost = () => currentEntry()?.post || null;
  const currentBlock = () => currentPost()?.blocks.find(b => b.id === curBlockId) || null;

  function nextBlockId(post) {
    let n = (post.blocks?.length || 0) + 1;
    while (post.blocks.some(b => b.id === `b${n}`)) n++;
    return `b${n}`;
  }

  function blankBlock(t, post) {
    const id = nextBlockId(post);
    switch (t) {
      case 'lede': return { id, t, text: 'Opening standfirst paragraph.' };
      case 'h2': return { id, t, text: 'New section' };
      case 'h3': return { id, t, text: 'Sub-heading' };
      case 'label': return { id, t, text: 'Section kicker' };
      case 'pull': return { id, t, quoteStyle: 'editorial', text: 'One sharp line worth pulling out.', cite: '' };
      case 'quote': return { id, t, text: 'Direct quotation.', cite: 'Speaker or source' };
      case 'excerpt': return { id, t, text: 'Quoted passage from a book, letter, or field log.', cite: 'Source reference' };
      case 'ul': return { id, t, items: ['First point', 'Second point'] };
      case 'ol': return { id, t, start: 1, items: ['First step', 'Second step'] };
      case 'ul-check': return { id, t, items: ['First check to verify', 'Second check to verify'] };
      case 'ol-check': return { id, t, start: 1, items: ['Step one to check', 'Step two to check'] };
      case 'example': return { id, t, title: 'Worked example', items: ['Describe the concrete case here.'] };
      case 'table': return {
        id, t,
        caption: 'Comparison table',
        headers: ['Item', 'Notes', 'Verdict'],
        rows: [
          { group: true, cells: ['Group heading'] },
          { cells: ['Row one', 'Key observation', 'Keep'] },
        ],
      };
      case 'pic': return { id, t, src: '', alt: '', decorative: false, captionText: '', position: 'wide' };
      case 'gallery': return {
        id, t,
        layout: 'pair',
        images: [
          { src: '', alt: '', decorative: false, caption: 'First photograph' },
          { src: '', alt: '', decorative: false, caption: 'Second photograph' },
        ],
        captionText: '',
      };
      case 'note': return {
        id, t,
        kicker: 'Reflection',
        title: 'A quiet takeaway',
        text: 'Capture a personal reflection, lesson learned, or open question here.',
      };
      case 'bookmark': return {
        id, t,
        title: 'Title of article, book, film, or place',
        url: 'https://example.com',
        meta: 'Author · Publication · Year',
        text: 'Why this link is worth revisiting.',
        thumb: '',
      };
      case 'timeline': return {
        id, t,
        title: 'Chapter beats',
        entries: [
          { label: 'Day 01', heading: 'First beat or arrival', text: 'What happened and what you noticed first.' },
          { label: 'Day 02', heading: 'Turning point', text: 'The moment the perspective shifted.' },
        ],
      };
      case 'verdict': return {
        id, t,
        subject: 'Title of book, film, place, or object',
        subtitle: 'Creator · Year · Medium',
        score: '8.5 / 10',
        specs: [
          { key: 'Medium', value: 'Book / Film / Place' },
          { key: 'Standout', value: 'Atmosphere and craft' },
          { key: 'Best for', value: 'Slow weekend reading' },
        ],
        text: 'One concise verdict on why it earns your attention.',
      };
      case 'hr': return { id, t };
      default: return { id, t: 'p', text: 'New paragraph.' };
    }
  }

  /* Split post.blocks into top-level h2 sections so we can outline, reorder, and mark closing section. */
  function getSections(blocks) {
    const out = [];
    let cur = null;
    blocks.forEach((b, idx) => {
      if (b.t === 'h2') {
        cur = { heading: b, start: idx, end: idx + 1, count: 0 };
        out.push(cur);
      } else if (cur) {
        cur.end = idx + 1;
        cur.count++;
      }
    });
    return out;
  }

  function formatTableRows(rows) {
    return (rows || []).map(r => (r.group ? `# ${(r.cells || []).join(' | ')}` : (r.cells || []).join(' | '))).join('\n');
  }
  function parseTableRows(val) {
    return val.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      if (l.startsWith('#')) return { group: true, cells: l.slice(1).split('|').map(c => c.trim()).filter(Boolean) };
      return { cells: l.split('|').map(c => c.trim()) };
    });
  }

  function BF(id, label, value, set, o = {}) {
    bSetters[id] = { set, typing: o.kind !== 'select' && o.kind !== 'check' };
    const a = `id="${id}" data-bf="${id}"`;
    let ctl;
    if (o.kind === 'text') ctl = `<textarea ${a} rows="${o.rows || 4}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}>${esc(value)}</textarea>`;
    else if (o.kind === 'select') ctl = `<select ${a}>${o.opts.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    else if (o.kind === 'check') return `<label class="fld chk"><input type="checkbox" ${a} ${value ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    else ctl = `<input ${a} type="${o.kind === 'date' ? 'date' : o.kind === 'number' ? 'number' : 'text'}" value="${esc(value)}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${esc(o.list)}"` : ''}>`;
    return `<label class="fld"><span>${esc(label)}</span>${ctl}${o.hint ? `<small class="small">${esc(o.hint)}</small>` : ''}</label>`;
  }

  function editPost(fn, typing) {
    const e = currentEntry();
    if (!e) return;
    if (!(typing && bBurst?.dir === e.dir && bBurst.field === typing)) {
      bUndo.push({ dir: e.dir, json: JSON.stringify(e.post) });
      if (bUndo.length > 80) bUndo.shift();
    }
    bRedo.length = 0;
    bBurst = typing ? { dir: e.dir, field: typing } : null;
    fn(e.post);
    bPending = e.dir;
    clearTimeout(bTimer);
    if (typing) {
      syncUndo();
      ctx.saved('Unsaved changes');
      ctx.syncSaveUI?.();
      if (typing === 'defer-redraw') ctx.keepFocus(draw);
      return;
    }
    flushBlog();
  }

  async function flushBlog() {
    if (!bPending || bInflight) return;
    const dir = bPending;
    const e = posts().find(x => x.dir === dir);
    if (!e) { bPending = null; ctx.syncSaveUI?.(); return; }
    bPending = null;
    bInflight = true;
    ctx.saved('Saving…');
    ctx.syncSaveUI?.();
    try {
      const r = await ctx.call('PUT', `/api/blog/${encodeURIComponent(dir)}`, e.post);
      if (r.blogPost?.dir && dir === curDir) curDir = r.blogPost.dir;
      if (!bPending) {
        ctx.setD(r);
      } else {
        const cur = ctx.getD();
        if (cur && r.blog) {
          const fresh = r.blog.find(x => x.dir === (r.blogPost?.dir || dir));
          if (fresh) {
            e.rules = fresh.rules;
            e.claims = fresh.claims;
            e.words = fresh.words;
            e.readMinutes = fresh.readMinutes;
          }
        }
      }
      ctx.showErr(null);
      ctx.saved(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      ctx.keepFocus(draw);
      // words typed on the page while this save was on its way are newer than the server's page: keep them showing
      if (!bPending) loadFrame();
    } catch (err) {
      ctx.showErr(err);
      ctx.saved('Not saved');
      bPending = dir;
    } finally {
      bInflight = false;
      ctx.syncSaveUI?.();
    }
  }

  async function discardBlog() {
    bPending = null;
    bBurst = null;
    ctx.showErr(null);
    const fresh = await (await fetch('/api/content', { cache: 'no-store' })).json();
    ctx.setD(fresh);
    ctx.saved('Changes discarded');
    ctx.syncSaveUI?.();
    ctx.keepFocus(draw);
    loadFrame();
  }

  /* Undo and Redo each save the version they bring back, as Undo always has. */
  async function undoRedo(from, to, said) {
    const u = from.pop();
    if (!u) return;
    const now = posts().find(x => x.dir === u.dir);
    if (now) to.push({ dir: u.dir, json: JSON.stringify(now.post) });
    bBurst = null;
    bPending = null;
    ipAt = window.VamosInplace?.capture($('#site').contentDocument) || null;
    try {
      const r = await ctx.call('PUT', `/api/blog/${encodeURIComponent(u.dir)}`, JSON.parse(u.json));
      ctx.setD(r);
      curDir = r.blogPost?.dir || u.dir;
      ctx.saved(said);
      ctx.syncSaveUI?.();
      ctx.keepFocus(draw);
      loadFrame();
    } catch (e) { if (now) to.pop(); from.push(u); ctx.showErr(e); }
    syncUndo();
  }
  const doUndo = () => undoRedo(bUndo, bRedo, 'Undone');
  const doRedo = () => undoRedo(bRedo, bUndo, 'Redone');

  /* ---------- typing on the page (public/desk-inplace.js) ---------- */
  /** A path from data-ed: ['post', field] or ['b', block id, ...]. */
  function ipTarget(q, path) {
    if (path[0] === 'post') return { obj: q, rest: path.slice(1) };
    return { obj: q.blocks.find(b => b.id === path[1]), rest: path.slice(2) };
  }
  const ipDig = (o, keys) => keys.reduce((x, k) => x?.[k], o);
  const SPLITS = new Set(['p', 'lede']);
  let ipNewBlock = null;   // a block just added from a "+": its words are selected once the frame reloads
  /* The "+" insert points on the page (public/desk-insert.js). */
  const insBlog = {
    frame: () => $('#site'),
    groups: () => GROUPS,
    places() {
      const p = currentPost(), d = $('#site').contentDocument;
      if (!p || !d) return [];
      const el = id => d.querySelector(`[data-bblock="${CSS.escape(id)}"]`);
      const out = [];
      p.blocks.forEach((b, k) => { if (el(b.id)) out.push({ at: k, el: el(b.id) }); });
      const last = p.blocks.at(-1);
      if (last && el(last.id)) out.push({ at: p.blocks.length, el: el(last.id), end: true });
      return out;
    },
    insert(at, t) {
      editPost(q => {
        const nb = blankBlock(t, q);
        q.blocks.splice(Math.min(Math.max(0, at), q.blocks.length), 0, nb);
        curBlockId = nb.id; btab = 'block'; activeSub = 'block'; ipNewBlock = nb.id;
      });
    },
  };
  const ipBlog = {
    blog: true,
    frame: () => $('#site'),
    sources: () => (currentPost()?.sources || []).length,
    set(path, v) {
      editPost(q => { const t = ipTarget(q, path); const o = ipDig(t.obj, t.rest.slice(0, -1)); if (o) o[t.rest[t.rest.length - 1]] = v; }, 'ip:' + JSON.stringify(path));
      clearTimeout(ipRedraw);
      ipRedraw = setTimeout(() => ctx.keepFocus(draw), 450);
    },
    splitItem(path, before, after) {
      const i = path[path.length - 1];
      ipAt = { path: JSON.stringify([...path.slice(0, -1), i + 1]), offset: 0 };
      editPost(q => { const t = ipTarget(q, path); const arr = ipDig(t.obj, t.rest.slice(0, -1)); if (Array.isArray(arr)) { arr[i] = before; arr.splice(i + 1, 0, after); } });
    },
    joinItem(path, text, prevLen) {
      const i = path[path.length - 1];
      ipAt = { path: JSON.stringify([...path.slice(0, -1), i - 1]), offset: prevLen };
      editPost(q => { const t = ipTarget(q, path); const arr = ipDig(t.obj, t.rest.slice(0, -1)); if (Array.isArray(arr) && i > 0) { arr[i - 1] = arr[i - 1] + text; arr.splice(i, 1); } });
    },
    /** Enter in a paragraph: the words after the caret start a new paragraph block just below. */
    splitBlock(path, before, after) {
      const post = currentPost(); if (!post) return;
      const nid = nextBlockId(post);
      ipAt = { path: JSON.stringify(['b', nid, 'text']), offset: 0 };
      curBlockId = nid; btab = 'block'; activeSub = 'block';
      editPost(q => { const i = q.blocks.findIndex(b => b.id === path[1]); if (i < 0) return; q.blocks[i].text = before; q.blocks.splice(i + 1, 0, { id: nid, t: 'p', text: after }); });
    },
    prevBlockEl(el) {
      const post = currentPost(); const id = el.closest('[data-bblock]')?.dataset.bblock;
      const i = post?.blocks.findIndex(b => b.id === id);
      const prev = i > 0 ? post.blocks[i - 1] : null;
      if (!prev || !SPLITS.has(prev.t)) return null;
      return el.ownerDocument.querySelector(`[data-bblock="${CSS.escape(prev.id)}"]`);
    },
    /** Backspace at the start of a paragraph: it joins the paragraph above. */
    joinBlock(path, text, prevLen) {
      const post = currentPost(); if (!post) return;
      const i = post.blocks.findIndex(b => b.id === path[1]);
      const prev = post.blocks[i - 1];
      if (!prev) return;
      ipAt = { path: JSON.stringify(['b', prev.id, 'text']), offset: prevLen };
      curBlockId = prev.id;
      editPost(q => { const j = q.blocks.findIndex(b => b.id === path[1]); if (j < 1) return; q.blocks[j - 1].text = (q.blocks[j - 1].text || '') + text; q.blocks.splice(j, 1); });
    },
    focus(path) {
      if (path[0] !== 'b' || (btab === 'block' && curBlockId === path[1])) return;
      curBlockId = path[1]; btab = 'block'; activeSub = 'block';
      ctx.keepFocus(draw);
    },
    save: () => flushBlog(),
    undo: () => doUndo(),
    redo: () => doRedo(),
    focusMode: () => window.VamosColumns?.toggleFocus(),
    escape: () => window.VamosColumns?.exitFocus(),
  };

  async function uploadBlogPic(file, slug) {
    if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a picture`);
    const r = await ctx.call(
      'POST',
      `/api/blog-picture?slug=${encodeURIComponent(slug || 'post')}&name=${encodeURIComponent(file.name)}`,
      await file.arrayBuffer(),
      true
    );
    return r.path;
  }

  /* Insert markdown-style inline syntax around the current selection in the active textarea. */
  function insertFmt(kind, citeNo) {
    const el = (lastFocusId && document.getElementById(lastFocusId)) || document.querySelector('#side textarea');
    if (!el || !('selectionStart' in el)) return;
    const s = el.selectionStart ?? el.value.length;
    const e = el.selectionEnd ?? el.value.length;
    const sel = el.value.slice(s, e);
    let rep = '';
    if (kind === 'bold') rep = `**${sel || 'bold text'}**`;
    else if (kind === 'italic') rep = `*${sel || 'italic text'}*`;
    else if (kind === 'code') rep = `\`${sel || 'code'}\``;
    else if (kind === 'link') rep = `[${sel || 'link label'}](https://)`;
    else if (kind === 'sup') rep = `^${sel || 'note'}^`;
    else if (kind === 'cite') rep = `[^${citeNo || 1}]`;
    el.focus();
    el.value = el.value.slice(0, s) + rep + el.value.slice(e);
    el.setSelectionRange(s + rep.length, s + rep.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- Rendering the 3 columns ---------- */

  function draw() {
    if (!active || !ctx.getD()) return;
    const entry = currentEntry();
    if (entry && curDir !== entry.dir) {
      curDir = entry.dir;
      curBlockId = null;
      confirmDelete = false;
    }

    // Use the unified Warm Archival Paper light theme from desk.css
    $('#app').style.cssText = '';
    $('#where').textContent = entry
      ? `${fmtInfo(postFmt(entry.post)).name} · ${entry.post.title}`
      : 'Writing · Blog Desk';
    syncUndo();

    $('#rail').innerHTML = renderRail(entry);
    renderBlogBar(entry);
    $('#side').innerHTML = renderInspector(entry);
    mark();
  }

  function ruleSummaryText(rules) {
    const reqFail = rules.filter(r => !r.ok && r.severity !== 'advisory').length;
    const advFail = rules.filter(r => !r.ok && r.severity === 'advisory').length;
    if (reqFail > 0) return `${reqFail} required check${reqFail === 1 ? '' : 's'}`;
    if (advFail > 0) return `Ready · ${advFail} advisory`;
    return `${rules.length}/${rules.length} checks pass`;
  }

  function renderBlogBar(entry) {
    const bar = $('#blogbar');
    if (!active) { bar.hidden = true; return; }
    bar.hidden = false;
    if (!entry) {
      bar.innerHTML = `<div class="bb-meta"><span class="bb-state">Writing Desk</span><span>·</span><span>Create a Thought, Essay, Deep Dive, or Review on the left.</span></div>`;
      return;
    }
    const fmt = fmtInfo(postFmt(entry.post));
    const openHref = entry.draft ? `/blog-preview/${encodeURIComponent(entry.dir)}` : `/blog/${encodeURIComponent(entry.post.slug)}`;
    bar.innerHTML = `
      <div class="bb-meta">
        <span class="bb-state ${entry.draft ? '' : 'pub'}">${entry.draft ? 'Draft' : 'Published'}</span>
        <span>·</span>
        <span class="bb-fmt">${esc(fmt.name)}</span>
        <span>·</span>
        <span>${entry.words} words · ${entry.readMinutes} min read</span>
        <span>·</span>
        <span>${esc(ruleSummaryText(entry.rules))}</span>
      </div>
      <div class="bb-r">
        <button type="button" data-bvp="desktop" class="${viewport === 'desktop' ? 'on' : ''}">Desktop</button>
        <button type="button" data-bvp="phone" class="${viewport === 'phone' ? 'on' : ''}">Phone 390px</button>
        <a class="bb-link" href="${esc(openHref)}" target="_blank" rel="noopener">Open tab</a>
        ${entry.draft
          ? `<button type="button" class="primary" data-bact="publish">Publish post</button>`
          : `<button type="button" data-bact="import">Copy to draft</button>`}
      </div>`;
    $('#site').classList.toggle('phone', viewport === 'phone');
  }

  function renderNewPanel() {
    const fmts = formats();
    const selFmt = fmtInfo(newFmt);
    const cats = categories();
    return `<div class="bnew-panel">
      <div class="b-rail-head" style="margin-bottom:6px">
        <h2>New post</h2>
        ${posts().length ? `<button type="button" class="bsec-close" data-bnew-toggle>Close</button>` : ''}
      </div>
      <div class="fmt-grid" role="radiogroup" aria-label="Post format">
        ${fmts.map(f => `<button type="button" class="fmt-opt ${f.id === newFmt ? 'on' : ''}" data-bnew-fmt="${esc(f.id)}" aria-checked="${f.id === newFmt}">
          <b>${esc(f.name)}</b>
          <span>${esc(f.id === 'thought' ? 'Quick note' : f.id === 'essay' ? 'Story / essay' : f.id === 'deep-dive' ? 'Beuk rigor' : 'Rating + specs')}</span>
        </button>`).join('')}
      </div>
      <p class="small" style="margin:0 0 8px">${esc(selFmt.ruleSummary)}</p>
      <label class="fld"><span>Title</span><input id="bNewTitle" autocomplete="off" value="${esc(newTitleDraft)}" placeholder="${esc(newFmt === 'review' ? 'Past Lives, two years later' : newFmt === 'thought' ? 'On leaving margins empty' : newFmt === 'deep-dive' ? 'Why clock drift hides gaps' : 'Notes from a rainy Kyoto morning')}"></label>
      <label class="fld"><span>Category (pick or type any)</span><input id="bNewCat" list="bRailCatList" autocomplete="off" value="${esc(newCatDraft || selFmt.defaultCategory)}" placeholder="${esc(selFmt.defaultCategory)}"></label>
      <datalist id="bRailCatList">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <button type="button" class="btn primary" id="bNewBtn" style="width:100%">Create ${esc(selFmt.name.toLowerCase())} draft</button>
    </div>`;
  }

  function renderRail(entry) {
    const all = posts();
    const filtered = railFmt ? all.filter(e => postFmt(e.post) === railFmt) : all;
    const drafts = filtered.filter(e => e.draft);
    const pub = filtered.filter(e => !e.draft);
    const fmts = formats();

    const card = e => {
      const fmt = fmtInfo(postFmt(e.post));
      const reqFail = e.rules.filter(r => !r.ok && r.severity !== 'advisory').length;
      const on = entry && e.dir === entry.dir;
      return `<div class="bcard ${on ? 'on' : ''}">
        <button type="button" class="bopen" data-bopen="${esc(e.dir)}">
          <span class="btitle">${esc(e.post.title || 'Untitled')}</span>
          <span class="bmeta">
            <span class="bfmt">${esc(fmt.name)}</span>
            <span>·</span>
            <span>${esc(e.post.category || 'Journal')}</span>
            <span>·</span>
            <span>${e.draft ? (reqFail ? `${reqFail} check${reqFail === 1 ? '' : 's'}` : 'Ready') : `${esc(ctx.dLabel(e.post.date))} · ${e.readMinutes}m`}</span>
          </span>
        </button>
        ${!e.draft ? `<div class="bacts"><button type="button" data-bimport="${esc(e.dir)}">Copy to draft</button></div>` : ''}
      </div>`;
    };

    let outline = '';
    if (entry) {
      const secs = getSections(entry.post.blocks);
      outline = `<h2 style="margin-top:16px">Sections</h2>
        ${secs.length ? secs.map((s, idx) => {
          const isLast = idx === secs.length - 1;
          const isSel = curBlockId === s.heading.id;
          return `<div class="bsec ${isSel ? 'on' : ''}">
            <button type="button" class="bsec-go" data-bsec-go="${esc(s.heading.id)}" title="${esc(s.heading.text || '')}">${idx + 1}. ${esc(s.heading.text || 'Untitled')}</button>
            ${isLast
              ? `<span class="bsec-tag" title="Automatically wrapped as the closing card">Closing</span>`
              : `<button type="button" class="bsec-close" data-bsec-close="${idx}" title="Move to end as closing section">Close</button>`}
            <span class="mv">
              <button type="button" data-bsec-mv="-1" data-bsec-idx="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move section up">↑</button>
              <button type="button" data-bsec-mv="1" data-bsec-idx="${idx}" ${isLast ? 'disabled' : ''} aria-label="Move section down">↓</button>
            </span>
          </div>`;
        }).join('') : '<p class="small">No h2 sections yet. Add a section heading when you want chapters or a closing card.</p>'}
        <button type="button" class="btn" style="width:100%;margin-top:6px" data-badd-sec>+ Add section</button>`;
    }

    const filterRow = `<div class="b-rail-filters" role="group" aria-label="Filter posts by format">
      <button type="button" data-bfilter="" class="${railFmt === '' ? 'on' : ''}">All</button>
      ${fmts.map(f => `<button type="button" data-bfilter="${esc(f.id)}" class="${railFmt === f.id ? 'on' : ''}">${esc(f.plural)}</button>`).join('')}
    </div>`;

    return `<div class="b-rail-head">
        <h2>Writing</h2>
        <button type="button" class="b-rail-new" data-bnew-toggle>${showNewForm ? 'Hide' : '+ New post'}</button>
      </div>
      ${(showNewForm || !all.length) ? renderNewPanel() : ''}
      ${filterRow}
      <h2>Drafts (${drafts.length})</h2>
      ${drafts.length ? drafts.map(card).join('') : '<p class="small">No drafts match this view.</p>'}
      <h2 style="margin-top:14px">Published (${pub.length})</h2>
      ${pub.length ? pub.map(card).join('') : '<p class="small">Nothing published yet. Drafts stay private until published.</p>'}
      ${outline}`;
  }

  function renderPalette(at) {
    return GROUPS.map(g => `<p class="bpal-grp">${esc(g.label)}</p>
      <div class="pal" role="menu">${g.items.map(([t, n, s]) => `<button type="button" role="menuitem" data-badd="${t}" data-bat="${at}"><b>${esc(n)}</b><span>${esc(s)}</span></button>`).join('')}</div>`).join('');
  }

  function renderFmtBar(sources) {
    const citeOpts = sources.length
      ? `<select id="bCitePick" aria-label="Insert citation"><option value="">Cite [^n]…</option>${sources.map((s, i) => `<option value="${i + 1}">[^${i + 1}] ${esc((s.title || '').slice(0, 26))}</option>`).join('')}</select>`
      : `<button type="button" data-bfmt="cite" data-bcite="1" title="Insert footnote [^1]">Cite [^1]</button>`;
    return `<div class="fmtbar" role="toolbar" aria-label="Inline formatting">
      <button type="button" data-bfmt="bold" title="Bold (**text**)"><b>B</b></button>
      <button type="button" data-bfmt="italic" title="Italic (*text*)"><i>I</i></button>
      <button type="button" data-bfmt="code" title="Inline code (\`code\`)"><code>&lt;/&gt;</code></button>
      <button type="button" data-bfmt="link" title="Link ([label](url))">Link</button>
      <button type="button" data-bfmt="sup" title="Superscript (^text^)">Sup</button>
      ${citeOpts}
    </div>`;
  }

  function renderRuleCard(r) {
    const cls = r.ok ? 'ok' : r.severity === 'advisory' ? 'advisory' : 'warn';
    const tag = r.ok ? 'Pass' : r.severity === 'advisory' ? 'Note' : 'Required';
    return `<div class="rule ${cls}"><span class="rk">${tag}</span><div><b>${esc(r.label)}</b><span>${esc(r.detail)}</span></div></div>`;
  }

  function renderInspector(entry) {
    bSetters = {};
    if (!entry) {
      return `<h3 class="bt">Writing desk</h3>
        <p class="small">Write across four adaptive formats—Thoughts, Essays, Deep Dives, and Reviews—using 21 structured blocks including photo pairs, reflection notes, bookmark cards, timelines, and review verdict cards.</p>
        <p class="small">Create a draft on the left to begin.</p>`;
    }
    const reqFail = entry.rules.filter(r => !r.ok && r.severity !== 'advisory').length;
    const tabs = [
      ['block', 'Blocks'],
      ['article', 'Article'],
      ['sources', `Rules & Sources${reqFail ? ` (${reqFail})` : entry.post.sources.length ? ` (${entry.post.sources.length})` : ''}`],
    ].map(([t, label]) => `<button type="button" data-btab="${t}" class="${t === btab ? 'on' : ''}" aria-selected="${t === btab}">${esc(label)}</button>`).join('');

    return `<div class="tabs" role="tablist">${tabs}</div>
      ${btab === 'block' ? renderBlockTab(entry) : btab === 'article' ? renderArticleTab(entry) : renderSourcesTab(entry)}`;
  }

  function renderBlockTab(entry) {
    const p = entry.post;
    const b = currentBlock();
    if (!b) {
      const fmt = fmtInfo(postFmt(p));
      const openRules = entry.rules.filter(r => !r.ok);
      return `<p class="small">Click any block in the article preview to edit it, or add a structured block below.</p>
        ${openRules.length
          ? `<h4>${esc(fmt.name)} checks (${openRules.length})</h4>${openRules.map(renderRuleCard).join('')}`
          : `<div class="rule ok"><span class="rk">Ready</span><div><b>All ${esc(fmt.name)} checks pass</b><span>${esc(fmt.ruleSummary)}</span></div></div>`}
        <h4>Add a block to the end</h4>
        ${renderPalette(p.blocks.length)}`;
    }

    const idx = p.blocks.indexOf(b);
    const meta = BLOCK_META[b.t] || { name: b.t, desc: '' };
    const E = (fn, typing) => editPost(q => {
      const x = q.blocks.find(y => y.id === b.id);
      if (x) fn(x, q);
    }, typing);
    const T = (id, label, val, set, o = {}) => BF(id, label, val, v => E(x => set(x, v), id), o);

    const convertibleOpts = GROUPS.flatMap(g => g.items.map(([t, n]) => [t, `${g.label} · ${n}`]));
    const itemTypo = key => bTypoBar(`bityp_${key.replace(/\W/g, '_')}`, b.itemTypos?.[key], v => E(x => ctx.setMapTypo(x, 'itemTypos', key, v)));

    let h = `<h3 class="bt">${esc(meta.name)}</h3>
      <div class="bar">
        <button type="button" data-bblk="up" ${idx <= 0 ? 'disabled' : ''}>Move up</button>
        <button type="button" data-bblk="down" ${idx >= p.blocks.length - 1 ? 'disabled' : ''}>Move down</button>
        <button type="button" data-bblk="dup">Duplicate</button>
        <button type="button" data-bblk="del">Delete</button>
        <button type="button" data-bblk="add">Insert after</button>
        <button type="button" data-bblk="none">Done</button>
      </div>
      <div id="bPalAt" hidden>${renderPalette(idx + 1)}</div>
      ${BF('bType', 'Block type', b.t, v => convertBlockType(b.id, v), { kind: 'select', opts: convertibleOpts })}`;

    if (b.t === 'hr') {
      return h + `<div class="card${activeSub === 'block' ? ' card-focus' : ''}" data-edit-card="block"><p class="small" style="margin:0">Centered typographic ornament separating major beats inside a section.</p></div>`;
    }

    h += `<div class="card${activeSub === 'block' ? ' card-focus' : ''}" data-edit-card="block"${bTypoAttr(b.typo)}>
      ${bTypoBar('btyp', b.typo, v => E(x => { if (v) x.typo = v; else delete x.typo; }))}`;

    if (['p', 'lede', 'h2', 'h3', 'label', 'pull', 'quote', 'excerpt', 'ul', 'ol', 'ul-check', 'ol-check', 'example', 'pic', 'note', 'bookmark', 'timeline', 'verdict'].includes(b.t)) {
      h += renderFmtBar(p.sources || []);
    }

    switch (b.t) {
      case 'p':
      case 'lede':
        h += T('bText', b.t === 'lede' ? 'Lede text' : 'Paragraph text', b.text || '', (x, v) => { x.text = v; }, { kind: 'text', rows: 6 });
        break;
      case 'h2':
      case 'h3':
      case 'label':
        h += T('bText', b.t === 'h2' ? 'Section heading (h2)' : b.t === 'h3' ? 'Sub-heading (h3)' : 'Label text', b.text || '', (x, v) => { x.text = v; });
        if (b.t === 'h2') {
          const secs = getSections(p.blocks);
          const sIdx = secs.findIndex(s => s.heading.id === b.id);
          if (sIdx >= 0 && sIdx === secs.length - 1) {
            h += `<p class="small">This is the final section — the renderer frames it in the <b>closing card</b> automatically.</p>`;
          } else if (sIdx >= 0) {
            h += `<button type="button" class="btn" data-bsec-close="${sIdx}">Make this the closing section</button>`;
          }
        }
        break;
      case 'pull':
      case 'quote':
      case 'excerpt': {
        const qStyles = (ctx.getD()?.blogQuoteStyles || [
          { id: 'cobalt', name: 'Cobalt Rule', desc: 'Classic cobalt hairline framing' },
          { id: 'editorial', name: 'Editorial Drop-Mark', desc: 'Oversized serif quotation glyph' },
          { id: 'card', name: 'Archival Card', desc: 'Crisp framed archival card' },
          { id: 'mono', name: 'Field Log Mono', desc: 'Typewriter transcript aesthetic' },
          { id: 'centered', name: 'Centered Epigraph', desc: 'Classical book centerpiece' },
        ]);
        const curStyle = b.quoteStyle || 'cobalt';
        const activeDesc = qStyles.find(q => q.id === curStyle)?.desc || '';
        h += BF('bQStyle', 'Quote style', curStyle, v => E(x => { if (v && v !== 'cobalt') x.quoteStyle = v; else delete x.quoteStyle; }, 'bQStyle'), {
          kind: 'select',
          opts: qStyles.map(q => [q.id, q.name]),
          hint: activeDesc,
        })
          + T('bText', b.t === 'pull' ? 'Pull quote line' : b.t === 'excerpt' ? 'Excerpt text' : 'Quote text', b.text || '', (x, v) => { x.text = v; }, { kind: 'text', rows: 4 })
          + T('bCite', 'Attribution / cite (optional)', b.cite || '', (x, v) => { x.cite = v; }, { ph: 'Author, book, film, or context' });
        break;
      }
      case 'ul':
      case 'ol':
      case 'ul-check':
      case 'ol-check':
        if (b.t === 'ol' || b.t === 'ol-check') {
          h += T('bStart', 'Starting number', String(b.start || 1), (x, v) => {
            const n = Number(v);
            if (n > 1) x.start = n; else delete x.start;
          }, { kind: 'number' });
        }
        h += T('bItems', 'Items, one per line', (b.items || []).join('\n'), (x, v) => {
          x.items = v.split('\n').map(s => s.trim()).filter(Boolean);
        }, { kind: 'text', rows: 7, hint: 'Supports **bold**, *italic*, `code`, [links](url), and [^1] citations.' });
        break;
      case 'example':
        h += T('bTitle', 'Box label / heading (optional)', b.title || '', (x, v) => { x.title = v; }, { ph: 'Worked example' })
          + T('bItems', 'Paragraphs, a blank line between', (b.items || []).join('\n\n'), (x, v) => {
            x.items = v.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
          }, { kind: 'text', rows: 7 });
        break;
      case 'table':
        h += T('bCap', 'Table caption (optional)', b.caption || '', (x, v) => { x.caption = v; })
          + T('bHeaders', 'Column headers, separated by |', (b.headers || []).join(' | '), (x, v) => {
            x.headers = v.split('|').map(s => s.trim()).filter(Boolean);
          })
          + T('bRows', 'Rows (one per line, | between cells; start with # for a group row)', formatTableRows(b.rows), (x, v) => {
            x.rows = parseTableRows(v);
          }, { kind: 'text', rows: 9 });
        break;
      case 'pic':
        h += `<div class="pics">${b.src ? `<img src="/${esc(b.src.replace(/^\//, ''))}" alt="">` : ''}</div>
          <label class="file">${b.src ? 'Replace picture' : 'Upload picture'}<input type="file" accept="image/*" data-bup="block"></label>
          ${T('bSrc', 'Image path', b.src || '', (x, v) => { x.src = v.trim(); }, { ph: 'img/blog/...' })}
          ${BF('bDec', 'Illustration / decorative (leave alt text empty)', !!b.decorative, v => E(x => { x.decorative = v; if (v) x.alt = ''; }), { kind: 'check' })}
          ${!b.decorative ? T('bAlt', 'Alt text (describes the picture for screen readers)', b.alt || '', (x, v) => { x.alt = v; }) : ''}
          ${T('bCapText', 'Caption (optional)', b.captionText || '', (x, v) => { x.captionText = v; }, { kind: 'text', rows: 2 })}
          ${BF('bPos', 'Width / placement', b.position || 'wide', v => E(x => { x.position = v; }), { kind: 'select', opts: [['inline', 'Body column'], ['wide', 'Wide'], ['full', 'Full bleed']] })}`;
        break;
      case 'gallery': {
        const imgs = b.images || [];
        h += BF('bGalLayout', 'Gallery layout', b.layout || 'pair', v => E(x => { x.layout = v === 'strip' ? 'strip' : 'pair'; }), {
          kind: 'select',
          opts: [['pair', '2-Up Diptych Pair'], ['strip', 'Horizontal Photo Strip']],
        })
          + `<div class="bar"><label class="file" style="margin:0">Upload photos<input type="file" accept="image/*" multiple data-bup="gallery-multi"></label><button type="button" data-bgal-add>+ Add slot</button></div>`
          + imgs.map((img, i) => {
            const sk = `gal:${i}`;
            return `<div class="b-subcard${activeSub === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${bTypoAttr(b.itemTypos?.[sk])}>
            <div class="fh">
              <b>Photo ${i + 1}</b>
              <span class="mv">
                <button type="button" data-bgal-mv="-1" data-bgal-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move photo up">↑</button>
                <button type="button" data-bgal-mv="1" data-bgal-i="${i}" ${i === imgs.length - 1 ? 'disabled' : ''} aria-label="Move photo down">↓</button>
              </span>
            </div>
            ${itemTypo(sk)}
            <div class="pics">${img.src ? `<img src="/${esc(img.src.replace(/^\//, ''))}" alt="">` : ''}</div>
            <label class="file" style="margin-bottom:8px">${img.src ? 'Replace photo' : 'Upload photo'}<input type="file" accept="image/*" data-bup="gallery" data-gidx="${i}"></label>
            ${T(`bGalSrc${i}`, 'Image path', img.src || '', (x, v) => { x.images[i].src = v.trim(); }, { ph: 'img/blog/...' })}
            ${BF(`bGalDec${i}`, 'Decorative (empty alt)', !!img.decorative, v => E(x => { x.images[i].decorative = v; if (v) x.images[i].alt = ''; }), { kind: 'check' })}
            ${!img.decorative ? T(`bGalAlt${i}`, 'Alt text', img.alt || '', (x, v) => { x.images[i].alt = v; }) : ''}
            ${T(`bGalCap${i}`, 'Photo caption (optional)', img.caption || '', (x, v) => { x.images[i].caption = v; })}
            <button type="button" data-bgal-del="${i}">Remove photo</button>
          </div>`;
          }).join('')
          + T('bCapText', 'Group caption (optional)', b.captionText || '', (x, v) => { x.captionText = v; }, { kind: 'text', rows: 2 });
        break;
      }
      case 'note':
        h += T('bKicker', 'Kicker label (pick or type any)', b.kicker || 'Reflection', (x, v) => { x.kicker = v; }, { list: 'bKickerList', ph: 'Reflection' })
          + `<datalist id="bKickerList">${kickers().map(k => `<option value="${esc(k)}">`).join('')}</datalist>`
          + T('bTitle', 'Title (optional)', b.title || '', (x, v) => { x.title = v; }, { ph: 'A quiet takeaway' })
          + T('bText', 'Note prose (blank line between paragraphs)', b.text || '', (x, v) => { x.text = v; }, { kind: 'text', rows: 6 });
        break;
      case 'bookmark':
        h += T('bTitle', 'Bookmark title', b.title || '', (x, v) => { x.title = v; }, { ph: 'Book, film, article, or place' })
          + T('bUrl', 'URL (https://...)', b.url || '', (x, v) => { x.url = v.trim(); }, { ph: 'https://...' })
          + T('bMeta', 'Creator / publication / year', b.meta || '', (x, v) => { x.meta = v; }, { ph: 'Author · Publisher · 2026' })
          + T('bText', 'Your commentary note', b.text || '', (x, v) => { x.text = v; }, { kind: 'text', rows: 4 })
          + `<div class="pics">${b.thumb ? `<img src="/${esc(b.thumb.replace(/^\//, ''))}" alt="">` : ''}</div>
            <div class="bar">
              <label class="file" style="margin:0">${b.thumb ? 'Replace thumbnail' : 'Upload thumbnail (optional)'}<input type="file" accept="image/*" data-bup="bookmark"></label>
              ${b.thumb ? `<button type="button" data-bbm-clear>Remove thumbnail</button>` : ''}
            </div>`;
        break;
      case 'timeline': {
        const entries = b.entries || [];
        h += T('bTitle', 'Timeline heading (optional)', b.title || '', (x, v) => { x.title = v; }, { ph: 'Itinerary / Chapter beats' })
          + entries.map((en, i) => {
            const sk = `tl:${i}`;
            return `<div class="b-subcard${activeSub === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${bTypoAttr(b.itemTypos?.[sk])}>
            <div class="fh">
              <b>Beat ${i + 1}</b>
              <span class="mv">
                <button type="button" data-btl-mv="-1" data-btl-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move beat up">↑</button>
                <button type="button" data-btl-mv="1" data-btl-i="${i}" ${i === entries.length - 1 ? 'disabled' : ''} aria-label="Move beat down">↓</button>
              </span>
            </div>
            ${itemTypo(sk)}
            <div class="row2">
              ${T(`bTlLbl${i}`, 'Date / beat label', en.label || '', (x, v) => { x.entries[i].label = v; }, { ph: 'Day 01 / 1998' })}
              ${T(`bTlHead${i}`, 'Heading', en.heading || '', (x, v) => { x.entries[i].heading = v; }, { ph: 'What happened' })}
            </div>
            ${T(`bTlTxt${i}`, 'Details', en.text || '', (x, v) => { x.entries[i].text = v; }, { kind: 'text', rows: 3 })}
            <button type="button" data-btl-del="${i}">Remove beat</button>
          </div>`;
          }).join('')
          + `<button type="button" class="btn" data-btl-add>+ Add beat</button>`;
        break;
      }
      case 'verdict': {
        const specs = b.specs || [];
        h += T('bVSubj', 'Subject (book, film, place, album…)', b.subject || '', (x, v) => { x.subject = v; })
          + `<div class="row2">
            ${T('bVSub', 'Creator / Year / Medium', b.subtitle || '', (x, v) => { x.subtitle = v; }, { ph: 'Celine Song · 2023 · Film' })}
            ${T('bVScore', 'Rating / Verdict stamp', b.score || '', (x, v) => { x.score = v; }, { ph: '9 / 10 or Essential' })}
          </div>`
          + `<h4>Details & specs</h4>`
          + specs.map((sp, i) => {
            const sk = `vsp:${i}`;
            return `<div class="b-subcard${activeSub === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${bTypoAttr(b.itemTypos?.[sk])}>
            ${itemTypo(sk)}
            <div class="row2">
              ${T(`bVKey${i}`, 'Label', sp.key || '', (x, v) => { x.specs[i].key = v; }, { ph: 'Runtime / Edition' })}
              ${T(`bVVal${i}`, 'Value', sp.value || '', (x, v) => { x.specs[i].value = v; }, { ph: '106 min / Hardcover' })}
            </div>
            <div class="bar" style="margin:0">
              <button type="button" data-bvsp-mv="-1" data-bvsp-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" data-bvsp-mv="1" data-bvsp-i="${i}" ${i === specs.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" data-bvsp-del="${i}">Remove</button>
            </div>
          </div>`;
          }).join('')
          + `<div class="bar"><button type="button" data-bvsp-add>+ Add detail row</button></div>`
          + T('bText', 'Verdict summary', b.text || '', (x, v) => { x.text = v; }, { kind: 'text', rows: 4 });
        break;
      }
    }
    h += `</div>`;
    return h + renderClaims(entry, b.id);
  }

  /* The covenant on a post: each number and quotation is cited in its own sentence, or marked as V's word. */
  function renderClaims(entry, at) {
    const claims = (entry.claims || []).filter(c => c.block === at);
    if (!claims.length) return '';
    const name = c => c.key === 'quote' ? 'This quotation' : `“${c.key}”`;
    return `<h4>Claims in the text</h4><p class="small">${at === 'head'
      ? 'A number in the title or summary passes when the article backs the same number, or when it is your word.'
      : 'Each number or quotation needs a source. Cite one in the same sentence with <code>[^1]</code>, or say it is your word.'}</p>`
      + claims.map((c, i) => c.ok === 'cited'
        ? `<div class="rule ok"><span class="rk">Backed</span><div><b>${esc(name(c))}</b><span>Has a source.</span></div></div>`
        : BF(`bClaim${i}`, name(c), c.ok, v => editPost(q => {
          q.ties = q.ties || {};
          q.ties[at] = q.ties[at] || {};
          if (v) q.ties[at][c.key] = 'v'; else delete q.ties[at][c.key];
        }), { kind: 'select', opts: [['', 'No source yet'], ['v', 'My word']] })).join('');
  }

  function convertBlockType(blockId, newType) {
    editPost(q => {
      const idx = q.blocks.findIndex(x => x.id === blockId);
      if (idx < 0) return;
      const old = q.blocks[idx];
      if (old.t === newType) return;
      const fresh = blankBlock(newType, q);
      fresh.id = old.id;
      const flatText = old.text || (old.items || []).join('\n') || '';
      if ('text' in fresh && flatText) fresh.text = flatText;
      if ('items' in fresh) {
        fresh.items = old.items?.length ? old.items : flatText ? flatText.split('\n').map(s => s.trim()).filter(Boolean) : fresh.items;
      }
      if ('cite' in fresh && old.cite) fresh.cite = old.cite;
      if ('title' in fresh && old.title) fresh.title = old.title;
      q.blocks[idx] = fresh;
    });
  }

  function renderArticleTab(entry) {
    const p = entry.post;
    const E = (fn, typing) => editPost(q => fn(q), typing);
    const lead = p.leadPic || { src: '', alt: '', decorative: false, caption: '' };
    const fmts = formats();
    const curFmt = postFmt(p);
    const curFmtMeta = fmtInfo(curFmt);
    const cats = categories();
    const fontPresets = ctx.getD()?.blogFontPresets || [
      { id: 'editorial', name: 'Editorial Archival', desc: 'Literata + Karla + IBM Plex Mono' },
      { id: 'book', name: 'Classic Book Serif', desc: 'Cormorant Garamond + Literata + IBM Plex Mono' },
      { id: 'technical', name: 'Modern Technical', desc: 'Bricolage Grotesque + Inter + JetBrains Mono' },
      { id: 'literary', name: 'Literary Slab', desc: 'Cormorant Garamond + Bitter + IBM Plex Mono' },
      { id: 'swiss', name: 'Swiss Studio', desc: 'Archivo + Karla + JetBrains Mono' },
    ];
    const curFont = p.fontPreset || 'editorial';
    const fontDesc = fontPresets.find(f => f.id === curFont)?.desc || '';

    return `<h3 class="bt">${entry.draft ? 'Draft settings' : 'Published post settings'}</h3>
      <div class="card${activeSub === 'article' ? ' card-focus' : ''}" data-edit-card="article"${bTypoAttr(p.headTypo)}>
      ${bTypoBar('bhtyp', p.headTypo, v => E(q => { if (v) q.headTypo = v; else delete q.headTypo; }))}
      ${BF('aFormat', 'Post format', curFmt, v => E(q => { q.format = v; }), {
        kind: 'select',
        opts: fmts.map(f => [f.id, `${f.name} — ${f.desc}`]),
        hint: `Active rules: ${curFmtMeta.ruleSummary}`,
      })}
      ${BF('aTitle', 'Title', p.title, v => E(q => { q.title = v; }, 'aTitle'))}
      ${BF('aSlug', 'URL slug', p.slug, v => E(q => { q.slug = v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, ''); }, 'aSlug'), { hint: `Folder: content/blog/${entry.dir}/` })}
      <div class="row2">
        ${BF('aCat', 'Category (pick or type)', p.category, v => E(q => { q.category = v; }, 'aCat'), { list: 'bArtCatList' })}
        ${BF('aDate', 'Date', p.date, v => E(q => { q.date = v; }, 'aDate'), { kind: 'date' })}
      </div>
      <datalist id="bArtCatList">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      ${BF('aFont', 'Typography / Font pairing', curFont, v => E(q => { if (v && v !== 'editorial') q.fontPreset = v; else delete q.fontPreset; }, 'aFont'), { kind: 'select', opts: fontPresets.map(f => [f.id, f.name]), hint: fontDesc })}
      ${BF('aDek', 'Summary / dek', p.dek, v => E(q => { q.dek = v; }, 'aDek'), { kind: 'text', rows: 3 })}
      </div>
      <h4>Lead picture (optional)</h4>
      <div class="card${activeSub === 'lead' ? ' card-focus' : ''}" data-edit-card="lead">
      <div class="pics">${lead.src ? `<img src="/${esc(lead.src.replace(/^\//, ''))}" alt="">` : ''}</div>
      <div class="bar">
        <label class="file" style="margin:0">${lead.src ? 'Replace lead picture' : 'Upload lead picture'}<input type="file" accept="image/*" data-bup="lead"></label>
        ${lead.src ? `<button type="button" data-blead-clear>Remove</button>` : ''}
      </div>
      ${lead.src ? `
        ${BF('aLeadDec', 'Illustration / decorative (leave alt empty)', !!lead.decorative, v => E(q => { q.leadPic = { ...lead, decorative: v, alt: v ? '' : lead.alt }; }, 'defer-redraw'), { kind: 'check' })}
        ${!lead.decorative ? BF('aLeadAlt', 'Lead picture alt text', lead.alt || '', v => E(q => { q.leadPic = { ...lead, alt: v }; }, 'aLeadAlt')) : ''}
        ${BF('aLeadCap', 'Lead caption', lead.caption || '', v => E(q => { q.leadPic = { ...lead, caption: v }; }, 'aLeadCap'))}
      ` : ''}
      </div>
      ${renderClaims(entry, 'head')}
      <h4>Lifecycle</h4>
      <div class="bar">
        ${entry.draft
          ? `<button type="button" class="primary" data-bact="publish">Publish draft</button>`
          : `<button type="button" class="primary" data-bact="import">Copy to draft</button>`}
        <button type="button" data-bact="askdel">Delete ${entry.draft ? 'draft' : 'post'}</button>
      </div>
      ${confirmDelete ? `<div class="confirm-row">
        <span>Delete <b>${esc(p.title)}</b> from disk?</span>
        <button type="button" class="danger" data-bact="confirmdel">Yes, delete</button>
        <button type="button" data-bact="canceldel">Cancel</button>
      </div>` : ''}
      <p class="small">Published posts are saved to <code>content/blog/&lt;date&gt;-&lt;slug&gt;/</code> with both <code>post.json</code> and semantic <code>post.html</code>, and are bundled automatically into <code>dist/blog/</code>.</p>`;
  }

  function renderSourcesTab(entry) {
    const p = entry.post;
    const fmt = fmtInfo(postFmt(p));
    const rulesHtml = entry.rules.map(renderRuleCard).join('');

    const sourcesHtml = (p.sources || []).map((s, idx) => {
      const n = idx + 1;
      const sk = `src:${idx}`;
      return `<div class="card${activeSub === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${bTypoAttr(s.typo)}>
        <div class="fh">
          <b>[${n}] Source s${n}</b>
          <span class="mv">
            <button type="button" data-bsrc-mv="-1" data-bsrc-i="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move source up">↑</button>
            <button type="button" data-bsrc-mv="1" data-bsrc-i="${idx}" ${idx === p.sources.length - 1 ? 'disabled' : ''} aria-label="Move source down">↓</button>
          </span>
        </div>
        ${bTypoBar(`bstyp_${idx}`, s.typo, v => editPost(q => { if (v) q.sources[idx].typo = v; else delete q.sources[idx].typo; }))}
        ${BF(`bsT${idx}`, 'Title', s.title || '', v => editPost(q => { q.sources[idx].title = v; }, `bsT${idx}`))}
        ${BF(`bsU${idx}`, 'URL (optional)', s.url || '', v => editPost(q => { q.sources[idx].url = v.trim(); }, `bsU${idx}`), { ph: 'https://...' })}
        ${BF(`bsP${idx}`, 'Publisher / context', s.pub || '', v => editPost(q => { q.sources[idx].pub = v; }, `bsP${idx}`), { ph: 'Book, film, essay, log…' })}
        ${BF(`bsN${idx}`, 'Note (optional)', s.note || '', v => editPost(q => { q.sources[idx].note = v; }, `bsN${idx}`), { kind: 'text', rows: 2 })}
        <div class="bar" style="margin:0">
          <button type="button" data-bsrc-del="${idx}">Remove source</button>
        </div>
      </div>`;
    }).join('');

    return `<h4 style="margin-top:0">${esc(fmt.name)} editorial checks</h4>
      <p class="small" style="margin-top:0">${esc(fmt.ruleSummary)}</p>
      ${rulesHtml}
      <h4>Sources &amp; Footnotes (${p.sources.length})</h4>
      <p class="small">Cite any source in a paragraph, note, or list with <code>[^1]</code>, <code>[^2]</code>, etc. Links resolve to <code>#s1</code> at the foot of the piece.</p>
      ${sourcesHtml || '<p class="small">No sources added yet (optional unless you are writing a Deep Dive or adding footnotes).</p>'}
      <button type="button" class="primary" data-bsrc-add>+ Add source</button>`;
  }

  /* ---------- Preview iframe & selection ---------- */

  function loadFrame() {
    if (!active) return;
    const f = $('#site');
    const entry = currentEntry();
    try { f.dataset.keep = String(f.contentWindow?.scrollY || 0); } catch { f.dataset.keep = '0'; }
    f.classList.toggle('phone', viewport === 'phone');
    if (!ipAt) ipAt = window.VamosInplace?.capture(f.contentDocument) || null;
    if (!entry) {
      f.src = `/blog?t=${Date.now()}`;
      return;
    }
    f.src = `/blog-preview/${encodeURIComponent(entry.dir)}?marks=${ctx.getMarks() ? 1 : 0}&t=${Date.now()}`;
  }

  function mark() {
    if (!active) return;
    const doc = $('#site').contentDocument;
    if (!doc) return;
    doc.querySelectorAll('.vamos-on,.vamos-sub-on').forEach(x => x.classList.remove('vamos-on', 'vamos-sub-on'));
    if (btab === 'block' && curBlockId) {
      const bEl = doc.querySelector(`[data-bblock="${CSS.escape(curBlockId)}"]`);
      bEl?.classList.add('vamos-on');
      if (activeSub && activeSub !== 'block') bEl?.querySelector(`[data-bsub="${CSS.escape(activeSub)}"]`)?.classList.add('vamos-sub-on');
    } else if (btab === 'article' && (activeSub === 'article' || activeSub === 'lead')) {
      doc.querySelector(`[data-bhead="${CSS.escape(activeSub)}"]`)?.classList.add('vamos-sub-on');
    } else if (btab === 'sources' && activeSub?.startsWith('src:')) {
      doc.querySelector(`[data-bsrc="${CSS.escape(activeSub.slice(4))}"]`)?.classList.add('vamos-sub-on');
    }
  }

  function onFrameLoad(doc) {
    if (!active || !doc) return;
    mark();
    if (ctx.getMarks()) {
      window.VamosInsert?.attach(doc, insBlog);
      window.VamosInplace?.attach(doc, ipBlog);
      if (ipNewBlock) window.VamosInsert?.focusBlock(doc, doc.querySelector(`[data-bblock="${CSS.escape(ipNewBlock)}"]`));
      else window.VamosInplace?.restore(doc, ipAt);
    }
    ipAt = null; ipNewBlock = null;
    doc.addEventListener('click', e => {
      if (e.target.closest('header.bar, nav.back')) return;
      const onText = !!e.target.closest('[data-ed]');   // the caret stays in the page; the panel follows along
      const headEl = e.target.closest('[data-bhead]');
      if (headEl) {
        e.preventDefault();
        btab = 'article';
        activeSub = headEl.dataset.bhead;
        ctx.keepFocus(draw);
        mark();
        if (!onText) ctx.focusEditableCard?.(activeSub, activeSub === 'article' ? 'aTitle' : 'aLeadAlt');
        return;
      }
      const srcEl = e.target.closest('[data-bsrc]');
      if (srcEl) {
        e.preventDefault();
        btab = 'sources';
        activeSub = `src:${srcEl.dataset.bsrc}`;
        draw();
        mark();
        ctx.focusEditableCard?.(activeSub);
        return;
      }
      const el = e.target.closest('[data-bblock]');
      if (!el) return;
      e.preventDefault();
      const subEl = e.target.closest('[data-bsub]');
      curBlockId = el.dataset.bblock;
      btab = 'block';
      activeSub = subEl?.dataset.bsub || 'block';
      ctx.keepFocus(draw);
      mark();
      if (!onText) ctx.focusEditableCard?.(activeSub);
    }, true);

    doc.addEventListener('dragover', e => {
      const el = e.target.closest('[data-bblock]');
      if (!el) return;
      const b = currentPost()?.blocks.find(x => x.id === el.dataset.bblock);
      if (b && (b.t === 'pic' || b.t === 'gallery' || b.t === 'bookmark')) { e.preventDefault(); el.classList.add('vamos-on'); }
    });
    doc.addEventListener('drop', async e => {
      const el = e.target.closest('[data-bblock]');
      if (!el) return;
      const p = currentPost();
      const b = p?.blocks.find(x => x.id === el.dataset.bblock);
      if (!b || !e.dataTransfer?.files?.length) return;
      if (!['pic', 'gallery', 'bookmark'].includes(b.t)) return;
      e.preventDefault();
      try {
        curBlockId = b.id;
        btab = 'block';
        if (b.t === 'gallery') {
          const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
          const paths = [];
          for (const f of files) paths.push(await uploadBlogPic(f, p.slug));
          editPost(q => {
            const target = q.blocks.find(x => x.id === b.id);
            if (!target) return;
            target.images = target.images || [];
            for (const path of paths) {
              const empty = target.images.find(img => !img.src);
              if (empty) empty.src = path;
              else target.images.push({ src: path, alt: '', decorative: false, caption: '' });
            }
          });
        } else {
          const path = await uploadBlogPic(e.dataTransfer.files[0], p.slug);
          editPost(q => {
            const target = q.blocks.find(x => x.id === b.id);
            if (!target) return;
            if (target.t === 'bookmark') target.thumb = path;
            else target.src = path;
          });
        }
      } catch (err) { ctx.showErr(err); }
    });
  }

  /* ---------- Event handlers ---------- */

  function onFocus(e) {
    if (!active) return;
    if (e.target.matches?.('#side textarea, #side input[type="text"]')) lastFocusId = e.target.id;
    const card = e.target?.closest?.('#side [data-edit-card]');
    if (card) {
      const key = card.dataset.editCard;
      if (key !== activeSub || !card.classList.contains('card-focus')) {
        activeSub = key;
        document.querySelectorAll('#side .card-focus').forEach(el => el.classList.remove('card-focus'));
        card.classList.add('card-focus');
        mark();
      }
    }
  }

  function onInput(e) {
    if (!active) return;
    if (e.target.id === 'bNewTitle') { newTitleDraft = e.target.value; return; }
    if (e.target.id === 'bNewCat') { newCatDraft = e.target.value; return; }
    const s = bSetters[e.target.dataset.bf];
    if (!s || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
    s.set(e.target.value);
  }

  async function onChange(e) {
    if (!active) return;
    const x = e.target;
    if (x.id === 'bCitePick' && x.value) {
      const n = x.value;
      x.value = '';
      insertFmt('cite', n);
      return;
    }
    if (x.type === 'file' && x.dataset.bup && x.files?.length) {
      const p = currentPost();
      if (!p) return;
      try {
        ctx.saved('Uploading…');
        if (x.dataset.bup === 'gallery-multi') {
          const paths = [];
          for (const f of [...x.files]) paths.push(await uploadBlogPic(f, p.slug));
          editPost(q => {
            const b = q.blocks.find(y => y.id === curBlockId);
            if (!b) return;
            b.images = b.images || [];
            for (const path of paths) {
              const empty = b.images.find(img => !img.src);
              if (empty) empty.src = path;
              else b.images.push({ src: path, alt: '', decorative: false, caption: '' });
            }
          });
        } else {
          const path = await uploadBlogPic(x.files[0], p.slug);
          if (x.dataset.bup === 'lead') {
            editPost(q => { q.leadPic = { src: path, alt: q.leadPic?.alt || '', decorative: !!q.leadPic?.decorative, caption: q.leadPic?.caption || '' }; });
          } else if (x.dataset.bup === 'gallery') {
            const gidx = +x.dataset.gidx;
            editPost(q => {
              const b = q.blocks.find(y => y.id === curBlockId);
              if (b?.images?.[gidx]) b.images[gidx].src = path;
            });
          } else if (x.dataset.bup === 'bookmark') {
            editPost(q => {
              const b = q.blocks.find(y => y.id === curBlockId);
              if (b) b.thumb = path;
            });
          } else {
            editPost(q => {
              const b = q.blocks.find(y => y.id === curBlockId);
              if (b) b.src = path;
            });
          }
        }
      } catch (err) { ctx.showErr(err); ctx.saved('Not saved'); }
      return;
    }
    const s = bSetters[x.dataset.bf];
    if (!s) return;
    if (x.type === 'checkbox') s.set(x.checked);
    else if (x.tagName === 'SELECT') s.set(x.value);
  }

  async function onClick(e) {
    if (!active) return false;
    const t = e.target.closest('button');
    if (!t) return false;

    if (t.dataset.typoBtn) { const s = bSetters[t.dataset.typoBtn]; if (s) s.set(); return true; }
    if (t.dataset.btab) { btab = t.dataset.btab; activeSub = null; confirmDelete = false; draw(); return true; }
    if (t.dataset.bvp) { viewport = t.dataset.bvp; draw(); return true; }

    if (t.dataset.bfilter !== undefined) {
      railFmt = t.dataset.bfilter;
      draw();
      return true;
    }
    if (t.dataset.bnewToggle !== undefined) {
      showNewForm = !showNewForm;
      draw();
      if (showNewForm) $('#bNewTitle')?.focus();
      return true;
    }
    if (t.dataset.bnewFmt) {
      newFmt = t.dataset.bnewFmt;
      newCatDraft = fmtInfo(newFmt).defaultCategory;
      draw();
      return true;
    }

    if (t.dataset.bopen) {
      if (bPending) await flushBlog();
      curDir = t.dataset.bopen;
      curBlockId = null;
      btab = 'block';
      confirmDelete = false;
      history.replaceState(null, '', '#blog/' + encodeURIComponent(curDir));
      draw();
      loadFrame();
      return true;
    }

    if (t.id === 'bNewBtn') {
      const title = ($('#bNewTitle')?.value || newTitleDraft || '').trim() || `Untitled ${fmtInfo(newFmt).name.toLowerCase()}`;
      const category = ($('#bNewCat')?.value || newCatDraft || fmtInfo(newFmt).defaultCategory).trim();
      ctx.saved('Creating…');
      try {
        const r = await ctx.call('POST', '/api/blog', { title, category, format: newFmt });
        ctx.setD(r);
        curDir = r.blogPost?.dir || null;
        curBlockId = r.blogPost?.post?.blocks?.[0]?.id || null;
        btab = 'block';
        showNewForm = false;
        newTitleDraft = '';
        newCatDraft = '';
        ctx.showErr(null);
        ctx.saved(`${fmtInfo(newFmt).name} draft created`);
        history.replaceState(null, '', '#blog/' + encodeURIComponent(curDir || ''));
        draw();
        loadFrame();
      } catch (err) { ctx.showErr(err); ctx.saved('Not saved'); }
      return true;
    }

    if (t.dataset.bimport || t.dataset.bact === 'import') {
      const dir = t.dataset.bimport || curDir;
      if (!dir) return true;
      ctx.saved('Copying to draft…');
      try {
        const r = await ctx.call('POST', `/api/blog/${encodeURIComponent(dir)}/import`);
        ctx.setD(r);
        curDir = r.blogPost?.dir || curDir;
        curBlockId = null;
        btab = 'block';
        ctx.showErr(null);
        ctx.saved(r.said || 'Copied to draft');
        draw();
        loadFrame();
      } catch (err) { ctx.showErr(err); }
      return true;
    }

    if (t.dataset.bact === 'publish') {
      const entry = currentEntry();
      if (!entry || !entry.draft) return true;
      if (bPending) await flushBlog();
      ctx.saved('Publishing…');
      try {
        const r = await ctx.call('POST', `/api/blog/${encodeURIComponent(entry.dir)}/publish`);
        ctx.setD(r);
        curDir = r.blogPost?.dir || curDir;
        ctx.showErr(null);
        ctx.saved(r.said || 'Published');
        history.replaceState(null, '', '#blog/' + encodeURIComponent(curDir));
        draw();
        loadFrame();
      } catch (err) { ctx.showErr(err); ctx.saved('Not published'); }
      return true;
    }

    if (t.dataset.bact === 'askdel') { confirmDelete = true; draw(); return true; }
    if (t.dataset.bact === 'canceldel') { confirmDelete = false; draw(); return true; }
    if (t.dataset.bact === 'confirmdel') {
      const entry = currentEntry();
      if (!entry) return true;
      ctx.saved('Deleting…');
      try {
        const r = await ctx.call('DELETE', `/api/blog/${encodeURIComponent(entry.dir)}`);
        ctx.setD(r);
        curDir = (r.blog || [])[0]?.dir || null;
        curBlockId = null;
        confirmDelete = false;
        ctx.showErr(null);
        ctx.saved('Deleted');
        draw();
        loadFrame();
      } catch (err) { ctx.showErr(err); }
      return true;
    }

    if (t.dataset.bleadClear !== undefined) {
      editPost(q => { delete q.leadPic; });
      return true;
    }
    if (t.dataset.bbmClear !== undefined) {
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (b) delete b.thumb;
      });
      return true;
    }

    // Gallery sub-item controls
    if (t.dataset.bgalAdd !== undefined) {
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b) return;
        b.images = b.images || [];
        b.images.push({ src: '', alt: '', decorative: false, caption: '' });
      });
      return true;
    }
    if (t.dataset.bgalDel !== undefined) {
      const idx = +t.dataset.bgalDel;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (b?.images) { const n = b.images.length; b.images.splice(idx, 1); ctx.delMapTypo?.(b, 'itemTypos', 'gal', idx, n); }
      });
      return true;
    }
    if (t.dataset.bgalMv !== undefined) {
      const idx = +t.dataset.bgalI;
      const d = +t.dataset.bgalMv;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b?.images) return;
        const j = idx + d;
        if (j < 0 || j >= b.images.length) return;
        [b.images[idx], b.images[j]] = [b.images[j], b.images[idx]];
        ctx.swapMapTypo?.(b, 'itemTypos', 'gal', idx, j);
      });
      return true;
    }

    // Timeline sub-item controls
    if (t.dataset.btlAdd !== undefined) {
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b) return;
        b.entries = b.entries || [];
        b.entries.push({ label: `Beat ${b.entries.length + 1}`, heading: 'New beat', text: '' });
      });
      return true;
    }
    if (t.dataset.btlDel !== undefined) {
      const idx = +t.dataset.btlDel;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (b?.entries) { const n = b.entries.length; b.entries.splice(idx, 1); ctx.delMapTypo?.(b, 'itemTypos', 'tl', idx, n); }
      });
      return true;
    }
    if (t.dataset.btlMv !== undefined) {
      const idx = +t.dataset.btlI;
      const d = +t.dataset.btlMv;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b?.entries) return;
        const j = idx + d;
        if (j < 0 || j >= b.entries.length) return;
        [b.entries[idx], b.entries[j]] = [b.entries[j], b.entries[idx]];
        ctx.swapMapTypo?.(b, 'itemTypos', 'tl', idx, j);
      });
      return true;
    }

    // Verdict spec-row controls
    if (t.dataset.bvspAdd !== undefined) {
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b) return;
        b.specs = b.specs || [];
        b.specs.push({ key: 'Detail', value: '' });
      });
      return true;
    }
    if (t.dataset.bvspDel !== undefined) {
      const idx = +t.dataset.bvspDel;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (b?.specs) { const n = b.specs.length; b.specs.splice(idx, 1); ctx.delMapTypo?.(b, 'itemTypos', 'vsp', idx, n); }
      });
      return true;
    }
    if (t.dataset.bvspMv !== undefined) {
      const idx = +t.dataset.bvspI;
      const d = +t.dataset.bvspMv;
      editPost(q => {
        const b = q.blocks.find(y => y.id === curBlockId);
        if (!b?.specs) return;
        const j = idx + d;
        if (j < 0 || j >= b.specs.length) return;
        [b.specs[idx], b.specs[j]] = [b.specs[j], b.specs[idx]];
        ctx.swapMapTypo?.(b, 'itemTypos', 'vsp', idx, j);
      });
      return true;
    }

    if (t.dataset.bfmt) {
      insertFmt(t.dataset.bfmt, t.dataset.bcite);
      return true;
    }

    // Section outline interactions
    if (t.dataset.bsecGo) {
      curBlockId = t.dataset.bsecGo;
      btab = 'block';
      activeSub = 'block';
      draw();
      $('#site').contentDocument?.querySelector(`[data-bblock="${CSS.escape(curBlockId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ctx.focusEditableCard?.('block', 'bText');
      return true;
    }

    if (t.dataset.bsecClose !== undefined) {
      const sIdx = +t.dataset.bsecClose;
      editPost(q => {
        const secs = getSections(q.blocks);
        if (sIdx < 0 || sIdx >= secs.length - 1) return;
        const sec = secs[sIdx];
        const moved = q.blocks.splice(sec.start, sec.end - sec.start);
        q.blocks.push(...moved);
      });
      return true;
    }

    if (t.dataset.bsecMv !== undefined) {
      const sIdx = +t.dataset.bsecIdx;
      const dir = +t.dataset.bsecMv;
      editPost(q => {
        const secs = getSections(q.blocks);
        const j = sIdx + dir;
        if (j < 0 || j >= secs.length) return;
        const [a, b] = sIdx < j ? [secs[sIdx], secs[j]] : [secs[j], secs[sIdx]];
        const segA = q.blocks.slice(a.start, a.end);
        const segB = q.blocks.slice(b.start, b.end);
        q.blocks.splice(a.start, b.end - a.start, ...segB, ...segA);
      });
      return true;
    }

    if (t.dataset.baddSec !== undefined) {
      editPost(q => {
        const h2 = blankBlock('h2', q);
        const p = blankBlock('p', { blocks: [...q.blocks, h2] });
        q.blocks.push(h2, p);
        curBlockId = h2.id;
        btab = 'block';
      });
      return true;
    }

    // Block actions
    if (t.dataset.bblk) {
      const b = currentBlock();
      if (!b) return true;
      if (t.dataset.bblk === 'none') { curBlockId = null; draw(); return true; }
      if (t.dataset.bblk === 'add') { const el = $('#bPalAt'); if (el) el.hidden = !el.hidden; return true; }
      editPost(q => {
        const bl = q.blocks;
        const i = bl.findIndex(x => x.id === b.id);
        if (i < 0) return;
        if (t.dataset.bblk === 'up' && i > 0) [bl[i - 1], bl[i]] = [bl[i], bl[i - 1]];
        if (t.dataset.bblk === 'down' && i < bl.length - 1) [bl[i + 1], bl[i]] = [bl[i], bl[i + 1]];
        if (t.dataset.bblk === 'dup') {
          const copy = clone(bl[i]);
          copy.id = nextBlockId(q);
          bl.splice(i + 1, 0, copy);
          curBlockId = copy.id;
        }
        if (t.dataset.bblk === 'del') {
          bl.splice(i, 1);
          curBlockId = null;
        }
      });
      return true;
    }

    if (t.dataset.badd) {
      const at = +t.dataset.bat;
      editPost(q => {
        const nb = blankBlock(t.dataset.badd, q);
        q.blocks.splice(Number.isFinite(at) ? at : q.blocks.length, 0, nb);
        curBlockId = nb.id;
        btab = 'block';
      });
      return true;
    }

    // Source actions
    if (t.dataset.bsrcAdd !== undefined) {
      editPost(q => {
        q.sources.push({ id: `s${q.sources.length + 1}`, title: 'New source', url: '', pub: '', note: '' });
      });
      return true;
    }
    if (t.dataset.bsrcDel !== undefined) {
      const idx = +t.dataset.bsrcDel;
      editPost(q => {
        q.sources.splice(idx, 1);
        q.sources.forEach((s, i) => { s.id = `s${i + 1}`; });
      });
      return true;
    }
    if (t.dataset.bsrcMv !== undefined) {
      const idx = +t.dataset.bsrcI;
      const d = +t.dataset.bsrcMv;
      editPost(q => {
        const j = idx + d;
        if (j < 0 || j >= q.sources.length) return;
        [q.sources[idx], q.sources[j]] = [q.sources[j], q.sources[idx]];
        q.sources.forEach((s, i) => { s.id = `s${i + 1}`; });
      });
      return true;
    }

    return false;
  }

  window.BlogDesk = {
    init(c) {
      ctx = c;
      document.addEventListener('focusin', onFocus);
    },
    isActive: () => active,
    hasPending: () => !!(bPending || bInflight),
    hasDirty: () => !!bPending,
    isSaving: () => bInflight,
    saveNow: () => flushBlog(),
    discard: () => discardBlog(),
    currentEntry,
    /** Open the writing desk, on a post and a place in it: a block, "head" (title and summary), or its rules. */
    enter(dir, at) {
      active = true;
      if (dir) curDir = dir;
      if (at !== undefined) {
        const block = at && at !== 'head' ? at : null;
        curBlockId = block; activeSub = block ? 'block' : null;
        btab = block ? 'block' : at === 'head' ? 'article' : 'sources';
      }
      if (!curDir && posts().length) curDir = posts()[0].dir;
      confirmDelete = false;
      $('#modeCatalog')?.classList.remove('on');
      $('#modeCatalog')?.setAttribute('aria-selected', 'false');
      $('#modeBlog')?.classList.add('on');
      $('#modeBlog')?.setAttribute('aria-selected', 'true');
      history.replaceState(null, '', curDir ? `#blog/${encodeURIComponent(curDir)}` : '#blog');
      ctx.syncSaveUI?.();
      draw();
      loadFrame();
    },
    leave() {
      active = false;
      confirmDelete = false;
      $('#blogbar').hidden = true;
      $('#site').classList.remove('phone');
      $('#modeBlog')?.classList.remove('on');
      $('#modeBlog')?.setAttribute('aria-selected', 'false');
      $('#modeCatalog')?.classList.add('on');
      $('#modeCatalog')?.setAttribute('aria-selected', 'true');
      ctx.syncSaveUI?.();
    },
    draw,
    loadFrame,
    onFrameLoad,
    onInput,
    onChange,
    onClick,
    doUndo,
    doRedo,
  };
})();
