/* Screens in the desk: making an uploaded screenshot light enough to print, and drawing the box that is lifted out.
   desk.js calls ready() on upload and picker() in the inspector, and sets onLift, which is given each box drawn. */
window.VamosPlates = (() => {
  const LONG = 2000;                      // pixels on the longer side: sharp on a dense screen, light enough for the page
  const round = n => Math.round(n * 10) / 10;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  /** A screenshot as WebP at LONG pixels, and whether it is a dark screen. A browser that can't write WebP (Safari),
   *  or a file that is already smaller, keeps the file V chose. */
  async function ready(file) {
    try {
      if (/svg|gif/.test(file.type)) return { file, dark: false };
      const bmp = await createImageBitmap(file), k = Math.min(1, LONG / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
      const s = document.createElement('canvas'); s.width = s.height = 24;
      const sg = s.getContext('2d'); sg.drawImage(c, 0, 0, 24, 24);
      const px = sg.getImageData(0, 0, 24, 24).data; let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += px[i] * .2126 + px[i + 1] * .7152 + px[i + 2] * .0722;
      const dark = sum / (px.length / 4) < 110;
      const blob = await new Promise(ok => c.toBlob(ok, 'image/webp', .84));
      if (!blob || blob.type !== 'image/webp' || (k === 1 && blob.size >= file.size)) return { file, dark };
      return { file: new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' }), dark };
    } catch { return { file, dark: false }; }
  }

  const place = l => l ? `left:${l.x}%;top:${l.y}%;width:${l.w}%;height:${l.h}%` : 'display:none';
  const picker = (k, src, lift) => `<div class="crop" data-crop="${k}"><img src="/${src}" alt="" draggable="false"><i style="${place(lift)}"></i></div>`;

  /** The box between two corners, in percent of the picture; null for a stray click. */
  function box(a, b) {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
    return w < 4 || h < 4 ? null : { x: round(x), y: round(y), w: round(Math.max(5, w)), h: round(Math.max(5, h)) };
  }

  let el = null, from = null;
  const at = e => { const r = el.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width * 100, 0, 100), y: clamp((e.clientY - r.top) / r.height * 100, 0, 100) }; };
  const api = { ready, picker, box, onLift: null };
  document.addEventListener('pointerdown', e => {
    const c = e.target.closest?.('.crop'); if (!c || e.button) return;
    e.preventDefault(); el = c; from = at(e); c.setPointerCapture?.(e.pointerId);
  });
  document.addEventListener('pointermove', e => { if (!el) return; const b = box(from, at(e)); if (b) el.querySelector('i').style.cssText = place(b); });
  document.addEventListener('pointerup', e => { if (!el) return; const c = el, b = box(from, at(e)); el = from = null; if (b) api.onLift?.(+c.dataset.crop, b); });
  document.addEventListener('pointercancel', () => { el = from = null; });
  return api;
})();
