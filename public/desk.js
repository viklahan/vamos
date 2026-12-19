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
  ['picture', 'Picture', 'One picture, with alt text'], ['gallery', 'Gallery', 'A row of pictures that scrolls sideways'], ['flow', 'Flow', 'Steps joined by arrows'],
  ['arch', 'Architecture lanes', 'Layers with their parts'], ['cards', 'Cards', 'A row of short cards'], ['stackfull', 'Stack, in full', 'Groups of chips'],
  ['mcp', 'MCP tools', 'An example ask and the tool list'], ['mix', 'File mix', 'From a file-mix fact'], ['stats', 'Charts and facts', 'A facts grid and charts'],
  ['matrix', 'Picture matrix', 'A picture with row and column labels'], ['links', 'Links', 'Buttons at the foot of the spread']
];
const NAME = Object.fromEntries(PALETTE.map(([t, n]) => [t, n]).concat([['header', 'Header']]));

let D = null;                         // what the server last gave: content, check, numbers, issues, inbox
let page = (location.hash || '#about').slice(1), block = null, tab = 'block', marks = true, pullOut = {};
const undo = [];                      // { kind: 'project' | 'site', id, json }
let pending = null, inflight = false, burst = null, setters = {};

/* ---------- talking to the desk server ---------- */
async function call(method, path, body, raw) {
  const res = await fetch(path, { method, headers: raw ? { 'x-vamos': '1', 'content-type': 'application/octet-stream' } : { 'x-vamos': '1', 'content-type': 'application/json' }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `The desk answered ${res.status}` }));
  if (!res.ok) { const e = new Error(j.error || `The desk answered ${res.status}`); e.detail = j.detail || []; throw e; }
  return j;
}
const showErr = e => { const b = $('#err'); if (!e) { b.hidden = true; return; } b.hidden = false; b.innerHTML = `${esc(e.message)}${e.detail?.length ? '\n' + esc(e.detail.join('\n')) : ''}<button class="btn" id="errx">Close</button>`; };
const saved = t => { $('#saved').textContent = t; };

async function get() {
  D = await (await fetch('/api/content', { cache: 'no-store' })).json();
  draw(); loadSite();
}

