/* The desk's side columns and focus, as the Beuk blog editor has them (tools/blog/desk/editor/columns.ts there).
   A grip on each column's inner edge: drag it to make the column wider or narrower, drag it almost shut and the
   column folds away; its round button folds the column away or brings it back, and so does a double click on the
   grip. From the keyboard the grip takes the arrow keys (wider, narrower) and Enter (fold, unfold). Widths and folds
   are kept in this browser for next time. Focus (Ctrl or Cmd+.) hides both columns; Esc or Focus again brings them back. */
(function () {
  const DEFAULT = { left: 252, right: 400, leftShut: false, rightShut: false };
  const LIMITS = { left: { min: 180, max: 480 }, right: { min: 300, max: 680 } };
  const SNAP = 60, STAGE_MIN = 420, STEP = 24, KEY = 'vamos-desk-columns';
  const NAME = { left: 'the pages list', right: 'the side panel' };
  const shutKey = side => (side === 'left' ? 'leftShut' : 'rightShut');

  /** The columns once a grip is at `want` pixels from its outer edge, in a desk `total` pixels wide. */
  function dragTo(c, side, want, total) {
    const { min, max } = LIMITS[side];
    if (want < min - SNAP) return { ...c, [shutKey(side)]: true };
    const other = side === 'left' ? (c.rightShut ? 0 : c.right) : (c.leftShut ? 0 : c.left);
    const room = Math.max(min, total - other - STAGE_MIN);
    return { ...c, [side]: Math.round(Math.min(Math.max(want, min), max, room)), [shutKey(side)]: false };
  }
  const toggle = (c, side) => ({ ...c, [shutKey(side)]: !c[shutKey(side)] });
  function parse(saved) {
    try {
      const o = JSON.parse(saved ?? '');
      const width = side => { const v = o?.[side]; return typeof v === 'number' && v >= LIMITS[side].min && v <= LIMITS[side].max ? Math.round(v) : DEFAULT[side]; };
      return { left: width('left'), right: width('right'), leftShut: o?.leftShut === true, rightShut: o?.rightShut === true };
    } catch { return { ...DEFAULT }; }
  }
  const safeGet = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const safeSet = v => { try { localStorage.setItem(KEY, v); } catch { /* private window */ } };

  function mount(root) {
    if (!root || root.dataset.cols) return;
    root.dataset.cols = '1';
    let cols = parse(safeGet());
    const grips = {};
    const apply = (save = true) => {
      root.style.setProperty('--rail-w', `${cols.leftShut ? 0 : cols.left}px`);
      root.style.setProperty('--side-w', `${cols.rightShut ? 0 : cols.right}px`);
      document.body.classList.toggle('cols-left-shut', cols.leftShut);
      document.body.classList.toggle('cols-right-shut', cols.rightShut);
      for (const side of ['left', 'right']) {
        const shut = cols[shutKey(side)], { grip, fold } = grips[side];
        grip.setAttribute('aria-valuenow', String(shut ? 0 : cols[side]));
        grip.title = shut ? `Drag or double click to bring back ${NAME[side]}` : `Drag to resize ${NAME[side]}; double click to hide it`;
        fold.setAttribute('aria-expanded', String(!shut));
        fold.setAttribute('aria-label', `${shut ? 'Show' : 'Hide'} ${NAME[side]}`);
        fold.title = `${shut ? 'Show' : 'Hide'} ${NAME[side]}`;
        fold.textContent = (side === 'left') === shut ? '›' : '‹';
      }
      if (save) safeSet(JSON.stringify(cols));
      window.dispatchEvent(new Event('resize'));
    };
    for (const side of ['left', 'right']) {
      const { min, max } = LIMITS[side];
      const grip = document.createElement('div');
      grip.className = `col-grip ${side}`;
      grip.setAttribute('role', 'separator');
      grip.setAttribute('aria-orientation', 'vertical');
      grip.setAttribute('aria-label', `Resize ${NAME[side]}`);
      grip.setAttribute('aria-controls', side === 'left' ? 'rail' : 'inspector');
      grip.setAttribute('aria-valuemin', String(min));
      grip.setAttribute('aria-valuemax', String(max));
      grip.tabIndex = 0;
      const fold = document.createElement('button');
      fold.type = 'button';
      fold.className = 'col-fold';
      fold.setAttribute('aria-controls', grip.getAttribute('aria-controls'));
      grip.append(fold);
      root.append(grip);
      grips[side] = { grip, fold };
      fold.addEventListener('click', e => { e.stopPropagation(); cols = toggle(cols, side); apply(); });
      fold.addEventListener('pointerdown', e => e.stopPropagation());
      grip.addEventListener('dblclick', e => { if (e.target === fold) return; cols = toggle(cols, side); apply(); });
      grip.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        document.body.classList.add('cols-resizing');   // the frame stops taking the pointer while dragging
        const box = root.getBoundingClientRect();
        const move = ev => {
          const want = side === 'left' ? ev.clientX - box.left : box.right - ev.clientX;
          const next = dragTo(cols, side, want, box.width);
          if (JSON.stringify(next) === JSON.stringify(cols)) return;
          cols = next; apply(false);
        };
        const up = () => {
          grip.removeEventListener('pointermove', move);
          grip.removeEventListener('pointerup', up);
          grip.removeEventListener('pointercancel', up);
          document.body.classList.remove('cols-resizing');
          apply();
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', up);
        grip.addEventListener('pointercancel', up);
      });
      grip.addEventListener('keydown', e => {
        const wider = side === 'left' ? 'ArrowRight' : 'ArrowLeft', narrower = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cols = toggle(cols, side); return apply(); }
        if (e.key !== wider && e.key !== narrower) return;
        e.preventDefault();
        const total = root.getBoundingClientRect().width;
        const now = cols[shutKey(side)] ? min : cols[side];
        cols = dragTo({ ...cols, [shutKey(side)]: false }, side, now + (e.key === wider ? STEP : -STEP), total);
        apply();
      });
    }
    apply(false);
  }

  function setFocus(on) {
    document.body.classList.toggle('vamos-focus', on);
    const b = document.getElementById('focusBtn');
    if (b) { b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); }
    window.dispatchEvent(new Event('resize'));
  }
  window.VamosColumns = {
    mount, dragTo, toggle, parse, LIMITS, DEFAULT,
    toggleFocus: () => setFocus(!document.body.classList.contains('vamos-focus')),
    exitFocus: () => setFocus(false),
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mount(document.querySelector('.work')));
  else mount(document.querySelector('.work'));
})();
