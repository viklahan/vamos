/* The desk, slice 2: editing. Every change is saved to content/ at once (typing waits for a pause), checked by
   the desk server first. Undo puts back the file as it was; the desk also keeps each replaced file in
   drafts/history/. The middle column is the real site, rendered by the server, in the page's own theme. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dLabel = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };
const fmt = v => typeof v === 'number' ? v.toLocaleString('en-US') : String(v ?? '');
const TIERS = ['OBSERVED', 'DERIVED', 'LEAD', 'REQUEST'];
const KINDS = { repo: 'Repository', help: 'Help file or README', mcp: 'MCP server', chat: 'Chat, confirmed by you', v: 'Your word', derived: 'Worked out', sample: 'Catalog sample (no source)' };
const PULLS = { '': 'Not refreshed by a re-read', 'git.perDay': 'Commits per day (git log)', 'git.fileMix': 'File mix (git ls-tree)', 'git.count': 'A count of files (git ls-tree and a glob)', 'mcp.tools': 'MCP tool count (tools/list)' };
const PALETTE = [
  ['text', 'Text', 'A paragraph or two'], ['pull', 'Pull quote', 'One line, set large'], ['intro', 'What it does + stack', 'Two columns, like every spread'],
  ['picture', 'Picture', 'One picture, with alt text'], ['gallery', 'Gallery', 'A row of pictures that scrolls sideways'], ['screens', 'Screens', 'Real screenshots as blueprints, one part lifted out in colour'], ['flow', 'Flow', 'Steps joined by arrows'],
  ['arch', 'Architecture lanes', 'Layers with their parts'], ['graph', 'Code graph (Graphify)', 'Subsystem dependency map & hub modules'], ['cards', 'Cards', 'A row of short cards'], ['stackfull', 'Stack, in full', 'Groups of chips'],
  ['mcp', 'MCP tools', 'An example ask and the tool list'], ['mix', 'File mix', 'From a file-mix fact'], ['stats', 'Charts and facts', 'A facts grid and charts'],
  ['matrix', 'Picture matrix', 'A picture with row and column labels'], ['links', 'Links', 'Buttons at the foot of the spread']
];
const NAME = Object.fromEntries(PALETTE.map(([t, n]) => [t, n]).concat([['header', 'Header']]));

let D = null;                         // what the server last gave: content, check, numbers, issues, inbox
let page = (location.hash || '#about').slice(1), block = null, tab = 'block', marks = true, pullOut = {}, confirmKey = null, activeCard = null;
const undo = [];                      // { kind: 'project' | 'site', id, json }
const redo = [];                      // the same, for what Undo took back; any new change empties it
const syncUndo = () => { $('#undo').disabled = !undo.length; const r = $('#redo'); if (r) r.disabled = !redo.length; };
let pending = null, inflight = false, burst = null, setters = {};

const SERIF_FACES = new Set(['Bitter', 'Literata', 'Cormorant Garamond', 'Instrument Serif']);
const MONO_FACES = new Set(['IBM Plex Mono', 'JetBrains Mono']);
const fontStack = f => f ? `'${f}',${SERIF_FACES.has(f) ? 'Georgia,serif' : MONO_FACES.has(f) ? 'ui-monospace,monospace' : 'system-ui,sans-serif'}` : '';
function typoPreviewAttr(typo) {
  if (!typo) return '';
  const bits = [];
  if (typo.font) bits.push(`--edit-font:${fontStack(typo.font)}`);
  if (typo.weight === 'bold') bits.push('--edit-weight:700');
  if (typo.italic) bits.push('--edit-style:italic');
  return bits.length ? ` data-typo-preview style="${esc(bits.join(';'))}"` : '';
}
function cleanTypo(t) {
  if (!t) return undefined;
  const out = {};
  if (t.font) out.font = t.font;
  if (t.size === 'sm' || t.size === 'lg') out.size = t.size;
  if (t.weight === 'bold') out.weight = 'bold';
  if (t.italic) out.italic = true;
  return Object.keys(out).length ? out : undefined;
}
function setMapTypo(host, prop, key, val) {
  if (val) {
    host[prop] = host[prop] || {};
    host[prop][key] = val;
  } else if (host[prop]) {
    delete host[prop][key];
    if (!Object.keys(host[prop]).length) delete host[prop];
  }
}
function swapMapTypo(host, prop, prefix, i, j) {
  const m = host?.[prop]; if (!m) return;
  const ki = `${prefix}:${i}`, kj = `${prefix}:${j}`;
  const a = m[ki], b = m[kj];
  if (b) m[ki] = b; else delete m[ki];
  if (a) m[kj] = a; else delete m[kj];
  if (!Object.keys(m).length) delete host[prop];
}
function delMapTypo(host, prop, prefix, idx, oldLen) {
  const m = host?.[prop]; if (!m) return;
  for (let k = idx; k < oldLen - 1; k++) {
    const nxt = m[`${prefix}:${k + 1}`];
    if (nxt) m[`${prefix}:${k}`] = nxt; else delete m[`${prefix}:${k}`];
  }
  delete m[`${prefix}:${oldLen - 1}`];
  if (!Object.keys(m).length) delete host[prop];
}
function typoBar(id, typo, onUpdate, register) {
  const t = typo || {};
  const fonts = D?.fonts || [];
  const reg = register || ((fid, fn) => { setters[fid] = { set: fn, typing: false }; });
  const patch = p => onUpdate(cleanTypo({ ...t, ...p }));
  reg(`${id}_ff`, v => patch({ font: v || undefined }));
  reg(`${id}_fs`, v => patch({ size: v || undefined }));
  reg(`${id}_fb`, () => patch({ weight: t.weight === 'bold' ? undefined : 'bold' }));
  reg(`${id}_fi`, () => patch({ italic: !t.italic }));
  return `<div class="font-bar" role="group" aria-label="Font options">
    <span class="fb-lbl">Font</span>
    <select id="${id}_ff" data-f="${id}_ff" data-bf="${id}_ff" aria-label="Font family" style="${t.font ? `font-family:${esc(fontStack(t.font))}` : ''}">
      <option value="" ${!t.font ? 'selected' : ''}>Theme default</option>
      ${fonts.map(f => `<option value="${esc(f)}" ${t.font === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
    </select>
    <select class="fb-size" id="${id}_fs" data-f="${id}_fs" data-bf="${id}_fs" aria-label="Font size">
      <option value="" ${!t.size ? 'selected' : ''}>Normal</option>
      <option value="sm" ${t.size === 'sm' ? 'selected' : ''}>Compact</option>
      <option value="lg" ${t.size === 'lg' ? 'selected' : ''}>Large</option>
    </select>
    <button type="button" class="fb-tog ${t.weight === 'bold' ? 'on' : ''}" data-typo-btn="${id}_fb" aria-pressed="${t.weight === 'bold'}" title="Bold text">B</button>
    <button type="button" class="fb-tog fb-it ${t.italic ? 'on' : ''}" data-typo-btn="${id}_fi" aria-pressed="${!!t.italic}" title="Italic text">I</button>
  </div>`;
}
function focusEditableCard(cardKey, fieldId) {
  activeCard = cardKey || null;
  document.querySelectorAll('#side .card-focus').forEach(el => el.classList.remove('card-focus'));
  const side = $('#side');
  if (!side) return;
  let target = null;
  if (cardKey) {
    target = side.querySelector(`[data-edit-card="${CSS.escape(cardKey)}"]`)
      || (cardKey.startsWith('fact:') ? side.querySelector(`[data-fact="${CSS.escape(cardKey.slice(5))}"]`) : null);
  }
  if (target) {
    target.classList.add('card-focus');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const inp = (fieldId && document.getElementById(fieldId))
      || target.querySelector('textarea, input[type="text"], input:not([type="checkbox"]):not([type="file"]):not([type="hidden"]):not([type="color"])');
    if (inp) setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch { /* ignore */ } }, 35);
  } else if (fieldId) {
    const inp = document.getElementById(fieldId);
    if (inp) {
      const card = inp.closest('.card, .b-subcard');
      if (card) card.classList.add('card-focus');
      inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch { /* ignore */ } }, 35);
    }
  } else {
    side.scrollTo({ top: 0, behavior: 'smooth' });
    const firstCard = side.querySelector('.card, .b-subcard');
    if (firstCard) firstCard.classList.add('card-focus');
    const firstInp = side.querySelector('textarea, input[type="text"]');
    if (firstInp) setTimeout(() => { try { firstInp.focus({ preventScroll: true }); } catch { /* ignore */ } }, 35);
  }
}

function inlineConfirm(key, msg, confirmAttr) {
  if (confirmKey !== key) return '';
  return `<div class="confirm-row"><span>${msg}</span><button type="button" class="danger" ${confirmAttr}>Yes, delete</button><button type="button" data-cancel-confirm>Cancel</button></div>`;
}
function factRefSummary(p, key) {
  if (!p) return '';
  const bits = [];
  const derived = Object.entries(p.facts || {}).filter(([k, f]) => k !== key && f.src?.from?.includes(key)).length;
  if (derived) bits.push(`${derived} derived fact${derived === 1 ? '' : 's'}`);
  let blkCount = 0;
  for (const b of p.blocks || []) {
    if (blockFacts(b).includes(key)) blkCount++;
  }
  if (blkCount) bits.push(`${blkCount} block${blkCount === 1 ? '' : 's'}`);
  if (p.resume?.includes(key)) bits.push('résumé');
  return bits.length ? ` Detaches from ${bits.join(', ')}.` : '';
}
function detachProjectFact(q, key, today) {
  if (!q.facts?.[key]) return;
  delete q.facts[key];
  for (const f of Object.values(q.facts)) {
    if (!f.src?.from?.includes(key)) continue;
    f.src.from = f.src.from.filter(x => x !== key);
    if (!f.src.from.length) {
      delete f.src.from;
      delete f.src.calc;
      if (f.tier === 'DERIVED') {
        f.tier = 'OBSERVED';
        f.src = { k: 'v', ref: 'your word', label: f.src.label };
        f.read = today;
      }
      f.note = `${f.note ? f.note + ' ' : ''}Previously derived from deleted fact "${key}" on ${today}.`;
    }
  }
  if (q.resume?.includes(key)) {
    q.resume = q.resume.filter(x => x !== key);
    if (!q.resume.length) delete q.resume;
  }
  if (q.ties) {
    for (const [bid, map] of Object.entries(q.ties)) {
      for (const [n, target] of Object.entries(map)) if (target === key) delete map[n];
      if (!Object.keys(map).length) delete q.ties[bid];
    }
    if (!Object.keys(q.ties).length) delete q.ties;
  }
  const keep = [];
  for (const b of q.blocks || []) {
    if (b.t === 'intro' && b.noteFacts?.includes(key)) {
      b.noteFacts = b.noteFacts.filter(x => x !== key);
      if (!b.noteFacts.length) delete b.noteFacts;
    } else if (b.t === 'mcp' && b.toolsFact === key) {
      delete b.toolsFact;
    } else if (b.t === 'stats') {
      b.facts = (b.facts || []).filter(x => x !== key);
      b.left = (b.left || []).filter(s => s.fact !== key).map(s => (s.facts?.includes(key) ? { ...s, facts: s.facts.filter(x => x !== key) } : s)).filter(s => !s.facts || s.facts.length);
    } else if (b.t === 'mix' && b.fact === key) {
      const alt = Object.entries(q.facts).find(([, f]) => f.pull === 'git.fileMix')?.[0];
      if (alt) b.fact = alt;
      else { if (block === b.id) block = null; continue; }
    }
    keep.push(b);
  }
  q.blocks = keep;
}

/* ---------- talking to the desk server ---------- */
async function call(method, path, body, raw) {
  const res = await fetch(path, { method, headers: raw ? { 'x-vamos': '1', 'content-type': 'application/octet-stream' } : { 'x-vamos': '1', 'content-type': 'application/json' }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `The desk answered ${res.status}` }));
  if (!res.ok) { const e = new Error(j.error || `The desk answered ${res.status}`); e.detail = j.detail || []; throw e; }
  return j;
}
const showErr = e => { const b = $('#err'); if (!e) { b.hidden = true; return; } b.hidden = false; b.innerHTML = `${esc(e.message)}${e.detail?.length ? '\n' + esc(e.detail.join('\n')) : ''}<button class="btn" id="errx">Close</button>`; };
const saved = t => { const el = $('#saved'); if (el) el.textContent = t; };

function syncSaveUI() {
  const isDirty = !!(pending || window.BlogDesk?.hasDirty?.());
  const isBusy = !!(inflight || window.BlogDesk?.isSaving?.());
  const topBtn = $('#saveBtn');
  if (topBtn) {
    topBtn.disabled = !isDirty || isBusy;
    topBtn.classList.toggle('dirty', isDirty);
    topBtn.textContent = isBusy ? 'Saving…' : isDirty ? 'Save*' : 'Save';
  }
  const bar = $('#savebar');
  if (bar) bar.dataset.dirty = isDirty ? '1' : '0';
  const msg = $('#savebarMsg');
  if (msg) msg.textContent = isBusy ? 'Saving changes…' : isDirty ? 'Unsaved form changes' : 'All changes saved';
  const formBtn = $('#saveFormBtn');
  if (formBtn) {
    formBtn.disabled = !isDirty || isBusy;
    formBtn.textContent = isBusy ? 'Saving…' : 'Save changes';
  }
  const discBtn = $('#discardBtn');
  if (discBtn) discBtn.disabled = !isDirty || isBusy;
  const st = $('#saved');
  if (st) st.classList.toggle('dirty', isDirty);
}

let blogReady = false;
async function get() {
  pending = null;
  burst = null;
  D = await (await fetch('/api/content', { cache: 'no-store' })).json();
  if (!blogReady && window.BlogDesk) {
    blogReady = true;
    window.BlogDesk.init({
      $, esc, clone, dLabel, call, showErr, saved, keepFocus, syncSaveUI,
      typoBar, typoPreviewAttr, cleanTypo, setMapTypo, swapMapTypo, delMapTypo, focusEditableCard,
      getD: () => D,
      setD: next => { D = next; },
      getMarks: () => marks,
    });
  }
  syncSaveUI();
  const h = (location.hash || '').slice(1);
  if (window.BlogDesk && (h === 'blog' || h.startsWith('blog/'))) {
    page = 'about';
    window.BlogDesk.enter(h.startsWith('blog/') ? decodeURIComponent(h.slice(5)) : null);
    return;
  }
  keepFocus(draw); loadSite();
}

/* A change: snapshot for undo, update the local copy.
   Form edits (typing truthy) stay local without redrawing or resizing until Save (or Ctrl/Cmd+S).
   Structural actions (typing omitted) save immediately. */
