/* Vamos brand identity: 4 selectable vector logo marks and build version metadata.
   Every mark uses currentColor + --logo-acc (signal yellow) so it adapts crisply to dark surfaces,
   archival paper pages, favicons, and static dist/ builds. */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type VamosLogoId = 'aperture' | 'folio' | 'seal' | 'signal';

export interface VamosLogoSample {
  id: VamosLogoId;
  name: string;
  tagline: string;
  /** Inner SVG paths for a 32x32 viewBox. */
  inner: string;
}

export const VAMOS_LOGOS: readonly VamosLogoSample[] = [
  {
    id: 'aperture',
    name: 'Aperture V',
    tagline: 'Precision chevron with yellow signal cut & proof hairline',
    inner: `<rect x="2" y="2" width="28" height="28" rx="6.5" fill="none" stroke="currentColor" stroke-opacity=".22" stroke-width="1.25"/>
<path d="M7.5 9.2L15.1 24h2.1L24.5 9.2h-3.4l-5.05 10.65L11 9.2H7.5z" fill="currentColor"/>
<path d="M18.6 9.2L14.9 17.2l2.15 1.1L21.9 9.2h-3.3z" fill="var(--logo-acc,#eab308)"/>
<circle cx="24.2" cy="22.8" r="1.75" fill="var(--logo-acc,#eab308)"/>`,
  },
  {
    id: 'folio',
    name: 'Archival Folio',
    tagline: 'Open two-page catalog spread folded along a yellow spine',
    inner: `<path d="M4.5 8.5L15 11.8v13.4L4.5 21.8V8.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
<path d="M27.5 8.5L17 11.8v13.4l10.5-3.4V8.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
<path d="M16 7.5v18.2" stroke="var(--logo-acc,#eab308)" stroke-width="2.2" stroke-linecap="round"/>
<path d="M8 13.4l4 1.2M8 16.8l4 1.2M24 13.4l-4 1.2" stroke="currentColor" stroke-opacity=".55" stroke-width="1.35" stroke-linecap="round"/>`,
  },
  {
    id: 'seal',
    name: 'Monogram Seal',
    tagline: 'Printer crop-mark square with serif-cut V and yellow rule',
    inner: `<path d="M4 9V4h5M23 4h5v5M28 23v5h-5M9 28H4v-5" fill="none" stroke="currentColor" stroke-opacity=".48" stroke-width="1.5" stroke-linecap="round"/>
<path d="M9.4 9.5h3.5l3.2 9.4 3.2-9.4h3.3L17.4 23h-2.7L9.4 9.5z" fill="currentColor"/>
<path d="M10.5 25.2h11" stroke="var(--logo-acc,#eab308)" stroke-width="2" stroke-linecap="round"/>`,
  },
  {
    id: 'signal',
    name: 'Signal Vector',
    tagline: 'Converging live signal traces locking onto a yellow node',
    inner: `<path d="M5.5 8.5L16 24.2 26.5 8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M10.8 8.5L16 16.4 21.2 8.5" fill="none" stroke="var(--logo-acc,#eab308)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="16" cy="24.2" r="2.6" fill="var(--logo-acc,#eab308)"/>
<circle cx="5.5" cy="8.5" r="1.4" fill="currentColor"/>
<circle cx="26.5" cy="8.5" r="1.4" fill="currentColor"/>`,
  },
] as const;

export function getVamosLogo(id?: string): VamosLogoSample {
  return VAMOS_LOGOS.find(l => l.id === id) || VAMOS_LOGOS[0];
}

export function renderVamosLogoSvg(id: VamosLogoId = 'aperture', size = 24, cls = 'vamos-mark'): string {
  const logo = getVamosLogo(id);
  return `<svg class="${cls}" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" focusable="false">${logo.inner}</svg>`;
}

