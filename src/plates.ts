/* Screens: real screenshots, printed as catalogue plates (vamos.spec.md, "Screens").
   Each screen is printed as a blueprint in the project's own ink and paper. The part worth reading is cut out of that
   print and lifted beside it, in full colour and at a size that can be read. Nothing is drawn: both are the same
   picture file, the print through CSS blending and the lift through a crop. Everything is placed from the picture's
   size and the crop, so V only ever draws the crop. */
import { esc } from './html.ts';
import { mergeStyle } from './fonts.ts';
import type { CardTypo, Screen } from './types.ts';

export interface Plate {
  /** Stage height, for a stage 1000 wide. */
  sh: number;
  /** The print, the hole in it and the lift, in the stage's units: x, y, w, h. */
  ink: number[]; cut?: number[]; lift?: number[];
  side: 'left' | 'right';
  /** The light between the hole and the lift, as polygon points. */
  beam?: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A crop kept inside the picture. Percentages of the picture: x, y, w, h. */
export function crop(l: NonNullable<Screen['lift']>): { x: number; y: number; w: number; h: number } {
  const w = clamp(+l.w || 0, 5, 100), h = clamp(+l.h || 0, 5, 100);
  return { w, h, x: clamp(+l.x || 0, 0, 100 - w), y: clamp(+l.y || 0, 0, 100 - h) };
}

export function plate(s: Screen): Plate {
  const w = s.w || 1600, h = s.h || 1000, tall = h > w;
  if (!s.lift) {
    const pw = tall ? 420 : 1000;
    return { sh: r1(pw * h / w), ink: [0, 0, pw, r1(pw * h / w)], side: 'right' };
  }
  const c = crop(s.lift);
  /* The lift goes to the side away from the part it was cut from, so the hole stays in view. */
  const side = s.side || (c.x + c.w / 2 > 50 ? 'left' : 'right');
  const pw = tall ? 380 : 770, ph = pw * h / w;
  const ratio = (c.w * w) / (c.h * h);
  let lw = ratio >= 1 ? 480 : 480 * Math.sqrt(ratio), lh = lw / ratio;
  const most = tall ? ph * .8 : ph * 1.06;
  if (lh > most) { lh = most; lw = lh * ratio; }
  const px = side === 'right' ? 0 : 1000 - pw, lx = side === 'right' ? 1000 - lw : 0;
  const ly = Math.max(34, ph + 56 - lh);
  const cut = [px + c.x / 100 * pw, c.y / 100 * ph, c.w / 100 * pw, c.h / 100 * ph], lift = [lx, ly, lw, lh];
  return { sh: r1(Math.max(ph, ly + lh)), ink: [px, 0, pw, ph].map(r1), cut: cut.map(r1), lift: lift.map(r1), side, beam: hull([...corners(cut), ...corners(lift)]).map(p => p.map(r1).join(',')).join(' ') };
}

const corners = ([x, y, w, h]: number[]): number[][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
/** The outline around a set of points (Andrew's monotone chain). */
function hull(pts: number[][]): number[][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: number[][]) => { const out: number[][] = []; for (const q of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); } return out.slice(0, -1); };
  return [...half(p), ...half([...p].reverse())];
}

const pc = (n: number) => `${Math.round(n * 1000) / 1000}%`;

