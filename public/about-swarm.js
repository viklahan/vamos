/* Scroll-driven 3D Signal Swarm for The Catalog's About landing page.
   15,000 GPU-driven particles (3,000 in recording-light vermilion) transition from an obsidian
   monitor-dark signal field into sculpted 3D serif typography and dissolve into warm archival paper. */
import * as THREE from '/vendor/three/three.module.js';

const PARTICLE_COUNT = 15000;
const ACCENT_COUNT = 3000;

const OBSIDIAN_HEX = 0x0f1114;
const PAPER_HEX = 0xf4f2ec;
const OBSIDIAN_RGB = [15, 17, 20];
const PAPER_RGB = [244, 242, 236];
const INK_LIGHT_RGB = [237, 233, 223];
const INK_DARK_RGB = [18, 20, 23];
const MUT_LIGHT_RGB = [158, 154, 145];
const MUT_DARK_RGB = [88, 93, 100];
const LINE_DARK_RGB = [39, 43, 50];
const LINE_LIGHT_RGB = [216, 211, 198];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpRgb(a, b, t) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function detectSoftwareGl() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return { available: false, software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      available: true,
      software: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
    };
  } catch {
    return { available: false, software: true };
  }
}

/** Procedurally sample 3D serif glyph coordinates from an offscreen 2D canvas. */
function sampleTypographyTargets(owner, count, accentCount, viewWidth, viewHeight) {
  const out = new Float32Array(count * 3);
  const canvas = document.createElement('canvas');
  const cw = 1600;
  const ch = 640;
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  const words = String(owner || 'Vikrant Lahankar').trim().split(/\s+/);
  const lines = words.length >= 2
    ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')]
    : [words[0] || 'The Catalog'];

  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = lines.length > 1 ? 248 : 220;
  const fontStack = '"Instrument Serif", Georgia, serif';
  ctx.font = `400 ${fontSize}px ${fontStack}`;
  const widest = Math.max(...lines.map(l => ctx.measureText(l).width), 1);
  if (widest > cw * 0.86) {
    fontSize = Math.floor(fontSize * ((cw * 0.86) / widest));
    ctx.font = `400 ${fontSize}px ${fontStack}`;
  }

  if (lines.length === 1) {
    ctx.fillText(lines[0], cw * 0.5, ch * 0.5);
  } else {
    const lineGap = fontSize * 0.92;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.5 - lineGap * 0.48);
    ctx.fillText(lines[1], cw * 0.5, ch * 0.5 + lineGap * 0.52);
  }

  const img = ctx.getImageData(0, 0, cw, ch).data;
  const pts = [];
  const step = 3;
  for (let y = 0; y < ch; y += step) {
    for (let x = 0; x < cw; x += step) {
      const a = img[(y * cw + x) * 4 + 3];
      if (a > 72) {
        pts.push(x, y, a / 255);
      }
    }
  }

  const rand = mulberry32(18032026);
  const textSlots = count - accentCount;
  const targetW = Math.min(viewWidth * 0.82, 13.8);
  const scale = Math.min(targetW / cw, (viewHeight * 0.56) / ch);
  const yShift = viewHeight * 0.04;
  const totalPts = Math.max(1, pts.length / 3);

  for (let i = 0; i < textSlots; i++) {
    const pick = Math.floor(rand() * totalPts) * 3;
    const px = pts[pick] ?? cw * 0.5;
    const py = pts[pick + 1] ?? ch * 0.5;
    const alpha = pts[pick + 2] ?? 1;
    const jitterX = (rand() - 0.5) * step * 0.95;
    const jitterY = (rand() - 0.5) * step * 0.95;
    const wx = (px + jitterX - cw * 0.5) * scale;
    const wy = (ch * 0.5 - (py + jitterY)) * scale + yShift;
    const wz = (rand() - 0.5) * 0.44 * alpha;
    out[i * 3] = wx;
    out[i * 3 + 1] = wy;
    out[i * 3 + 2] = wz;
  }

  // Reserve the 3,000 vermilion accent particles for a refined recording-head trace
  // and subtle orbital signal dust framing the serif letterforms.
  const ribbonW = targetW * 0.96;
  const ribbonY = -(ch * 0.5) * scale * 0.86 + yShift;
  for (let j = 0; j < accentCount; j++) {
    const idx = (textSlots + j) * 3;
    const u = j / accentCount;
    if (j < accentCount * 0.58) {
      // Crisp signal baseline + micro telemetry ticks beneath the name
      const x = (rand() - 0.5) * ribbonW;
      const tick = rand() < 0.14 ? (rand() - 0.5) * 0.42 : (rand() - 0.5) * 0.045;
      out[idx] = x;
      out[idx + 1] = ribbonY + tick;
      out[idx + 2] = (rand() - 0.5) * 0.3;
    } else {
      // Sparse volumetric orbital motes around the typography perimeter
      const ang = u * Math.PI * 22 + rand() * 0.5;
      const rx = targetW * (0.44 + rand() * 0.22);
      const ry = Math.min(viewHeight * 0.34, 3.6) * (0.55 + rand() * 0.65);
      out[idx] = Math.cos(ang) * rx;
      out[idx + 1] = Math.sin(ang) * ry + yShift;
      out[idx + 2] = -0.6 - rand() * 2.8;
    }
  }

  return out;
}

