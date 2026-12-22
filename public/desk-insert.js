/* "+" insert points on the page, in both desks, as the Beuk blog editor has them (tools/blog/desk/editor/sheet.ts there).
   A small "+" sits in the left margin at the top of each block and one after the last. Pressing it opens the list of
   blocks there, with a box to narrow it by typing; the arrow keys move through it, Enter adds, Esc closes. The new
   block is added at that place through the desk's own edit path, and its words are selected, ready to type over. */
(function () {
  let ad = null, doc = null, layer = null, at = -1, ro = null, queued = false;

  function pop() {
    let p = document.getElementById('inspop');
    if (p) return p;
    p = document.createElement('div');
    p.id = 'inspop';
    p.hidden = true;
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'Add a block');
    p.innerHTML = `<p class="ins-title">Add a block here</p><input type="search" id="insFind" placeholder="Find a block" aria-label="Find a block" autocomplete="off"><div class="ins-list" role="menu"></div>`;
    document.body.appendChild(p);
    p.addEventListener('click', e => {
      const b = e.target.closest('button[data-ins]');
      if (!b) return;
      choose(b.dataset.ins);
    });
    p.querySelector('#insFind').addEventListener('input', e => list(e.target.value));
    p.addEventListener('keydown', e => {
      const items = [...p.querySelectorAll('button[data-ins]')];
      const i = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0])?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? p.querySelector('#insFind') : items[i - 1])?.focus(); }
      else if (e.key === 'Enter' && e.target.id === 'insFind') { e.preventDefault(); items[0] && choose(items[0].dataset.ins); }
    });
    document.addEventListener('pointerdown', e => { if (!p.hidden && !e.target.closest('#inspop')) close(false); }, true);
    return p;
  }
  function list(q) {
    const p = pop(), needle = (q || '').trim().toLowerCase();
    const groups = ad.groups().map(g => ({ label: g.label, items: g.items.filter(([t, n, s]) => !needle || `${n} ${s} ${t}`.toLowerCase().includes(needle)) })).filter(g => g.items.length);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    p.querySelector('.ins-list').innerHTML = groups.length
      ? groups.map(g => `${groups.length > 1 || g.label ? `<p class="ins-grp">${esc(g.label)}</p>` : ''}${g.items.map(([t, n, s]) => `<button type="button" role="menuitem" data-ins="${esc(t)}"><b>${esc(n)}</b><span>${esc(s)}</span></button>`).join('')}`).join('')
      : '<p class="ins-none">No block by that name.</p>';
  }
  function open(i, btn) {
    at = i;
    const p = pop();
    list('');
    p.querySelector('#insFind').value = '';
    p.hidden = false;
    const fr = ad.frame().getBoundingClientRect(), br = btn.getBoundingClientRect();
    const w = p.offsetWidth || 320, h = p.offsetHeight || 360;
    const left = Math.min(Math.max(8, fr.left + br.right + 8), innerWidth - w - 8);
    const top = Math.min(Math.max(8, fr.top + br.top - 12), innerHeight - h - 8);
    p.style.left = `${Math.round(left)}px`;
    p.style.top = `${Math.round(top)}px`;
    for (const b of layer.querySelectorAll('.vamos-plus')) b.classList.toggle('on', b === btn);
    p.querySelector('#insFind').focus();
  }
  function close(back) {
    const p = pop();
    if (p.hidden) return;
    p.hidden = true;
    layer?.querySelectorAll('.vamos-plus.on').forEach(b => b.classList.remove('on'));
    if (back) layer?.querySelector(`.vamos-plus[data-at="${at}"]`)?.focus();
  }
  function choose(t) {
    const i = at;
    close(false);
    ad.insert(i, t);
  }

  /** The "+" buttons: one at the top of each block that can have a block before it, and one after the last. */
  function draw() {
    queued = false;
    const w = doc?.defaultView;   // gone once the frame has moved on to a newer page
    if (!w || !layer?.isConnected) return;
    const places = ad.places();   // [{ at, el, end? }]
    const sx = w.scrollX, sy = w.scrollY;
    const html = places.map(pl => {
      const r = pl.el.getBoundingClientRect();
      if (!r.width && !r.height) return '';
      const y = (pl.end ? r.bottom + 10 : r.top) + sy - 12;
      const x = Math.max(4, r.left + sx - 34);
      return `<button type="button" class="vamos-plus" data-at="${pl.at}" style="top:${Math.round(y)}px;left:${Math.round(x)}px" title="Add a block here" aria-label="${pl.end ? 'Add a block at the end' : 'Add a block here'}">+</button>`;
    }).join('');
    if (layer.innerHTML !== html) layer.innerHTML = html;
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };

  function attach(frameDoc, adapter) {
    ad = adapter; doc = frameDoc;
    close(false);
    ro?.disconnect();
    if (!doc?.body) return;
    const st = doc.createElement('style');
    st.textContent = `#vamos-ins{position:absolute;top:0;left:0;width:0;height:0;z-index:30}
.vamos-plus{position:absolute;width:24px;height:24px;padding:0;border-radius:50%;border:1px solid rgba(120,113,108,.45);background:rgba(255,253,248,.92);color:#57534e;font:600 16px/1 system-ui,sans-serif;cursor:pointer;opacity:.28;transition:opacity .12s,transform .12s,background .12s;box-shadow:0 1px 3px rgba(28,25,23,.12)}
.vamos-plus:hover,.vamos-plus:focus-visible,.vamos-plus.on{opacity:1;background:#eab308;border-color:#a16207;color:#1c1917;transform:scale(1.12);outline:none}
@media print{#vamos-ins{display:none}}`;
    doc.head.appendChild(st);
    layer = doc.createElement('div');
    layer.id = 'vamos-ins';
    layer.setAttribute('aria-label', 'Places to add a block');
    doc.body.appendChild(layer);
    // caught first, so the desk's own click handling (select a block) never sees a "+"
    doc.addEventListener('click', e => {
      const b = e.target.closest?.('.vamos-plus');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      open(+b.dataset.at, b);
    }, true);
    doc.defaultView.addEventListener('resize', later);
    doc.defaultView.addEventListener('hashchange', () => setTimeout(later, 60));
    ro = new doc.defaultView.ResizeObserver(later);
    ro.observe(doc.body);
    for (const img of doc.images) if (!img.complete) img.addEventListener('load', later, { once: true });
    draw();
    setTimeout(later, 500);
  }

  /** After the frame reloads: put the caret in the new block and select its words, so typing replaces them. */
  function focusBlock(frameDoc, el) {
    if (!el) return;
    const t = el.matches('[data-ed]') ? el : el.querySelector('[data-ed]');
    el.scrollIntoView({ block: 'center' });
    if (!t) return;
    t.focus({ preventScroll: true });
    const r = frameDoc.createRange();
    r.selectNodeContents(t);
    const s = frameDoc.getSelection();
    s.removeAllRanges(); s.addRange(r);
  }

  window.addEventListener('resize', () => close(false));
  window.VamosInsert = { attach, close, focusBlock, redraw: later };
})();