/* A change: snapshot for undo (one per typing burst), change the local copy, save. */
function edit(kind, id, fn, typing) {
  const key = `${kind}:${id}`;
  const cur = () => kind === 'site' ? D.site : D.projects[id];
  if (!(typing && burst?.key === key && burst.field === typing)) undo.push({ kind, id, json: JSON.stringify(cur()) });
  if (undo.length > 100) undo.shift();
  burst = typing ? { key, field: typing } : null;
  fn(cur());
  pending = { kind, id };
  clearTimeout(edit.t);
  if (typing) { saved('Typing…'); edit.t = setTimeout(flush, 650); } else flush();
  if (!typing) draw();
}
async function flush() {
  if (!pending || inflight) return;
  const { kind, id } = pending; pending = null; inflight = true; saved('Saving…');
  const body = kind === 'site' ? D.site : D.projects[id];
  try {
    const r = await call('PUT', kind === 'site' ? '/api/site' : `/api/project/${id}`, body);
    if (!pending) { D = r; } else Object.assign(D, { items: r.items, numbers: r.numbers, issues: r.issues, problems: r.problems });
    showErr(null);
    saved(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${r.typed?.length ? ` · ${r.typed.length} value${r.typed.length > 1 ? 's' : ''} now your word` : ''}`);
    keepFocus(draw); loadSite();
  } catch (e) {
    showErr(e); saved('Not saved');
    undo.pop(); pending = null; await get();
  } finally { inflight = false; if (pending) flush(); }
}
async function doUndo() {
  const u = undo.pop(); if (!u) return;
  burst = null;
  try { D = await call('PUT', u.kind === 'site' ? '/api/site' : `/api/project/${u.id}`, JSON.parse(u.json)); saved('Undone'); draw(); loadSite(); } catch (e) { showErr(e); }
}
async function act(method, path, body, raw) {
  saved('Working…');
  try { const r = await call(method, path, body, raw); D = r; showErr(null); saved(r.said || 'Saved'); draw(); loadSite(); return r; }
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
  const f = $('#site');
  try { scrollY = f.contentWindow?.scrollY || 0; } catch { scrollY = 0; }
  f.dataset.keep = String(scrollY);
  f.src = `/site?marks=${marks ? 1 : 0}&t=${Date.now()}#${page}`;
}
$('#site').addEventListener('load', () => {
  const f = $('#site'), w = f.contentWindow, doc = f.contentDocument;
  try { w.scrollTo(0, +f.dataset.keep || 0); } catch { /* nothing to scroll */ }
  w.addEventListener('hashchange', () => { const h = w.location.hash.slice(1) || 'about'; if (h !== page) { page = h; block = null; history.replaceState(null, '', '#' + page); draw(); } });
  if (!marks) return;
  mark();
  doc.addEventListener('click', e => {
    const b = e.target.closest('[data-block]'); if (!b || e.target.closest('header.bar')) return;
    e.preventDefault(); block = b.dataset.block; tab = 'block'; draw(); mark();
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
const dropOK = id => { const b = P()?.blocks.find(x => x.id === id); return b && ['gallery', 'picture', 'matrix', 'header'].includes(b.t); };
function mark() {
  const doc = $('#site').contentDocument; if (!doc) return;
  doc.querySelectorAll('.vamos-on,.vamos-held').forEach(x => x.classList.remove('vamos-on', 'vamos-held'));
  const sec = doc.getElementById(page); if (!sec) return;
  for (const x of D.items.filter(i => i.page === page && i.lvl === 'hold' && i.block)) sec.querySelector(`[data-block="${CSS.escape(x.block)}"]`)?.classList.add('vamos-held');
  if (block) sec.querySelector(`[data-block="${CSS.escape(block)}"]`)?.classList.add('vamos-on');
}

/* ---------- drawing the desk ---------- */
const holds = pg => D.items.filter(x => x.page === pg && x.lvl === 'hold').length;
const pname = id => id === 'contents' ? 'Contents' : id === 'about' ? 'About' : D.projects[id]?.name || id;
function draw() {
  if (!D) return;
  const p = P(), t = p?.theme;
  $('#app').style.cssText = t ? `--bg:${t.bg};--ink:${t.ink};--mut:${t.mut};--acc:${t.acc};--line:${t.line};--card:${t.card}` : '';
  $('#where').textContent = p ? `No. ${String(D.site.order.indexOf(page) + 1).padStart(2, '0')} · ${p.name}` : pname(page);
  $('#undo').disabled = !undo.length;
  const n = l => D.items.filter(x => x.lvl === l).length;
  $('#pub').textContent = D.problems.length ? 'Publish… (content has problems)' : n('hold') ? `Publish… (${n('hold')} held)` : 'Publish…';
  $('#rail').innerHTML = rail();
  $('#side').innerHTML = D.problems.length ? `<h2>content/ has problems</h2><div class="iss hold">${esc(D.problems.join('\n'))}</div>` : inspector();
  if ($('#pubwrap').dataset.open === '1') $('#pubwrap').innerHTML = publish();
  mark();
}
function rail() {
  const o = D.site.order, out = Object.keys(D.projects).filter(id => !o.includes(id));
  const row = (id, no, drag) => `<li class="pr ${id === page ? 'on' : ''}" data-page="${esc(id)}" ${drag ? 'draggable="true"' : ''}><button class="go" data-go="${esc(id)}" ${id === page ? 'aria-current="page"' : ''}><span class="no">${no}</span><span class="nm">${esc(pname(id))}</span>${holds(id) ? `<span class="hc" title="Things that hold back publish">${holds(id)}</span>` : ''}</button>${drag ? `<span class="mv"><button data-mv="-1" data-id="${esc(id)}" aria-label="Move ${esc(pname(id))} up">↑</button><button data-mv="1" data-id="${esc(id)}" aria-label="Move ${esc(pname(id))} down">↓</button></span>` : ''}</li>`;
  return `<h2>Pages</h2><ol class="pl">${row('about', '', 0)}${row('contents', '', 0)}${o.map((id, i) => row(id, String(i + 1).padStart(2, '0'), 1)).join('')}</ol>
  <p class="small">Drag a project, or use its arrows, to change the contents order.</p>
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
  if (!b) return `<p class="small">Click any part of the spread to edit it. Drop pictures straight onto a gallery, picture, matrix or header.</p>
    <h4>Add a block at the end</h4>${palette(p.blocks.length - (p.blocks.at(-1)?.t === 'links' ? 1 : 0))}${checkList(p.id)}`;
  const E = (fn, typing) => edit('project', p.id, q => fn(q.blocks.find(x => x.id === b.id), q), typing);
  const T = (id, label, get, set, o = {}) => F(id, label, get, v => E(x => set(x, v), id), o);
  let h = `<h3 class="bt">${esc(NAME[b.t] || b.t)}</h3>
    <div class="bar">${b.t !== 'header' ? `<button data-act="up" ${i <= 1 ? 'disabled' : ''}>Move up</button><button data-act="down" ${i >= p.blocks.length - 1 ? 'disabled' : ''}>Move down</button><button data-act="dup">Duplicate</button><button data-act="del">Delete</button>` : ''}<button data-act="add">Add a block after</button><button data-act="none">Done</button></div>
    <div id="palAt" hidden>${palette(i + 1)}</div>`;
  switch (b.t) {
    case 'header': {
      const EP = (k, typing) => v => edit('project', p.id, q => { q[k] = v; }, typing);
      h += F('hName', 'Name, as the contents lists it', p.name, EP('name', 'hName')) + F('hTitle', 'Name on the spread, if different', p.title || '', v => edit('project', p.id, q => { if (v) q.title = v; else delete q.title; }, 'hTitle'))
        + F('hKicker', 'Kind of work', p.kicker, EP('kicker', 'hKicker')) + F('hDek', 'One-line description', p.dek, EP('dek', 'hDek'), { kind: 'text', rows: 3 })
        + F('hToc', 'Line on the contents page', p.toc, EP('toc', 'hToc'), { kind: 'text', rows: 2 })
        + `<div class="row2">${F('hStatus', 'Status', p.status, EP('status', 'hStatus'))}${F('hTocStatus', 'Status on the contents, if different', p.tocStatus || '', v => edit('project', p.id, q => { if (v) q.tocStatus = v; else delete q.tocStatus; }, 'hTocStatus'))}</div>`
        + F('hTags', 'Tags, a comma between', p.tags.join(', '), v => edit('project', p.id, q => { q.tags = v.split(',').map(s => s.trim()).filter(Boolean); }, 'hTags'))
        + `<div class="fld"><span>Logo</span><div class="pics">${p.logo ? `<img src="/${esc(p.logo)}" alt="">` : ''}</div><label class="file">${p.logo ? 'Replace the logo' : 'Add a logo'}<input type="file" accept="image/*" data-up="logo"></label></div>`
        + F('hLogoAlt', 'Logo alt text', p.logoAlt || '', EP('logoAlt', 'hLogoAlt'))
        + F('hWork', 'Employer’s work (it can’t join the contents until cleared)', p.work, v => edit('project', p.id, q => { q.work = v; }), { kind: 'check' })
        + (p.work ? F('hCleared', 'Cleared to show', p.cleared, v => edit('project', p.id, q => { q.cleared = v; }), { kind: 'check' }) : '');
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
    case 'arch':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v)
        + T('bLanes', 'Lanes: "# Lane | note" (add "| planned"), then "Part | what" lines (* marks the key part)', b.lanes.map(l => `# ${l[0]} | ${l[1]}${l[2] ? ' | planned' : ''}\n` + l[3].map(c => `${c[0]} | ${c[1]}${c[2] ? ' *' : ''}`).join('\n')).join('\n'), (x, v) => {
          const out = []; for (const l of lines(v)) { if (l.startsWith('#')) { const [a, s, pl] = l.slice(1).split('|').map(z => z.trim()); out.push([a, s || '', pl === 'planned' ? 1 : 0, []]); } else if (out.length) { const r = rows(l)[0]; out.at(-1)[3].push(r[2] ? [r[0], r[1] || '', 1] : [r[0], r[1] || '']); } }
          x.lanes = out; }, { kind: 'text', rows: 14 })
        + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    case 'flow': case 'cards':
      h += T('bH', 'Heading', b.h || '', (x, v) => x.h = v);
      if (b.t === 'cards') h += T('bCards', 'Cards, "Title | what"', showRows(b.cards, 2), (x, v) => x.cards = rows(v).map(r => [r[0] || '', r[1] || '']), { kind: 'text', rows: 6 });
      h += T('bSteps', 'Steps, "Step | what" (* marks the key step)', showRows(b.steps, 2), (x, v) => { const s = rows(v).map(r => r[2] ? [r[0], r[1] || '', 1] : [r[0], r[1] || '']); if (s.length || x.t === 'flow') x.steps = s; else delete x.steps; }, { kind: 'text', rows: 6 });
      if (b.t === 'flow') h += F('bPipe', 'Moving dots under the flow', b.pipe, v => E(x => { if (v) x.pipe = true; else delete x.pipe; }), { kind: 'check' }) + T('bNote', 'Note', b.note || '', (x, v) => { if (v) x.note = v; else delete x.note; }, { kind: 'text', rows: 2 });
      break;
    case 'stackfull':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + T('bGroups', 'Groups, "Group: chip, chip, chip" one a line', b.groups.map(g => `${g[0]}: ${g[1].join(', ')}`).join('\n'), (x, v) => x.groups = lines(v).map(l => { const i = l.indexOf(':'); return [i < 0 ? l : l.slice(0, i).trim(), i < 0 ? [] : l.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean)]; }), { kind: 'text', rows: 8 });
      break;
    case 'mcp':
      h += T('bH', 'Heading', b.h, (x, v) => x.h = v) + T('bSay', 'Example ask', b.say, (x, v) => x.say = v, { kind: 'text', rows: 2 }) + T('bIntro', 'Intro', b.intro, (x, v) => x.intro = v, { kind: 'text', rows: 3 })
        + T('bTools', 'Tools, "name | what"', showRows(b.tools, 2), (x, v) => x.tools = rows(v).map(r => [r[0] || '', r[1] || '']), { kind: 'text', rows: 8 })
        + F('bToolsFact', 'Tool count fact', b.toolsFact || '', v => E(x => { if (v) x.toolsFact = v; else delete x.toolsFact; }), { kind: 'select', opts: [['', 'None'], ...Object.entries(p.facts).map(([k, f]) => [k, f.l])] });
      break;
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
        + b.items.map((g, k) => `<div class="card"><div class="pics"><img src="/${esc(g.src)}" alt=""></div>${T('gAlt' + k, `Picture ${k + 1}: alt text`, g.alt, (x, v) => x.items[k].alt = v)}${T('gCap' + k, `Picture ${k + 1}: caption`, g.cap, (x, v) => x.items[k].cap = v)}<button data-gdel="${k}">Remove picture ${k + 1}</button></div>`).join('')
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
    case 'links': h += T('bLinks', 'Outside links, "Label | address"', showRows(b.items, 2), (x, v) => x.items = rows(v).map(r => [r[0] || '', r[1] || '']), { kind: 'text', rows: 4, hint: 'Next, previous and Contents are added from the contents order.' }); break;
  }
  if (b.origin?.length) h += `<h4>Where these words came from</h4>${b.origin.map(s => `<p class="small">${esc(KINDS[s.k] || s.k)}: ${esc(s.ref || '')}</p>`).join('')}`;
  const nums = D.numbers?.[p.id]?.[b.id] || [];
  if (nums.length) h += `<h4>Numbers in the text</h4><p class="small">Each number on the public page needs a source. Tie it to a fact, or say it is your word.</p>`
    + nums.map(n => F(`tie_${n.replace(/\W/g, '_')}`, `“${n}”`, p.ties?.[b.id]?.[n] || '', v => edit('project', p.id, q => { q.ties = q.ties || {}; q.ties[b.id] = q.ties[b.id] || {}; if (v) q.ties[b.id][n] = v; else delete q.ties[b.id][n]; if (!Object.keys(q.ties[b.id]).length) delete q.ties[b.id]; }), { kind: 'select', opts: [['', 'No source yet'], ['v', 'My word'], ...Object.entries(p.facts).map(([k, f]) => [k, `${f.l} (${String(fmt(f.v)).slice(0, 24)})`])] })).join('');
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
  return `<div class="card" data-fact="${esc(k)}"><div class="fh"><b>${esc(f.l)}</b><span class="tier ${f.tier}">${f.tier}</span></div>
    ${long ? `<p class="small">${esc(String(f.v).slice(0, 120))}…</p>` : T('fv', 'Value', fmt(f.v), (x, v) => x.v = num(v), { hint: f.src?.k !== 'v' && f.tier !== 'REQUEST' ? 'Typing over this makes it your word, dated today. The old value and its source go into the note.' : '' })}
    ${T('fl', 'Label', f.l, (x, v) => x.l = v)}
    <div class="row2">${T('ft', 'Tier', f.tier, (x, v) => x.tier = v, { kind: 'select', opts: TIERS.map(t => [t, t]) })}${T('fk', 'Source', f.src?.k, (x, v) => x.src = { ...x.src, k: v }, { kind: 'select', opts: Object.entries(KINDS) })}</div>
    ${T('fr', 'What was read', f.src?.ref || '', (x, v) => x.src = { ...x.src, ref: v })}
    <div class="row2">${T('fd', 'Read on', f.read || '', (x, v) => { if (v) x.read = v; else delete x.read; }, { kind: 'date' })}${T('fs', 'Words for the public note', f.src?.label || '', (x, v) => { x.src = { ...x.src, label: v }; if (!v) delete x.src.label; })}</div>
    ${kind === 'project' ? T('fp', 'Refreshed by', f.pull || '', (x, v) => { if (v) x.pull = v; else delete x.pull; }, { kind: 'select', opts: Object.entries(PULLS) }) : ''}
    ${f.pull === 'git.count' ? T('fg', 'Which files, as a glob (e.g. migrations/*.sql)', f.src?.glob || '', (x, v) => { x.src = { ...x.src, glob: v.trim() }; if (!v.trim()) delete x.src.glob; }) : ''}
    ${f.src?.how ? `<p class="small">How: ${esc(f.src.how)}</p>` : ''}${f.src?.from ? `<p class="small">Worked out (${esc(f.src.calc || 'by hand')}) from ${esc(f.src.from.join(', '))}</p>` : ''}${f.note ? `<p class="small">${esc(f.note)}</p>` : ''}
    ${iss.map(([l, m]) => `<p class="iss ${l}">${esc(m)}</p>`).join('')}
    <button data-fdel="${esc(k)}" data-kind="${kind}">Delete this fact</button></div>`;
}

/* ---------- Theme tab ---------- */
function themeTab(p) {
  const t = p.theme, c = ratio(t.ink, t.bg);
  const EC = k => v => edit('project', p.id, q => { q.theme[k] = v; }, `th_${k}`);
  return `<p class="small">The whole desk takes this project’s look while you work on it, as the spread does on the site.</p>
  <div class="swatches">${['bg', 'ink', 'mut', 'acc', 'line', 'card'].map(k => `<label class="sw"><input type="color" id="th_${k}" data-f="th_${k}" value="${esc(hex6(t[k]))}"><span>${{ bg: 'Ground', ink: 'Ink', mut: 'Quiet text', acc: 'Accent', line: 'Rules', card: 'Cards' }[k]}</span></label>`).join('')}</div>
  ${(['bg', 'ink', 'mut', 'acc', 'line', 'card'].forEach(k => { setters[`th_${k}`] = { set: EC(k), typing: true }; }), '')}
  ${['disp', 'body', 'mono'].map(k => F(`tf_${k}`, { disp: 'Display face', body: 'Text face', mono: 'Label face' }[k], t[k], v => edit('project', p.id, q => { q.theme[k] = v; }), { kind: 'select', opts: D.fonts.map(f => [f, f]) })).join('')}
  ${F('tdark', 'Dark theme (light text on a dark ground)', t.dark, v => edit('project', p.id, q => { if (v) q.theme.dark = true; else delete q.theme.dark; }), { kind: 'check' })}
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
    ${F(`sk${k}`, 'Kind', s.k, v => edit('project', p.id, q => { q.sources[k].k = v; }), { kind: 'select', opts: [['repo', 'Repository'], ['mcp', 'MCP server'], ['help', 'Help file or README']] })}
    ${F(`sr${k}`, s.k === 'repo' ? 'Repository and branch, "owner/name main"' : s.k === 'mcp' ? 'Server address (https)' : 'Where', s.ref || '', v => edit('project', p.id, q => { q.sources[k].ref = v.trim(); }, `sr${k}`))}
    ${s.k === 'repo' ? F(`sa${k}`, 'Pinned commit (leave empty to read the branch head)', s.at || '', v => edit('project', p.id, q => { if (v.trim()) q.sources[k].at = v.trim(); else delete q.sources[k].at; }, `sa${k}`)) : ''}
    <button data-sdel="${k}">Remove this source</button></div>`).join('');
  const table = r ? `<h4>What the re-read found</h4>
    ${r.reads.map(x => `<p class="small">Read ${esc(x)}</p>`).join('')}${r.errors.map(x => `<p class="iss hold">${esc(x)}</p>`).join('')}
    ${r.changes.length ? `<div class="scroll"><table class="diff"><thead><tr><th>Fact</th><th>Was</th><th>Now</th></tr></thead><tbody>${r.changes.map(c => `<tr><td>${esc(c.l)}</td><td>${esc(short(c.old))}</td><td><b>${esc(short(c.now))}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Nothing changed.</p>'}
    ${r.offers.help.length ? `<h4>From the README and help files</h4><p class="small">Add a passage as a text block. Its file and commit stay with the block; numbers in it still need a fact or your word.</p>${r.offers.help.map((o, k) => `<div class="offer"><p>${esc(o.para)}<br><span class="small">${esc(o.file)} · ${esc(o.ref)}</span></p><button data-help="${k}">Add</button></div>`).join('')}` : ''}
    ${r.offers.stack.length ? `<h4>Stack the repository names</h4><p class="small">Click a chip to add it to the “Stack, in full” block, with its file as the source.</p><div class="chips">${r.offers.stack.map((o, k) => `<button data-stack="${k}" title="${esc(o.file)}">${esc(o.name)}</button>`).join('')}</div>` : ''}
    ${r.offers.tools.map(t => `<h4>Tools on ${esc(t.ref)}</h4><p class="small">${esc(t.names.join(', '))}</p>`).join('')}` : '';
  return `<h4 style="margin-top:0">Sources</h4>${src || '<p class="small">No sources yet. Add the repository this project lives in.</p>'}
    <div class="bar"><button data-sadd="repo">Add a repository</button><button data-sadd="mcp">Add an MCP server</button></div>
    <button class="primary" id="reread" ${p.sources.length ? '' : 'disabled'}>Re-read sources now</button>
    <p class="small">Runs git on this machine (and asks MCP servers for their tool list), then refreshes every fact whose “Refreshed by” names a puller.</p>
    ${table}
    <h4>All facts</h4>${Object.keys(p.facts).map(k => factCard('project', p.id, p.facts, k)).join('')}
    <div class="card">${F('nfKey', 'New fact: key (letters and digits)', '', () => {}, { ph: 'routeModules' })}${F('nfL', 'Label', '', () => {}, { ph: 'Route modules' })}<button id="nfAdd">Add the fact (it waits on a value: REQUEST)</button></div>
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
    ${F('cTitle', 'Site title', s.title, E((q, v) => q.title = v, 'cTitle'))}${F('cOwner', 'Owner', s.owner, E((q, v) => q.owner = v, 'cOwner'))}
    <div class="row2">${F('cEd', 'Edition', s.edition, E((q, v) => q.edition = v, 'cEd'))}${F('cSeason', 'Season', s.season, E((q, v) => q.season = v, 'cSeason'))}</div>
    ${F('cH1', 'Headline', s.contents.h1, E((q, v) => q.contents.h1 = v, 'cH1'))}${F('cLede', 'Lede', s.contents.lede, E((q, v) => q.contents.lede = v, 'cLede'), { kind: 'text', rows: 6 })}
    ${F('cMeta', 'Meta line, one part a line', s.contents.meta.join('\n'), E((q, v) => q.contents.meta = lines(v), 'cMeta'), { kind: 'text', rows: 3 })}
    ${F('cBuild', 'Build label (the date is added)', s.buildLabel, E((q, v) => q.buildLabel = v, 'cBuild'))}
    ${checkList('contents')}`;
}
function about() {
  const a = D.site.about, E = (fn, ty) => v => edit('site', 'site', q => fn(q.about, v), ty);
  const PART = { lede: 'The opening paragraph', story: 'The field story', career: 'The career details', works: 'The skills list' };
  let h = `<h3 class="bt">About · the landing page</h3>`;
  if (a.drafted?.length) h += `<div class="card"><b>Drafted by Claude from your notes</b><p class="small">Each part holds publish until you read it and confirm the words.</p>${a.drafted.map(k => `<div class="offer"><p>${esc(PART[k] || k)}</p><button data-confirm="${esc(k)}">I’ve read it, the words are mine</button></div>`).join('')}</div>`;
  h += `<h4>Elsewhere</h4>${a.elsewhere.map((r, k) => r[2] === 'BUILD' ? `<p class="small">${esc(r[0])}: made at build time.</p>` : F(`el${k}`, r[0], r[1], E((q, v) => { q.elsewhere[k][1] = v.trim(); q.elsewhere[k][2] = v.trim() ? 'OBSERVED' : 'REQUEST'; }, `el${k}`), { ph: r[3] || 'https://' })).join('')}`;
  h += `<h4>The top</h4>${F('aKicker', 'Kicker', a.kicker, E((q, v) => q.kicker = v, 'aKicker'))}${F('aRole', 'Role', a.role, E((q, v) => q.role = v, 'aRole'))}
    <div class="row2">${F('aEmp', 'Employer', a.employer, E((q, v) => q.employer = v, 'aEmp'))}${F('aTeam', 'Team', a.team, E((q, v) => q.team = v, 'aTeam'))}</div>
    ${F('aLoc', 'Where', a.location, E((q, v) => q.location = v, 'aLoc'))}${F('aH2', 'Headline', a.h2, E((q, v) => q.h2 = v, 'aH2'), { kind: 'text', rows: 2 })}
    ${F('aLede', 'Opening paragraph', a.lede, E((q, v) => q.lede = v, 'aLede'), { kind: 'text', rows: 6 })}
    <h4>The numbers</h4><div class="ticks">${Object.entries(a.facts).map(([k, f]) => `<label><input type="checkbox" data-atick="${esc(k)}" ${a.stats.includes(k) ? 'checked' : ''}> ${esc(f.l)}</label>`).join('')}</div>
    ${Object.keys(a.facts).map(k => factCard('site', 'site', a.facts, k)).join('')}
    <h4>From the field</h4>${F('aStH', 'Kicker', a.story.h, E((q, v) => q.story.h = v, 'aStH'))}${F('aStT', 'Title', a.story.title, E((q, v) => q.story.title = v, 'aStT'))}
    ${F('aSteps', 'Steps, "Label | what happened"', showRows(a.story.steps, 2), E((q, v) => q.story.steps = rows(v).map(r => [r[0] || '', r[1] || '']), 'aSteps'), { kind: 'text', rows: 8 })}
    <h4>The other half</h4>${F('aParas', 'Paragraphs, a blank line between', a.paras.join('\n\n'), E((q, v) => q.paras = paras(v), 'aParas'), { kind: 'text', rows: 8 })}
    <h4>Career</h4>${a.career.map((c, k) => `<div class="card"><div class="row2">${F(`cs${k}`, 'Start year', c.start, E((q, v) => q.career[k].start = Number(v) || q.career[k].start, `cs${k}`))}${F(`ce${k}`, 'End year (empty: now)', c.end ?? '', E((q, v) => q.career[k].end = v.trim() ? Number(v) : null, `ce${k}`))}</div>
      ${F(`cw${k}`, 'When, as shown', c.when, E((q, v) => q.career[k].when = v, `cw${k}`))}${F(`cp${k}`, 'Where', c.where, E((q, v) => q.career[k].where = v, `cp${k}`))}${F(`cr${k}`, 'Role', c.role, E((q, v) => q.career[k].role = v, `cr${k}`))}
      ${F(`cx${k}`, 'Points, one a line', c.points.join('\n'), E((q, v) => q.career[k].points = lines(v), `cx${k}`), { kind: 'text', rows: 5 })}<button data-cdel="${k}">Remove this role</button></div>`).join('')}<button data-cadd>Add a role</button>
    <h4>Works with</h4>${F('aWorks', 'Groups, "Group: chip, chip" one a line', a.works.map(w => `${w[0]}: ${w[1].join(', ')}`).join('\n'), E((q, v) => q.works = lines(v).map(l => { const i = l.indexOf(':'); return [i < 0 ? l : l.slice(0, i).trim(), i < 0 ? [] : l.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean)]; }), 'aWorks'), { kind: 'text', rows: 6 })}
    ${F('aVow', 'The covenant line at the foot', a.vow || '', E((q, v) => { if (v.trim()) q.vow = v; else delete q.vow; }, 'aVow'), { kind: 'text', rows: 2, ph: 'Every number on this site names its source. A claim is either observed, or it isn’t made.' })}
    <h4>From chat, waiting on you</h4>${D.inbox.length ? D.inbox.map(x => `<div class="card"><b>${esc(x.what)}</b> <span class="small">for ${esc(pname(x.project))}</span><blockquote>${esc(x.excerpt)}</blockquote><p class="small">${esc(x.from)}. Not on the site until you confirm it.</p><div class="bar"><button class="primary" data-inbox="${esc(x.id)}" data-do="confirm">Confirm and add</button><button data-inbox="${esc(x.id)}" data-do="dismiss">Dismiss</button></div></div>`).join('') : '<p class="small">Nothing waiting. Proposals arrive in inbox/ when you ask Claude to look through your chats.</p>'}
    ${checkList('about')}`;
  return h;
}

/* ---------- Publish ---------- */
function publish() {
  const g = l => D.items.filter(x => x.lvl === l), hs = g('hold');
  const list = arr => arr.length ? `<ul class="plist">${arr.map(x => `<li><span class="pg">${esc(pname(x.page))}</span><span>${esc(x.msg)}</span><button data-goto="${esc(x.page)}" data-blk="${esc(x.block || '')}">Go</button></li>`).join('')}</ul>` : '<p class="small">None.</p>';
  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="pubh"><div class="mbox">
    <h2 id="pubh">${hs.length ? `${hs.length} things hold back publish` : 'Nothing holds back publish'}</h2>
    <p class="small">A claim is either observed, or it is not made. Nothing below reaches the public site until it has a source or your word.</p>
    <div class="cols3"><div><b>${hs.length}</b><span>Held back</span></div><div><b>${g('word').length}</b><span>On your word</span></div><div><b>${g('look').length}</b><span>Worth a look</span></div></div>
    <h3>Held back</h3>${list(hs)}<h3>Rests on your word</h3>${list(g('word'))}<h3>Worth a look</h3>${list(g('look'))}
    <h3>Build</h3>
    <p class="small">${hs.length ? 'A draft shows the site and résumé as they stand, with a banner across the top. It never goes public.' : 'The build checks again, traces every number on the page to its fact, and writes the site and résumé to dist/.'}</p>
    <div class="mfoot"><button id="buildDraft">Build a draft to look at</button><button id="buildSite" ${hs.length ? 'disabled title="Something still holds back publish"' : ''}>Build the site</button><button id="closePub">Back to editing</button></div>
    <div id="buildOut" aria-live="polite">${builtNote()}</div>
    <p class="small">To publish, run <code>npm run publish</code> in a terminal. It builds again, then commits content/, img/ and inbox/ to a new branch and opens a pull request. <code>npm run publish -- --dry-run</code> shows what it would do. Merging and deploying stay yours.</p></div></div>`;
}
let lastBuild = null;
function builtNote() {
  const b = lastBuild; if (!b) return '';
  return `<div class="card"><b>${b.draft ? 'Draft built' : 'Site built'}</b><p class="small">${b.files} files · résumé ${esc(b.resume)} · ${b.traced} numbers traced to their facts</p>${b.notes.map(n => `<p class="small">${esc(n)}</p>`).join('')}<p><a href="${esc(b.open)}" target="_blank" rel="noopener">Open the ${b.draft ? 'draft' : 'site'}</a> · <a href="${esc(b.open)}${esc(b.resume)}" target="_blank" rel="noopener">Open the résumé</a></p></div>`;
}

/* ---------- events ---------- */
function keepFocus(fn) {
  const a = document.activeElement, id = a?.id, s = a?.selectionStart, e = a?.selectionEnd, top = $('#side').scrollTop;
  fn();
  $('#side').scrollTop = top;
  const f = id && document.getElementById(id);
  if (f && f !== document.activeElement) { f.focus({ preventScroll: true }); try { f.setSelectionRange(s, e); } catch { /* not a text field */ } }
}
function go(pg, b = null) { page = pg; block = b; tab = 'block'; history.replaceState(null, '', '#' + page); draw(); try { $('#site').contentWindow.location.hash = page; } catch { /* not loaded yet */ } }
async function addPictures(files) {
  const p = P(), b = blk(); if (!p || !b || !files.length) return;
  try {
    const ups = [];
    for (const f of b.t === 'gallery' ? files : files.slice(0, 1)) ups.push(await upload(f, p.id));
    edit('project', p.id, q => {
      const x = q.blocks.find(y => y.id === b.id);
      if (x.t === 'gallery') x.items.push(...ups.map(u => ({ src: u.src, alt: '', cap: u.name, w: u.w, h: u.h })));
      else if (x.t === 'picture') Object.assign(x, { src: ups[0].src, alt: '', w: ups[0].w, h: ups[0].h });
      else if (x.t === 'matrix') Object.assign(x, { src: ups[0].src, alt: '', iw: ups[0].w, ih: ups[0].h });
      else if (x.t === 'header') { q.logo = ups[0].src; q.logoAlt = ''; }
    });
  } catch (e) { showErr(e); }
}
function blank(t, p) {
  const firstFact = Object.keys(p.facts)[0] || '';
  const base = { text: { paras: ['New paragraph.'] }, pull: { pull: 'A line set large.' }, intro: { h: 'What it does', paras: ['What it does.'], stackH: 'Stack', stack: [['App', 'What it is built with']] },
    picture: { src: '', alt: '', w: 0, h: 0 }, gallery: { h: 'Pictures', items: [] }, flow: { h: 'How it flows', steps: [['Step one', 'What happens'], ['Step two', 'What happens', 1]] },
    arch: { h: 'Architecture', lanes: [['Layer', 'Where it runs', 0, [['Part', 'What it does']]]] }, cards: { h: 'Cards', cards: [['Card', 'What it says']] }, stackfull: { h: 'Stack, in full', groups: [['App', []]] },
    mcp: { h: 'Works inside an AI assistant · MCP', say: 'An example ask.', intro: 'What the server does.', tools: [] }, mix: { h: 'What the repository is made of', fact: firstFact, note: '{source}' },
    stats: { left: [], facts: [] }, matrix: { h: 'Every size', cols: [], rows: [], src: '', alt: '', iw: 0, ih: 0 }, links: { items: [] } }[t];
  let n = p.blocks.length + 1; while (p.blocks.some(b => b.id === `${p.id}${n}`)) n++;
  return { id: `${p.id}${n}`, t, ...clone(base) };
}

document.addEventListener('input', e => {
  const s = setters[e.target.dataset.f]; if (!s || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
  s.set(e.target.value);
});
document.addEventListener('change', async e => {
  const x = e.target;
  if (x.type === 'file') { const fs = [...x.files]; if (x.dataset.up && fs.length) await addPictures(fs); return; }
  if (x.dataset.tick) { const k = x.dataset.tick, fld = x.dataset.field; edit('project', page, q => { const b = q.blocks.find(y => y.id === block); const cur = b[fld] || []; b[fld] = x.checked ? [...cur, k] : cur.filter(y => y !== k); if (!b[fld].length && fld === 'noteFacts') delete b[fld]; }); return; }
  if (x.dataset.atick) { const k = x.dataset.atick; edit('site', 'site', q => { q.about.stats = x.checked ? [...q.about.stats, k] : q.about.stats.filter(y => y !== k); }); return; }
  const s = setters[x.dataset.f]; if (!s) return;
  if (x.type === 'checkbox') s.set(x.checked); else if (x.tagName === 'SELECT') s.set(x.value);
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const p = P();
  if (t.id === 'errx') return showErr(null);
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.tab) { tab = t.dataset.tab; return draw(); }
  if (t.id === 'undo') return doUndo();
  if (t.id === 'marks') { marks = !marks; t.setAttribute('aria-pressed', marks); t.textContent = marks ? 'Sources shown' : 'Reader view'; return loadSite(); }
  if (t.id === 'reload') { undo.length = 0; return get(); }
  if (t.id === 'pub') { $('#pubwrap').dataset.open = '1'; $('#pubwrap').innerHTML = publish(); return $('#closePub').focus(); }
  if (t.id === 'buildDraft' || t.id === 'buildSite') {
    t.disabled = true; $('#buildOut').innerHTML = '<p class="small">Building…</p>';
    try { const r = await call('POST', `/api/build${t.id === 'buildDraft' ? '?draft=1' : ''}`); lastBuild = r.built; }
    catch (err) { lastBuild = null; showErr(err); }
    $('#pubwrap').innerHTML = publish(); return;
  }
  if (t.id === 'closePub') { $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = ''; return; }
  if (t.dataset.goto !== undefined) { $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = ''; return go(t.dataset.goto, t.dataset.blk || null); }
  if (t.dataset.mv) { const id = t.dataset.id, d = +t.dataset.mv; return edit('site', 'site', q => { const o = q.order, i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return; o.splice(i, 1); o.splice(j, 0, id); }); }
  if (t.dataset.addorder) return edit('site', 'site', q => { q.order.push(t.dataset.addorder); });
  if (t.id === 'newProj') { const r = await act('POST', '/api/project', { id: $('#newId').value.trim(), name: $('#newName').value.trim() }); if (r?.made) go(r.made); return; }
  if (t.dataset.goblock !== undefined) { if (t.dataset.goblock) { block = t.dataset.goblock; tab = 'block'; draw(); $('#site').contentDocument?.querySelector(`[data-block="${CSS.escape(block)}"]`)?.scrollIntoView({ block: 'center' }); } else if (t.dataset.gofact) { tab = 'sources'; draw(); document.querySelector(`#side [data-fact="${CSS.escape(t.dataset.gofact)}"]`)?.scrollIntoView({ block: 'center' }); } return; }
  if (t.dataset.act && p) {
    const b = blk(); if (!b) return;
    if (t.dataset.act === 'none') { block = null; return draw(); }
    if (t.dataset.act === 'add') { $('#palAt').hidden = !$('#palAt').hidden; return; }
    if (t.dataset.act === 'del' && !confirm(`Delete this ${NAME[b.t] || b.t} block? Undo brings it back.`)) return;
    return edit('project', p.id, q => {
      const bl = q.blocks, i = bl.findIndex(x => x.id === b.id);
      if (t.dataset.act === 'up' && i > 1) [bl[i - 1], bl[i]] = [bl[i], bl[i - 1]];
      if (t.dataset.act === 'down' && i < bl.length - 1) [bl[i + 1], bl[i]] = [bl[i], bl[i + 1]];
      if (t.dataset.act === 'dup') { const c = clone(bl[i]); let n = bl.length + 1; while (bl.some(x => x.id === `${q.id}${n}`)) n++; c.id = `${q.id}${n}`; bl.splice(i + 1, 0, c); block = c.id; }
      if (t.dataset.act === 'del') { bl.splice(i, 1); block = null; if (q.ties) delete q.ties[b.id]; }
    });
  }
  if (t.dataset.add && p) { const nb = blank(t.dataset.add, p), at = Math.max(1, +t.dataset.at); block = nb.id; return edit('project', p.id, q => { q.blocks.splice(at, 0, nb); }); }
  if (t.dataset.gdel !== undefined) return edit('project', p.id, q => { q.blocks.find(x => x.id === block).items.splice(+t.dataset.gdel, 1); });
  if (t.dataset.fdel) { const site = t.dataset.kind === 'site'; if (!confirm('Delete this fact? Undo brings it back.')) return; return edit(site ? 'site' : 'project', site ? 'site' : p.id, q => { delete (site ? q.about.facts : q.facts)[t.dataset.fdel]; if (site) q.about.stats = q.about.stats.filter(k => k !== t.dataset.fdel); }); }
  if (t.dataset.sadd) return edit('project', p.id, q => { q.sources.push({ k: t.dataset.sadd, ref: t.dataset.sadd === 'repo' ? 'viklahan/' : 'https://' }); });
  if (t.dataset.sdel !== undefined) return edit('project', p.id, q => { q.sources.splice(+t.dataset.sdel, 1); });
  if (t.id === 'reread') { t.disabled = true; t.textContent = 'Reading…'; const r = await act('POST', `/api/pull/${p.id}`); if (r) { pullOut[p.id] = r.pull; tab = 'sources'; draw(); } return; }
  if (t.dataset.help !== undefined) { const o = pullOut[p.id].offers.help[+t.dataset.help]; const nb = blank('text', p); nb.paras = [o.para]; nb.origin = [{ k: 'help', ref: `${o.ref} ${o.file}` }]; block = nb.id; tab = 'block'; return edit('project', p.id, q => { const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, nb); }); }
  if (t.dataset.stack !== undefined) {
    const o = pullOut[p.id].offers.stack[+t.dataset.stack];
    return edit('project', p.id, q => {
      let sf = q.blocks.find(x => x.t === 'stackfull');
      if (!sf) { sf = blank('stackfull', q); sf.groups = []; const at = q.blocks.findIndex(x => x.t === 'links'); q.blocks.splice(at < 0 ? q.blocks.length : at, 0, sf); }
      let g = sf.groups.find(x => x[0] === 'From the repository'); if (!g) { g = ['From the repository', []]; sf.groups.push(g); }
      if (!g[1].includes(o.name)) g[1].push(o.name);
      sf.origin = sf.origin || []; if (!sf.origin.some(s => s.ref === `${o.ref} ${o.file}`)) sf.origin.push({ k: 'repo', ref: `${o.ref} ${o.file}` });
    });
  }
  if (t.dataset.inbox) return act('POST', `/api/inbox/${encodeURIComponent(t.dataset.inbox)}/${t.dataset.do}`);
  if (t.dataset.confirm) return edit('site', 'site', q => { q.about.drafted = (q.about.drafted || []).filter(k => k !== t.dataset.confirm); if (!q.about.drafted.length) delete q.about.drafted; });
  if (t.dataset.cdel !== undefined) { if (!confirm('Remove this role? Undo brings it back.')) return; return edit('site', 'site', q => { q.about.career.splice(+t.dataset.cdel, 1); }); }
  if (t.dataset.cadd !== undefined) return edit('site', 'site', q => { q.about.career.push({ start: new Date().getFullYear(), end: null, when: 'Year to now', where: 'Where', role: 'Role', points: [] }); });
});
/* New fact: read the two fields when the button is pressed. */
document.addEventListener('click', e => {
  if (e.target.closest('#nfAdd')) {
    const k = $('#nfKey').value.trim(), l = $('#nfL').value.trim();
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) return showErr(new Error('A fact key is letters and digits, starting with a letter.'));
    if (P().facts[k]) return showErr(new Error(`There is already a fact "${k}".`));
    edit('project', page, q => { q.facts[k] = { l: l || k, v: '', tier: 'REQUEST', src: { k: 'v' } }; });
  }
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !e.target.closest('input,textarea')) { e.preventDefault(); doUndo(); }
  if (e.key === 'Escape' && $('#pubwrap').dataset.open === '1') { $('#pubwrap').dataset.open = '0'; $('#pubwrap').innerHTML = ''; }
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
addEventListener('beforeunload', e => { if (pending || inflight) e.preventDefault(); });
get();