/** One plate. words: the title and text as the renderer marks them; when: the read-out of where and when it was taken. */
export function plateHtml(s: Screen, no: number, o: { title: string; text: string; when: string; attr: string; typo?: CardTypo }): string {
  const g = plate(s), src = esc(s.src), ar = `${s.w || 1600}/${s.h || 1000}`;
  const pic = (cls: string, alt: string) => `<img class="${cls}" src="${src}" alt="${alt}" width="${s.w || ''}" height="${s.h || ''}" loading="lazy" decoding="async">`;
  const gap = 36;
  const vars = [`--sh:${g.sh}`, `--px:${pc(g.ink[0] / 10)}`, `--pw:${pc(g.ink[2] / 10)}`, `--ar:${ar}`];
  let cut = '', beam = '', lift = '';
  if (g.lift && g.cut && s.lift) {
    const c = crop(s.lift), [lx, ly, lw, lh] = g.lift, [cx, cy, cw] = g.cut;
    vars.push(`--lx:${pc(lx / 10)}`, `--ly:${pc(ly / g.sh * 100)}`, `--lw:${pc(lw / 10)}`, `--la:${r1(lw)}/${r1(lh)}`, `--mw:${lw >= lh * 2 ? '100%' : lw >= lh ? '92%' : '66%'}`,
      `--fx:${pc((cx - lx) / lw * 100)}`, `--fy:${pc((cy - ly) / lh * 100)}`, `--fs:${Math.round(cw / lw * 1000) / 1000}`,
      `--cl:${pc(g.side === 'left' ? (lw + gap) / 10 : 0)}`, `--cw:${pc((1000 - lw - gap) / 10)}`, `--dn:${pc(g.ink[3] / 10)}`);
    cut = `<i class="pl-cut" style="left:${pc(c.x)};top:${pc(c.y)};width:${pc(c.w)};height:${pc(c.h)}"></i>`;
    beam = `<svg class="pl-beam" viewBox="0 0 1000 ${g.sh}" aria-hidden="true" focusable="false"><polygon points="${g.beam}"/></svg>`;
    lift = `<div class="pl-lift"><img src="${src}" alt="" loading="lazy" decoding="async" style="width:${pc(10000 / c.w)};left:${pc(-c.x / c.w * 100)};top:${pc(-c.y / c.h * 100)}"></div>`;
  }
  return `<figure class="plate ${lift ? `lifted ${g.side}${s.print === 'straight' || s.print === 'light' ? ` ${s.print}` : ''}` : 'whole'}"${o.attr}${mergeStyle(vars.join(';'), o.typo)}>
<div class="pl-stage"><div class="pl-ink">${lift ? pic('k', esc(s.alt)) + cut + pic('c', '') : pic('c', esc(s.alt))}</div>${beam}${lift}</div>
<figcaption><span class="pl-no">Plate ${no}</span><b>${o.title}</b>${o.text ? `<span class="pl-tx">${o.text}</span>` : ''}${o.when ? `<small>${o.when}</small>` : ''}<a class="pl-open" href="${src}">See the whole screen<span class="pl-sr">: ${esc(s.title)}</span></a></figcaption>
</figure>`;
}

/** The page's own script: the lift rises out of the print the first time a plate comes into view, and a plate opens
 *  whole, in colour, in a dialog. Without it (or with reduced motion) every plate simply stands finished, and the link
 *  opens the picture. */
export const PLATES = `(function(){
  var all=[].slice.call(document.querySelectorAll('.plate'));
  if(!all.length)return;
  var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!calm&&'IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);e.target.classList.add('up')}})},{threshold:.35});
    all.forEach(function(p){if(p.classList.contains('lifted')){p.classList.add('arm');io.observe(p)}});
  }
  var d=document.createElement('dialog');
  if(!d.showModal)return;
  d.className='pl-view';
  d.innerHTML='<div class="pl-pan" tabindex="0"><img alt=""></div><div class="pl-foot"><p></p><div><button type="button" data-go="-1">← Previous</button><button type="button" data-go="1">Next →</button><button type="button" data-shut>Close</button></div></div>';
  var pan=d.querySelector('.pl-pan'),img=d.querySelector('img'),cap=d.querySelector('p'),set=[],at=0,from=null;
  function show(){
    var p=set[at],own=p.querySelector('.pl-ink img'),t=p.querySelector('figcaption b').textContent;
    img.src=own.getAttribute('src');img.alt=own.alt;pan.classList.toggle('tall',own.naturalHeight>own.naturalWidth);cap.textContent=p.querySelector('.pl-no').textContent+' · '+t;
    d.setAttribute('aria-label',t);pan.scrollLeft=0;pan.scrollTop=0;
    d.querySelectorAll('[data-go]').forEach(function(b){b.hidden=set.length<2});
  }
  function open(p){
    var page=p.closest('.sp')||document.body;
    set=[].slice.call(page.querySelectorAll('.plate'));at=set.indexOf(p);from=p.querySelector('.pl-open');
    page.appendChild(d);show();d.showModal();
  }
  function go(n){at=(at+n+set.length)%set.length;show()}
  all.forEach(function(p){
    p.querySelector('.pl-stage').addEventListener('click',function(){open(p)});
    p.querySelector('.pl-open').addEventListener('click',function(e){if(e.ctrlKey||e.metaKey||e.shiftKey)return;e.preventDefault();open(p)});
    p.classList.add('opens');
  });
  d.addEventListener('click',function(e){
    var b=e.target.closest('button');
    if(e.target===d||(b&&b.hasAttribute('data-shut')))d.close();
    else if(b)go(+b.getAttribute('data-go'));
  });
  /* The site turns pages on the arrow keys; while a plate is open they turn plates, or pan a wide one. */
  d.addEventListener('keydown',function(e){
    e.stopPropagation();
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    if(document.activeElement===pan&&pan.scrollWidth>pan.clientWidth)return;
    if(set.length>1){e.preventDefault();go(e.key==='ArrowRight'?1:-1)}
  });
  d.addEventListener('close',function(){if(from)from.focus()});
  addEventListener('hashchange',function(){from=null;if(d.open)d.close()});
})();`;