/** Standalone SVG file string (for favicons or static dist/img/vamos-logo.svg). */
export function standaloneLogoSvg(id: VamosLogoId = 'aperture'): string {
  const logo = getVamosLogo(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" style="color:#1c1917;--logo-acc:#eab308">${logo.inner}</svg>\n`;
}

export interface ProjectLogoSample {
  id: string;
  name: string;
  tagline: string;
  src: string;
  alt: string;
}

export const PROJECT_LOGOS: Readonly<Record<string, readonly ProjectLogoSample[]>> = {
  donut: [
    {
      id: 'optic',
      name: 'Optic Torus',
      tagline: 'Cream torus ring with rose-glaze scanning arc and viewfinder reticle',
      src: 'img/logo-donut-optic.svg',
      alt: 'DONUT logo: a cream camera-lens torus with a rose-pink scanning arc and optical reticle inside a dark espresso tile',
    },
    {
      id: 'box',
      name: 'Detection Frame',
      tagline: 'Rose-glazed ring locked inside a crisp YOLO bounding-box reticle',
      src: 'img/logo-donut-box.svg',
      alt: 'DONUT logo: a rose-pink ring framed inside white object-detection bounding-box corners on an espresso tile',
    },
    {
      id: 'glaze',
      name: 'Glaze Aperture',
      tagline: 'Wavy rose glaze with frame-tick sprinkles around a dark optical aperture',
      src: 'img/logo-donut-glaze.svg',
      alt: 'DONUT logo: a stylized ring dipped in wavy rose-pink glaze with geometric sprinkles and an aperture center on a dark tile',
    },
    {
      id: 'edge',
      name: 'Edge Core',
      tagline: 'Architectural double torus enclosing a rose GPU silicon die with bus traces',
      src: 'img/logo-donut-edge.svg',
      alt: 'DONUT logo: a cream ring connected by eight radial pins to a rose-pink edge processor core inside a dark tile',
    },
  ],
  gooner: [
    {
      id: 'monogram',
      name: 'Matchday GG',
      tagline: 'Condensed cream and floodlight-gold GG monogram with diagonal sash & crop ticks',
      src: 'img/logo-gooner-monogram.svg',
      alt: 'Gooner Graphics logo: an interlocking cream and floodlight-gold GG monogram with crop marks on an oxblood tile',
    },
    {
      id: 'ticket',
      name: 'Turnstile Stub',
      tagline: 'Angled matchday stub with perforated tear-line, gold rule, and GG block stamp',
      src: 'img/logo-gooner-ticket.svg',
      alt: 'Gooner Graphics logo: an angled cream matchday ticket stub stamped with crimson GG lettering on an oxblood tile',
    },
    {
      id: 'pitch',
      name: 'Tactical Pitch',
      tagline: 'Overhead minimalist chalk pitch with a floodlight-gold tactical triangle',
      src: 'img/logo-gooner-pitch.svg',
      alt: 'Gooner Graphics logo: crisp white pitch lines with a floodlight-gold tactical formation triangle on a crimson tile',
    },
    {
      id: 'floodlight',
      name: 'Floodlight Tower',
      tagline: 'Stadium night-match lamp bank projecting angular gold beams over a poster horizon',
      src: 'img/logo-gooner-floodlight.svg',
      alt: 'Gooner Graphics logo: a glowing stadium floodlight tower casting golden beams on an oxblood tile',
    },
  ],
};

export interface BuildVersionInfo {
  version: string;
  commit: string;
  label: string;
}

const PKG_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

let cachedVersion: BuildVersionInfo | null = null;

/** Read package.json version + short git hash (if in a git checkout) for desk & static colophons. */
export function getBuildVersion(root = PKG_ROOT): BuildVersionInfo {
  if (cachedVersion && root === PKG_ROOT) return cachedVersion;
  let version = '0.1.0';
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: string };
    if (pkg.version) version = pkg.version;
  } catch { /* fallback to default */ }
  let commit = '';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8').trim();
  } catch { /* not a git checkout */ }
  const info: BuildVersionInfo = {
    version,
    commit,
    label: commit ? `v${version} (${commit})` : `v${version}`,
  };
  if (root === PKG_ROOT) cachedVersion = info;
  return info;
}
