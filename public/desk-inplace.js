/* Type on the page, in both desks (V, 22 Dec 2026: "improve vamos as or better than beuk editor").
   The renderer marks every piece of text that comes straight from one field with data-ed (its path, as JSON),
   but only in the desk. This module makes those elements editable inside the preview frame, writes each change
   back through the desk's own edit path (so Save, the covenant check and Undo treat it exactly like a change typed
   in the side panel), and puts a small marks toolbar over the field that has the caret.

   What stays in the side panel on purpose: fact values and anything filled from facts ({source}, {range}).
   A number on the page that comes from a fact keeps its source; typing can't reach it.

   Fields marked data-ed-rich take inline marks: **bold**, *italic*, `code`, [words](https://…), and in a blog post
   [^n] for a source. data-ed-list: Enter starts the next item, Backspace at the very start joins the last one.
   data-ed-split (blog paragraphs): Enter starts a new paragraph block. */
(function () {
  const LINK_OK = /^(https?:\/\/[^\s]+|mailto:[^\s]+|#[a-z0-9_-]+)$/i;
  let ad = null;        // the desk's adapter for the frame now showing
  let doc = null;       // that frame's document
  let cur = null;       // the [data-ed] element with the caret
  let savedRange = null;
  let blurTimer = null;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const mod = e => (isMac ? e.metaKey : e.ctrlKey) || e.ctrlKey || e.metaKey;
  const pathOf = el => JSON.parse(el.dataset.ed);
  const rich = el => el.hasAttribute('data-ed-rich');

  /* ---------- the page's text back into the field's words ---------- */

  const wrapMark = (m, s) => {
    const t = s.trim();
    if (!t) return s;
    return s.match(/^\s*/)[0] + m + t + m + s.match(/\s*$/)[0];
  };
  function ser(node, blog) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += n.data.replace(/\u00a0/g, ' '); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (tag === 'BR') { out += blog ? '\n' : ' '; continue; }
      if (tag === 'B' || tag === 'STRONG') out += wrapMark('**', ser(n, blog));
      else if (tag === 'EM' || tag === 'I') out += wrapMark('*', ser(n, blog));
      else if (tag === 'CODE') { const t = n.textContent.replace(/`/g, ''); out += t ? '`' + t + '`' : ''; }
      else if (tag === 'SUP' && n.classList.contains('fn')) out += `[^${n.textContent.trim()}]`;
      else if (blog && tag === 'SUP') out += wrapMark('^', ser(n, blog));
      else if (blog && tag === 'SUB') out += wrapMark('~', ser(n, blog));
      else if (blog && tag === 'SMALL') out += `{{${ser(n, blog)}}}`;
      else if (tag === 'A') {
        const h = n.getAttribute('href') || '', t = ser(n, blog);
        out += LINK_OK.test(h) && t.trim() ? `[${t}](${h})` : t;
      } else if (tag === 'DIV' || tag === 'P') out += (out ? (blog ? '\n' : ' ') : '') + ser(n, blog);
      else out += ser(n, blog);
    }
    return out;
  }
  /** The field's words as the page now shows them. */
  function value(el, part) {
    const src = part || el;
    if (!rich(el)) return (src.textContent || '').replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ');
    return ser(src, !!ad?.blog).replace(/\n+$/, '');
  }

  /* ---------- caret helpers ---------- */

  function caretOffset(el) {
    const sel = el.ownerDocument.getSelection();
    if (!sel || !sel.rangeCount) return 0;
    const r = sel.getRangeAt(0).cloneRange();
    r.selectNodeContents(el);
    r.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset);
    return r.toString().length;
  }
  function placeCaret(el, offset) {
    const sel = el.ownerDocument.getSelection();
    const r = el.ownerDocument.createRange();
    const walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = offset, n, done = false;
    while ((n = walk.nextNode())) {
      if (left <= n.data.length) { r.setStart(n, left); done = true; break; }
      left -= n.data.length;
    }
    if (!done) { r.selectNodeContents(el); r.collapse(false); }
    else r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  /** The field's words before and after the caret, for Enter. */
  function halves(el) {
    const sel = doc.getSelection();
    const at = sel.getRangeAt(0);
    const before = doc.createRange(); before.selectNodeContents(el); before.setEnd(at.startContainer, at.startOffset);
    const after = doc.createRange(); after.selectNodeContents(el); after.setStart(at.endContainer, at.endOffset);
    const frag = r => { const d = doc.createElement('div'); d.appendChild(r.cloneContents()); return d; };
    return [value(el, frag(before)), value(el, frag(after))];
  }

  /* ---------- the marks toolbar, in the desk over the frame ---------- */

  function bar() {
    let b = document.getElementById('ipbar');
    if (b) return b;
    b = document.createElement('div');
    b.id = 'ipbar';
    b.setAttribute('role', 'toolbar');
    b.setAttribute('aria-label', 'Text marks');
    b.hidden = true;
    b.innerHTML = `<button type="button" data-ip="bold" title="Bold (Ctrl or Cmd+B)" aria-label="Bold"><b>B</b></button>`
      + `<button type="button" data-ip="italic" title="Italic (Ctrl or Cmd+I)" aria-label="Italic"><i>I</i></button>`
      + `<button type="button" data-ip="code" title="Code (Ctrl or Cmd+E)" aria-label="Code">&lt;/&gt;</button>`
      + `<button type="button" data-ip="link" title="Link (Ctrl or Cmd+K)" aria-label="Link">Link</button>`
      + `<select data-ip="cite" title="Cite a source" aria-label="Cite a source" hidden></select>`
      + `<span class="ip-link" hidden><input type="url" id="ipUrl" placeholder="https://" aria-label="Link address"><button type="button" data-ip="apply">Add</button><button type="button" data-ip="cancel" aria-label="Cancel">×</button></span>`
      + `<span class="ip-msg" role="status"></span>`;
    document.body.appendChild(b);
    // keep the caret in the frame while a mark button is pressed
    b.addEventListener('mousedown', e => { if (e.target.closest('button') && !e.target.closest('.ip-link')) e.preventDefault(); });
    b.addEventListener('click', e => {
      const t = e.target.closest('button[data-ip]');
      if (!t) return;
      const k = t.dataset.ip;
      if (k === 'link') return linkStart();
      if (k === 'apply') return linkApply();
      if (k === 'cancel') return linkEnd(true);
      format(k);
    });
    b.addEventListener('change', e => {
      if (e.target.dataset.ip !== 'cite' || !e.target.value) return;
      const n = e.target.value; e.target.value = '';
      cite(n);
    });
    b.addEventListener('keydown', e => {
      if (e.target.id !== 'ipUrl') return;
      if (e.key === 'Enter') { e.preventDefault(); linkApply(); }
      if (e.key === 'Escape') { e.preventDefault(); linkEnd(true); }
    });
    return b;
  }
  function place() {
    const b = bar();
    if (!cur || !doc || !cur.isConnected || !rich(cur)) { b.hidden = true; return; }
    const frame = ad.frame();
    const fr = frame.getBoundingClientRect(), er = cur.getBoundingClientRect();
    b.hidden = false;
    const bh = b.offsetHeight || 36, bw = b.offsetWidth || 220;
    let top = fr.top + er.top - bh - 8;
    if (top < fr.top + 4) top = fr.top + er.bottom + 8;
    if (top > fr.bottom - bh) top = fr.bottom - bh - 4;
    const left = Math.max(fr.left + 4, Math.min(fr.left + er.left, fr.right - bw - 4));
    b.style.top = `${Math.round(top)}px`;
    b.style.left = `${Math.round(left)}px`;
    const cites = ad.blog && ad.sources ? ad.sources() : 0;
    const sel = b.querySelector('[data-ip="cite"]');
    sel.hidden = !cites;
    if (cites && sel.options.length !== cites + 1) sel.innerHTML = `<option value="">Cite…</option>` + Array.from({ length: cites }, (_, i) => `<option value="${i + 1}">Source ${i + 1}</option>`).join('');
    states();
  }
  function states() {
    if (!doc || !cur) return;
    const b = bar();
    const on = (k, v) => { const x = b.querySelector(`[data-ip="${k}"]`); x.classList.toggle('on', !!v); x.setAttribute('aria-pressed', String(!!v)); };
    let a = null;
    try { on('bold', doc.queryCommandState('bold')); on('italic', doc.queryCommandState('italic')); } catch { /* old engine */ }
    const sel = doc.getSelection();
    if (sel?.rangeCount) {
      const n = sel.getRangeAt(0).startContainer;
      const el = n.nodeType === 1 ? n : n.parentElement;
      on('code', el?.closest('code') && cur.contains(el.closest('code')));
      a = el?.closest('a');
      on('link', a && cur.contains(a));
    }
  }
  function say(t) { const m = bar().querySelector('.ip-msg'); m.textContent = t || ''; if (t) setTimeout(() => { if (m.textContent === t) m.textContent = ''; }, 2600); }

  /* ---------- marks ---------- */

  function changed() { if (cur) ad.set(pathOf(cur), value(cur)); place(); }
  function format(k) {
    if (!cur || !rich(cur)) return;
    cur.focus({ preventScroll: true });
    if (k === 'bold' || k === 'italic') { doc.execCommand(k); return; } // execCommand fires input
    if (k === 'code') {
      const sel = doc.getSelection(); if (!sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      const n = r.startContainer, el = n.nodeType === 1 ? n : n.parentElement;
      const code = el?.closest('code');
      if (code && cur.contains(code)) {
        const t = doc.createTextNode(code.textContent);
        code.replaceWith(t);
        const nr = doc.createRange(); nr.selectNodeContents(t); sel.removeAllRanges(); sel.addRange(nr);
      } else {
        if (r.collapsed) return say('Select some words first');
        const c = doc.createElement('code');
        c.textContent = r.toString();
        r.deleteContents(); r.insertNode(c);
        const nr = doc.createRange(); nr.selectNodeContents(c); sel.removeAllRanges(); sel.addRange(nr);
      }
      changed();
    }
  }
  function linkStart() {
    if (!cur) return;
    const sel = doc.getSelection(); if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    const n = r.startContainer, el = n.nodeType === 1 ? n : n.parentElement;
    const a = el?.closest('a');
    if (a && cur.contains(a)) {           // the caret is in a link: take the link off
      a.replaceWith(...a.childNodes);
      changed();
      return;
    }
    if (r.collapsed) return say('Select the words to link');
    savedRange = r.cloneRange();
    const b = bar();
    b.querySelector('.ip-link').hidden = false;
    const inp = b.querySelector('#ipUrl');
    inp.value = '';
    inp.focus();
  }
  function linkEnd(back) {
    const b = bar();
    b.querySelector('.ip-link').hidden = true;
    if (back && cur && savedRange) { cur.focus({ preventScroll: true }); const s = doc.getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
    savedRange = null;
  }
  function linkApply() {
    let url = bar().querySelector('#ipUrl').value.trim();
    if (url && !/^(https?:|mailto:|#)/i.test(url)) url = (url.includes('@') && !url.includes('/') ? 'mailto:' : 'https://') + url;
    if (!LINK_OK.test(url)) { say('A link starts with https://, mailto: or #'); return; }
    const r = savedRange;
    linkEnd(true);
    if (!r) return;
    doc.execCommand('createLink', false, url);
  }
  function cite(n) {
    if (!cur) return;
    cur.focus({ preventScroll: true });
    const sel = doc.getSelection(); if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0); r.collapse(false);
    const sup = doc.createElement('sup'); sup.className = 'fn'; sup.contentEditable = 'false';
    const a = doc.createElement('a'); a.href = `#s${n}`; a.textContent = n; sup.appendChild(a);
    r.insertNode(sup);
    const nr = doc.createRange(); nr.setStartAfter(sup); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
    changed();
  }

  /* ---------- the frame ---------- */

  function attach(frameDoc, adapter) {
    ad = adapter; doc = frameDoc; cur = null;
    bar().hidden = true;
    if (!doc || doc.__vamosInplace) return;
    doc.__vamosInplace = true;
    const st = doc.createElement('style');
    st.textContent = `[data-ed]{cursor:text;border-radius:2px;transition:outline-color .12s}
[data-ed]:hover{outline:1px dashed color-mix(in srgb,#a16207 55%,transparent);outline-offset:3px}
[data-ed]:focus{outline:2px solid #eab308!important;outline-offset:3px;box-shadow:0 0 0 5px rgba(234,179,8,.16)}
[data-ed]:empty::before{content:'Type here';opacity:.4}`;
    doc.head.appendChild(st);
    for (const el of doc.querySelectorAll('[data-ed]')) {
      el.contentEditable = 'true';
      el.spellcheck = true;
      el.setAttribute('role', 'textbox');
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Edit this text');
      // a source number is one piece: the caret goes round it, never into it
      for (const fn of el.querySelectorAll('sup.fn')) fn.contentEditable = 'false';
    }
    // a link that is being edited does not go anywhere
    doc.addEventListener('click', e => { if (e.target.closest?.('[data-ed] a, a [data-ed], a[data-ed]')) e.preventDefault(); }, true);
    doc.addEventListener('focusin', e => {
      const el = e.target.closest?.('[data-ed]');
      if (!el) return;
      clearTimeout(blurTimer);
      cur = el;
      ad.focus?.(pathOf(el), el);
      place();
    });
    doc.addEventListener('focusout', e => {
      const el = e.target.closest?.('[data-ed]');
      if (!el) return;
      const v = value(el), t = v.trim();
      if (t !== v) ad.set(pathOf(el), t);
      blurTimer = setTimeout(() => {
        if (document.activeElement?.closest?.('#ipbar')) return; // typing a link address
        if (cur === el) cur = null;
        bar().hidden = true;
        ad.blur?.();
      }, 120);
    });
    doc.addEventListener('input', e => {
      const el = e.target.closest?.('[data-ed]');
      if (!el) return;
      cur = el;
      ad.set(pathOf(el), value(el));
      place();
    });
    doc.addEventListener('paste', e => {
      const el = e.target.closest?.('[data-ed]');
      if (!el) return;
      e.preventDefault();
      let t = e.clipboardData?.getData('text/plain') || '';
      if (!(ad.blog && rich(el))) t = t.replace(/\s*\n\s*/g, ' ');
      doc.execCommand('insertText', false, t);
    });
    doc.addEventListener('drop', e => { if (e.target.closest?.('[data-ed]') && e.dataTransfer?.types?.includes('Files')) e.preventDefault(); }, true);
    doc.addEventListener('selectionchange', () => { if (cur) states(); });
    doc.defaultView.addEventListener('scroll', () => { if (cur) place(); }, { passive: true });
    doc.addEventListener('keydown', keys, true);
  }

  function keys(e) {
    const k = e.key.toLowerCase();
    // the desk's own keys work with the caret in the page too
    if (mod(e) && k === 's') { e.preventDefault(); return ad.save(); }
    if (mod(e) && ((k === 'z' && e.shiftKey) || k === 'y')) { e.preventDefault(); return ad.redo(); }
    if (mod(e) && k === 'z') { e.preventDefault(); return ad.undo(); }
    if (mod(e) && k === '.') { e.preventDefault(); return ad.focusMode?.(); }
    const el = e.target.closest?.('[data-ed]');
    if (!el) { if (e.key === 'Escape') ad.escape?.(); return; }
    // keys typed into the words are not the page's: the Catalog turns pages on the arrow keys
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); el.blur(); doc.defaultView.focus(); return; }
    if (mod(e) && rich(el) && ['b', 'i', 'e', 'k'].includes(k)) {
      e.preventDefault();
      if (k === 'k') linkStart(); else format(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'code');
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey && ad.blog && rich(el)) { doc.execCommand('insertLineBreak'); return; }
      const path = pathOf(el);
      if (el.hasAttribute('data-ed-list') || el.hasAttribute('data-ed-split')) {
        const [before, after] = halves(el);
        if (el.hasAttribute('data-ed-list')) ad.splitItem(path, before, after);
        else ad.splitBlock?.(path, before, after);
      }
      return;
    }
    if (e.key === 'Backspace' && (el.hasAttribute('data-ed-list') || el.hasAttribute('data-ed-split'))) {
      const sel = doc.getSelection();
      if (!sel.isCollapsed || caretOffset(el) !== 0) return;
      const path = pathOf(el);
      if (el.hasAttribute('data-ed-list')) {
        const i = path[path.length - 1];
        if (!(i > 0)) return;
        e.preventDefault();
        const prevPath = JSON.stringify([...path.slice(0, -1), i - 1]);
        const prev = [...doc.querySelectorAll('[data-ed]')].find(x => x.dataset.ed === prevPath);
        ad.joinItem(path, value(el), prev ? prev.textContent.length : 0);
      } else if (ad.joinBlock) {
        const prevEl = ad.prevBlockEl?.(el);
        if (!prevEl) return;
        e.preventDefault();
        ad.joinBlock(path, value(el), prevEl.textContent.length);
      }
    }
  }

  /** Where the caret is, so a reload of the frame (after Save, Undo, Enter) can put it back. */
  function capture(frameDoc) {
    try {
      const d = frameDoc || doc;
      const el = d?.activeElement?.closest?.('[data-ed]');
      if (!el) return null;
      return { path: el.dataset.ed, offset: caretOffset(el) };
    } catch { return null; }
  }
  function restore(frameDoc, at) {
    if (!at || !frameDoc) return;
    const el = [...frameDoc.querySelectorAll('[data-ed]')].find(x => x.dataset.ed === at.path);
    if (!el) return;
    el.focus({ preventScroll: true });
    placeCaret(el, at.offset);
    const r = el.getBoundingClientRect(), h = frameDoc.defaultView.innerHeight;
    if (r.top < 60 || r.bottom > h - 20) el.scrollIntoView({ block: 'center' });
  }

  window.addEventListener('resize', () => { if (cur) place(); });
  window.VamosInplace = { attach, capture, restore, value, ser, editing: () => !!cur };
})();