/** Build Act I (Signal Field), Act III (Page-Anchor Morph), seeds, and accent flags. */
function buildParticleFields(count, accentCount, viewWidth, viewHeight) {
  const swarmPos = new Float32Array(count * 3);
  const pagePos = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const accents = new Float32Array(count);

  const rand = mulberry32(20261219);
  const textSlots = count - accentCount;
  const spreadX = Math.max(viewWidth * 0.72, 9.5);
  const spreadY = Math.max(viewHeight * 0.62, 5.4);

  for (let i = 0; i < count; i++) {
    const isAccent = i >= textSlots;
    accents[i] = isAccent ? 1.0 : 0.0;

    // Act I: 3D multi-site telemetry field + curved depth ribbons + fault seam
    let sx, sy, sz;
    if (isAccent) {
      // 3,000 vermilion fault-cluster particles tracing a dramatic curved depth seam
      const t = (rand() - 0.5) * 2.0;
      const band = rand() < 0.72;
      if (band) {
        sx = t * spreadX * 0.92;
        sy = Math.sin(t * 2.8) * 1.15 + (rand() - 0.5) * 0.85;
        sz = Math.cos(t * 2.1) * 1.9 + (rand() - 0.5) * 1.6 - 0.6;
      } else {
        const theta = rand() * Math.PI * 2;
        const r = 1.8 + rand() * spreadX * 0.55;
        sx = Math.cos(theta) * r;
        sy = (rand() - 0.5) * spreadY * 1.1;
        sz = Math.sin(theta) * 3.4 - 1.2;
      }
    } else {
      const layer = rand();
      if (layer < 0.58) {
        // Curved cylindrical telemetry grid shells (echoing camera arrays across sites)
        const col = Math.floor(rand() * 44) / 44;
        const row = Math.floor(rand() * 18) / 18;
        const angle = (col - 0.5) * Math.PI * 1.18 + (rand() - 0.5) * 0.045;
        const radius = 8.4 + Math.floor(rand() * 3) * 1.7 + (rand() - 0.5) * 0.45;
        sx = Math.sin(angle) * radius * 0.95;
        sy = (row - 0.5) * spreadY * 1.38 + (rand() - 0.5) * 0.22;
        sz = Math.cos(angle) * radius - 9.4;
      } else {
        // Volumetric ambient signal cloud for rich foreground/background parallax
        sx = (rand() - 0.5) * spreadX * 2.1;
        sy = (rand() - 0.5) * spreadY * 1.65;
        sz = (rand() - 0.5) * 11.5 - 1.5;
      }
    }

    swarmPos[i * 3] = sx;
    swarmPos[i * 3 + 1] = sy;
    swarmPos[i * 3 + 2] = sz;

    // Act III: Morph-to-page layout anchors
    // Left 60% settles toward editorial hero typography column; right 40% echoes the 3-lane career scrubber.
    let px, py, pz;
    if (!isAccent && rand() < 0.68) {
      // Left editorial column ink dispersion
      px = -spreadX * (0.04 + rand() * 0.52);
      py = (rand() - 0.5) * spreadY * 0.92;
      pz = 1.4 + rand() * 3.2;
    } else {
      // Right-hand career scrubber lanes + vertical recording-head line
      const lane = Math.floor(rand() * 3);
      const laneY = (1 - lane) * 0.85;
      if (isAccent && rand() < 0.42) {
        // Vertical red playhead line
        px = spreadX * 0.41 + (rand() - 0.5) * 0.14;
        py = (rand() - 0.5) * 2.7;
        pz = 1.2 + rand() * 2.2;
      } else {
        px = spreadX * (0.08 + rand() * 0.42);
        py = laneY + (rand() - 0.5) * 0.36;
        pz = 1.1 + rand() * 2.6;
      }
    }

    pagePos[i * 3] = px;
    pagePos[i * 3 + 1] = py;
    pagePos[i * 3 + 2] = pz;

    // Per-particle seed: stagger, size weight, phase, shatter spin direction
    seeds[i * 4] = rand();
    seeds[i * 4 + 1] = 0.55 + rand() * 1.15;
    seeds[i * 4 + 2] = rand() * Math.PI * 2;
    seeds[i * 4 + 3] = rand() < 0.5 ? -1.0 : 1.0;
  }

  return { swarmPos, pagePos, seeds, accents };
}