function edit(kind, id, fn, typing) {
  const key = `${kind}:${id}`;
  const cur = () => kind === 'site' ? D.site : D.projects[id];
  if (!(typing && burst?.key === key && burst.field === typing)) undo.push({ kind, id, json: JSON.stringify(cur()) });
  if (undo.length > 100) undo.shift();
  redo.length = 0;
  burst = typing ? { key, field: typing } : null;
  fn(cur());
  pending = { kind, id };
  if (typing) {
    syncUndo();
    saved('Unsaved changes');
    syncSaveUI();
    if (typing === 'defer-redraw') keepFocus(draw);
    return;
  }
  flush();
}
async function flush() {
  if (!pending || inflight) return;
  const { kind, id } = pending; pending = null; inflight = true;
  saved('Saving…'); syncSaveUI();
  const body = kind === 'site' ? D.site : D.projects[id];
  try {
    const r = await call('PUT', kind === 'site' ? '/api/site' : `/api/project/${id}`, body);
    if (!pending) { D = r; } else Object.assign(D, { items: r.items, numbers: r.numbers, issues: r.issues, problems: r.problems });
    showErr(null);
    saved(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    keepFocus(draw);
    // words typed on the page while this save was on its way are newer than the server's page: keep them showing
    if (!pending) loadSite();
  } catch (e) {
    showErr(e); saved('Not saved');
    pending = { kind, id };
  } finally {
    inflight = false;
    syncSaveUI();
  }
}
async function saveNow() {
  if (window.BlogDesk?.isActive()) return window.BlogDesk.saveNow();
  if (pending) return flush();
}
async function discardChanges() {
  if (window.BlogDesk?.isActive()) return window.BlogDesk.discard();
  pending = null; burst = null;
  showErr(null);
  await get();
  saved('Changes discarded');
  syncSaveUI();
}
/* Undo and Redo each save the state they bring back, as Undo always has. */
async function undoRedo(from, to, said) {
  const u = from.pop(); if (!u) return;
  const now = u.kind === 'site' ? D.site : D.projects[u.id];
  to.push({ kind: u.kind, id: u.id, json: JSON.stringify(now) });
  burst = null; pending = null;
  ipAt = window.VamosInplace?.capture($('#site').contentDocument) || null;
  try { D = await call('PUT', u.kind === 'site' ? '/api/site' : `/api/project/${u.id}`, JSON.parse(u.json)); saved(said); syncSaveUI(); keepFocus(draw); loadSite(); }
  catch (e) { to.pop(); from.push(u); showErr(e); }
  syncUndo();
}
const doUndo = () => undoRedo(undo, redo, 'Undone');
const doRedo = () => undoRedo(redo, undo, 'Redone');
async function act(method, path, body, raw) {
  saved('Working…');
  try { const r = await call(method, path, body, raw); D = r; showErr(null); saved(r.said || 'Saved'); syncSaveUI(); keepFocus(draw); loadSite(); return r; }
  catch (e) { showErr(e); saved('Not saved'); return null; }
}
async function upload(file, project) {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a picture`);
  const dims = await new Promise(ok => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { ok([i.naturalWidth, i.naturalHeight]); URL.revokeObjectURL(u); }; i.onerror = () => ok([0, 0]); i.src = u; });
  const r = await call('POST', `/api/picture?project=${encodeURIComponent(project)}&name=${encodeURIComponent(file.name)}`, await file.arrayBuffer(), true);
  return { src: r.path, w: dims[0], h: dims[1], name: file.name.replace(/\.[^.]+$/, '') };
}

/* ---------- the site in the middle ---------- */
let scrollY = 0;
function loadSite() {
  if (window.BlogDesk?.isActive()) return window.BlogDesk.loadFrame();
  const f = $('#site');
  try { scrollY = f.contentWindow?.scrollY || 0; } catch { scrollY = 0; }
  f.dataset.keep = String(scrollY);
  if (!ipAt) ipAt = window.VamosInplace?.capture(f.contentDocument) || null;
  f.src = `/site?marks=${marks ? 1 : 0}&t=${Date.now()}#${page}`;
}

/* ---------- typing on the page (public/desk-inplace.js) ---------- */
let ipAt = null, ipRedraw = null;   // the caret to put back once the frame reloads; the side panel's catch-up
let ipNewBlock = null;              // a block just added from a "+": its words are selected once the frame reloads
/* The "+" insert points on the page (public/desk-insert.js). The header stays first, and the links stay last. */
const insCatalog = {
  frame: () => $('#site'),
  groups: () => [{ label: '', items: PALETTE }],
  places() {
    const p = P(), sec = $('#site').contentDocument?.getElementById(page);
    if (!p || !sec) return [];
    const el = id => sec.querySelector(`[data-block="${CSS.escape(id)}"]`);
    const out = [];
    p.blocks.forEach((b, k) => { if (k >= 1 && el(b.id)) out.push({ at: k, el: el(b.id) }); });
    const last = p.blocks.at(-1);
    if (last && last.t !== 'links' && el(last.id)) out.push({ at: p.blocks.length, el: el(last.id), end: true });
    return out;
  },
  insert(at, t) {
    const p = P(); if (!p) return;
    confirmKey = null;
    const nb = blank(t, p);
    block = nb.id; tab = 'block'; activeCard = 'block'; ipNewBlock = nb.id;
    edit('project', p.id, q => { q.blocks.splice(Math.min(Math.max(1, at), q.blocks.length), 0, nb); });
  },
};
/** A block's line in the page outline: its kind, then its own heading or first words. */
function outlineLabel(p, b) {
  const s = b.t === 'header' ? (p.title || p.name) : b.h || b.paras?.[0] || b.pull || b.cap || b.say || b.left?.find(x => x.h)?.h || '';
  const t = String(s).replace(/\*\*|`|\[([^\]]*)\]\([^)]*\)/g, '$1');
  return t.length > 46 ? t.slice(0, 45) + '…' : t;
}
function outline(p) {
  const n = p.blocks.length;
  return `<h2 style="margin-top:16px">On this page</h2>
  <ol class="ol" aria-label="Blocks on this page">${p.blocks.map((b, i) => `<li class="ob ${b.id === block ? 'on' : ''}" data-oblock="${esc(b.id)}"${i ? ' draggable="true"' : ''}><button class="go" data-goblock="${esc(b.id)}" ${b.id === block ? 'aria-current="true"' : ''}><span class="nm">${esc(NAME[b.t] || b.t)}</span><small>${esc(outlineLabel(p, b))}</small></button>${i ? `<span class="mv"><button data-omv="-1" data-oid="${esc(b.id)}" ${i <= 1 ? 'disabled' : ''} aria-label="Move ${esc(NAME[b.t] || b.t)} up">↑</button><button data-omv="1" data-oid="${esc(b.id)}" ${i >= n - 1 ? 'disabled' : ''} aria-label="Move ${esc(NAME[b.t] || b.t)} down">↓</button></span>` : ''}</li>`).join('')}</ol>
  <p class="small">Drag a block, or use its arrows, to change its place. The header stays first.</p>`;
}
/** A path from data-ed: ['p', project, ...], ['b', project, block, ...], ['a', ...] (About), ['c', ...] (Contents). */
function ipRoot(path) {
  const [r, ...rest] = path;
  if (r === 'a') return { kind: 'site', id: 'site', obj: q => q.about, rest };
  if (r === 'c') return { kind: 'site', id: 'site', obj: q => q.contents, rest };
  if (r === 'p') return { kind: 'project', id: rest[0], obj: q => q, rest: rest.slice(1) };
  if (r === 'b') return { kind: 'project', id: rest[0], obj: q => q.blocks.find(b => b.id === rest[1]), rest: rest.slice(2) };
  return null;
}
const ipDig = (o, keys) => keys.reduce((x, k) => x?.[k], o);
const ipCatalog = {
  blog: false,
  frame: () => $('#site'),
  set(path, v) {
    const r = ipRoot(path);
    if (!r || (r.kind === 'project' && !D.projects[r.id])) return;
    if (pending && (pending.kind !== r.kind || pending.id !== r.id)) flush();
    edit(r.kind, r.id, q => { const o = ipDig(r.obj(q), r.rest.slice(0, -1)); if (o) o[r.rest[r.rest.length - 1]] = v; }, 'ip:' + JSON.stringify(path));
    clearTimeout(ipRedraw);
    ipRedraw = setTimeout(() => keepFocus(draw), 450);
  },
  splitItem(path, before, after) {
    const r = ipRoot(path), i = r.rest[r.rest.length - 1];
    ipAt = { path: JSON.stringify([...path.slice(0, -1), i + 1]), offset: 0 };
    edit(r.kind, r.id, q => { const arr = ipDig(r.obj(q), r.rest.slice(0, -1)); if (Array.isArray(arr)) { arr[i] = before; arr.splice(i + 1, 0, after); } });
  },
  joinItem(path, text, prevLen) {
    const r = ipRoot(path), i = r.rest[r.rest.length - 1];
    ipAt = { path: JSON.stringify([...path.slice(0, -1), i - 1]), offset: prevLen };
    edit(r.kind, r.id, q => { const arr = ipDig(r.obj(q), r.rest.slice(0, -1)); if (Array.isArray(arr) && i > 0) { arr[i - 1] = arr[i - 1] + text; arr.splice(i, 1); } });
  },
  focus(path) {
    if (path[0] !== 'b' || path[1] !== page || block === path[2]) return;
    block = path[2]; tab = 'block'; activeCard = 'block';
    keepFocus(draw);
  },
  save: () => saveNow(),
  undo: () => doUndo(),
  redo: () => doRedo(),
  focusMode: () => window.VamosColumns?.toggleFocus(),
  escape: () => window.VamosColumns?.exitFocus(),
};
$('#site').addEventListener('load', () => {
  const f = $('#site'), w = f.contentWindow, doc = f.contentDocument;
  try { w.scrollTo(0, +f.dataset.keep || 0); } catch { /* nothing to scroll */ }
  if (window.BlogDesk?.isActive()) { window.BlogDesk.onFrameLoad(doc); return; }
  w.addEventListener('hashchange', () => { const h = w.location.hash.slice(1) || 'about'; if (h !== page) { page = h; block = null; activeCard = null; history.replaceState(null, '', '#' + page); draw(); } });
  if (!marks) return;
  mark();
  window.VamosInsert?.attach(doc, insCatalog);
  window.VamosInplace?.attach(doc, ipCatalog);
  if (ipNewBlock) window.VamosInsert?.focusBlock(doc, doc.getElementById(page)?.querySelector(`[data-block="${CSS.escape(ipNewBlock)}"]`));
  else window.VamosInplace?.restore(doc, ipAt);
  ipAt = null; ipNewBlock = null;
  doc.addEventListener('click', e => {
    if (e.target.closest('header.bar, .swarm-runway, .tiles a, .toc a, .cta a, #swarm-replay')) return;
    const onText = !!e.target.closest('[data-ed]');   // the caret stays in the page; the panel follows along
    const aboutCard = e.target.closest('[data-about-card]');
    if (aboutCard && page === 'about') {
      e.preventDefault();
      const key = aboutCard.dataset.aboutCard;
      activeCard = key;
      mark();
      if (!onText) focusEditableCard(key);
      return;
    }
    const contCard = e.target.closest('[data-contents-card]');
    if (contCard && page === 'contents') {
      e.preventDefault();
      const fid = contCard.dataset.contentsCard;
      activeCard = fid;
      mark();
      if (!onText) focusEditableCard('contents', fid);
      return;
    }
    const b = e.target.closest('[data-block]');
    if (!b) return;
    e.preventDefault();
    const sub = e.target.closest('[data-card]');
    const cardKey = sub?.dataset.card || 'block';
    block = b.dataset.block;
    tab = 'block';
    activeCard = cardKey;
    keepFocus(draw);
    mark();
    if (!onText) focusEditableCard(cardKey);
  }, true);
  doc.addEventListener('dragover', e => { const b = e.target.closest('[data-block]'); if (b && dropOK(b.dataset.block)) { e.preventDefault(); b.classList.add('vamos-drop'); } });
  doc.addEventListener('dragleave', e => e.target.closest?.('[data-block]')?.classList.remove('vamos-drop'));
  doc.addEventListener('drop', async e => {
    const b = e.target.closest('[data-block]'); if (!b || !dropOK(b.dataset.block)) return;
    e.preventDefault(); b.classList.remove('vamos-drop'); block = b.dataset.block; tab = 'block';
    await addPictures([...e.dataTransfer.files]);
  });
});
const P = () => D.projects[page];
const blk = () => P()?.blocks.find(b => b.id === block);
const dropOK = id => { const b = P()?.blocks.find(x => x.id === id); return b && ['gallery', 'screens', 'picture', 'matrix', 'header'].includes(b.t); };
function mark() {
  const doc = $('#site').contentDocument; if (!doc) return;
  doc.querySelectorAll('.vamos-on,.vamos-held,.vamos-sub-on').forEach(x => x.classList.remove('vamos-on', 'vamos-held', 'vamos-sub-on'));
  const sec = doc.getElementById(page); if (!sec) return;
  for (const x of D.items.filter(i => i.page === page && i.lvl === 'hold' && i.block)) sec.querySelector(`[data-block="${CSS.escape(x.block)}"]`)?.classList.add('vamos-held');
  if (block) {
    const bEl = sec.querySelector(`[data-block="${CSS.escape(block)}"]`);
    bEl?.classList.add('vamos-on');
    if (activeCard && activeCard !== 'block') bEl?.querySelector(`[data-card="${CSS.escape(activeCard)}"]`)?.classList.add('vamos-sub-on');
  } else if (page === 'about' && activeCard) {
    sec.querySelector(`[data-about-card="${CSS.escape(activeCard)}"]`)?.classList.add('vamos-sub-on');
  } else if (page === 'contents' && activeCard) {
    sec.querySelector(`[data-contents-card="${CSS.escape(activeCard)}"]`)?.classList.add('vamos-sub-on');
  }
}

const logoSvg = (id, size = 24) => {
  const list = D?.logos || [];
  const found = list.find(l => l.id === id) || list[0];
  if (!found) return '';
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${found.inner}</svg>`;
};
function syncBrand() {
  if (!D) return;
  const id = D.site?.logo || 'aperture';
  const bl = $('#brandLogo');
  if (bl) bl.innerHTML = logoSvg(id, 26);
  const bv = $('#brandVer');
  if (bv && D.version) {
    bv.textContent = `v${D.version.version}`;
    bv.title = `Vamos ${D.version.label} · Click to choose logo mark`;
  }
  const fav = $('#deskFavicon');
  if (fav) fav.href = `/vamos-logo.svg?id=${encodeURIComponent(id)}`;
}

/* ---------- drawing the desk ---------- */
const holds = pg => D.items.filter(x => x.page === pg && x.lvl === 'hold').length;
const pname = id => id === 'contents' ? 'Contents' : id === 'about' ? 'About' : id.startsWith('blog/') ? (D.blog || []).find(e => `blog/${e.dir}` === id)?.post.title || id : D.projects[id]?.name || id;
function draw() {
  if (!D) return;
  syncBrand();
  if (window.BlogDesk?.isActive()) return window.BlogDesk.draw();
  const p = P();
  $('#app').style.cssText = '';
  $('#where').textContent = p ? `No. ${String(D.site.order.indexOf(page) + 1).padStart(2, '0')} · ${p.name}` : pname(page);
  syncUndo();
  const n = l => D.items.filter(x => x.lvl === l).length;
  $('#pub').textContent = D.problems.length ? 'Publish… (content has problems)' : n('hold') ? `Publish… (${n('hold')} held)` : 'Publish…';
  $('#rail').innerHTML = rail();
  $('#side').innerHTML = D.problems.length ? `<h2>content/ has problems</h2><div class="iss hold">${esc(D.problems.join('\n'))}</div>` : inspector();
  if ($('#pubwrap').dataset.open === '1') $('#pubwrap').innerHTML = modalKind === 'logos' ? logoModal() : publish();
  mark();
}
function rail() {
  const o = D.site.order, out = Object.keys(D.projects).filter(id => !o.includes(id));
  const row = (id, no, drag) => `<li class="pr ${id === page ? 'on' : ''}" data-page="${esc(id)}" ${drag ? 'draggable="true"' : ''}><button class="go" data-go="${esc(id)}" ${id === page ? 'aria-current="page"' : ''}><span class="no">${no}</span><span class="nm">${esc(pname(id))}</span>${holds(id) ? `<span class="hc" title="Things that hold back publish">${holds(id)}</span>` : ''}</button>${drag ? `<span class="mv"><button data-mv="-1" data-id="${esc(id)}" aria-label="Move ${esc(pname(id))} up">↑</button><button data-mv="1" data-id="${esc(id)}" aria-label="Move ${esc(pname(id))} down">↓</button></span>` : ''}</li>`;
  return `<h2>Pages</h2><ol class="pl">${row('about', '', 0)}${row('contents', '', 0)}${o.map((id, i) => row(id, String(i + 1).padStart(2, '0'), 1)).join('')}</ol>
  <p class="small">Drag a project, or use its arrows, to change the contents order.</p>
  ${P() ? outline(P()) : ''}
  ${out.length ? `<h2 style="margin-top:16px">Not in the contents</h2><ol class="pl">${out.map(id => `<li class="pr ${id === page ? 'on' : ''}"><button class="go" data-go="${esc(id)}"><span class="nm">${esc(pname(id))}</span></button><span class="mv"><button data-addorder="${esc(id)}" aria-label="Add ${esc(pname(id))} to the contents">＋</button></span></li>`).join('')}</ol>` : ''}
  <h2 style="margin-top:16px">New project</h2>
  <label class="fld"><span>Id (letters and digits)</span><input id="newId" autocomplete="off"></label>
  <label class="fld"><span>Name</span><input id="newName" autocomplete="off"></label>
  <button class="btn" id="newProj">Make the project</button>`;
}

/* Fields register a setter by id; one input listener runs it. */
function F(id, label, value, set, o = {}) {
  setters[id] = { set, typing: o.kind !== 'select' && o.kind !== 'check' && o.kind !== 'color' };
  const a = `id="${id}" data-f="${id}"`;
  let ctl;
  if (o.kind === 'text') ctl = `<textarea ${a} rows="${o.rows || 4}">${esc(value)}</textarea>`;
  else if (o.kind === 'select') ctl = `<select ${a}>${o.opts.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  else if (o.kind === 'check') return `<label class="fld chk"><input type="checkbox" ${a} ${value ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  else ctl = `<input ${a} type="${o.kind === 'color' ? 'color' : o.kind === 'date' ? 'date' : 'text'}" value="${esc(value)}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>`;
  return `<label class="fld"><span>${esc(label)}</span>${ctl}${o.hint ? `<small class="small">${esc(o.hint)}</small>` : ''}</label>`;
}
const paras = v => v.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
const lines = v => v.split('\n').map(s => s.trim()).filter(Boolean);
const rows = v => lines(v).map(l => { const star = /\*\s*$/.test(l); const parts = l.replace(/\*\s*$/, '').split('|').map(x => x.trim()); return star ? [...parts, 1] : parts; });
const showRows = (arr, n) => (arr || []).map(r => r.slice(0, n).join(' | ') + (r[n] ? ' *' : '')).join('\n');
const hex6 = h => h?.length === 4 ? '#' + [...h.slice(1)].map(c => c + c).join('') : h;
const num = v => /^-?[\d,]+(\.\d+)?$/.test(v.trim()) ? Number(v.replace(/,/g, '')) : v;

function inspector() {
  setters = {};
  if (page === 'about') return about();
  if (page === 'contents') return contents();
  const p = P(); if (!p) return '<p class="small">No such page.</p>';
  const tabs = ['block', 'theme', 'sources'].map(t => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}" aria-selected="${t === tab}">${{ block: 'Block', theme: 'Theme', sources: 'Sources and facts' }[t]}</button>`).join('');
  return `<div class="tabs" role="tablist">${tabs}</div>${tab === 'block' ? blockTab(p) : tab === 'theme' ? themeTab(p) : sourcesTab(p)}`;
}

/* ---------- Block tab ---------- */
function blockTab(p) {
  const b = blk();
  const i = b ? p.blocks.indexOf(b) : -1;
  const palette = at => `<div class="pal" role="menu">${PALETTE.map(([t, n, s]) => `<button role="menuitem" data-add="${t}" data-at="${at}"><b>${esc(n)}</b><span>${esc(s)}</span></button>`).join('')}</div>`;
  if (!b) return `<p class="small">Click any part of the spread to edit it. Drop pictures straight onto a gallery, screens, picture, matrix or header.</p>
    ${D.projectLogos?.[p.id] ? `<div class="card"><div class="fh"><b>Project logo</b>${p.logo ? `<img src="/${esc(p.logo)}" alt="" width="34" height="34" style="border-radius:7px;object-fit:contain">` : ''}</div><button type="button" class="primary" data-openlogo="${esc(p.id)}">Browse ${D.projectLogos[p.id].length} logo samples…</button></div>` : ''}
    <h4>Add a block at the end</h4>${palette(p.blocks.length - (p.blocks.at(-1)?.t === 'links' ? 1 : 0))}${checkList(p.id)}`;
  const E = (fn, typing) => edit('project', p.id, q => fn(q.blocks.find(x => x.id === b.id), q), typing);
  const T = (id, label, get, set, o = {}) => F(id, label, get, v => E(x => set(x, v), id), o);
  const blockTypo = () => typoBar(`bt_${b.id}`, b.typo, v => E(x => { if (v) x.typo = v; else delete x.typo; }));
  const itemTypo = key => typoBar(`it_${b.id}_${key.replace(/\W/g, '_')}`, b.itemTypos?.[key], v => E(x => setMapTypo(x, 'itemTypos', key, v)));
  const blkConfirm = `block:${p.id}:${b.id}`;
  let h = `<h3 class="bt">${esc(NAME[b.t] || b.t)}</h3>
    <div class="bar">${b.t !== 'header' ? `<button data-act="up" ${i <= 1 ? 'disabled' : ''}>Move up</button><button data-act="down" ${i >= p.blocks.length - 1 ? 'disabled' : ''}>Move down</button><button data-act="dup">Duplicate</button><button data-act="del">Delete</button>` : ''}<button data-act="add">Add a block after</button><button data-act="none">Done</button></div>
    ${inlineConfirm(blkConfirm, `Delete this <b>${esc(NAME[b.t] || b.t)}</b> block? Undo brings it back.`, `data-act-confirm="del"`)}
    <div id="palAt" hidden>${palette(i + 1)}</div>
    <div class="card${activeCard === 'block' ? ' card-focus' : ''}" data-edit-card="block"${typoPreviewAttr(b.typo)}>${blockTypo()}`;
  switch (b.t) {
    case 'header': {
      const EP = (k, typing) => v => edit('project', p.id, q => { q[k] = v; }, typing);
      const inOrder = D.site.order.includes(p.id);
      const projConfirm = `project:${p.id}`;
      h += F('hName', 'Name, as the contents lists it', p.name, EP('name', 'hName')) + F('hTitle', 'Name on the spread, if different', p.title || '', v => edit('project', p.id, q => { if (v) q.title = v; else delete q.title; }, 'hTitle'))
        + F('hKicker', 'Kind of work', p.kicker, EP('kicker', 'hKicker')) + F('hDek', 'One-line description', p.dek, EP('dek', 'hDek'), { kind: 'text', rows: 3 })
        + F('hToc', 'Line on the contents page', p.toc, EP('toc', 'hToc'), { kind: 'text', rows: 2 })
        + `<div class="row2">${F('hStatus', 'Status', p.status, EP('status', 'hStatus'))}${F('hTocStatus', 'Status on the contents, if different', p.tocStatus || '', v => edit('project', p.id, q => { if (v) q.tocStatus = v; else delete q.tocStatus; }, 'hTocStatus'))}</div>`
        + F('hTags', 'Tags, a comma between', p.tags.join(', '), v => edit('project', p.id, q => { q.tags = v.split(',').map(s => s.trim()).filter(Boolean); }, 'hTags'))
        + `<div class="fld"><span>Logo</span><div class="pics">${p.logo ? `<img src="/${esc(p.logo)}" alt="">` : ''}</div><div class="bar"><label class="file" style="margin:0">${p.logo ? 'Replace the logo' : 'Add a logo'}<input type="file" accept="image/*" data-up="logo"></label>${D.projectLogos?.[p.id] ? `<button type="button" data-openlogo="${esc(p.id)}">Browse ${D.projectLogos[p.id].length} logo samples…</button>` : ''}</div></div>`
        + F('hLogoAlt', 'Logo alt text', p.logoAlt || '', EP('logoAlt', 'hLogoAlt'))
        + F('hWork', 'Employer’s work (it can’t join the contents until cleared)', p.work, v => edit('project', p.id, q => { q.work = v; }, 'defer-redraw'), { kind: 'check' })
        + (p.work ? F('hCleared', 'Cleared to show', p.cleared, v => edit('project', p.id, q => { q.cleared = v; }, 'hCleared'), { kind: 'check' }) : '')
        + `<h4>Project lifecycle</h4><div class="bar">${inOrder ? `<button type="button" data-rmorder="${esc(p.id)}">Hide from contents</button>` : `<button type="button" data-addorder="${esc(p.id)}">Show in contents</button>`}<button type="button" data-pdel-ask="${esc(p.id)}">Delete project</button></div>`
        + inlineConfirm(projConfirm, `Delete project <b>${esc(p.name)}</b>? A backup is kept in drafts/history/.`, `data-pdel-confirm="${esc(p.id)}"`);
      break;
    }
    case 'intro':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + T('bPull', 'Pull line', b.pull || '', (x, v) => { if (v) x.pull = v; else delete x.pull; }, { kind: 'text', rows: 2 })
        + T('bParas', 'Paragraphs, a blank line between', (b.paras || []).join('\n\n'), (x, v) => x.paras = paras(v), { kind: 'text', rows: 8 })
        + `<div class="row2">${T('bV0', 'Verdict, first', b.verdict?.[0] || '', (x, v) => { x.verdict = [v, x.verdict?.[1] || '']; if (!x.verdict.join('')) delete x.verdict; })}${T('bV1', 'Verdict, second', b.verdict?.[1] || '', (x, v) => { x.verdict = [x.verdict?.[0] || '', v]; if (!x.verdict.join('')) delete x.verdict; })}</div>`
        + T('bStatesH', 'States heading', b.statesH || '', (x, v) => x.statesH = v) + T('bStates', 'States, one a line', (b.states || []).join('\n'), (x, v) => { const s = lines(v); if (s.length) x.states = s; else delete x.states; }, { kind: 'text', rows: 3 })
        + T('bNote', 'Note ({source} is written from the facts)', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 })
        + factTicks(p, b, 'noteFacts', 'Facts the note speaks for')
        + `<div class="row2">${T('bPlanH', 'Plan box heading', b.plan?.h || '', (x, v) => { x.plan = { h: v, text: x.plan?.text || '' }; if (!v && !x.plan.text) delete x.plan; })}${T('bPlanT', 'Plan box text', b.plan?.text || '', (x, v) => { x.plan = { h: x.plan?.h || '', text: v }; if (!v && !x.plan.h) delete x.plan; })}</div>`
        + T('bChips', 'Chips, one a line', (b.chips || []).join('\n'), (x, v) => { const s = lines(v); if (s.length) x.chips = s; else delete x.chips; }, { kind: 'text', rows: 3 })
        + T('bStackH', 'Stack heading', b.stackH, (x, v) => x.stackH = v) + T('bStack', 'Stack rows, "Label | what"', showRows(b.stack, 2), (x, v) => x.stack = rows(v).map(r => [r[0] || '', r[1] || '']), { kind: 'text', rows: 7 });
      break;
    case 'arch': {
      const lanes = b.lanes || [];
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v)
        + `<h4>Architecture lanes (${lanes.length})</h4>`
        + lanes.map((l, k) => {
          const sk = `lane:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>Lane ${k + 1}</b><span class="mv"><button type="button" data-blane-mv="-1" data-blane-i="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move lane up">↑</button><button type="button" data-blane-mv="1" data-blane-i="${k}" ${k === lanes.length - 1 ? 'disabled' : ''} aria-label="Move lane down">↓</button></span></div>
            ${itemTypo(sk)}
            <div class="row2">${T(`alN${k}`, 'Lane name', l[0] || '', (x, v) => x.lanes[k][0] = v)}${T(`alS${k}`, 'Subtitle / where it runs', l[1] || '', (x, v) => x.lanes[k][1] = v)}</div>
            ${F(`alP${k}`, 'Planned (dashed outline)', !!l[2], v => E(x => { x.lanes[k][2] = v ? 1 : 0; }), { kind: 'check' })}
            ${T(`alC${k}`, 'Parts, "Part | what" (* marks key part)', showRows(l[3] || [], 2), (x, v) => { x.lanes[k][3] = rows(v).map(r => r[2] ? [r[0] || '', r[1] || '', 1] : [r[0] || '', r[1] || '']); }, { kind: 'text', rows: 4 })}
            <button type="button" data-blane-del="${k}">Remove lane</button>
          </div>`;
        }).join('')
        + `<div class="bar"><button type="button" data-blane-add>+ Add lane</button></div>`
        + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    }
    case 'graph': {
      const nodes = b.nodes || [], hubs = b.hubs || [];
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v)
        + `<div class="row2">${T('bRef', 'Verified commit ref', b.ref || '', (x, v) => x.ref = v)}${T('bMode', 'Provenance tag', b.mode || 'EXTRACTED', (x, v) => { if (v.trim()) x.mode = v.trim(); else delete x.mode; })}</div>`
        + `<h4>Subsystems (${nodes.length}) · ${(b.edges || []).length} links</h4>`
        + (nodes.length ? nodes.map((n, k) => {
          const sk = `node:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>${esc(n.label || `Subsystem ${k + 1}`)}</b><span class="mv"><button type="button" data-bnode-mv="-1" data-bnode-i="${k}" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" data-bnode-mv="1" data-bnode-i="${k}" ${k === nodes.length - 1 ? 'disabled' : ''}>↓</button></span></div>
            ${itemTypo(sk)}
            <div class="row2">${T(`gnL${k}`, 'Label', n.label || '', (x, v) => x.nodes[k].label = v)}${F(`gnLy${k}`, 'Layer', n.layer || 'core', v => E(x => { x.nodes[k].layer = v; }), { kind: 'select', opts: [['client', 'Interface & Client'], ['api', 'API & Routing'], ['core', 'Core Engine'], ['data', 'Data & Storage'], ['ops', 'Tools, Tests & CI']] })}</div>
            <div class="row2">${T(`gnF${k}`, 'Files', String(n.files ?? 1), (x, v) => x.nodes[k].files = Math.max(0, Number(v) || 0))}${T(`gnR${k}`, 'Role', n.role || '', (x, v) => x.nodes[k].role = v)}</div>
            <button type="button" data-bnode-del="${k}">Remove subsystem</button>
          </div>`;
        }).join('') : '<p class="small">No subsystems yet. Add one below or run <b>Re-read sources now</b> under Sources and facts.</p>')
        + `<div class="bar"><button type="button" data-bnode-add>+ Add subsystem</button></div>`
        + (hubs.length ? `<h4>Central hubs (${hubs.length})</h4>` + hubs.map((hb, k) => `<div class="b-subcard${activeCard === `hub:${k}` ? ' card-focus' : ''}" data-edit-card="hub:${k}"><div class="fh"><b>${esc(hb.path)}</b><button type="button" data-bhub-del="${k}">Remove</button></div></div>`).join('') : '')
        + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    }
    case 'flow': case 'cards': {
      h += T('bH', 'Heading', b.h || '', (x, v) => x.h = v);
      if (b.t === 'cards') {
        const cards = b.cards || [];
        h += `<h4>Cards (${cards.length})</h4>`
          + cards.map((c, k) => {
            const sk = `card:${k}`;
            return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
              <div class="fh"><b>Card ${k + 1}</b><span class="mv"><button type="button" data-bcard-mv="-1" data-bcard-i="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move card up">↑</button><button type="button" data-bcard-mv="1" data-bcard-i="${k}" ${k === cards.length - 1 ? 'disabled' : ''} aria-label="Move card down">↓</button></span></div>
              ${itemTypo(sk)}
              ${T(`bcT${k}`, 'Title', c[0] || '', (x, v) => x.cards[k][0] = v)}
              ${T(`bcB${k}`, 'Body', c[1] || '', (x, v) => x.cards[k][1] = v, { kind: 'text', rows: 3 })}
              <button type="button" data-bcard-del="${k}">Remove card</button>
            </div>`;
          }).join('')
          + `<div class="bar"><button type="button" data-bcard-add>+ Add card</button></div>`;
      }
      const steps = b.steps || [];
      h += `<h4>${b.t === 'cards' ? `Steps below cards (${steps.length})` : `Flow steps (${steps.length})`}</h4>`
        + steps.map((s, k) => {
          const sk = `step:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>Step ${k + 1}</b><span class="mv"><button type="button" data-bstep-mv="-1" data-bstep-i="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move step up">↑</button><button type="button" data-bstep-mv="1" data-bstep-i="${k}" ${k === steps.length - 1 ? 'disabled' : ''} aria-label="Move step down">↓</button></span></div>
            ${itemTypo(sk)}
            <div class="row2">${T(`bsT${k}`, 'Step', s[0] || '', (x, v) => x.steps[k][0] = v)}${T(`bsW${k}`, 'What happens', s[1] || '', (x, v) => x.steps[k][1] = v)}</div>
            <div class="bar" style="margin:0;align-items:center;justify-content:space-between">${F(`bsK${k}`, 'Key step (highlighted)', !!s[2], v => E(x => { if (v) x.steps[k][2] = 1; else x.steps[k] = [x.steps[k][0], x.steps[k][1]]; }), { kind: 'check' })}<button type="button" data-bstep-del="${k}">Remove step</button></div>
          </div>`;
        }).join('')
        + `<div class="bar"><button type="button" data-bstep-add>+ Add step</button></div>`;
      if (b.t === 'flow') h += F('bPipe', 'Moving dots under the flow', b.pipe, v => E(x => { if (v) x.pipe = true; else delete x.pipe; }), { kind: 'check' }) + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    }
    case 'stackfull': {
      const groups = b.groups || [];
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v)
        + `<h4>Stack groups (${groups.length})</h4>`
        + groups.map((g, k) => {
          const sk = `sgrp:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>Group ${k + 1}</b><span class="mv"><button type="button" data-bsgrp-mv="-1" data-bsgrp-i="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move group up">↑</button><button type="button" data-bsgrp-mv="1" data-bsgrp-i="${k}" ${k === groups.length - 1 ? 'disabled' : ''} aria-label="Move group down">↓</button></span></div>
            ${itemTypo(sk)}
            ${T(`bsgN${k}`, 'Group name', g[0] || '', (x, v) => x.groups[k][0] = v)}
            ${T(`bsgC${k}`, 'Items, comma-separated', (g[1] || []).join(', '), (x, v) => x.groups[k][1] = v.split(',').map(s => s.trim()).filter(Boolean), { kind: 'text', rows: 2 })}
            <button type="button" data-bsgrp-del="${k}">Remove group</button>
          </div>`;
        }).join('')
        + `<div class="bar"><button type="button" data-bsgrp-add>+ Add stack group</button></div>`;
      break;
    }
    case 'mcp': {
      const tools = b.tools || [];
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + T('bSay', 'Example ask', b.say, (x, v) => x.say = v, { kind: 'text', rows: 2 }) + T('bIntro', 'Intro', b.intro, (x, v) => x.intro = v, { kind: 'text', rows: 3 })
        + `<h4>Tools (${tools.length})</h4>`
        + tools.map((tl, k) => {
          const sk = `tool:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>Tool ${k + 1}</b><span class="mv"><button type="button" data-bmcp-mv="-1" data-bmcp-i="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move tool up">↑</button><button type="button" data-bmcp-mv="1" data-bmcp-i="${k}" ${k === tools.length - 1 ? 'disabled' : ''} aria-label="Move tool down">↓</button></span></div>
            ${itemTypo(sk)}
            <div class="row2">${T(`bmN${k}`, 'Tool name', tl[0] || '', (x, v) => x.tools[k][0] = v)}${T(`bmW${k}`, 'What it does', tl[1] || '', (x, v) => x.tools[k][1] = v)}</div>
            <button type="button" data-bmcp-del="${k}">Remove tool</button>
          </div>`;
        }).join('')
        + `<div class="bar"><button type="button" data-bmcp-add>+ Add tool</button></div>`
        + F('bToolsFact', 'Tool count fact', b.toolsFact || '', v => E(x => { if (v) x.toolsFact = v; else delete x.toolsFact; }), { kind: 'select', opts: [['', 'None'], ...Object.entries(p.facts).map(([k, f]) => [k, f.l])] });
      break;
    }
    case 'mix':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + F('bFact', 'File-mix fact', b.fact, v => E(x => x.fact = v), { kind: 'select', opts: Object.entries(p.facts).map(([k, f]) => [k, f.l]) })
        + T('bNote', 'Note ({source} is written from the fact)', b.note, (x, v) => x.note = v, { kind: 'text', rows: 2 });
      break;
    case 'stats':
      h += `<h4>Facts grid</h4>` + factTicks(p, b, 'facts', 'Tick the facts the grid shows')
        + T('bLeft', 'Charts (advanced, as JSON)', JSON.stringify(b.left, null, 1), (x, v) => { try { x.left = JSON.parse(v); } catch { /* wait for valid JSON */ } }, { kind: 'text', rows: 8, hint: 'Each part: {"k":"heat"|"area"|"bars","h":"Heading","fact":"perDay"}, a profile, a note or a list.' });
      break;
    case 'gallery':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + `<label class="file">Add pictures<input type="file" accept="image/*" multiple data-up="gallery"></label>`
        + b.items.map((g, k) => {
          const sk = `pic:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}><div class="fh"><b>Picture ${k + 1}</b><span class="mv"><button type="button" data-gmv="-1" data-gi="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move picture up">↑</button><button type="button" data-gmv="1" data-gi="${k}" ${k === b.items.length - 1 ? 'disabled' : ''} aria-label="Move picture down">↓</button></span></div>${itemTypo(sk)}<div class="pics"><img src="/${esc(g.src)}" alt=""></div>${T('gAlt' + k, `Alt text`, g.alt, (x, v) => x.items[k].alt = v)}${T('gCap' + k, `Caption`, g.cap, (x, v) => x.items[k].cap = v)}<button type="button" data-gdel="${k}">Remove picture ${k + 1}</button></div>`;
        }).join('')
        + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    case 'screens':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + `<p class="small">Real screenshots only. Say where and when each was taken: the page prints it.</p><label class="file">Add screenshots<input type="file" accept="image/*" multiple data-up="screens"></label>`
        + b.items.map((s, k) => {
          const sk = `pic:${k}`, I = (id, label, key, o) => T(`${id}${k}`, label, s[key] || '', (x, v) => { if (v || key === 'title' || key === 'alt' || key === 'from' || key === 'on') x.items[k][key] = v; else delete x.items[k][key]; }, o);
          const L = (id, label, key) => T(`${id}${k}`, label, String(s.lift[key]), (x, v) => { const n = Number(v); if (v.trim() && Number.isFinite(n) && x.items[k].lift) x.items[k].lift[key] = n; });
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}><div class="fh"><b>Screen ${k + 1}</b><span class="mv"><button type="button" data-gmv="-1" data-gi="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move screen up">↑</button><button type="button" data-gmv="1" data-gi="${k}" ${k === b.items.length - 1 ? 'disabled' : ''} aria-label="Move screen down">↓</button></span></div>${itemTypo(sk)}`
            + (s.src ? `<p class="small">Drag a box over the part to lift out.</p>${window.VamosPlates.picker(k, esc(s.src), s.lift)}` : '')
            + (s.lift ? `<div class="row4">${L('scX', 'Left %', 'x')}${L('scY', 'Top %', 'y')}${L('scW', 'Wide %', 'w')}${L('scH', 'High %', 'h')}</div>` : `<p class="small">Nothing is lifted, so the whole screen shows in colour.</p>`)
            + I('scT', 'Title', 'title') + I('scTx', 'What it shows', 'text', { kind: 'text', rows: 2 }) + I('scA', 'Alt text', 'alt', { kind: 'text', rows: 2 })
            + `<div class="row2">${I('scF', 'Taken from', 'from', { ph: 'beuk.studio' })}${I('scO', 'Taken on', 'on', { kind: 'date' })}</div>` + F(`scQ${k}`, 'I only know the day it was added to that repository', !!s.added, v => E(x => { if (v) x.items[k].added = true; else delete x.items[k].added; }), { kind: 'check' }) + I('scS', 'If it shows sample data, whose', 'sample', { ph: 'the app’s own sample story' })
            + `<div class="row2">${F(`scP${k}`, 'Print', s.print || '', v => E(x => { if (v) x.items[k].print = v; else delete x.items[k].print; }), { kind: 'select', opts: [['', 'Blueprint (light screens)'], ['light', 'Light print (light screens)'], ['straight', 'Straight (dark screens)']] })}${F(`scD${k}`, 'Lift stands on the', s.side || '', v => E(x => { if (v) x.items[k].side = v; else delete x.items[k].side; }), { kind: 'select', opts: [['', 'Best side'], ['left', 'Left'], ['right', 'Right']] })}</div>`
            + `<div class="bar"><label class="file" style="margin:0">Replace the picture<input type="file" accept="image/*" data-up="screen:${k}"></label>${s.lift ? `<button type="button" data-nolift="${k}">Lift nothing</button>` : ''}<button type="button" data-gdel="${k}">Remove</button></div></div>`;
        }).join('')
        + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    case 'picture': case 'matrix':
      h += (b.t === 'matrix' ? T('bH', 'Heading', b.h, (x, v) => x.h = v) : '') + `<div class="pics">${b.src ? `<img src="/${esc(b.src)}" alt="">` : ''}</div><label class="file">${b.src ? 'Replace the picture' : 'Choose a picture'}<input type="file" accept="image/*" data-up="${b.t}"></label>`
        + T('bAlt', 'Alt text', b.alt || '', (x, v) => x.alt = v);
      if (b.t === 'picture') h += T('bCap', 'Caption', b.cap || '', (x, v) => { if (v) x.cap = v; else delete x.cap; });
      else h += T('bCols', 'Column labels, one a line', b.cols.join('\n'), (x, v) => x.cols = lines(v), { kind: 'text', rows: 3 }) + T('bRows', 'Row labels, one a line', b.rows.join('\n'), (x, v) => x.rows = lines(v), { kind: 'text', rows: 3 }) + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    case 'text': h += T('bParas', 'Paragraphs, a blank line between', b.paras.join('\n\n'), (x, v) => x.paras = paras(v), { kind: 'text', rows: 10 }); break;
    case 'pull': h += T('bPull', 'Line', b.pull, (x, v) => x.pull = v, { kind: 'text', rows: 3 }) + T('bCite', 'Credit', b.cite || '', (x, v) => { if (v) x.cite = v; else delete x.cite; }); break;
    case 'links': {
      const items = b.items || [];
      h += `<h4>Outside links (${items.length})</h4><p class="small">Next, previous and Contents are added automatically from the contents order.</p>`
        + items.map((ln, k) => {
          const sk = `link:${k}`;
          return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(b.itemTypos?.[sk])}>
            <div class="fh"><b>Link ${k + 1}</b><span class="mv"><button type="button" data-blink-mv="-1" data-blink-i="${k}" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" data-blink-mv="1" data-blink-i="${k}" ${k === items.length - 1 ? 'disabled' : ''}>↓</button></span></div>
            ${itemTypo(sk)}
            <div class="row2">${T(`blL${k}`, 'Label', ln[0] || '', (x, v) => x.items[k][0] = v)}${T(`blU${k}`, 'Address (https://...)', ln[1] || '', (x, v) => x.items[k][1] = v.trim())}</div>
            <button type="button" data-blink-del="${k}">Remove link</button>
          </div>`;
        }).join('')
        + `<div class="bar"><button type="button" data-blink-add>+ Add link</button></div>`;
      break;
    }
  }
  h += `</div>`;
  if (b.origin?.length) h += `<h4>Where these words came from</h4>${b.origin.map(s => `<p class="small">${esc(KINDS[s.k] || s.k)}: ${esc(s.ref || '')}</p>`).join('')}`;
  const nums = D.numbers?.[p.id]?.[b.id] || [];
  if (nums.length) h += `<h4>Numbers in the text</h4><p class="small">Each number on the public page needs a source. Tie it to a fact, or say it is your word.</p>`
    + nums.map(n => F(`tie_${n.replace(/\W/g, '_')}`, `“${n}”`, p.ties?.[b.id]?.[n] || '', v => edit('project', p.id, q => { q.ties = q.ties || {}; q.ties[b.id] = q.ties[b.id] || {}; if (v) q.ties[b.id][n] = v; else delete q.ties[b.id][n]; if (!Object.keys(q.ties[b.id]).length) delete q.ties[b.id]; }, `tie_${n}`), { kind: 'select', opts: [['', 'No source yet'], ['v', 'My word'], ...Object.entries(p.facts).map(([k, f]) => [k, `${f.l} (${String(fmt(f.v)).slice(0, 24)})`])] })).join('');
  const shown = blockFacts(b);
  if (shown.length) h += `<h4>Facts in this block</h4>${shown.map(k => factCard('project', p.id, p.facts, k)).join('')}`;
  return h;
}
function blockFacts(b) {
  if (b.t === 'intro') return b.noteFacts || [];
  if (b.t === 'mcp') return b.toolsFact ? [b.toolsFact] : [];
  if (b.t === 'mix') return [b.fact];
  if (b.t === 'stats') return [...new Set([...b.left.flatMap(s => s.fact ? [s.fact] : s.facts || []), ...b.facts])];
  return [];
}
function factTicks(p, b, field, label) {
  const keys = Object.keys(p.facts);
  if (!keys.length) return `<p class="small">This project has no facts yet. Add one under Sources and facts.</p>`;
  return `<p class="small">${esc(label)}</p><div class="ticks">${keys.map(k => `<label><input type="checkbox" data-tick="${esc(k)}" data-field="${field}" ${(b[field] || []).includes(k) ? 'checked' : ''}> ${esc(p.facts[k].l)}</label>`).join('')}</div>`;
}

/* One fact: value, label, tier, source, where, read date, how, which puller, and its issues. */
function factCard(kind, id, facts, k) {
  const f = facts[k]; if (!f) return '';
  const E = (fn, typing) => edit(kind, id, q => fn((kind === 'site' ? q.about.facts : q.facts)[k]), typing);
  const T = (fid, label, val, set, o) => F(`${fid}_${k}`, label, val, v => E(x => set(x, v), `${fid}_${k}`), o);
  const iss = D.issues?.[kind === 'site' ? 'about' : id]?.[k] || [];
  const long = String(f.v).length > 60;
  const valHint = f.src?.k !== 'v' && f.tier !== 'REQUEST' ? 'Typing over this makes it your word, dated today. The old value and its source go into the note.' : '';
  const delKey = `fact:${kind}:${id}:${k}`;
  const refNote = kind === 'project' ? factRefSummary(D.projects[id], k) : '';
  const fk = `fact:${k}`;
  return `<div class="card${activeCard === fk ? ' card-focus' : ''}" data-fact="${esc(k)}" data-edit-card="${esc(fk)}"${typoPreviewAttr(f.typo)}><div class="fh"><b>${esc(f.l)}</b><span class="tier ${f.tier}">${f.tier}</span></div>
    ${typoBar(`ftyp_${kind}_${k}`, f.typo, v => E(x => { if (v) x.typo = v; else delete x.typo; }))}
    ${long
      ? T('fv', 'Value (series / long)', String(f.v ?? ''), (x, v) => x.v = v, { kind: 'text', rows: 3, hint: valHint })
      : T('fv', 'Value', fmt(f.v), (x, v) => x.v = num(v), { hint: valHint })}
    ${T('fl', 'Label', f.l, (x, v) => x.l = v)}
    <div class="row2">${T('ft', 'Tier', f.tier, (x, v) => x.tier = v, { kind: 'select', opts: TIERS.map(t => [t, t]) })}${T('fk', 'Source', f.src?.k, (x, v) => x.src = { ...x.src, k: v }, { kind: 'select', opts: Object.entries(KINDS) })}</div>
    ${T('fr', 'What was read', f.src?.ref || '', (x, v) => x.src = { ...x.src, ref: v })}
    <div class="row2">${T('fd', 'Read on', f.read || '', (x, v) => { if (v) x.read = v; else delete x.read; }, { kind: 'date' })}${T('fs', 'Words for the public note', f.src?.label || '', (x, v) => { x.src = { ...x.src, label: v }; if (!v) delete x.src.label; })}</div>
    ${kind === 'project' ? F(`fp_${k}`, 'Refreshed by', f.pull || '', v => E(x => { if (v) x.pull = v; else delete x.pull; }, 'defer-redraw'), { kind: 'select', opts: Object.entries(PULLS) }) : ''}
    ${f.pull === 'git.count' ? T('fg', 'Which files, as a glob (e.g. migrations/*.sql)', f.src?.glob || '', (x, v) => { x.src = { ...x.src, glob: v.trim() }; if (!v.trim()) delete x.src.glob; }) : ''}
    ${f.src?.how ? `<p class="small">How: ${esc(f.src.how)}</p>` : ''}${f.src?.from ? `<p class="small">Worked out (${esc(f.src.calc || 'by hand')}) from ${esc(f.src.from.join(', '))}</p>` : ''}${f.note ? `<p class="small">${esc(f.note)}</p>` : ''}
    ${iss.map(([l, m]) => `<p class="iss ${l}">${esc(m)}</p>`).join('')}
    <button type="button" data-fdel="${esc(k)}" data-kind="${kind}">Delete this fact</button>
    ${inlineConfirm(delKey, `Delete <b>${esc(f.l)}</b>?${esc(refNote)} Undo brings it back.`, `data-fdel-confirm="${esc(k)}" data-kind="${kind}"`)}</div>`;
}

/* ---------- Theme tab ---------- */
function themeTab(p) {
  const t = p.theme, c = ratio(t.ink, t.bg);
  const EC = k => v => edit('project', p.id, q => { q.theme[k] = v; }, `th_${k}`);
  return `<p class="small">The whole desk takes this project’s look while you work on it, as the spread does on the site.</p>
  <div class="swatches">${['bg', 'ink', 'mut', 'acc', 'line', 'card'].map(k => `<label class="sw"><input type="color" id="th_${k}" data-f="th_${k}" value="${esc(hex6(t[k]))}"><span>${{ bg: 'Ground', ink: 'Ink', mut: 'Quiet text', acc: 'Accent', line: 'Rules', card: 'Cards' }[k]}</span></label>`).join('')}</div>
  ${(['bg', 'ink', 'mut', 'acc', 'line', 'card'].forEach(k => { setters[`th_${k}`] = { set: EC(k), typing: true }; }), '')}
  ${['disp', 'body', 'mono'].map(k => F(`tf_${k}`, { disp: 'Display face', body: 'Text face', mono: 'Label face' }[k], t[k], v => edit('project', p.id, q => { q.theme[k] = v; }, `tf_${k}`), { kind: 'select', opts: D.fonts.map(f => [f, f]) })).join('')}
  ${F('tdark', 'Dark theme (light text on a dark ground)', t.dark, v => edit('project', p.id, q => { if (v) q.theme.dark = true; else delete q.theme.dark; }, 'tdark'), { kind: 'check' })}
  <p class="small">Contrast, ink on ground: <b>${c.toFixed(1)} to 1</b>${c < 4.5 ? ' · below 4.5, publish will flag it' : ''}</p>
  <p class="small">The theme’s small touches (a heavier pull line, an italic) stay in content/themes/${esc(p.id)}.css.</p>`;
}
function ratio(a, b) {
  const L = h => { const x = hex6(h).slice(1); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0); };
  const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + .05) / (y + .05);
}

/* ---------- Sources tab ---------- */
function sourcesTab(p) {
  const r = pullOut[p.id];
  const src = p.sources.map((s, k) => `<div class="card">
    ${F(`sk${k}`, 'Kind', s.k, v => edit('project', p.id, q => { q.sources[k].k = v; }, 'defer-redraw'), { kind: 'select', opts: [['repo', 'Repository'], ['mcp', 'MCP server'], ['help', 'Help file or README']] })}
    ${F(`sr${k}`, s.k === 'repo' ? 'Repository and branch, "owner/name main"' : s.k === 'mcp' ? 'Server address (https)' : 'Where', s.ref || '', v => edit('project', p.id, q => { q.sources[k].ref = v.trim(); }, `sr${k}`))}
    ${s.k === 'repo' ? F(`sa${k}`, 'Pinned commit (leave empty to read the branch head)', s.at || '', v => edit('project', p.id, q => { if (v.trim()) q.sources[k].at = v.trim(); else delete q.sources[k].at; }, `sa${k}`)) : ''}
    <button data-sdel="${k}">Remove this source</button></div>`).join('');
  const intelCards = r?.offers?.intel?.length ? `<h4>Graphify &amp; Archify · GitHub intelligence</h4>
    <p class="small">Extracted from actual repository source files at the verified commit. Apply any block or observed fact below—nothing overwrites your spread until you click.</p>
    ${r.offers.intel.map((x, k) => {
      const badge = x.sourceMode === 'graphify-native' ? 'GRAPHIFY' : x.sourceMode === 'archify-native' ? 'ARCHIFY' : 'EXTRACTED';
      const gh = x.github;
      const ghMeta = gh ? [gh.language, gh.license, gh.latestRelease, gh.stars !== undefined ? `${gh.stars} ★` : '', gh.pushedAt ? `pushed ${gh.pushedAt}` : ''].filter(Boolean).join(' · ') : '';
      return `<div class="intel-card">
        <div class="intel-head"><span class="intel-ref">${esc(x.ref)}</span><span class="intel-badge">${badge}</span></div>
        ${gh?.description ? `<p class="intel-desc">${esc(gh.description)}</p>` : ''}
        ${ghMeta ? `<p class="intel-meta">${esc(ghMeta)}</p>` : ''}
        <div class="intel-stats">
          <div class="intel-stat"><b>${x.stats.sourceFiles}</b><span>modules</span></div>
          <div class="intel-stat"><b>${x.stats.importEdges}</b><span>imports</span></div>
          <div class="intel-stat"><b>${x.stats.subsystems}</b><span>subsystems</span></div>
          <div class="intel-stat"><b>${x.stats.routes}</b><span>routes</span></div>
          <div class="intel-stat"><b>${x.stats.sqlTables}</b><span>SQL tables</span></div>
          <div class="intel-stat"><b>${x.stats.testFiles}</b><span>tests</span></div>
        </div>
        ${x.hubs?.length ? `<div class="intel-hubs"><div class="ih-h">Central hub modules</div>${x.hubs.slice(0, 4).map(h => `<div class="ih-row"><span>${esc(h.path)}</span><span>${h.inDegree} in</span></div>`).join('')}</div>` : ''}
        <div class="intel-actions">
          ${x.nodes?.length ? `<button class="primary" data-apply-graph="${k}">Add / Update Code Graph</button>` : ''}
          ${x.archLanes?.length ? `<button data-apply-arch="${k}">Apply Architecture Lanes</button>` : ''}
          ${x.flowSteps?.length >= 2 ? `<button data-apply-flow="${k}">Add System Flow</button>` : ''}
          ${x.stackGroups?.length ? `<button data-apply-stack="${k}">Apply Grouped Stack</button>` : ''}
          ${x.factOffers?.length ? `<button data-apply-facts="${k}">Add Observed Facts (${x.factOffers.length})</button>` : ''}
        </div>
      </div>`;
    }).join('')}` : '';
  const table = r ? `<h4>What the re-read found</h4>
    ${r.reads.map(x => `<p class="small">Read ${esc(x)}</p>`).join('')}${r.errors.map(x => `<p class="iss hold">${esc(x)}</p>`).join('')}
    ${r.changes.length ? `<div class="scroll"><table class="diff"><thead><tr><th>Fact</th><th>Was</th><th>Now</th></tr></thead><tbody>${r.changes.map(c => `<tr><td>${esc(c.l)}</td><td>${esc(short(c.old))}</td><td><b>${esc(short(c.now))}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Nothing changed.</p>'}
    ${intelCards}
    ${r.offers.help.length ? `<h4>From the README and help files</h4><p class="small">Add a passage as a text block. Its file and commit stay with the block; numbers in it still need a fact or your word.</p>${r.offers.help.map((o, k) => `<div class="offer"><p>${esc(o.para)}<br><span class="small">${esc(o.file)} · ${esc(o.ref)}</span></p><button data-help="${k}">Add</button></div>`).join('')}` : ''}
    ${r.offers.stack.length ? `<h4>Stack the repository names</h4><p class="small">Click a chip to add it to the “Stack, in full” block, with its file as the source.</p><div class="chips">${r.offers.stack.map((o, k) => `<button data-stack="${k}" title="${esc(o.file)}">${esc(o.name)}</button>`).join('')}</div>` : ''}
    ${r.offers.tools.map(t => `<h4>Tools on ${esc(t.ref)}</h4><p class="small">${esc(t.names.join(', '))}</p>`).join('')}` : '';
  return `<h4 style="margin-top:0">Sources</h4>${src || '<p class="small">No sources yet. Add the repository this project lives in.</p>'}
    <div class="bar"><button type="button" data-sadd="repo">Add a repository</button><button type="button" data-sadd="mcp">Add an MCP server</button><button type="button" data-sadd="help">Add a help file</button></div>
    <button class="primary" id="reread" ${p.sources.length ? '' : 'disabled'}>Re-read sources now</button>
    <p class="small">Reads your GitHub repository &amp; commit history, runs Graphify &amp; Archify architecture analysis (importing native <code>graphify-out/graph.json</code> or <code>archify.json</code> when present), and refreshes pulled facts.</p>
    ${table}
    <h4>All facts (${Object.keys(p.facts).length})</h4>${Object.keys(p.facts).map(k => factCard('project', p.id, p.facts, k)).join('')}
    <div class="card">
      <div class="fh"><b>Add a new fact</b></div>
      <div class="row2">${F('nfKey', 'Key (letters & digits)', '', () => {}, { ph: 'routeModules' })}${F('nfL', 'Label', '', () => {}, { ph: 'Route modules' })}</div>
      ${F('nfV', 'Initial value (optional — leave blank for REQUEST)', '', () => {}, { ph: 'e.g. 24 or leave blank' })}
      <button type="button" class="primary" id="nfAdd">+ Add fact</button>
    </div>
    ${checkList(p.id)}`;
}
const short = v => { const s = fmt(v); return s.length > 80 ? s.slice(0, 80) + '…' : s; };
function checkList(pg) {
  const mine = D.items.filter(x => x.page === pg);
  const grp = (l, title) => { const xs = mine.filter(x => x.lvl === l); return `<h4>${title} (${xs.length})</h4>${xs.map(x => `<button class="it ${l}" data-goblock="${esc(x.block || '')}" data-gofact="${esc(x.fact || '')}">${esc(x.msg)}</button>`).join('') || '<p class="small">None.</p>'}`; };
  return `<div style="margin-top:18px;border-top:1px solid var(--line);padding-top:6px">${grp('hold', 'Held back')}${grp('word', 'Rests on your word')}${grp('look', 'Worth a look')}</div>`;
}

/* ---------- Contents and About ---------- */
function contents() {
  const s = D.site, E = (fn, ty) => v => edit('site', 'site', q => fn(q, v), ty);
  return `<h3 class="bt">Contents page</h3>
    <div class="card${activeCard === 'contents' ? ' card-focus' : ''}" data-edit-card="contents"${typoPreviewAttr(s.contents.typo)}>
      ${typoBar('ctyp', s.contents.typo, v => edit('site', 'site', q => { if (v) q.contents.typo = v; else delete q.contents.typo; }))}
      ${F('cTitle', 'Site title', s.title, E((q, v) => q.title = v, 'cTitle'))}${F('cOwner', 'Owner', s.owner, E((q, v) => q.owner = v, 'cOwner'))}
      <div class="row2">${F('cEd', 'Edition', s.edition, E((q, v) => q.edition = v, 'cEd'))}${F('cSeason', 'Season', s.season, E((q, v) => q.season = v, 'cSeason'))}</div>
      ${F('cH1', 'Headline', s.contents.h1, E((q, v) => q.contents.h1 = v, 'cH1'))}${F('cLede', 'Lede', s.contents.lede, E((q, v) => q.contents.lede = v, 'cLede'), { kind: 'text', rows: 6 })}
      ${F('cMeta', 'Meta line, one part a line', s.contents.meta.join('\n'), E((q, v) => q.contents.meta = lines(v), 'cMeta'), { kind: 'text', rows: 3 })}
      ${F('cBuild', 'Build label (the date is added)', s.buildLabel, E((q, v) => q.buildLabel = v, 'cBuild'))}
    </div>
    ${checkList('contents')}`;
}
function about() {
  const a = D.site.about, E = (fn, ty) => v => edit('site', 'site', q => fn(q.about, v), ty);
  const aboutTypo = key => typoBar(`atyp_${key.replace(/\W/g, '_')}`, a.typos?.[key], v => edit('site', 'site', q => setMapTypo(q.about, 'typos', key, v)));
  const PART = { lede: 'The opening paragraph', story: 'The field story', career: 'The career details', works: 'The skills list' };
  let h = `<h3 class="bt">About · the landing page</h3><p class="small">Click any card on the About preview to jump straight to its editable card here.</p>`;
  if (a.drafted?.length) h += `<div class="card"><b>Drafted by Claude from your notes</b><p class="small">Each part holds publish until you read it and confirm the words.</p>${a.drafted.map(k => `<div class="offer"><p>${esc(PART[k] || k)}</p><button data-confirm="${esc(k)}">I’ve read it, the words are mine</button></div>`).join('')}</div>`;
  h += `<h4>Elsewhere</h4>${a.elsewhere.map((r, k) => {
    const sk = `elsewhere:${k}`;
    return r[2] === 'BUILD'
      ? `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"><p class="small" style="margin:0"><b>${esc(r[0])}</b>: generated at build time.</p></div>`
      : `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(a.typos?.[sk])}>
        <div class="fh"><b>${esc(r[0] || `Link ${k + 1}`)}</b><span class="mv"><button type="button" data-el-mv="-1" data-el-i="${k}" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" data-el-mv="1" data-el-i="${k}" ${k === a.elsewhere.length - 1 ? 'disabled' : ''}>↓</button></span></div>
        ${aboutTypo(sk)}
        <div class="row2">${F(`elL${k}`, 'Label', r[0] || '', E((q, v) => { q.elsewhere[k][0] = v; }, `elL${k}`))}${F(`el${k}`, 'Address', r[1] || '', E((q, v) => { q.elsewhere[k][1] = v.trim(); q.elsewhere[k][2] = v.trim() ? 'OBSERVED' : 'REQUEST'; }, `el${k}`), { ph: r[3] || 'https://' })}</div>
        <button type="button" data-el-del="${k}">Remove link</button>
      </div>`;
  }).join('')}<div class="bar"><button type="button" data-el-add>+ Add link</button></div>`;
  h += `<h4>The top</h4><div class="card${activeCard === 'hero' ? ' card-focus' : ''}" data-edit-card="hero"${typoPreviewAttr(a.typos?.hero)}>
    ${aboutTypo('hero')}
    ${F('aKicker', 'Kicker', a.kicker, E((q, v) => q.kicker = v, 'aKicker'))}${F('aRole', 'Role', a.role, E((q, v) => q.role = v, 'aRole'))}
    <div class="row2">${F('aEmp', 'Employer', a.employer, E((q, v) => q.employer = v, 'aEmp'))}${F('aTeam', 'Team', a.team, E((q, v) => q.team = v, 'aTeam'))}</div>
    ${F('aLoc', 'Where', a.location, E((q, v) => q.location = v, 'aLoc'))}${F('aH2', 'Headline', a.h2, E((q, v) => q.h2 = v, 'aH2'), { kind: 'text', rows: 2 })}
    ${F('aLede', 'Opening paragraph', a.lede, E((q, v) => q.lede = v, 'aLede'), { kind: 'text', rows: 6 })}
    </div>
    <h4>The numbers (${Object.keys(a.facts).length})</h4><div class="ticks">${Object.entries(a.facts).map(([k, f]) => `<label><input type="checkbox" data-atick="${esc(k)}" ${a.stats.includes(k) ? 'checked' : ''}> ${esc(f.l)}</label>`).join('')}</div>
    <p class="small">In the 3D intro’s opening line, in each number’s own words:</p><div class="ticks">${Object.entries(a.facts).map(([k, f]) => `<label><input type="checkbox" data-aintro="${esc(k)}" ${(a.intro || []).includes(k) ? 'checked' : ''}> ${esc(f.l)}</label>`).join('')}</div>
    ${Object.keys(a.facts).map(k => factCard('site', 'site', a.facts, k)).join('')}
    <div class="card">
      <div class="fh"><b>Add an About fact</b></div>
      <div class="row2">${F('anfKey', 'Key (letters & digits)', '', () => {}, { ph: 'talksGiven' })}${F('anfL', 'Label', '', () => {}, { ph: 'Talks given' })}</div>
      ${F('anfV', 'Initial value (optional — leave blank for REQUEST)', '', () => {}, { ph: 'e.g. 12 or leave blank' })}
      <button type="button" class="primary" id="anfAdd">+ Add fact</button>
    </div>
    <h4>From the field</h4><div class="card${activeCard === 'story' ? ' card-focus' : ''}" data-edit-card="story"${typoPreviewAttr(a.typos?.story)}>
    ${aboutTypo('story')}
    ${F('aStH', 'Kicker', a.story.h, E((q, v) => q.story.h = v, 'aStH'))}${F('aStT', 'Title', a.story.title, E((q, v) => q.story.title = v, 'aStT'))}
    </div>
    ${(a.story.steps || []).map((st, k) => {
      const sk = `story:${k}`;
      return `<div class="b-subcard${activeCard === sk ? ' card-focus' : ''}" data-edit-card="${sk}"${typoPreviewAttr(a.typos?.[sk])}>
        <div class="fh"><b>Step ${k + 1}</b><span class="mv"><button type="button" data-astep-mv="-1" data-astep-i="${k}" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" data-astep-mv="1" data-astep-i="${k}" ${k === a.story.steps.length - 1 ? 'disabled' : ''}>↓</button></span></div>
        ${aboutTypo(sk)}
        ${F(`aStL${k}`, 'Label', st[0] || '', E((q, v) => { q.story.steps[k][0] = v; }, `aStL${k}`))}
        ${F(`aStW${k}`, 'What happened', st[1] || '', E((q, v) => { q.story.steps[k][1] = v; }, `aStW${k}`), { kind: 'text', rows: 2 })}
        <button type="button" data-astep-del="${k}">Remove step</button>
      </div>`;
    }).join('')}<div class="bar"><button type="button" data-astep-add>+ Add story step</button></div>
    <h4>The other half</h4><div class="card${activeCard === 'paras' ? ' card-focus' : ''}" data-edit-card="paras"${typoPreviewAttr(a.typos?.paras)}>
    ${aboutTypo('paras')}
    ${F('aParas', 'Paragraphs, a blank line between', a.paras.join('\n\n'), E((q, v) => q.paras = paras(v), 'aParas'), { kind: 'text', rows: 8 })}
    </div>
    <h4>Career (${a.career.length})</h4>${a.career.map((c, k) => {
      const ck = `career:${k}`;
      return `<div class="card${activeCard === ck ? ' card-focus' : ''}" data-edit-card="${ck}"${typoPreviewAttr(a.typos?.[ck])}>
        <div class="fh"><b>${esc(c.where || `Role ${k + 1}`)}</b><span class="mv"><button type="button" data-cmv="-1" data-ci="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move role up">↑</button><button type="button" data-cmv="1" data-ci="${k}" ${k === a.career.length - 1 ? 'disabled' : ''} aria-label="Move role down">↓</button></span></div>
        ${aboutTypo(ck)}
        <div class="row2">${F(`cs${k}`, 'Start year', c.start, E((q, v) => q.career[k].start = Number(v) || q.career[k].start, `cs${k}`))}${F(`ce${k}`, 'End year (empty: now)', c.end ?? '', E((q, v) => q.career[k].end = v.trim() ? Number(v) : null, `ce${k}`))}</div>
        ${F(`cw${k}`, 'When, as shown', c.when, E((q, v) => q.career[k].when = v, `cw${k}`))}${F(`cp${k}`, 'Where', c.where, E((q, v) => q.career[k].where = v, `cp${k}`))}${F(`cr${k}`, 'Role', c.role, E((q, v) => q.career[k].role = v, `cr${k}`))}
        ${F(`cx${k}`, 'Points, one a line', c.points.join('\n'), E((q, v) => q.career[k].points = lines(v), `cx${k}`), { kind: 'text', rows: 5 })}
        <button type="button" data-cdel="${k}">Remove this role</button>
        ${inlineConfirm(ck, `Remove <b>${esc(c.where || 'this role')}</b>? Undo brings it back.`, `data-cdel-confirm="${k}"`)}
      </div>`;
    }).join('')}<div class="bar"><button type="button" data-cadd>+ Add a role</button></div>
    <h4>Works with</h4><div class="card${activeCard === 'works' ? ' card-focus' : ''}" data-edit-card="works"${typoPreviewAttr(a.typos?.works)}>
    ${aboutTypo('works')}
    ${F('aWorks', 'Groups, "Group: chip, chip" one a line', a.works.map(w => `${w[0]}: ${w[1].join(', ')}`).join('\n'), E((q, v) => q.works = lines(v).map(l => { const i = l.indexOf(':'); return [i < 0 ? l : l.slice(0, i).trim(), i < 0 ? [] : l.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean)]; }), 'aWorks'), { kind: 'text', rows: 6 })}
    </div>
    <div class="card${activeCard === 'vow' ? ' card-focus' : ''}" data-edit-card="vow"${typoPreviewAttr(a.typos?.vow)}>
    ${aboutTypo('vow')}
    ${F('aVow', 'The covenant line at the foot', a.vow || '', E((q, v) => { if (v.trim()) q.vow = v; else delete q.vow; }, 'aVow'), { kind: 'text', rows: 2, ph: 'Every number on this site names its source. A claim is either observed, or it isn’t made.' })}
    </div>
    <h4>From chat, waiting on you</h4>${D.inbox.length ? D.inbox.map(x => `<div class="card"><b>${esc(x.what)}</b> <span class="small">for ${esc(pname(x.project))}</span><blockquote>${esc(x.excerpt)}</blockquote><p class="small">${esc(x.from)}. Not on the site until you confirm it.</p><div class="bar"><button class="primary" data-inbox="${esc(x.id)}" data-do="confirm">Confirm and add</button><button data-inbox="${esc(x.id)}" data-do="dismiss">Dismiss</button></div></div>`).join('') : '<p class="small">Nothing waiting. Proposals arrive in inbox/ when you ask Claude to look through your chats.</p>'}
    ${checkList('about')}`;
  return h;
}

/* ---------- Publish & Ship Pipeline, Logo Samples & Reader Preview ---------- */
let modalKind = 'publish';
let logoTab = 'vamos';
let shipMode = 'direct'; // 'direct' | 'pr'
let shipDryRun = false;
let shipMsg = '';
let lastPipe = null;

function publish() {
  const g = l => D.items.filter(x => x.lvl === l), hs = g('hold');
  const list = arr => arr.length ? `<ul class="plist">${arr.map(x => `<li><span class="pg">${esc(pname(x.page))}</span><span>${esc(x.msg)}</span><button data-goto="${esc(x.page)}" data-blk="${esc(x.block || '')}">Go</button></li>`).join('')}</ul>` : '<p class="small">None.</p>';
  const id = D.site?.logo || 'aperture';
  const pipe = D.pipeline || {};
  const pubPosts = pipe.publishedPosts ?? (D.blog || []).filter(e => !e.draft).length;
  const draftPosts = pipe.draftPosts ?? (D.blog || []).filter(e => e.draft).length;
  const pending = pipe.pendingFiles || [];
  const canBuildProd = !hs.length;
  const canPush = canBuildProd && !!pipe.gitReady && pending.length > 0;
  const canDeploy = canBuildProd && !!pipe.prodConfigured;
  const canShip = canBuildProd && !!pipe.gitReady && !!pipe.prodConfigured;

  const gitSummary = pipe.gitReady
    ? `${esc(pipe.gitRemote)}/${esc(pipe.gitBranch)} · ${pending.length ? `${pending.length} changed (${pipe.catalogPending || 0} catalog, ${pipe.blogPending || 0} blog)` : 'Working tree clean'}`
    : esc(pipe.gitError || 'Git remote not configured on this machine');
  const prodSummary = pipe.prodConfigured
    ? `${esc(pipe.prodDisplay)}${pipe.prodUrl ? ` · ${esc(pipe.prodUrl)}` : ''}`
    : 'Not configured — copy .env.example to .env and set VAMOS_PROD_HOST & VAMOS_PROD_PATH';

  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="pubh"><div class="mbox">
    <div class="mbox-head">
      <div class="mbox-brand">${logoSvg(id, 28)}<h2 id="pubh">${hs.length ? `${hs.length} things hold back publish` : 'Ready to publish & ship'}</h2></div>
      ${D.version ? `<span class="mbox-ver">Vamos ${esc(D.version.label)}</span>` : ''}
    </div>
    <p class="small">One pipeline for both <b>Catalog</b> and <b>Blog</b>. A claim is either observed or not made; unpublished <code>_draft-*</code> blog posts stay local and never enter git or production.</p>
    <div class="cols4">
      <div><b>${hs.length}</b><span>Held back</span></div>
      <div><b>${g('word').length}</b><span>On your word</span></div>
      <div><b>${pubPosts}</b><span>Published posts</span></div>
      <div><b>${draftPosts}</b><span>Private drafts</span></div>
    </div>

    <h3>Pipeline · Catalog + Blog → Repo → Prod</h3>
    <div class="pipe-grid">
      <div class="pipe-row"><b>Git repo</b><span>${gitSummary}</span></div>
      <div class="pipe-row"><b>Prod box</b><span>${prodSummary}</span></div>
    </div>
    <div class="pipe-opts">
      <div class="logo-tabs" role="tablist" aria-label="Git push mode" style="margin:0">
        <button type="button" role="tab" aria-selected="${shipMode === 'direct'}" class="${shipMode === 'direct' ? 'on' : ''}" data-shipmode="direct">Push directly to ${esc(pipe.gitBranch || 'main')}</button>
        <button type="button" role="tab" aria-selected="${shipMode === 'pr'}" class="${shipMode === 'pr' ? 'on' : ''}" data-shipmode="pr">Open pull request</button>
      </div>
      <label class="pipe-chk"><input type="checkbox" id="shipDry" ${shipDryRun ? 'checked' : ''}><span>Dry run (preview only)</span></label>
    </div>
    <label class="fld" style="margin-top:8px"><span>Commit note (optional)</span><input type="text" id="shipMsg" value="${esc(shipMsg)}" placeholder="e.g. Update Catalog spreads and publish new essay"></label>

    <div class="mfoot">
      <button type="button" id="buildDraft">Build draft</button>
      <button type="button" id="buildSite" ${canBuildProd ? '' : 'disabled title="Something still holds back publish"'}>Build prod site</button>
      <button type="button" id="pipePush" ${canPush ? '' : 'disabled title="' + esc(!canBuildProd ? 'Resolve held items first' : !pipe.gitReady ? 'Git remote not ready' : 'No changed Catalog or Blog files to commit') + '"'}>Push to repo</button>
      <button type="button" id="pipeDeploy" ${canDeploy ? '' : 'disabled title="' + esc(!canBuildProd ? 'Resolve held items first' : 'Configure VAMOS_PROD_HOST and VAMOS_PROD_PATH in .env') + '"'}>Deploy to prod</button>
      <button type="button" class="primary" id="pipeShip" ${canShip ? '' : 'disabled title="' + esc(!canBuildProd ? 'Resolve held items first' : !pipe.gitReady ? 'Git remote not ready' : 'Configure VAMOS_PROD_HOST and VAMOS_PROD_PATH in .env') + '"'}>Ship to repo &amp; prod</button>
      <button type="button" id="closePub">Back to editing</button>
    </div>
    <div id="buildOut" aria-live="polite">${builtNote()}${pipeNote()}</div>

    <h3>Held back</h3>${list(hs)}<h3>Rests on your word</h3>${list(g('word'))}<h3>Worth a look</h3>${list(g('look'))}
    <p class="small">Terminal equivalents: <code>npm run ship</code> (build + push to ${esc(pipe.gitBranch || 'main')} + deploy to Hetzner), <code>npm run publish -- --direct</code>, or <code>npm run deploy</code>. Add <code>--dry-run</code> to preview safely.</p></div></div>`;
}
function logoModal() {
  const cur = D.site?.logo || 'aperture';
  const projTabs = Object.keys(D.projectLogos || {}).filter(id => D.projects?.[id]);
  if (logoTab !== 'vamos' && !projTabs.includes(logoTab)) logoTab = 'vamos';
  const tabBar = `<div class="logo-tabs" role="tablist" aria-label="Logo sample brand">
    <button type="button" role="tab" aria-selected="${logoTab === 'vamos'}" class="${logoTab === 'vamos' ? 'on' : ''}" data-logotab="vamos">Vamos (4)</button>
    ${projTabs.map(id => {
      const p = D.projects[id];
      return `<button type="button" role="tab" aria-selected="${logoTab === id}" class="${logoTab === id ? 'on' : ''}" data-logotab="${esc(id)}">${esc(p.title || p.name)} (${D.projectLogos[id].length})</button>`;
    }).join('')}
  </div>`;

  let bodyHtml = '';
  if (logoTab === 'vamos') {
    const list = D.logos || [];
    bodyHtml = `<p class="small">Pick a mark below to apply it across the Vamos desk, browser favicon, Catalog header, Blog pages, and static builds.</p>
      <div class="logo-grid">${list.map(l => `<button type="button" class="logo-card ${l.id === cur ? 'on' : ''}" data-picklogo="${esc(l.id)}">
        <div class="logo-previews">
          <div class="logo-swatch dark">${logoSvg(l.id, 30)}<span>Vamos</span></div>
          <div class="logo-swatch light">${logoSvg(l.id, 30)}<span>Vamos</span></div>
        </div>
        <div class="logo-meta"><b>${esc(l.name)}${l.id === cur ? ' · Active' : ''}</b><span>${esc(l.tagline)}</span></div>
      </button>`).join('')}</div>`;
  } else {
    const p = D.projects[logoTab];
    const samples = D.projectLogos[logoTab] || [];
    const bg = p.theme?.bg || '#17120f';
    const ink = p.theme?.ink || '#f6ece2';
    const line = p.theme?.line || '#3d312a';
    const label = p.title || p.name;
    bodyHtml = `<p class="small">Pick a mark for <b>${esc(label)}</b>. Shown on its own spread ground and on the archival Contents page—clicking saves straight to <code>content/projects/${esc(logoTab)}.json</code>.</p>
      <div class="logo-grid">${samples.map(s => {
        const active = p.logo === s.src;
        return `<button type="button" class="logo-card ${active ? 'on' : ''}" data-pickprojlogo="${esc(logoTab)}" data-logosrc="${esc(s.src)}" data-logoalt="${esc(s.alt)}">
          <div class="logo-previews">
            <div class="logo-swatch proj" style="background:${esc(bg)};color:${esc(ink)};border:1px solid ${esc(line)}"><img src="/${esc(s.src)}" alt="" width="54" height="54"></div>
            <div class="logo-swatch light"><img src="/${esc(s.src)}" alt="" width="48" height="48"></div>
          </div>
          <div class="logo-meta"><b>${esc(s.name)}${active ? ' · Active' : ''}</b><span>${esc(s.tagline)}</span></div>
        </button>`;
      }).join('')}</div>`;
  }

  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="logoh"><div class="mbox">
    <div class="mbox-head">
      <div class="mbox-brand">${logoSvg(cur, 28)}<h2 id="logoh">Logo samples</h2></div>
      ${D.version ? `<span class="mbox-ver">Vamos ${esc(D.version.label)}</span>` : ''}
    </div>
    ${tabBar}
    ${bodyHtml}
    <div class="mfoot">${logoTab !== 'vamos' ? `<button type="button" data-goto="${esc(logoTab)}">View ${esc(D.projects[logoTab]?.title || D.projects[logoTab]?.name)} spread</button>` : ''}<button id="closePub">Done</button></div>
  </div></div>`;
}

let prevTarget = 'catalog'; // 'catalog' | 'post' | 'blog'
let prevVp = 'desktop';     // 'desktop' | 'tablet' | 'phone'
function previewUrl() {
  if (prevTarget === 'post') {
    const entry = window.BlogDesk?.currentEntry?.() || (D?.blog || [])[0];
    if (entry) return `/blog-preview/${encodeURIComponent(entry.dir)}?marks=0`;
    return '/blog';
  }
  if (prevTarget === 'blog') return '/blog';
  return `/site?marks=0#${encodeURIComponent(page || 'about')}`;
}
function openPreview() {
  prevTarget = window.BlogDesk?.isActive() ? 'post' : 'catalog';
  prevVp = 'desktop';
  drawPreview();
}
function drawPreview() {
  const w = $('#prevwrap');
  w.dataset.open = '1';
  const url = previewUrl();
  const entry = window.BlogDesk?.currentEntry?.() || (D?.blog || [])[0];
  const id = D.site?.logo || 'aperture';
  w.innerHTML = `<div class="prev-shell" role="dialog" aria-modal="true" aria-label="Reader preview">
    <div class="prev-bar">
      <span class="prev-brand">${logoSvg(id, 22)}<span>Reader preview</span>${D.version ? `<small style="opacity:.65;font:500 12px 'IBM Plex Mono',monospace">${esc(D.version.label)}</small>` : ''}</span>
      <div class="modes" role="tablist" aria-label="Preview target">
        <button type="button" data-ptgt="catalog" class="${prevTarget === 'catalog' ? 'on' : ''}">Catalog</button>
        ${entry ? `<button type="button" data-ptgt="post" class="${prevTarget === 'post' ? 'on' : ''}">${entry.draft ? 'Current Draft' : 'Current Post'}</button>` : ''}
        <button type="button" data-ptgt="blog" class="${prevTarget === 'blog' ? 'on' : ''}">Writing Index</button>
      </div>
      <div class="prev-r">
        <button type="button" data-pvp="desktop" class="${prevVp === 'desktop' ? 'on' : ''}">Desktop</button>
        <button type="button" data-pvp="tablet" class="${prevVp === 'tablet' ? 'on' : ''}">Tablet 820px</button>
        <button type="button" data-pvp="phone" class="${prevVp === 'phone' ? 'on' : ''}">Phone 390px</button>
        <a href="${esc(url)}" target="_blank" rel="noopener">Open in tab</a>
        <button type="button" id="closePrev">Close</button>
      </div>
    </div>
    <div class="prev-stage"><iframe class="${prevVp === 'desktop' ? '' : prevVp}" src="${esc(url)}" title="Clean reader preview"></iframe></div>
  </div>`;
}
function closePreview() { $('#prevwrap').dataset.open = '0'; $('#prevwrap').innerHTML = ''; }
let lastBuild = null;
function builtNote() {
  const b = lastBuild; if (!b) return '';
  return `<div class="card"><b>${b.draft ? 'Draft built' : 'Production site built'}</b><p class="small">${b.files} files · ${b.blogPosts ?? 0} blog posts · résumé ${esc(b.resume)} · ${b.traced} numbers traced</p>${(b.notes || []).map(n => `<p class="small">${esc(n)}</p>`).join('')}<p class="small"><a href="${esc(b.open)}" target="_blank" rel="noopener">Open Catalog</a> · <a href="${esc(b.open)}blog/" target="_blank" rel="noopener">Open Blog</a> · <a href="${esc(b.open)}${esc(b.resume)}" target="_blank" rel="noopener">Open Résumé</a></p></div>`;
}
function pipeNote() {
  const r = lastPipe; if (!r) return '';
  const head = r.action === 'ship' ? (r.dryRun ? 'Ship dry run' : 'Shipped to repo & production') : r.action === 'deploy' ? (r.dryRun ? 'Deploy dry run' : 'Deployed to production') : (r.dryRun ? 'Push dry run' : 'Pushed to repository');
  const lines = [];
  if (r.branch) lines.push(`Repo: ${r.pushed ? `pushed ${r.changed} files (${r.commit || 'HEAD'}) to ${r.remote}/${r.branch}` : r.dryRun ? `would push ${r.changed} files to ${r.remote}/${r.branch}` : `no new content changes (HEAD ${r.commit || ''})`}`);
  if (r.summary) lines.push(`Prod: ${r.summary}`);
  const links = [];
  if (r.url) links.push(`<a href="${esc(r.url)}" target="_blank" rel="noopener">Open PR</a>`);
  if (r.prodUrl && !r.dryRun) links.push(`<a href="${esc(r.prodUrl)}" target="_blank" rel="noopener">Open live site</a>`);
  if (r.open) links.push(`<a href="${esc(r.open)}" target="_blank" rel="noopener">Local dist/</a>`);
  return `<div class="card"><b>${esc(head)}</b>${lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}${links.length ? `<p class="small">${links.join(' · ')}</p>` : ''}</div>`;
}

/* ---------- events & form state preservation ---------- */
const boxHeights = new Map();
function captureBoxHeights() {
  document.querySelectorAll('#side textarea[id]').forEach(ta => {
    if (ta.style.height) boxHeights.set(ta.id, ta.style.height);
  });
}
function restoreBoxHeights() {
  document.querySelectorAll('#side textarea[id]').forEach(ta => {
    const h = boxHeights.get(ta.id);
    if (h) ta.style.height = h;
  });
}
document.addEventListener('pointerup', e => {
  const ta = e.target?.closest?.('#side textarea[id]');
  if (ta?.style.height) boxHeights.set(ta.id, ta.style.height);
});
function keepFocus(fn) {
  captureBoxHeights();
  const a = document.activeElement;
  const id = a?.id;
  const s = a?.selectionStart, e = a?.selectionEnd;
  const fieldTop = a?.scrollTop || 0;
  const sideTop = $('#side')?.scrollTop || 0;
  const railTop = $('#rail')?.scrollTop || 0;
  fn();
  restoreBoxHeights();
  if ($('#rail')) $('#rail').scrollTop = railTop;
  if ($('#side')) $('#side').scrollTop = sideTop;
  const f = id && document.getElementById(id);
  if (f && f !== document.activeElement) {
    f.focus({ preventScroll: true });
    if (fieldTop) f.scrollTop = fieldTop;
    try { f.setSelectionRange(s, e); } catch { /* not a text field */ }
  }
}
async function go(pg, b = null) {
  if (pending) await flush();
  page = pg; block = b; tab = 'block';
  history.replaceState(null, '', '#' + page);
  draw();
  try { $('#site').contentWindow.location.hash = page; } catch { /* not loaded yet */ }
}
async function addPictures(files, swap = null) {
  const p = P(), b = blk(); if (!p || !b || !files.length) return;
  try {
    const ups = [];
    for (const f of swap === null && (b.t === 'gallery' || b.t === 'screens') ? files : files.slice(0, 1)) {
      const r = b.t === 'screens' ? await window.VamosPlates.ready(f) : { file: f };
      ups.push({ ...await upload(r.file, p.id), dark: r.dark });
    }
    edit('project', p.id, q => {
      const x = q.blocks.find(y => y.id === b.id);
      if (x.t === 'gallery') x.items.push(...ups.map(u => ({ src: u.src, alt: '', cap: u.name, w: u.w, h: u.h })));
      else if (x.t === 'screens') {
        const look = u => ({ src: u.src, w: u.w, h: u.h, ...(u.dark ? { print: 'straight' } : {}) });
        /* A new capture keeps the words and the box, but not the date: that belonged to the old one. */
        if (swap !== null) { if (x.items[swap]) { delete x.items[swap].print; Object.assign(x.items[swap], look(ups[0]), { on: '' }); } }
        else x.items.push(...ups.map(u => ({ ...look(u), alt: '', title: u.name, from: x.items.at(-1)?.from || '', on: '' })));
      }
      else if (x.t === 'picture') Object.assign(x, { src: ups[0].src, alt: '', w: ups[0].w, h: ups[0].h });
      else if (x.t === 'matrix') Object.assign(x, { src: ups[0].src, alt: '', iw: ups[0].w, ih: ups[0].h });
      else if (x.t === 'header') { q.logo = ups[0].src; q.logoAlt = ''; }
    });
  } catch (e) { showErr(e); }
}
if (window.VamosPlates) window.VamosPlates.onLift = (k, lift) => { const p = P(); if (p && blk()?.t === 'screens') edit('project', p.id, q => { const s = q.blocks.find(x => x.id === block)?.items?.[k]; if (s) s.lift = lift; }); };
function blank(t, p) {
  const firstFact = Object.keys(p.facts)[0] || '';
  const base = { text: { paras: ['New paragraph.'] }, pull: { pull: 'A line set large.' }, intro: { h: 'What it does', paras: ['What it does.'], stackH: 'Stack', stack: [['App', 'What it is built with']] },
    picture: { src: '', alt: '', w: 0, h: 0 }, gallery: { h: 'Pictures', items: [] }, screens: { h: 'On screen', items: [] }, flow: { h: 'How it flows', steps: [['Step one', 'What happens'], ['Step two', 'What happens', 1]] },
    arch: { h: 'Architecture', lanes: [['Layer', 'Where it runs', 0, [['Part', 'What it does']]]] }, graph: { h: 'Codebase structure & dependency graph', ref: '', mode: 'EXTRACTED', nodes: [], edges: [], hubs: [] }, cards: { h: 'Cards', cards: [['Card', 'What it says']] }, stackfull: { h: 'Stack, in full', groups: [['App', []]] },
    mcp: { h: 'Works inside an AI assistant · MCP', say: 'An example ask.', intro: 'What the server does.', tools: [] }, mix: { h: 'What the repository is made of', fact: firstFact, note: '{source}' },
    stats: { left: [], facts: [] }, matrix: { h: 'Every size', cols: [], rows: [], src: '', alt: '', iw: 0, ih: 0 }, links: { items: [] } }[t];
  let n = p.blocks.length + 1; while (p.blocks.some(b => b.id === `${p.id}${n}`)) n++;
  return { id: `${p.id}${n}`, t, ...clone(base) };
}

document.addEventListener('input', e => {
  if (e.target.id === 'shipMsg') { shipMsg = e.target.value; return; }
  if (window.BlogDesk?.isActive()) { window.BlogDesk.onInput(e); return; }
  const s = setters[e.target.dataset.f]; if (!s || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
  s.set(e.target.value);
});
document.addEventListener('change', async e => {
  const x = e.target;
  if (x.id === 'shipDry') { shipDryRun = x.checked; return; }
  if (window.BlogDesk?.isActive()) { await window.BlogDesk.onChange(e); return; }
  if (x.type === 'file') { const fs = [...x.files]; if (x.dataset.up && fs.length) await addPictures(fs, x.dataset.up.startsWith('screen:') ? +x.dataset.up.slice(7) : null); return; }
  if (x.dataset.tick) { const k = x.dataset.tick, fld = x.dataset.field; edit('project', page, q => { const b = q.blocks.find(y => y.id === block); const cur = b[fld] || []; b[fld] = x.checked ? [...cur, k] : cur.filter(y => y !== k); if (!b[fld].length && fld === 'noteFacts') delete b[fld]; }, `tick_${fld}_${k}`); return; }
  if (x.dataset.atick) { const k = x.dataset.atick; edit('site', 'site', q => { q.about.stats = x.checked ? [...q.about.stats, k] : q.about.stats.filter(y => y !== k); }, `atick_${k}`); return; }
  if (x.dataset.aintro) { const k = x.dataset.aintro; edit('site', 'site', q => { const on = (q.about.intro || []).filter(y => y !== k); q.about.intro = x.checked ? [...on, k] : on; }, `aintro_${k}`); return; }
  const s = setters[x.dataset.f]; if (!s) return;
  if (x.type === 'checkbox') s.set(x.checked); else if (x.tagName === 'SELECT') s.set(x.value);
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'errx') return showErr(null);
  if (t.id === 'saveBtn' || t.id === 'saveFormBtn') return saveNow();
  if (t.id === 'discardBtn') return discardChanges();
  if (t.id === 'brandBtn') { modalKind = 'logos'; logoTab = D.projectLogos?.[page] ? page : 'vamos'; $('#pubwrap').dataset.open = '1'; $('#pubwrap').innerHTML = logoModal(); return $('#closePub')?.focus(); }
  if (t.dataset.openlogo) { modalKind = 'logos'; logoTab = t.dataset.openlogo; $('#pubwrap').dataset.open = '1'; $('#pubwrap').innerHTML = logoModal(); return $('#closePub')?.focus(); }
  if (t.dataset.logotab) { logoTab = t.dataset.logotab; $('#pubwrap').innerHTML = logoModal(); return; }
  if (t.dataset.picklogo) { edit('site', 'site', q => { q.logo = t.dataset.picklogo; }); syncBrand(); $('#pubwrap').innerHTML = logoModal(); return; }
  if (t.dataset.pickprojlogo) { const pid = t.dataset.pickprojlogo, src = t.dataset.logosrc, alt = t.dataset.logoalt; edit('project', pid, q => { q.logo = src; q.logoAlt = alt; }); $('#pubwrap').innerHTML = logoModal(); return; }
  if (t.id === 'previewBtn') { await saveNow(); return openPreview(); }
  if (t.id === 'closePrev') return closePreview();
  if (t.dataset.ptgt) { prevTarget = t.dataset.ptgt; return drawPreview(); }
  if (t.dataset.pvp) { prevVp = t.dataset.pvp; return drawPreview(); }
  if (t.id === 'modeBlog' && window.BlogDesk) { await saveNow(); return window.BlogDesk.enter(); }
  if (t.id === 'modeCatalog' && window.BlogDesk) { await saveNow(); window.BlogDesk.leave(); history.replaceState(null, '', '#' + (page || 'about')); draw(); loadSite(); syncSaveUI(); return; }
  if (t.id === 'undo') return window.BlogDesk?.isActive() ? window.BlogDesk.doUndo() : doUndo();
  if (t.id === 'redo') return window.BlogDesk?.isActive() ? window.BlogDesk.doRedo() : doRedo();
  if (t.id === 'focusBtn') return window.VamosColumns?.toggleFocus();
  if (t.id === 'marks') { marks = !marks; t.setAttribute('aria-pressed', marks); t.textContent = marks ? 'Sources shown' : 'Reader view'; return loadSite(); }
  if (t.id === 'reload') { undo.length = 0; return get(); }
  if (t.id === 'pub') { await saveNow(); modalKind = 'publish'; $('#pubwrap').dataset.open = '1'; $('#pubwrap').innerHTML = publish(); return $('#closePub').focus(); }
  if (t.id === 'closePub') { $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = ''; return; }
  if (t.dataset.shipmode) { shipMode = t.dataset.shipmode; $('#pubwrap').innerHTML = publish(); return; }
  if (t.id === 'buildDraft' || t.id === 'buildSite') {
    t.disabled = true; $('#buildOut').innerHTML = '<p class="small">Building Catalog &amp; Blog…</p>';
    try { const r = await call('POST', `/api/build${t.id === 'buildDraft' ? '?draft=1' : ''}`); D = r; lastBuild = r.built; lastPipe = null; }
    catch (err) { lastBuild = null; showErr(err); }
    $('#pubwrap').innerHTML = publish(); return;
  }
  if (t.id === 'pipePush' || t.id === 'pipeDeploy' || t.id === 'pipeShip') {
    const action = t.id === 'pipePush' ? 'push' : t.id === 'pipeDeploy' ? 'deploy' : 'ship';
    t.disabled = true;
    $('#buildOut').innerHTML = `<p class="small">${action === 'ship' ? 'Building, pushing to repo, and deploying to prod…' : action === 'deploy' ? 'Building and deploying to prod…' : 'Building and pushing to repo…'}</p>`;
    try {
      const r = await call('POST', `/api/pipeline/${action}`, { mode: shipMode, message: shipMsg, dryRun: shipDryRun });
      D = r; lastPipe = r.pipelineResult; lastBuild = null;
      if (!shipDryRun && (action === 'push' || action === 'ship')) shipMsg = '';
      showErr(null); saved(r.said || 'Done');
    } catch (err) { lastPipe = null; showErr(err); }
    $('#pubwrap').innerHTML = publish(); return;
  }
  if (t.dataset.goto !== undefined) {
    $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = '';
    if (t.dataset.goto.startsWith('blog/') && window.BlogDesk) { await saveNow(); return window.BlogDesk.enter(t.dataset.goto.slice(5), t.dataset.blk || ''); }
    if (window.BlogDesk?.isActive()) window.BlogDesk.leave();
    return go(t.dataset.goto, t.dataset.blk || null);
  }
  if (window.BlogDesk?.isActive() && await window.BlogDesk.onClick(e)) return;
  if (t.dataset.typoBtn) { const s = setters[t.dataset.typoBtn]; if (s) s.set(); return; }
  const p = P();
  if (t.dataset.cancelConfirm !== undefined) { confirmKey = null; return keepFocus(draw); }
  if (t.dataset.go) { confirmKey = null; activeCard = null; return go(t.dataset.go); }
  if (t.dataset.tab) { confirmKey = null; tab = t.dataset.tab; return draw(); }
  if (t.dataset.mv) { const id = t.dataset.id, d = +t.dataset.mv; return edit('site', 'site', q => { const o = q.order, i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return; o.splice(i, 1); o.splice(j, 0, id); }); }
  if (t.dataset.addorder) return edit('site', 'site', q => { if (!q.order.includes(t.dataset.addorder)) q.order.push(t.dataset.addorder); });
  if (t.dataset.rmorder) return edit('site', 'site', q => { q.order = q.order.filter(id => id !== t.dataset.rmorder); });
  if (t.dataset.pdelAsk) { confirmKey = `project:${t.dataset.pdelAsk}`; return keepFocus(draw); }
  if (t.dataset.pdelConfirm) {
    const pid = t.dataset.pdelConfirm;
    confirmKey = null;
    const r = await act('DELETE', `/api/project/${encodeURIComponent(pid)}`);
    if (r) go('about');
    return;
  }
  if (t.id === 'newProj') { const r = await act('POST', '/api/project', { id: $('#newId').value.trim(), name: $('#newName').value.trim() }); if (r?.made) go(r.made); return; }
  if (t.dataset.goblock !== undefined) { confirmKey = null; if (t.dataset.goblock) { block = t.dataset.goblock; tab = 'block'; draw(); $('#site').contentDocument?.querySelector(`[data-block="${CSS.escape(block)}"]`)?.scrollIntoView({ block: 'center' }); } else if (t.dataset.gofact) { tab = 'sources'; draw(); document.querySelector(`#side [data-fact="${CSS.escape(t.dataset.gofact)}"]`)?.scrollIntoView({ block: 'center' }); } return; }
  if (t.dataset.omv && p) {
    const id = t.dataset.oid, d = +t.dataset.omv;
    return edit('project', p.id, q => { const bl = q.blocks, i = bl.findIndex(x => x.id === id), j = i + d; if (i >= 1 && j >= 1 && j < bl.length) [bl[i], bl[j]] = [bl[j], bl[i]]; });
  }
  if (t.dataset.act && p) {
    const b = blk(); if (!b) return;
    if (t.dataset.act === 'none') { confirmKey = null; block = null; return draw(); }
    if (t.dataset.act === 'add') { $('#palAt').hidden = !$('#palAt').hidden; return; }
    if (t.dataset.act === 'del') { confirmKey = `block:${p.id}:${b.id}`; return keepFocus(draw); }
    return edit('project', p.id, q => {
      const bl = q.blocks, i = bl.findIndex(x => x.id === b.id);
      if (t.dataset.act === 'up' && i > 1) [bl[i - 1], bl[i]] = [bl[i], bl[i - 1]];
      if (t.dataset.act === 'down' && i < bl.length - 1) [bl[i + 1], bl[i]] = [bl[i], bl[i + 1]];
      if (t.dataset.act === 'dup') { const c = clone(bl[i]); let n = bl.length + 1; while (bl.some(x => x.id === `${q.id}${n}`)) n++; c.id = `${q.id}${n}`; bl.splice(i + 1, 0, c); block = c.id; }
    });
  }
  if (t.dataset.actConfirm === 'del' && p) {
    const b = blk(); if (!b) return;
    confirmKey = null;
    return edit('project', p.id, q => {
      const bl = q.blocks, i = bl.findIndex(x => x.id === b.id);
      if (i > 0) { bl.splice(i, 1); block = null; if (q.ties) delete q.ties[b.id]; }
    });
  }
  if (t.dataset.add && p) { confirmKey = null; const nb = blank(t.dataset.add, p), at = Math.max(1, +t.dataset.at); block = nb.id; return edit('project', p.id, q => { q.blocks.splice(at, 0, nb); }); }

  if (t.dataset.nolift !== undefined && p) return edit('project', p.id, q => { const s = q.blocks.find(x => x.id === block)?.items?.[+t.dataset.nolift]; if (s) delete s.lift; });

  /* Gallery picture CRUD (screens too) */
  if (t.dataset.gdel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.items) return; const n = b.items.length, idx = +t.dataset.gdel; b.items.splice(idx, 1); delMapTypo(b, 'itemTypos', 'pic', idx, n); });
  if (t.dataset.gmv !== undefined && p) {
    const i = +t.dataset.gi, d = +t.dataset.gmv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.items; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'pic', i, j); } });
  }

  /* Cards block sub-cards CRUD */
  if (t.dataset.bcardAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.cards = b.cards || []; b.cards.push(['New card', 'What it says.']); } });
  if (t.dataset.bcardDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.cards) return; const n = b.cards.length, idx = +t.dataset.bcardDel; b.cards.splice(idx, 1); delMapTypo(b, 'itemTypos', 'card', idx, n); });
  if (t.dataset.bcardMv !== undefined && p) {
    const i = +t.dataset.bcardI, d = +t.dataset.bcardMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.cards; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'card', i, j); } });
  }

  /* Flow / Cards steps sub-cards CRUD */
  if (t.dataset.bstepAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.steps = b.steps || []; b.steps.push(['New step', 'What happens']); } });
  if (t.dataset.bstepDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.steps) return; const n = b.steps.length, idx = +t.dataset.bstepDel; b.steps.splice(idx, 1); delMapTypo(b, 'itemTypos', 'step', idx, n); if (!b.steps.length && b.t === 'cards') delete b.steps; });
  if (t.dataset.bstepMv !== undefined && p) {
    const i = +t.dataset.bstepI, d = +t.dataset.bstepMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.steps; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'step', i, j); } });
  }

  /* Architecture lanes sub-cards CRUD */
  if (t.dataset.blaneAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.lanes = b.lanes || []; b.lanes.push(['New layer', 'Where it runs', 0, [['Part', 'What it does']]]); } });
  if (t.dataset.blaneDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.lanes) return; const n = b.lanes.length, idx = +t.dataset.blaneDel; b.lanes.splice(idx, 1); delMapTypo(b, 'itemTypos', 'lane', idx, n); });
  if (t.dataset.blaneMv !== undefined && p) {
    const i = +t.dataset.blaneI, d = +t.dataset.blaneMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.lanes; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'lane', i, j); } });
  }

  /* Graph block subsystem & hub CRUD */
  if (t.dataset.bnodeAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.nodes = b.nodes || []; const n = b.nodes.length + 1; b.nodes.push({ id: `sub${n}`, label: `Subsystem ${n}`, layer: 'core', files: 1, role: '1 file' }); } });
  if (t.dataset.bnodeDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.nodes) return; const n = b.nodes.length, idx = +t.dataset.bnodeDel; const [rm] = b.nodes.splice(idx, 1); delMapTypo(b, 'itemTypos', 'node', idx, n); if (rm && b.edges) b.edges = b.edges.filter(e => e.from !== rm.id && e.to !== rm.id); });
  if (t.dataset.bnodeMv !== undefined && p) {
    const i = +t.dataset.bnodeI, d = +t.dataset.bnodeMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.nodes; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'node', i, j); } });
  }
  if (t.dataset.bhubDel !== undefined && p) return edit('project', p.id, q => { q.blocks.find(x => x.id === block)?.hubs?.splice(+t.dataset.bhubDel, 1); });

  /* Links block sub-cards CRUD */
  if (t.dataset.blinkAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.items = b.items || []; b.items.push(['GitHub', 'https://']); } });
  if (t.dataset.blinkDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.items) return; const n = b.items.length, idx = +t.dataset.blinkDel; b.items.splice(idx, 1); delMapTypo(b, 'itemTypos', 'link', idx, n); });
  if (t.dataset.blinkMv !== undefined && p) {
    const i = +t.dataset.blinkI, d = +t.dataset.blinkMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.items; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'link', i, j); } });
  }

  /* Stack groups & MCP tools sub-cards CRUD */
  if (t.dataset.bsgrpAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.groups = b.groups || []; b.groups.push(['New group', ['Item']]); } });
  if (t.dataset.bsgrpDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.groups) return; const n = b.groups.length, idx = +t.dataset.bsgrpDel; b.groups.splice(idx, 1); delMapTypo(b, 'itemTypos', 'sgrp', idx, n); });
  if (t.dataset.bsgrpMv !== undefined && p) {
    const i = +t.dataset.bsgrpI, d = +t.dataset.bsgrpMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.groups; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'sgrp', i, j); } });
  }
  if (t.dataset.bmcpAdd !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (b) { b.tools = b.tools || []; b.tools.push(['tool_name', 'What it does']); } });
  if (t.dataset.bmcpDel !== undefined && p) return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); if (!b?.tools) return; const n = b.tools.length, idx = +t.dataset.bmcpDel; b.tools.splice(idx, 1); delMapTypo(b, 'itemTypos', 'tool', idx, n); });
  if (t.dataset.bmcpMv !== undefined && p) {
    const i = +t.dataset.bmcpI, d = +t.dataset.bmcpMv;
    return edit('project', p.id, q => { const b = q.blocks.find(x => x.id === block); const arr = b?.tools; if (!arr) return; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(b, 'itemTypos', 'tool', i, j); } });
  }

  /* Facts inline-confirmed Delete (cleanly detaches all project references so every fact deletes cleanly) */
  if (t.dataset.fdel) {
    const site = t.dataset.kind === 'site';
    confirmKey = `fact:${site ? 'site' : 'project'}:${site ? 'site' : p.id}:${t.dataset.fdel}`;
    return keepFocus(draw);
  }
  if (t.dataset.fdelConfirm) {
    const key = t.dataset.fdelConfirm;
    const site = t.dataset.kind === 'site';
    confirmKey = null;
    if (site) {
      return edit('site', 'site', q => {
        delete q.about.facts[key];
        q.about.stats = (q.about.stats || []).filter(k => k !== key);
        if (q.about.intro) q.about.intro = q.about.intro.filter(k => k !== key);
      });
    }
    return edit('project', p.id, q => { detachProjectFact(q, key, D.today); });
  }

  if (t.dataset.sadd && p) return edit('project', p.id, q => { q.sources.push({ k: t.dataset.sadd, ref: t.dataset.sadd === 'repo' ? 'viklahan/' : t.dataset.sadd === 'mcp' ? 'https://' : 'README.md' }); });
  if (t.dataset.sdel !== undefined && p) return edit('project', p.id, q => { q.sources.splice(+t.dataset.sdel, 1); });
  if (t.id === 'reread' && p) { t.disabled = true; t.textContent = 'Reading…'; const r = await act('POST', `/api/pull/${p.id}`); if (r) { pullOut[p.id] = r.pull; tab = 'sources'; draw(); } return; }
  if (t.dataset.help !== undefined && p) { const o = pullOut[p.id].offers.help[+t.dataset.help]; const nb = blank('text', p); nb.paras = [o.para]; nb.origin = [{ k: 'help', ref: `${o.ref} ${o.file}` }]; block = nb.id; tab = 'block'; return edit('project', p.id, q => { const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, nb); }); }
  if (t.dataset.stack !== undefined && p) {
    const o = pullOut[p.id].offers.stack[+t.dataset.stack];
    return edit('project', p.id, q => {
      let sf = q.blocks.find(x => x.t === 'stackfull');
      if (!sf) { sf = blank('stackfull', q); sf.groups = []; const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, sf); }
      let g = sf.groups.find(x => x[0] === 'From the repository'); if (!g) { g = ['From the repository', []]; sf.groups.push(g); }
      if (!g[1].includes(o.name)) g[1].push(o.name);
      sf.origin = sf.origin || []; if (!sf.origin.some(s => s.ref === `${o.ref} ${o.file}`)) sf.origin.push({ k: 'repo', ref: `${o.ref} ${o.file}` });
    });
  }
  if (t.dataset.applyGraph !== undefined && p) {
    const intel = pullOut[p.id]?.offers?.intel?.[+t.dataset.applyGraph]; if (!intel) return;
    const badge = intel.sourceMode === 'graphify-native' ? 'GRAPHIFY' : intel.sourceMode === 'archify-native' ? 'ARCHIFY' : 'EXTRACTED';
    return edit('project', p.id, q => {
      let gb = q.blocks.find(x => x.t === 'graph');
      if (!gb) { gb = blank('graph', q); const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, gb); }
      gb.h = gb.h || 'Codebase structure & dependency graph';
      gb.ref = intel.ref;
      gb.mode = badge;
      gb.nodes = intel.nodes.map(n => ({ id: n.id, label: n.label, layer: n.layer, files: n.files, role: n.role }));
      gb.edges = intel.edges.map(e => ({ from: e.from, to: e.to, weight: e.weight }));
      gb.hubs = (intel.hubs || []).slice(0, 5).map(h => ({ path: h.path, inDegree: h.inDegree, exports: h.exports }));
      gb.origin = [{ k: 'repo', ref: intel.ref }];
      block = gb.id; tab = 'block';
    });
  }
  if (t.dataset.applyArch !== undefined && p) {
    const intel = pullOut[p.id]?.offers?.intel?.[+t.dataset.applyArch]; if (!intel?.archLanes?.length) return;
    return edit('project', p.id, q => {
      let ab = q.blocks.find(x => x.t === 'arch');
      if (!ab) { ab = blank('arch', q); const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, ab); }
      ab.h = ab.h || 'Architecture';
      ab.lanes = clone(intel.archLanes);
      ab.origin = [{ k: 'repo', ref: intel.ref }];
      block = ab.id; tab = 'block';
    });
  }
  if (t.dataset.applyFlow !== undefined && p) {
    const intel = pullOut[p.id]?.offers?.intel?.[+t.dataset.applyFlow]; if (!intel?.flowSteps?.length) return;
    return edit('project', p.id, q => {
      let fb = q.blocks.find(x => x.t === 'flow');
      if (!fb) { fb = blank('flow', q); const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, fb); }
      fb.h = fb.h || 'How it flows';
      fb.steps = clone(intel.flowSteps);
      fb.origin = [{ k: 'repo', ref: intel.ref }];
      block = fb.id; tab = 'block';
    });
  }
  if (t.dataset.applyStack !== undefined && p) {
    const intel = pullOut[p.id]?.offers?.intel?.[+t.dataset.applyStack]; if (!intel?.stackGroups?.length) return;
    return edit('project', p.id, q => {
      let sf = q.blocks.find(x => x.t === 'stackfull');
      if (!sf) { sf = blank('stackfull', q); const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, sf); }
      sf.groups = clone(intel.stackGroups);
      sf.origin = [{ k: 'repo', ref: intel.ref }];
      block = sf.id; tab = 'block';
    });
  }
  if (t.dataset.applyFacts !== undefined && p) {
    const intel = pullOut[p.id]?.offers?.intel?.[+t.dataset.applyFacts]; if (!intel?.factOffers?.length) return;
    return edit('project', p.id, q => {
      for (const fo of intel.factOffers) {
        if (q.facts[fo.key]) continue;
        q.facts[fo.key] = {
          l: fo.l,
          v: fo.v,
          tier: 'OBSERVED',
          src: { k: 'repo', ref: intel.ref, label: 'repository graph analysis', how: fo.how, ...(fo.glob ? { glob: fo.glob } : {}) },
          read: D.today,
          ...(fo.pull ? { pull: fo.pull } : {}),
        };
      }
    });
  }
  if (t.dataset.inbox) return act('POST', `/api/inbox/${encodeURIComponent(t.dataset.inbox)}/${t.dataset.do}`);
  if (t.dataset.confirm) return edit('site', 'site', q => { q.about.drafted = (q.about.drafted || []).filter(k => k !== t.dataset.confirm); if (!q.about.drafted.length) delete q.about.drafted; });

  /* About Elsewhere links CRUD */
  if (t.dataset.elAdd !== undefined) return edit('site', 'site', q => { q.about.elsewhere.push(['Link', '', 'REQUEST', 'https://']); });
  if (t.dataset.elDel !== undefined) return edit('site', 'site', q => { const idx = +t.dataset.elDel; if (q.about.elsewhere[idx]?.[2] !== 'BUILD') { const n = q.about.elsewhere.length; q.about.elsewhere.splice(idx, 1); delMapTypo(q.about, 'typos', 'elsewhere', idx, n); } });
  if (t.dataset.elMv !== undefined) {
    const i = +t.dataset.elI, d = +t.dataset.elMv;
    return edit('site', 'site', q => { const arr = q.about.elsewhere; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(q.about, 'typos', 'elsewhere', i, j); } });
  }

  /* About Story steps CRUD */
  if (t.dataset.astepAdd !== undefined) return edit('site', 'site', q => { q.about.story.steps.push(['Step', 'What happened']); });
  if (t.dataset.astepDel !== undefined) return edit('site', 'site', q => { const n = q.about.story.steps.length, idx = +t.dataset.astepDel; q.about.story.steps.splice(idx, 1); delMapTypo(q.about, 'typos', 'story', idx, n); });
  if (t.dataset.astepMv !== undefined) {
    const i = +t.dataset.astepI, d = +t.dataset.astepMv;
    return edit('site', 'site', q => { const arr = q.about.story.steps; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(q.about, 'typos', 'story', i, j); } });
  }

  /* About Career roles CRUD (inline confirm + reorder) */
  if (t.dataset.cdel !== undefined) { confirmKey = `career:${t.dataset.cdel}`; return keepFocus(draw); }
  if (t.dataset.cdelConfirm !== undefined) { confirmKey = null; return edit('site', 'site', q => { const n = q.about.career.length, idx = +t.dataset.cdelConfirm; q.about.career.splice(idx, 1); delMapTypo(q.about, 'typos', 'career', idx, n); }); }
  if (t.dataset.cmv !== undefined) {
    const i = +t.dataset.ci, d = +t.dataset.cmv;
    return edit('site', 'site', q => { const arr = q.about.career; const j = i + d; if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; swapMapTypo(q.about, 'typos', 'career', i, j); } });
  }
  if (t.dataset.cadd !== undefined) return edit('site', 'site', q => { q.about.career.push({ start: new Date().getFullYear(), end: null, when: 'Year to now', where: 'Where', role: 'Role', points: [] }); });
});
document.addEventListener('focusin', e => {
  if (window.BlogDesk?.isActive()) return;
  const card = e.target?.closest?.('#side [data-edit-card]');
  if (!card) return;
  const key = card.dataset.editCard;
  if (key === activeCard && card.classList.contains('card-focus')) return;
  activeCard = key;
  document.querySelectorAll('#side .card-focus').forEach(el => el.classList.remove('card-focus'));
  card.classList.add('card-focus');
  mark();
});
/* New fact (Project & About): read Key, Label, and optional initial Value. */
document.addEventListener('click', e => {
  if (e.target.closest('#nfAdd')) {
    const k = $('#nfKey').value.trim(), l = $('#nfL').value.trim(), rawV = $('#nfV')?.value.trim() || '';
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) return showErr(new Error('A fact key is letters and digits, starting with a letter.'));
    if (P().facts[k]) return showErr(new Error(`There is already a fact "${k}".`));
    const hasVal = rawV !== '';
    edit('project', page, q => {
      q.facts[k] = hasVal
        ? { l: l || k, v: num(rawV), tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: D.today }
        : { l: l || k, v: '', tier: 'REQUEST', src: { k: 'v' } };
    });
  }
  if (e.target.closest('#anfAdd')) {
    const k = $('#anfKey').value.trim(), l = $('#anfL').value.trim(), rawV = $('#anfV')?.value.trim() || '';
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) return showErr(new Error('A fact key is letters and digits, starting with a letter.'));
    if (D.site.about.facts[k]) return showErr(new Error(`There is already an About fact "${k}".`));
    const hasVal = rawV !== '';
    edit('site', 'site', q => {
      q.about.facts[k] = hasVal
        ? { l: l || k, v: num(rawV), tier: 'OBSERVED', src: { k: 'v', ref: 'your word' }, read: D.today }
        : { l: l || k, v: '', tier: 'REQUEST', src: { k: 'v' } };
    });
  }
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); return; }
  const k = e.key.toLowerCase(), inField = !!e.target.closest('input,textarea,select');
  if ((e.metaKey || e.ctrlKey) && k === 'z' && !e.shiftKey && !inField) { e.preventDefault(); if (window.BlogDesk?.isActive()) window.BlogDesk.doUndo(); else doUndo(); return; }
  if ((e.metaKey || e.ctrlKey) && ((k === 'z' && e.shiftKey) || k === 'y') && !inField) { e.preventDefault(); if (window.BlogDesk?.isActive()) window.BlogDesk.doRedo(); else doRedo(); return; }
  if ((e.metaKey || e.ctrlKey) && k === '.') { e.preventDefault(); window.VamosColumns?.toggleFocus(); return; }
  if (e.key === 'Escape' && document.body.classList.contains('vamos-focus') && $('#prevwrap').dataset.open !== '1' && $('#pubwrap').dataset.open !== '1') { window.VamosColumns?.exitFocus(); return; }
  if (e.key === 'Escape' && $('#prevwrap').dataset.open === '1') { closePreview(); return; }
  if (e.key === 'Escape' && $('#pubwrap').dataset.open === '1') { $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = ''; }
});
/* Drag a block in the page outline to give it a new place. */
let dragBlock = null;
document.addEventListener('dragstart', e => { const r = e.target.closest?.('.ob[draggable]'); if (r) { dragBlock = r.dataset.oblock; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragBlock); } catch { /* old engine */ } } });
document.addEventListener('dragover', e => { const r = e.target.closest?.('.ob'); if (dragBlock && r && r.dataset.oblock !== P()?.blocks[0]?.id) { e.preventDefault(); document.querySelectorAll('.ob.drop').forEach(x => x !== r && x.classList.remove('drop')); r?.classList.add('drop'); } });
document.addEventListener('dragend', () => { dragBlock = null; document.querySelectorAll('.ob.drop,.ob.dragging').forEach(x => x.classList.remove('drop', 'dragging')); });
document.addEventListener('drop', e => {
  const r = e.target.closest?.('.ob'); if (!r || !dragBlock) return;
  e.preventDefault();
  const from = dragBlock, to = r.dataset.oblock; dragBlock = null;
  document.querySelectorAll('.ob.drop').forEach(x => x.classList.remove('drop'));
  if (from === to || !P()) return;
  edit('project', page, q => {
    const bl = q.blocks, i = bl.findIndex(x => x.id === from); if (i < 1) return;
    const [m] = bl.splice(i, 1);
    const j = Math.max(1, bl.findIndex(x => x.id === to) + (bl.findIndex(x => x.id === to) >= i ? 1 : 0));
    bl.splice(j, 0, m);
  });
});
/* Drag a project in the rail to reorder. */
let dragId = null;
document.addEventListener('dragstart', e => { const r = e.target.closest?.('.pr[draggable]'); if (r) { dragId = r.dataset.page; r.classList.add('dragging'); } });
document.addEventListener('dragend', () => { document.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
document.addEventListener('dragover', e => { if (dragId && e.target.closest?.('.pr[draggable]')) e.preventDefault(); });
document.addEventListener('drop', e => {
  const r = e.target.closest?.('.pr[draggable]'); if (!r || !dragId || r.dataset.page === dragId) return; e.preventDefault();
  const from = dragId, to = r.dataset.page; dragId = null;
  edit('site', 'site', q => { const o = q.order; o.splice(o.indexOf(from), 1); o.splice(o.indexOf(to), 0, from); });
});
addEventListener('beforeunload', e => { if (pending || inflight || window.BlogDesk?.hasPending()) e.preventDefault(); });
get();