/** Subtle architectural horizon arcs and recording-axis frame in obsidian mode. */
function buildCalibrationRig() {
  const verts = [];
  const segs = 96;
  const radii = [5.8, 8.6];
  for (const r of radii) {
    for (let i = 0; i < segs; i++) {
      const a0 = -Math.PI * 0.42 + (i / segs) * Math.PI * 0.84;
      const a1 = -Math.PI * 0.42 + ((i + 1) / segs) * Math.PI * 0.84;
      verts.push(
        Math.sin(a0) * r, -2.9, Math.cos(a0) * r - 9.2,
        Math.sin(a1) * r, -2.9, Math.cos(a1) * r - 9.2,
        Math.sin(a0) * r, 2.9, Math.cos(a0) * r - 9.2,
        Math.sin(a1) * r, 2.9, Math.cos(a1) * r - 9.2,
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0x3b4049,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  return new THREE.LineSegments(geo, mat);
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTypePos;
  attribute vec3 aPagePos;
  attribute vec4 aSeed;
  attribute float aAccent;

  uniform float uTime;
  uniform float uProgress;
  uniform float uThemeMix;
  uniform float uPixelRatio;
  uniform vec3 uPointer;
  uniform float uPointerStrength;
  uniform vec3 uPulseOrigin;
  uniform float uPulseAge;

  varying float vAccent;
  varying float vThemeMix;
  varying float vEnergy;
  varying float vAlpha;

  void main() {
    float stagger = aSeed.x;
    float sizeW = aSeed.y;
    float phase = aSeed.z;
    float spinDir = aSeed.w;

    // Staggered phase 1: Signal Field -> Sculpted 3D Typography
    float t1 = smoothstep(0.05 + stagger * 0.14, 0.40 + stagger * 0.14, uProgress);
    // Staggered phase 2: Typography -> Shatter into Page Anchors
    float t2 = smoothstep(0.58 + stagger * 0.12, 0.90 + stagger * 0.10, uProgress);

    // Base morph between formations
    vec3 pos = mix(position, aTypePos, t1);

    // Expressive 3D spiral/vortex arc during coalesce (Act I -> Act II)
    float coalesceArc = sin(t1 * 3.14159265);
    float swirlA = coalesceArc * (1.25 + stagger * 1.4) * spinDir;
    float cs = cos(swirlA * 0.35);
    float sn = sin(swirlA * 0.35);
    vec2 rotXY = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
    pos.xy = mix(pos.xy, rotXY, coalesceArc * 0.42);
    pos.z += coalesceArc * (1.2 * sin(phase + uTime * 0.7));

    // Shatter-to-page trajectory (Act II -> Act III)
    vec3 pageTarget = aPagePos;
    float shatterArc = sin(t2 * 3.14159265);
    vec3 burstDir = normalize(vec3(
      cos(phase) * 0.85,
      sin(phase * 1.3) * 0.65,
      0.55 + stagger * 0.85
    ));
    pos = mix(pos, pageTarget, t2);
    pos += burstDir * shatterArc * (1.55 + stagger * 1.45);

    // Organic signal drift (stronger in signal field, calm & crisp in typography)
    float typeLock = t1 * (1.0 - t2);
    float driftAmp = mix(0.24, 0.018, typeLock);
    pos.x += sin(uTime * 0.65 + phase + pos.y * 0.4) * driftAmp;
    pos.y += cos(uTime * 0.55 + phase * 1.3 + pos.x * 0.35) * driftAmp;
    pos.z += sin(uTime * 0.45 + phase * 0.7) * driftAmp * 1.4;

    // Periodic recording-gap fault wave across the opening signal field
    float waveX = mod(uTime * 2.6, 26.0) - 13.0;
    float faultBand = exp(-pow((pos.x - waveX) * 0.65, 2.0)) * (1.0 - typeLock * 0.72) * (1.0 - t2);
    pos.z += faultBand * (0.35 + aAccent * 0.55);

    // Interactive pointer fracture & swirl (works across both Signal Field and 3D Name)
    vec3 toPart = pos - uPointer;
    float pDist = length(toPart.xy);
    float pRadius = mix(2.85, 1.95, typeLock);
    float pInfluence = smoothstep(pRadius, 0.0, pDist) * uPointerStrength * (1.0 - t2 * 0.7);
    vec2 away = pDist > 0.001 ? (toPart.xy / pDist) : vec2(cos(phase), sin(phase));
    vec2 tangent = vec2(-away.y, away.x) * spinDir;
    pos.xy += (away * 1.15 + tangent * 0.65) * pInfluence;
    pos.z += (0.95 + stagger * 0.9) * pInfluence;

    // Click / button radial diagnostic shockwave
    float pulseWave = 0.0;
    if (uPulseAge < 2.2) {
      float ringR = uPulseAge * 9.5;
      float dOrigin = length(pos.xy - uPulseOrigin.xy);
      float ring = exp(-pow((dOrigin - ringR) * 1.15, 2.0)) * (1.0 - smoothstep(1.1, 2.2, uPulseAge));
      vec2 radial = dOrigin > 0.001 ? ((pos.xy - uPulseOrigin.xy) / dOrigin) : vec2(1.0, 0.0);
      pos.xy += radial * ring * 0.62;
      pos.z += ring * 1.15;
      pulseWave = ring;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depthScale = 24.0 / max(2.2, -mvPosition.z);
    float baseSize = mix(1.85, 1.55, typeLock) * sizeW;
    baseSize += aAccent * 0.35 + pInfluence * 1.35 + pulseWave * 1.1;
    // Slightly refine point radius as it resolves into archival paper ink
    baseSize *= mix(1.0, 0.78, uThemeMix);
    gl_PointSize = clamp(baseSize * depthScale * uPixelRatio, 1.2, 13.0);

    // Alpha: crisp throughout Acts I & II, gently dissolving into paper in late Act III
    float depthFade = smoothstep(-22.0, -4.0, mvPosition.z);
    float endFade = 1.0 - smoothstep(0.84, 0.99, uProgress);
    vAlpha = depthFade * endFade * mix(0.86, 0.96, typeLock);
    vAccent = clamp(aAccent + pInfluence * 0.65 + pulseWave * 0.85 + faultBand * aAccent * 0.5, 0.0, 1.0);
    vThemeMix = uThemeMix;
    vEnergy = clamp(pInfluence + pulseWave + faultBand * 0.6, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying float vAccent;
  varying float vThemeMix;
  varying float vEnergy;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Soft luminous core in obsidian dark; crisp matte archival ink stipple in paper light
    float softEdge = smoothstep(0.5, mix(0.10, 0.24, vThemeMix), d);

    vec3 darkPrimary = vec3(0.929, 0.914, 0.875);   // #ede9df warm parchment signal
    vec3 darkAccent  = vec3(0.898, 0.302, 0.184);   // #e54d2f recording-light vermilion
    vec3 paperPrimary = vec3(0.071, 0.078, 0.090);  // #121417 archival charcoal ink
    vec3 paperAccent  = vec3(0.784, 0.220, 0.122);  // #c8381f editorial red

    vec3 primaryCol = mix(darkPrimary, paperPrimary, vThemeMix);
    vec3 accentCol  = mix(darkAccent, paperAccent, vThemeMix);
    vec3 col = mix(primaryCol, accentCol, vAccent);

    // Subtle specular highlight in dark mode when fractured or pulsed
    col += (1.0 - vThemeMix) * vEnergy * vec3(0.14, 0.05, 0.03);

    float alpha = softEdge * vAlpha * mix(0.92, 0.72, vThemeMix);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function initAboutSwarm() {
  const about = document.getElementById('about');
  const runway = document.getElementById('swarm-runway');
  const mount = document.getElementById('swarm-canvas-wrap');
  const bodyWrap = document.getElementById('about-body');
  const beat1 = document.getElementById('swarm-beat-1');
  const beat2 = document.getElementById('swarm-beat-2');
  const progressFill = document.getElementById('swarm-progress-fill');
  const cue = document.getElementById('swarm-cue');
  const skipBtn = document.getElementById('swarm-skip');
  const pulseBtn = document.getElementById('swarm-pulse');
  const replayBtn = document.getElementById('swarm-replay');
  const bar = document.querySelector('header.bar');

  if (!about || !runway || !mount || !bodyWrap) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const glProbe = detectSoftwareGl();

  if (prefersReduced || !glProbe.available) {
    about.classList.add('swarm-disabled');
    return;
  }

  const isSoftwareGl = glProbe.software;
  about.classList.add('swarm-active');

  // Sync sticky top offset with actual header height
  const syncBarHeight = () => {
    const h = bar ? Math.round(bar.getBoundingClientRect().height) : 57;
    about.style.setProperty('--bar-h', `${h}px`);
    return h;
  };
  let barH = syncBarHeight();

  // Three.js scene setup
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(OBSIDIAN_HEX);
  const darkColor = new THREE.Color(OBSIDIAN_HEX);
  const paperColor = new THREE.Color(PAPER_HEX);
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2(OBSIDIAN_HEX, 0.032);

  const width = Math.max(1, mount.clientWidth || window.innerWidth);
  const height = Math.max(1, mount.clientHeight || (window.innerHeight - barH));
  const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 80);
  camera.position.set(0, 0, 12.6);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
  } catch {
    about.classList.remove('swarm-active');
    about.classList.add('swarm-disabled');
    return;
  }

  const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  renderer.domElement.className = 'swarm-canvas';
  mount.appendChild(renderer.domElement);

  const visibleSizeAt = (zDist) => {
    const vH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * zDist;
    return { vW: vH * camera.aspect, vH };
  };

  let { vW, vH } = visibleSizeAt(10.6);
  const owner = runway.dataset.owner || 'Vikrant Lahankar';
  const { swarmPos, pagePos, seeds, accents } = buildParticleFields(PARTICLE_COUNT, ACCENT_COUNT, vW, vH);
  const typePos = sampleTypographyTargets(owner, PARTICLE_COUNT, ACCENT_COUNT, vW, vH);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(swarmPos, 3));
  geometry.setAttribute('aTypePos', new THREE.BufferAttribute(typePos, 3));
  geometry.setAttribute('aPagePos', new THREE.BufferAttribute(pagePos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aAccent', new THREE.BufferAttribute(accents, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 30);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uThemeMix: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uPointer: { value: new THREE.Vector3(99, 99, 0) },
      uPointerStrength: { value: 0 },
      uPulseOrigin: { value: new THREE.Vector3(0, 0, 0) },
      uPulseAge: { value: 10 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  const rig = buildCalibrationRig();
  scene.add(rig);

  // Re-sample typography once Instrument Serif finishes loading
  const refreshTypeTargets = () => {
    const dims = visibleSizeAt(10.6);
    const updated = sampleTypographyTargets(owner, PARTICLE_COUNT, ACCENT_COUNT, dims.vW, dims.vH);
    const attr = geometry.getAttribute('aTypePos');
    attr.array.set(updated);
    attr.needsUpdate = true;
  };
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refreshTypeTargets);
  }

  // Reusable math helpers (zero GC inside tick)
  const _ndc = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const pointerWorld = new THREE.Vector3(0, 0, 0);
  const dampedPointer = new THREE.Vector3(0, 0, 0);
  const pointerNdc = { x: 0, y: 0, active: false };
  let targetPointerStrength = 0;
  let dampedPointerStrength = 0;

  let targetProgress = 0;
  let dampedProgress = 0;
  let pulseAge = 10;
  let camX = 0;
  let camY = 0;
  let camZ = 12.6;

  let running = false;
  let contextLost = false;
  let frameId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  const isAboutActive = () => about.classList.contains('on');

  const computeScrollProgress = () => {
    if (!isAboutActive()) return 1;
    const rect = runway.getBoundingClientRect();
    const travel = Math.max(1, runway.offsetHeight - (window.innerHeight - barH));
    const scrolled = -(rect.top - barH);
    return clamp01(scrolled / travel);
  };

  const applyThemeTone = (themeMix, progress) => {
    if (!isAboutActive()) {
      clearHeaderTone();
      return;
    }

    const bgStr = lerpRgb(OBSIDIAN_RGB, PAPER_RGB, themeMix);
    const inkStr = lerpRgb(INK_LIGHT_RGB, INK_DARK_RGB, themeMix);
    const mutStr = lerpRgb(MUT_LIGHT_RGB, MUT_DARK_RGB, themeMix);
    const lineStr = lerpRgb(LINE_DARK_RGB, LINE_LIGHT_RGB, themeMix);

    if (bar) {
      bar.style.setProperty('--bg', bgStr);
      bar.style.setProperty('--ink', inkStr);
      bar.style.setProperty('--mut', mutStr);
      bar.style.setProperty('--line', lineStr);
    }
    about.style.setProperty('--swarm-bg', bgStr);
    about.style.setProperty('--swarm-ink', inkStr);
    about.style.setProperty('--swarm-mut', mutStr);
    about.style.setProperty('--swarm-line', lineStr);

    // Beat 1 visible during Act I (Signal Field)
    if (beat1) {
      const b1 = (1 - smoothstep(0.14, 0.28, progress));
      beat1.style.opacity = b1.toFixed(3);
      beat1.style.transform = `translate3d(0, ${(-progress * 28).toFixed(1)}px, 0)`;
      beat1.style.visibility = b1 < 0.01 ? 'hidden' : 'visible';
    }

    // Beat 2 visible during Act II (Sculpted 3D Name)
    if (beat2) {
      const b2In = smoothstep(0.27, 0.41, progress);
      const b2Out = 1 - smoothstep(0.60, 0.74, progress);
      const b2 = b2In * b2Out;
      beat2.style.opacity = b2.toFixed(3);
      beat2.style.transform = `translate3d(0, ${((1 - b2In) * 18 - (1 - b2Out) * 20).toFixed(1)}px, 0)`;
      beat2.style.visibility = b2 < 0.01 ? 'hidden' : 'visible';
    }

    // Bottom dock fades out once resolved into the page
    const dock = runway.querySelector('.swarm-dock');
    if (dock) {
      const dockAlpha = 1 - smoothstep(0.82, 0.96, progress);
      dock.style.opacity = dockAlpha.toFixed(3);
      dock.style.pointerEvents = dockAlpha < 0.08 ? 'none' : 'auto';
    }

    if (progressFill) {
      progressFill.style.transform = `scaleX(${clamp01(progress).toFixed(4)})`;
    }

    if (cue) {
      cue.textContent = progress < 0.25
        ? 'Scroll to coalesce'
        : progress < 0.62
          ? 'Move cursor to fracture · scroll on'
          : 'Resolving into page';
    }

    // Smoothly elevate the real editorial About hero as the swarm morphs into paper
    const heroReveal = smoothstep(0.76, 0.97, progress);
    bodyWrap.style.opacity = (0.15 + 0.85 * heroReveal).toFixed(3);
    bodyWrap.style.transform = `translate3d(0, ${((1 - heroReveal) * 26).toFixed(1)}px, 0)`;
  };

  function clearHeaderTone() {
    if (!bar) return;
    bar.style.removeProperty('--bg');
    bar.style.removeProperty('--ink');
    bar.style.removeProperty('--mut');
    bar.style.removeProperty('--line');
  }

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!running) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function stopLoop() {
    running = false;
    cancelAnimationFrame(frameId);
    clearTimeout(frameId);
  }

  function startLoop() {
    if (running || contextLost || !isAboutActive()) return;
    running = true;
    lastTime = performance.now();
    tick();
  }

  function triggerPulse(worldX = 0, worldY = 0) {
    material.uniforms.uPulseOrigin.value.set(worldX, worldY, 0);
    pulseAge = 0;
    startLoop();
  }

  function tick() {
    if (!running || contextLost) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    targetProgress = computeScrollProgress();
    dampedProgress = THREE.MathUtils.damp(dampedProgress, targetProgress, 7.5, dt);
    if (Math.abs(dampedProgress - targetProgress) < 0.0004) dampedProgress = targetProgress;

    // Auto-pause once scrolled completely past the runway so reading costs 0% GPU/CPU
    const pastRunway = window.scrollY > runway.offsetTop + runway.offsetHeight + 120;
    if (!isAboutActive() || (pastRunway && dampedProgress >= 0.998 && pulseAge > 2.3)) {
      applyThemeTone(1, 1);
      stopLoop();
      return;
    }

    const themeMix = smoothstep(0.64, 0.95, dampedProgress);

    // Camera choreography: wide signal field -> intimate typography -> glide into paper
    const targetZ = dampedProgress < 0.55
      ? THREE.MathUtils.lerp(12.6, 10.6, smoothstep(0.0, 0.55, dampedProgress))
      : THREE.MathUtils.lerp(10.6, 7.2, smoothstep(0.55, 1.0, dampedProgress));
    const targetCamX = pointerNdc.active ? pointerNdc.x * 0.62 * (1 - themeMix * 0.7) : 0;
    const targetCamY = pointerNdc.active ? pointerNdc.y * 0.42 * (1 - themeMix * 0.7) : 0;

    camX = THREE.MathUtils.damp(camX, targetCamX, 4.5, dt);
    camY = THREE.MathUtils.damp(camY, targetCamY, 4.5, dt);
    camZ = THREE.MathUtils.damp(camZ, targetZ, 5.5, dt);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(0, 0, 0);

    // Unproject pointer onto z = 0 focal plane
    if (pointerNdc.active) {
      _ndc.set(pointerNdc.x, pointerNdc.y, 0.5).unproject(camera);
      _rayDir.copy(_ndc).sub(camera.position).normalize();
      const dist = -camera.position.z / (_rayDir.z || -0.0001);
      pointerWorld.copy(camera.position).addScaledVector(_rayDir, dist);
    }

    dampedPointer.x = THREE.MathUtils.damp(dampedPointer.x, pointerWorld.x, 12, dt);
    dampedPointer.y = THREE.MathUtils.damp(dampedPointer.y, pointerWorld.y, 12, dt);
    dampedPointerStrength = THREE.MathUtils.damp(dampedPointerStrength, targetPointerStrength, 6.5, dt);
    if (!pointerNdc.active) targetPointerStrength = 0;

    if (pulseAge < 3.0) pulseAge += dt;

    // Update GPU uniforms & atmosphere
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uProgress.value = dampedProgress;
    material.uniforms.uThemeMix.value = themeMix;
    material.uniforms.uPointer.value.copy(dampedPointer);
    material.uniforms.uPointerStrength.value = dampedPointerStrength;
    material.uniforms.uPulseAge.value = pulseAge;

    bgColor.copy(darkColor).lerp(paperColor, themeMix);
    scene.background = bgColor;
    scene.fog.color.copy(bgColor);
    rig.material.opacity = 0.22 * (1 - smoothstep(0.35, 0.75, dampedProgress));
    rig.rotation.y = Math.sin(elapsed * 0.14) * 0.06;

    applyThemeTone(themeMix, dampedProgress);
    renderer.render(scene, camera);

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  }

  // Event listeners
  const updatePointerFromClient = (clientX, clientY) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    pointerNdc.active = true;
    targetPointerStrength = 1.0;
    startLoop();
  };

  runway.addEventListener('pointermove', (e) => {
    updatePointerFromClient(e.clientX, e.clientY);
  }, { passive: true });

  runway.addEventListener('pointerleave', () => {
    pointerNdc.active = false;
    targetPointerStrength = 0;
  }, { passive: true });

  runway.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    updatePointerFromClient(e.clientX, e.clientY);
    triggerPulse(pointerWorld.x, pointerWorld.y);
  });

  if (pulseBtn) {
    pulseBtn.addEventListener('click', () => triggerPulse(0, 0));
  }

  if (skipBtn) {
    skipBtn.addEventListener('click', () => {
      const dest = Math.max(0, bodyWrap.offsetTop - barH + 8);
      window.scrollTo({ top: dest, behavior: 'smooth' });
    });
  }

  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      triggerPulse(0, 0);
    });
  }

  window.addEventListener('scroll', () => {
    if (!isAboutActive()) return;
    const nextP = computeScrollProgress();
    if (nextP < 0.995 || dampedProgress < 0.995) {
      startLoop();
    } else {
      applyThemeTone(1, 1);
    }
  }, { passive: true });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      barH = syncBarHeight();
      const w = Math.max(1, mount.clientWidth || window.innerWidth);
      const h = Math.max(1, mount.clientHeight || (window.innerHeight - barH));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      refreshTypeTargets();
      if (isAboutActive()) startLoop();
    }, 120);
  });

  // React to Catalog spread switching (#about <-> #contents <-> project spreads)
  const syncSpreadState = () => {
    if (isAboutActive()) {
      const p = computeScrollProgress();
      dampedProgress = p;
      targetProgress = p;
      applyThemeTone(smoothstep(0.64, 0.95, p), p);
      startLoop();
    } else {
      stopLoop();
      clearHeaderTone();
    }
  };
  window.addEventListener('hashchange', () => {
    // Allow Catalog's own hashchange handler to toggle .on first
    requestAnimationFrame(syncSpreadState);
  });

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    stopLoop();
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    syncSpreadState();
  });

  // Clean startup
  syncSpreadState();
  // Fire a subtle initial welcome ripple shortly after mount
  window.setTimeout(() => {
    if (isAboutActive() && dampedProgress < 0.25) triggerPulse(0, 0);
  }, 450);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAboutSwarm, { once: true });
} else {
  initAboutSwarm();
}
