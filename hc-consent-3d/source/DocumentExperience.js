/**
 * DocumentExperience — painterly 3D document envelope: wax-sealed flap opens, the sheet flutters out (Three.js + GSAP)
 *
 *   const exp = new EnvelopeExperience(containerEl, { assetBase: './assets/' });
 *   await exp.ready;            // textures + geometry loaded, sealed state rendered
 *   exp.play();                 // same as clicking the envelope
 *   exp.reset();                // back to the sealed state
 *   exp.seek(2.4);              // jump to a time (seconds, 0 … 4.5)
 *   exp.exportPNGSequence({ fps: 30 })   // RGBA PNG sequence (zip)
 *   exp.exportWebM({ fps: 30 })          // VP9 + alpha WebM
 *
 * The canvas is fully transparent outside the objects (alpha = 0) so the
 * component can sit on any page background.
 */
import * as THREE from 'three';
import { PaperSound } from './paper-sound.js';
import { gsap } from 'gsap';

// ---------------------------------------------------------------- defaults
export const DEFAULTS = {
  assetBase: './assets/',
  assets: null,              // optional map { 'envelope_flap.jpg': url, ... } (e.g. data-URLs)
  clickToPlay: true,
  orbit: true,               // drag = rotate, wheel / pinch = zoom, double-click = reset view
  zoomRange: [0.3, 2.6],
  pixelRatioCap: 2,
  shadowMapSize: 4096,
  fov: 16,
  // framing: fraction of the viewport the envelope / the unfolded letter occupies
  envelopeFill: 0.78,
  letterFill: 0.92,
  // timing (seconds). Whole sequence ≈ 4.5 s; click starts at `crack`.
  timing: {
    flap: 0.50, flapDur: 0.95,          // click -> flap opens right away, seal travels with it
    loosen: 1.08,                       // as the flap clears, the sheet lifts a finger's width in the mouth
    extract: 1.48, extractDur: 1.10,    // one pull: sheet up, envelope down, together (two hands parting)
    present: 2.58, presentDur: 1.30,    // sheet drifts to the centre and settles flat
    envRest: 2.80, envRestDur: 1.45,    // envelope settles behind, offset right and tilted
    end: 4.70,
  },
  docPeek: 0.075,            // how far the resting sheet stands above the front panel's edge (world units)
  // paper sound when the presented sheet is pressed and flaps (synthesised, no audio files)
  sound: true, soundVolume: 0.55,
  // physical feel
  flapBend: 0.32,            // max lag (rad) of the flap tip while it swings open
  letterBend: 0.42,          // max lag (rad) of the letter panel ends while unfolding
  envRest: { x: 0.78, y: -0.5, rot: -0.16 },
  sealScale: 0.86,
  seal: true,                // false: no wax seal (glued flap)
  // 'swing' = the flap swings open from the click (sealed variant); 'peel' = a glued flap: the tip resists and
  // curls up first, then lets go and the flap springs open
  flapStyle: 'swing',
  // glued flap: the glue lets go from the LEFT corner first and the detaching line travels slowly to the right
  // (front width = how soft that line is); then the free flap swings open
  peel: { lift: 0.095, len: 0.62, dur: 1.25, curl: 1.7, front: 0.32, swing: 0.95 },
  extractSpeed: 0.72,       // glued variant: pull duration as a fraction of the sealed one (faster slide out)
  flapGap: null,             // gap between the closed flap and the envelope (null: 0.02 sealed, 0.0035 glued = lies flush)
  flutter: 0.2,
  // handwritten signature 'Emma Hudson': exact letter shapes from the supplied image, written on in pen order
  // (assets/signature_time.png: R,G = when the pen reaches each pixel, B = ink). Placed over the (서명) mark, document px.
  signature: { image: 'signature_time.png', center: [1598, 2236], width: 380, ink: '#1f2858', duration: 2.6 },
  onSigned: null,
  pressToFlap: true,       // press / tap the sheet: it flaps (whole sheet), then settles
  pressFlap: 0.34,         // how far it flaps (world units; sheet is 2.2 wide)          // flutter amplitude (world units) while the sheet comes out   // where the envelope settles behind the open letter (offset right, tilted ~9°)
  waxThickness: 0.032,       // world units at the rim crest (envelope width = 3)
  waxTint: 0xffffff,         // albedo multiplier (calibrated against the photo)
  lightIntensity: 1.0,       // overall exposure multiplier
  shadowStrength: 0.62,
  onStateChange: null,       // (state) => void   'idle' | 'playing' | 'done'
};

// ---------------------------------------------------------------- helpers
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
/** fold ramp: a "box" crease (paper wrapped around a stack) instead of a round tube */
const boxRamp = (u) => 0.5 * smooth(0, 0.14, u) + 0.5 * smooth(0.86, 1, u);

/**
 * Integrate a folding paper strip.
 * s: arc length from the hinge. φ(s) = θ·ramp(s/La) inside the crease, then θ + κ·((s-La)/(L-La))^1.35
 * Returns arrays U (along original direction) and Wz (normal offset) sampled at `sRows`.
 */
function foldStrip(sRows, theta, La, kappa, L, out) {
  const n1 = 64, n2 = 360, N = n1 + n2;
  const S = foldStrip.S || (foldStrip.S = new Float64Array(N + 1));
  const U = foldStrip.U || (foldStrip.U = new Float64Array(N + 1));
  const Wz = foldStrip.W || (foldStrip.W = new Float64Array(N + 1));
  const phiAt = (s) => {
    const p = s < La ? theta * boxRamp(s / La) : theta + kappa * Math.pow((s - La) / Math.max(L - La, 1e-6), 1.35);
    return Math.min(p, Math.PI);
  };
  S[0] = 0; U[0] = 0; Wz[0] = 0;
  for (let i = 1; i <= N; i++) {
    const s1 = i <= n1 ? (La * i) / n1 : La + ((L - La) * (i - n1)) / n2;
    const s0 = S[i - 1], ds = s1 - s0, p = phiAt((s0 + s1) * 0.5);
    S[i] = s1; U[i] = U[i - 1] + Math.cos(p) * ds; Wz[i] = Wz[i - 1] + Math.sin(p) * ds;
  }
  let i = 0;
  for (let j = 0; j < sRows.length; j++) {
    const s = sRows[j];
    while (i < N - 1 && S[i + 1] < s) i++;
    const t = clamp((s - S[i]) / Math.max(S[i + 1] - S[i], 1e-12), 0, 1);
    out.u[j] = lerp(U[i], U[i + 1], t); out.w[j] = lerp(Wz[i], Wz[i + 1], t);
  }
  return out;
}
/** z-offset produced by a full 180° fold with crease length La */
function foldOffset(La) {
  const o = { u: [0], w: [0] };
  foldStrip([La], Math.PI, La, 0, La, o);
  return o.w[0];
}
function solveLaForOffset(target) {
  let lo = 0.0005, hi = 0.5;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (foldOffset(m) < target ? (lo = m) : (hi = m)); }
  return (lo + hi) / 2;
}
function rowsFor(L, La, nCrease, nFlat) {
  const r = [];
  for (let i = 0; i <= nCrease; i++) r.push((La * i) / nCrease);
  for (let i = 1; i <= nFlat; i++) r.push(La + ((L - La) * i) / nFlat);
  return r;
}
// deterministic pseudo random
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** dark studio with one soft overhead box: gives the wax its narrow rim highlight (never rendered as background) */
function makeSoftboxScene() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x0a0a0a, side: THREE.BackSide }));
  s.add(room);
  const box = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7, 7) }));
  box.position.set(-0.6, 4.2, 3.4); box.lookAt(0, 0, 0); s.add(box);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.03, 0.03) }));
  fill.position.set(0, -1, 6); fill.lookAt(0, 0, 0); s.add(fill);
  return s;
}

// ---------------------------------------------------------------- painterly (NPR) material
/**
 * Matte, pigment-based shading. Three.js computes the real light (sun + shadows + AO); the
 * shader then re-paints that light the way an oil painter would:
 *   - the light amount is re-expressed as a few value planes (soft, never hard cel bands)
 *   - plane borders break along the brush relief of *this* surface (UV space -> no swimming)
 *   - lit planes are pushed warm, shadow planes cool and deep
 *   - optional painted highlight: a small flat dab of light colour, not a specular reflection
 */
export const PAINT = {
  bands: 3.0, soft: 0.13, quant: 0.9, brush: 0.22,
  lo: 0.50, hi: 1.22,
  light: new THREE.Color(1.07, 1.0, 0.88), lightLevel: 1.14,
  // a broad pool of warm light falling diagonally across the set (world space, like light on a wall)
  poolDir: new THREE.Vector2(-0.55, 0.83), poolLo: 0.92, poolHi: 1.17, poolScale: 0.26,
  shadow: new THREE.Color(0.70, 0.74, 0.98), shadowLevel: 0.72,
};
const sharedU = { uLightView: { value: new THREE.Vector3(0, 0.6, 0.8) } };
function paintMat({ map, brush, side = THREE.FrontSide, aoMap = null, highlight = 0, hiColor = 0xf2d9c4, bump = 0.9, vertexColors = false, tint = 0xffffff, pool = 1 } = {}) {
  const m = new THREE.MeshLambertMaterial({ map, side, vertexColors, color: tint });
  if (brush) { m.bumpMap = brush; m.bumpScale = bump; }
  if (aoMap) { m.aoMap = aoMap; m.aoMapIntensity = 1; }
  const U = {
    brushMap: { value: brush }, uBands: { value: PAINT.bands }, uSoft: { value: PAINT.soft }, uQuant: { value: PAINT.quant },
    uBrush: { value: brush ? PAINT.brush : 0 }, uLo: { value: PAINT.lo }, uHi: { value: PAINT.hi },
    uLightTint: { value: PAINT.light }, uLightLevel: { value: PAINT.lightLevel },
    uShadowTint: { value: PAINT.shadow }, uShadowLevel: { value: PAINT.shadowLevel },
    uHi: { value: PAINT.hi }, uHighlight: { value: highlight }, uHiColor: { value: new THREE.Color(hiColor) },
    uLightView: sharedU.uLightView,
    uPoolDir: { value: PAINT.poolDir }, uPool: { value: new THREE.Vector3(PAINT.poolLo, PAINT.poolHi, PAINT.poolScale) }, uPoolAmt: { value: pool },
  };
  m.userData.paint = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaintWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPaintWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D brushMap; uniform float uBands, uSoft, uQuant, uBrush, uLo, uHi, uLightLevel, uShadowLevel, uHighlight;
        uniform vec3 uLightTint, uShadowTint, uHiColor, uLightView, uPool; uniform vec2 uPoolDir; uniform float uPoolAmt;
        varying vec3 vPaintWorld;`)
      .replace('#include <opaque_fragment>', `
        {
          vec3 alb = max(diffuseColor.rgb, vec3(1e-3));
          float aL = dot(alb, vec3(0.3, 0.59, 0.11));
          float ratio = dot(outgoingLight, vec3(0.3, 0.59, 0.11)) / aL;
          float pg = clamp(0.5 + dot(vPaintWorld.xy, uPoolDir) * uPool.z, 0.0, 1.0);
          ratio *= mix(1.0, mix(uPool.x, uPool.y, pg), uPoolAmt);
          float t = clamp((ratio - uLo) / (uHi - uLo), 0.0, 1.0);
          #ifdef USE_MAP
            float br = texture2D(brushMap, vMapUv).r;
          #else
            float br = 0.5;
          #endif
          t = clamp(t + (br - 0.5) * uBrush, 0.0, 1.0);
          float q = t * uBands, f = fract(q);
          float tq = (floor(q) + smoothstep(0.5 - uSoft, 0.5 + uSoft, f)) / uBands;
          tq = mix(t, tq, uQuant);
          vec3 shade = mix(uShadowTint * uShadowLevel, uLightTint * uLightLevel, tq);
          vec3 col = alb * shade;
          if (uHighlight > 0.0) {
            vec3 V = normalize(vViewPosition);
            vec3 Hh = normalize(uLightView + V);
            float sp = pow(max(dot(normal, Hh), 0.0), 18.0);
            float dab = smoothstep(0.62, 0.8, sp + (br - 0.5) * 0.35) * smoothstep(0.5, 0.9, tq);
            col = mix(col, uHiColor * mix(0.75, 1.0, br), dab * uHighlight);
          }
          outgoingLight = col;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'paint' + (highlight > 0 ? 'H' : '') + (brush ? 'B' : '');
  return m;
}

// ---------------------------------------------------------------- main class
export class DocumentExperience {
  constructor(container, options = {}) {
    this.container = container;
    this.o = { ...DEFAULTS, ...options, timing: { ...DEFAULTS.timing, ...(options.timing || {}) } };
    this.o.peel = { ...DEFAULTS.peel, ...(options.peel || {}) };
    if (this.o.flapStyle === 'peel' && !options.timing) {
      // the slow glue peel takes longer than a swing: everything after the flap moves later by the difference
      const T = this.o.timing, P = this.o.peel, d = (P.dur + P.swing * 0.55) - (T.flapDur * 0.62);
      for (const k of ['loosen', 'extract', 'present', 'envRest', 'end']) T[k] += d;
      // the paper comes out a bit quicker here; what follows moves up by the time saved
      const fast = T.extractDur * (1 - this.o.extractSpeed);
      T.extractDur -= fast; for (const k of ['present', 'envRest', 'end']) T[k] -= fast;
    }
    this.state = 'idle';
    this.p = this._initialParams();
    this._dirty = true;
    this.ready = this._init();
  }

  // ------------------------------------------------------------ public API
  play() {
    if (!this.tl || this.state !== 'idle') return false;   // double-click guard
    this._setState('playing');
    this.tl.play(this.o.timing.flap);
    return true;
  }
  reset() {
    if (!this.tl) return;
    this.tl.pause(0);
    this._apply(); this._setState('idle');
    this.unsign && this.sig && this.unsign();
  }
  replay() { this.reset(); requestAnimationFrame(() => this.play()); }
  seek(t) { if (!this.tl) return; this.tl.pause(t); this._apply(); this._render(); }
  get duration() { return this.o.timing.end; }
  dispose() {
    cancelAnimationFrame(this._raf);
    this._ro && this._ro.disconnect();
    this.tl && this.tl.kill();
    this.renderer.dispose();
    this.scene.traverse((o) => { o.geometry && o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    this.renderer.domElement.remove();
  }

  // ------------------------------------------------------------ setup
  async _init() {
    const o = this.o;
    let renderer, scene, canvas;
    if (o.host) {
      // hosted: share the host's renderer / camera / lights; everything goes into one root group
      renderer = this.renderer = o.host.renderer; canvas = renderer.domElement;
      scene = this.scene = this.root = new THREE.Group(); this.root.name = o.name || 'Experience';
      o.host.scene.add(this.root);
      this.camera = o.host.camera;
    } else {
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;background:transparent;touch-action:manipulation;outline:none;';
    canvas.setAttribute('aria-label', 'Sealed envelope. Click to open.');
    canvas.setAttribute('role', 'button');
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);

    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setClearAlpha(0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;          // keep the photographed colours exact
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;        // soft, natural paper shadows
    this.renderer = renderer;

    scene = new THREE.Scene();
    scene.background = null;                              // transparent
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(o.fov, 1, 0.5, 80);
    }

    // ---- assets
    const url = (n) => (o.assets && o.assets[n]) || o.assetBase + n;
    const geo = await (await fetch(url('geometry.json'))).json();
    this.geo = geo;
    const tl = new THREE.TextureLoader();
    const load = (n, srgb = true) => new Promise((res, rej) => tl.load(url(n), (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      res(t);
    }, undefined, rej));
    const loadImg = (n) => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = url(n); });
    const seal = this.o.seal !== false;
    const none = Promise.resolve(null);
    const [tFlap, tBody, tInner, tDoc, tDocBack, tWaxA, imgWaxH, bFlap, bBody, bInner, bDoc, bWax, tTear] = await Promise.all([
      load('docenv_flap_paint.jpg'), load('docenv_body_paint.jpg'), load('docenv_inner_paint.jpg'),
      load('doc_front_paint.jpg'), load('doc_back_paint.jpg'), seal ? load('wax_paint.png') : none,
      seal ? loadImg('wax_height.png') : none,
      load('docenv_flap_brush.png', false), load('docenv_body_brush.png', false), load('docenv_inner_brush.png', false),
      load('doc_brush.png', false), seal ? load('wax_brush.png', false) : none, seal ? load('wax_tear.png') : none,
    ]);
    this.tex = { tFlap, tBody, tInner, tDoc, tDocBack, tWaxA, bFlap, bBody, bInner, bDoc, bWax, tTear };
    if (seal) {
      const c = document.createElement('canvas'); c.width = imgWaxH.width; c.height = imgWaxH.height;
      const cx = c.getContext('2d'); cx.drawImage(imgWaxH, 0, 0);
      this.waxH = { w: c.width, h: c.height, d: cx.getImageData(0, 0, c.width, c.height).data };
    }

    if (o.host) { this.Ldir = o.host.lightDir; this.sun = null; } else {
    // ---- lights (calibrated so a camera-facing sheet reproduces the photo's colours 1:1)
    const Ldir = new THREE.Vector3(0.1, 0.78, 0.62).normalize();
    this.Ldir = Ldir;
    const k = o.lightIntensity;
    const dirShare = 0.5;
    const amb = new THREE.AmbientLight(0xffffff, Math.PI * (1 - dirShare) * k);
    const sun = new THREE.DirectionalLight(0xffffff, (Math.PI * dirShare * k) / Ldir.z);
    sun.castShadow = true;
    sun.shadow.mapSize.set(o.shadowMapSize, o.shadowMapSize);
    sun.shadow.radius = 7; sun.shadow.blurSamples = 16;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0;
    sun.shadow.intensity = o.shadowStrength;
    const sc = sun.shadow.camera; sc.left = -2.4; sc.right = 2.4; sc.top = 4.2; sc.bottom = -4.6; sc.near = 1; sc.far = 30;
    sun.position.copy(Ldir).multiplyScalar(12); sun.target.position.set(0, 0, 0);   // aim it (it defaulted to straight down)
    scene.add(amb, sun, sun.target);
    this.sun = sun;
    // environment only for the wax highlights (never shown: scene.background stays null)
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTex = pmrem.fromScene(makeSoftboxScene(), 0.02).texture;
    pmrem.dispose();

    }
    this._buildEnvelope();
    if (this.o.seal !== false) this._buildSeal();
    this._buildDocument();
    this._buildTimeline();

    if (o.host) { this._apply(); return this; }
    // ---- interaction
    const onActivate = (e) => { if (o.clickToPlay) { e.preventDefault && e.preventDefault(); this.play(); } };
    this._setupOrbit(canvas, onActivate);
    canvas.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') onActivate(e); });
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.container);
    this._resize();
    this._apply();
    const loop = () => { this._raf = requestAnimationFrame(loop); if (this._stepView()) this._dirty = true; if (this._stepCurl()) this._dirty = true; if (this._dirty) this._render(); };
    loop();
    return this;
  }

  // ------------------------------------------------------------ orbit / zoom (drag to rotate, wheel/pinch to zoom, double-click to reset)
  _setupOrbit(canvas, onActivate) {
    const v = this.view = { yaw: 0, pitch: 0, zoom: 1, ty: 0, tp: 0, tz: 1 };
    const ptrs = new Map();
    let downAt = null, moved = 0, pinch0 = 0, zoom0 = 1;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { downAt = { x: e.clientX, y: e.clientY }; moved = 0; }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = v.tz; moved = 99; }
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (ptrs.size === 1 && this.state !== 'idle') this.press(e.clientX, e.clientY);   // press the paper -> it flaps
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ptrs.size && this.state !== 'idle') canvas.style.cursor = this.overSheet(e.clientX, e.clientY) ? 'pointer' : 'default';
      const p0 = ptrs.get(e.pointerId); if (!p0 || !this.o.orbit) return;
      const dx = e.clientX - p0.x, dy = e.clientY - p0.y; p0.x = e.clientX; p0.y = e.clientY;
      if (ptrs.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) { v.ty -= dx * 0.0065; v.tp = clamp(v.tp + dy * 0.0065, -1.35, 1.35); this._dirty = true; }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) v.tz = clamp(zoom0 * (pinch0 / d), this.o.zoomRange[0], this.o.zoomRange[1]);
      }
    });
    const up = (e) => {
      const wasTap = ptrs.size === 1 && moved <= 6;
      ptrs.delete(e.pointerId);
      if (wasTap && downAt) onActivate(e);
      if (ptrs.size === 0) downAt = null;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', (e) => ptrs.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => {
      if (!this.o.orbit) return;
      e.preventDefault();
      v.tz = clamp(v.tz * Math.exp(e.deltaY * 0.0012), this.o.zoomRange[0], this.o.zoomRange[1]);
    }, { passive: false });
    canvas.addEventListener('dblclick', () => this.resetView());
  }
  resetView() { if (!this.view) return; this.view.ty = 0; this.view.tp = 0; this.view.tz = 1; this._dirty = true; }
  _stepView() {
    const v = this.view; if (!v) return false;
    const k = 0.16;
    const d = Math.abs(v.ty - v.yaw) + Math.abs(v.tp - v.pitch) + Math.abs(v.tz - v.zoom);
    if (d < 1e-4) { v.yaw = v.ty; v.pitch = v.tp; v.zoom = v.tz; return false; }
    v.yaw += (v.ty - v.yaw) * k; v.pitch += (v.tp - v.pitch) * k; v.zoom += (v.tz - v.zoom) * k;
    this._updateCamera();
    return true;
  }

  _initialParams() {
    return {
      flap: Math.PI, flapBend: 0, peel: 0, peelAmp: 0, hold: 0,
      envY: 0, envX: 0, envRot: 0,
      docRel: 0, docLoose: 0, docAbsMix: 0, docAbsY: 0, docZ: 0.004, flutter: 0, phase: 0, sway: 0,
      cam: 0, camMid: 0,
    };
  }

  // ------------------------------------------------------------ envelope
  _buildEnvelope() {
    const g = this.geo, W = g.W, H = g.H;
    const EW = 2.4, k = EW / W;
    this.k = k; this.envW = EW; this.envH = H * k;
    const top = this.envH / 2; this.envTop = top;
    this.kSeal = (3 / 2576) * this.o.sealScale;              // wax seal keeps its sculpted proportions
    const glued = this.o.flapStyle === 'peel';
    this.Z = { back: 0, doc: 0.004, front: 0.012, flapGap: this.o.flapGap ?? (glued ? 0.0035 : 0.02) };
    this.envelope = new THREE.Group(); this.envelope.name = 'Document_Envelope';
    this.scene.add(this.envelope);
    const T = this.tex;
    const brushOf = (map) => (map === T.tFlap ? T.bFlap : map === T.tBody ? T.bBody : T.bInner);
    const paperMat = (map, extra = {}) => paintMat({ map, brush: brushOf(map), ...extra });
    // Envelope_Back: inside face (seen through the mouth) + outside face
    {
      const geom = new THREE.PlaneGeometry(EW, this.envH);
      const m = new THREE.Mesh(geom, paperMat(T.tInner, { aoMap: this._makeInteriorAO() }));
      geom.setAttribute('uv1', geom.attributes.uv);
      m.name = 'Envelope_Back'; m.receiveShadow = true; m.castShadow = true; this.envelope.add(m);
      const out = new THREE.Mesh(geom, paperMat(T.tInner, { side: THREE.BackSide })); out.name = 'Envelope_Back_Outside'; this.envelope.add(out);
    }
    // Envelope_Front: the sheet we look at (printed logo); its top edge = the mouth, hidden under the flap
    {
      const yTop = g.opening;
      const geom = new THREE.PlaneGeometry(EW, (H - yTop) * k, 1, 1);
      const uv = geom.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? 1 - yTop / H : 0);
      const m = new THREE.Mesh(geom, paperMat(T.tBody, { side: THREE.DoubleSide }));
      m.position.set(0, top - (yTop * k) - ((H - yTop) * k) / 2, this.Z.front);
      m.name = 'Envelope_Front'; m.castShadow = true; m.receiveShadow = true; this.envelope.add(m);
      this.mouthY = top - yTop * k;                       // envelope-local y of the mouth
    }
    // Envelope_Flap: hinge on the top fold line, deformable strip
    const flapZ = this.Z.front + this.Z.flapGap;
    const La = solveLaForOffset(flapZ);
    const tipY = g.tip[1];
    const L = La + tipY * k;
    const rows = rowsFor(L, La, 14, 60);
    const poly = g.flap;
    const extentAt = (py) => {
      let xl = Infinity, xr = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a[1] - py) * (b[1] - py) <= 0 && a[1] !== b[1]) {
          const x = a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
          xl = Math.min(xl, x); xr = Math.max(xr, x);
        }
      }
      if (!isFinite(xl)) { xl = 0; xr = W; }
      return [xl, xr];
    };
    const COLS = 80, nR = rows.length;
    const pos = new Float32Array(nR * (COLS + 1) * 3), uv = new Float32Array(nR * (COLS + 1) * 2), flapX = new Float32Array(nR * (COLS + 1));
    const col = new Float32Array(nR * (COLS + 1) * 3);
    for (let r = 0; r < nR; r++) {
      const s = rows[r];
      const py = s >= La ? Math.max(0.5, (s - La) / k) : Math.max(0.5, (La - s) / k);
      const [xl, xr] = extentAt(Math.min(py, tipY - 0.5));
      const sh = rows[r] < La ? 0.8 : 1;
      for (let c = 0; c <= COLS; c++) {
        const px = lerp(xl, xr, c / COLS), i = r * (COLS + 1) + c;
        flapX[i] = px * k - EW / 2; uv[i * 2] = px / W; uv[i * 2 + 1] = 1 - py / H;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh;
      }
    }
    const idx = [];
    for (let r = 0; r < nR - 1; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1; idx.push(a, d, b, b, d, e);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    fg.setAttribute('color', new THREE.BufferAttribute(col, 3)); fg.setIndex(idx);
    const flap = new THREE.Group(); flap.name = 'Envelope_Flap';
    const outer = new THREE.Mesh(fg, paperMat(T.tFlap, { side: THREE.FrontSide, vertexColors: true }));
    const inner = new THREE.Mesh(fg, paperMat(T.tInner, { side: THREE.BackSide }));
    outer.name = 'Envelope_Flap_Outer'; inner.name = 'Envelope_Flap_Inner';
    for (const m of [outer, inner]) { m.castShadow = true; m.receiveShadow = true; flap.add(m); }
    flap.position.set(0, top, 0);
    this.envelope.add(flap);
    this.flap = { group: flap, geom: fg, rows, La, L, COLS, flapX, tmp: { u: new Float32Array(nR), w: new Float32Array(nR) }, last: null };
    this.flapZ = flapZ;
  }

  _makeInteriorAO() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 362;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 362); gr.addColorStop(0, '#fff'); gr.addColorStop(0.12, '#bbb'); gr.addColorStop(1, '#888');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 362);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
  }

  _waxHeightAt(u, v) {             // u,v in crop px space (0..size)
    const { w, h, d } = this.waxH;
    const S = this.geo.sealTex.size;
    const x = clamp((u / S) * w, 0, w - 1.001), y = clamp((v / S) * h, 0, h - 1.001);
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const p = (xx, yy) => d[(yy * w + xx) * 4] / 255;
    return lerp(lerp(p(x0, y0), p(x0 + 1, y0), fx), lerp(p(x0, y0 + 1), p(x0 + 1, y0 + 1), fx), fy) * 1.15;
  }

  _buildSeal() {
    const g = this.geo, k = this.kSeal, st = g.sealTex, seal = g.seal;
    const NRAD = seal.r.length;
    const Rof = (th) => {          // outline radius (px) for angle th (image space, y down)
      const f = (((th / (2 * Math.PI)) % 1) + 1) % 1 * NRAD;
      const i = Math.floor(f), t = f - i;
      return lerp(seal.r[i % NRAD], seal.r[(i + 1) % NRAD], t);
    };
    const T = this.o.waxThickness;
    const ccx = st.cx, ccy = st.cy, S = st.size;
    const vert = (rho, th) => {     // -> [x,y,z,u,v]
      const rr = rho * Rof(th) * 0.995;
      const px = ccx + rr * Math.cos(th), py = ccy + rr * Math.sin(th);
      const hgt = this._waxHeightAt(px, py) * T * (rho > 0.999 ? 0 : 1);
      return [rr * Math.cos(th) * k, -rr * Math.sin(th) * k, hgt, px / S, 1 - py / S];
    };
    const NR = 72, NS = 288;
    const buildSurface = (thA, thB, cols) => {     // thA/thB: functions rho->angle
      const P = [], U = [], I = [];
      for (let r = 0; r <= NR; r++) {
        const rho = Math.pow(r / NR, 0.85);
        const a = thA(rho), b = thB(rho);
        for (let c = 0; c <= cols; c++) {
          const v = vert(rho, lerp(a, b, c / cols));
          P.push(v[0], v[1], v[2]); U.push(v[3], v[4]);
        }
      }
      for (let r = 0; r < NR; r++) for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
        I.push(a, b, d, b, e, d);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      geom.setIndex(I); geom.computeVertexNormals();
      return geom;
    };
    const waxMat = paintMat({ map: this.tex.tWaxA, brush: this.tex.bWax, highlight: 0.5, hiColor: 0x8a4a5e, bump: 0.7, tint: this.o.waxTint });
    // wax shading is driven by the sculpted geometry, so let the value planes read a little stronger
    Object.assign(waxMat.userData.paint, {});
    const sealGroup = new THREE.Group(); sealGroup.name = 'Wax_Seal_Root';
    const vertRef = vert;
    const sc = new THREE.Vector2(g.sealAnchor[0] * this.k - this.envW / 2, (g.H / 2 - g.sealAnchor[1]) * this.k);
    this.sealCenter = sc;
    sealGroup.position.set(sc.x, sc.y, this.flapZ + 0.0006);
    this.envelope.add(sealGroup);
    // contact shadow / occlusion of the wax on the paper (belongs to the seal, fades as it lifts away)
    {
      const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
      const x = cv.getContext('2d'), gr = x.createRadialGradient(N / 2, N / 2 + 6, N * 0.20, N / 2, N / 2 + 10, N * 0.5);
      x.fillStyle = '#000'; x.fillRect(0, 0, N, N);
      gr.addColorStop(0, 'rgb(255,255,255)'); gr.addColorStop(0.55, 'rgb(190,190,190)'); gr.addColorStop(0.8, 'rgb(56,56,56)'); gr.addColorStop(1, 'rgb(0,0,0)');
      x.fillStyle = gr; x.fillRect(0, 0, N, N);
      const am = new THREE.CanvasTexture(cv); am.colorSpace = THREE.NoColorSpace;
      const R = (245 * 1.36) * k;
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshBasicMaterial({ color: 0x1a0005, alphaMap: am, transparent: true, opacity: 0.7, depthWrite: false }));
      dec.position.set(0, -0.012, -0.0003); dec.renderOrder = 1; dec.name = 'Wax_Seal_ContactShadow';
      sealGroup.add(dec); this.sealDecal = dec;
    }
    const intact = new THREE.Mesh(buildSurface(() => 0, () => Math.PI * 2, NS), waxMat);
    intact.name = 'Wax_Seal'; intact.castShadow = true; intact.receiveShadow = true;
    sealGroup.add(intact);
    // underside (visible only when orbiting behind the opened flap)
    {
      const P = [0, 0, 0], I = [], UV = [ccx / S, 1 - ccy / S];
      for (let j = 0; j <= NS; j++) { const v = vert(1, (j / NS) * Math.PI * 2); P.push(v[0], v[1], 0.0002); UV.push(v[3], v[4]); }
      for (let j = 1; j <= NS; j++) I.push(0, j + 1, j);
      const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gb.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); gb.setIndex(I); gb.computeVertexNormals();
      const bottom = new THREE.Mesh(gb, paintMat({ map: this.tex.tWaxA, brush: this.tex.bWax, side: THREE.DoubleSide, tint: 0xb0a0a0 }));
      bottom.name = 'Wax_Seal_Base'; sealGroup.add(bottom);
    }
    this.sealIntact = intact;
    this.sealGroup = sealGroup;
    // the seal is a child of the flap's transform group: it follows the hinge rotation and the
    // flap's bend exactly (no independent motion). Attachment point = seal centre on the flap strip.
    this.envelope.remove(sealGroup);
    this.flap.group.add(sealGroup);
    this.sealS = Math.min(this.flap.La + g.sealAnchor[1] * this.k, this.flap.L);
    this.sealTmp = { u: new Float32Array(1), w: new Float32Array(1) };
    // contact shadow stays on the paper below (envelope), fades as the wax lifts
    this.sealGroup.remove(this.sealDecal);
    this.sealDecal.position.set(sc.x, sc.y - 0.012, this.Z.front + 0.0006);
    this.envelope.add(this.sealDecal);
    {
      const Sz = S * k, tm = paintMat({ map: this.tex.tTear, brush: this.tex.bWax, bump: 0.3 });
      tm.transparent = true; tm.depthWrite = false; tm.polygonOffset = true; tm.polygonOffsetFactor = -2;
      const tear = new THREE.Mesh(new THREE.PlaneGeometry(Sz, Sz), tm);
      tear.position.set(sc.x + (S / 2 - ccx) * k, sc.y - (S / 2 - ccy) * k, this.Z.front + 0.0004);
      tear.name = 'Envelope_Seal_Tear'; tear.receiveShadow = true; tear.renderOrder = 0;
      this.envelope.add(tear);
    }
  }

  _makeCrackTexture(cracks, Rof, ccx, ccy, S) {
    const N = 1024, s = N / S;
    const c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d');
    x.fillStyle = 'rgb(0,0,0)'; x.fillRect(0, 0, N, N);
    x.lineCap = 'round'; x.lineJoin = 'round';
    const STEPS = 80;
    for (const fn of cracks) {
      for (let i = 0; i < STEPS; i++) {
        const r0 = i / STEPS, r1 = (i + 1) / STEPS;
        const p = (rho) => { const th = fn(rho), rr = rho * Rof(th); return [(ccx + rr * Math.cos(th)) * s, (ccy + rr * Math.sin(th)) * s]; };
        const a = p(r0), b = p(r1);
        const prog = Math.round(r0 * 255);
        x.strokeStyle = `rgb(255,${prog},0)`;
        x.lineWidth = 3.4 + 2.2 * (1 - r0);
        x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    return t;
  }

  // ------------------------------------------------------------ letter
  _buildDocument() {
    const g = this.geo.doc, DW = 2.2, DH = DW * g.H / g.W;
    this.docDims = { W: DW, H: DH };
    const COLS = 40, ROWS = 90;
    const geom = new THREE.PlaneGeometry(DW, DH, COLS, ROWS);
    const base = Float32Array.from(geom.attributes.position.array);
    const rig = new THREE.Group(); rig.name = 'Document';
    const f = new THREE.Mesh(geom, paintMat({ map: this.tex.tDoc, brush: this.tex.bDoc, side: THREE.FrontSide, bump: 0.4, pool: 0.55 }));
    const b = new THREE.Mesh(geom, paintMat({ map: this.tex.tDocBack, brush: this.tex.bDoc, side: THREE.BackSide, bump: 0.4, pool: 0.55 }));
    f.name = 'Document_Sheet_Front'; b.name = 'Document_Sheet_Back';
    // one sheet = one shadow caster: the back face shares the front's surface and would otherwise shadow it
    // (the whole sheet went grey-blue in the standalone view)
    f.castShadow = true; f.receiveShadow = true; b.castShadow = false; b.receiveShadow = true;
    rig.add(f); rig.add(b);
    this.scene.add(rig);
    this.docRig = rig; this.docGeom = geom; this.docBase = base; this.docLast = null;
    this._buildSignature();
    // resting inside: its top edge stands just above the front panel's edge, so the moment the flap lifts the
    // paper is already there in the mouth (and it is pulled out from there); never below the envelope floor
    this.docInY = Math.max(-this.envH / 2 + 0.03 + DH / 2, this.mouthY + this.o.docPeek - DH / 2);
    // fully out: bottom clear of the mouth
    this.docOutRel = (this.mouthY + 0.06 + DH / 2) - this.docInY;
    this.docFinalY = 0.2;
  }

  // ------------------------------------------------------------ signature (Emma, copperplate script)
  /**
   * The signature lives on its own transparent layer that shares the sheet's geometry, so it bends,
   * flaps and is lit exactly like the paper. Region = the signature field next to "성명 EMMA" (scan px).
   */
  _buildSignature() {
    const g = this.geo.doc, o = this.o.signature, hw = o.width / 2 + 6, hh = o.width / 2.93 / 2 + 6;   // image aspect 2.93
    const R = this.sigRegion = [Math.max(1, o.center[0] - hw), Math.max(1, o.center[1] - hh), Math.min(g.W - 1, o.center[0] + hw), Math.min(g.H - 1, o.center[1] + hh)];
    const SC = 2, cw = Math.round((R[2] - R[0]) * SC), ch = Math.round((R[3] - R[1]) * SC);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const u0 = R[0] / g.W, u1 = R[2] / g.W, v0 = 1 - R[3] / g.H, v1 = 1 - R[1] / g.H;
    tex.repeat.set(1 / (u1 - u0), 1 / (v1 - v0)); tex.offset.set(-u0 / (u1 - u0), -v0 / (v1 - v0));
    const mat = paintMat({ map: tex, brush: this.tex.bDoc, side: THREE.FrontSide, bump: 0, pool: 0.55 });
    mat.transparent = true; mat.depthWrite = false; mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const m = new THREE.Mesh(this.docGeom, mat);
    m.name = 'Document_Signature'; m.renderOrder = 3;
    this.docRig.add(m);
    this.sig = { canvas: c, ctx: c.getContext('2d'), tex, mesh: m, SC, mask: null, p: 0 };
    this.signed = false;
  }
  /** load the pen-time map once: per ink pixel, its coverage and the moment the pen reaches it */
  async _sigMask() {
    if (this.sig.mask) return this.sig.mask;
    const o = this.o.signature, { canvas: c, SC } = this.sig, R = this.sigRegion;
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = this.o.assetBase + o.image; });
    const w = o.width * SC, h = w * img.height / img.width;
    const x0 = (o.center[0] - R[0]) * SC - w / 2, y0 = (o.center[1] - R[1]) * SC - h / 2;
    const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
    const mx = m.getContext('2d', { willReadFrequently: true });
    mx.imageSmoothingEnabled = false;                                   // keep the time codes exact
    mx.drawImage(img, x0, y0, w, h);
    const tc = mx.getImageData(0, 0, c.width, c.height).data;
    mx.clearRect(0, 0, c.width, c.height); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high';
    mx.drawImage(img, x0, y0, w, h);                                    // smooth edges for the coverage
    const cc = mx.getImageData(0, 0, c.width, c.height).data;
    const idx = [], T = [], A = [];
    let seed = 1234567; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0, n = c.width * c.height; i < n; i++) {
      if (cc[i * 4 + 3] < 250) continue;                                // outside the placed image
      const a = cc[i * 4 + 2]; if (a < 4) continue;                     // B = ink coverage (smooth pass)
      const t = (tc[i * 4] * 256 + tc[i * 4 + 1]) / 65535;              // R,G = pen time (exact pass)
      // ballpoint ink is not perfectly solid: fine skips and a little pooling
      const r = rnd(), grain = r < 0.05 ? 0.45 + r * 6 : 0.86 + r * 0.14;
      idx.push(i); T.push(t); A.push(a / 255 * Math.min(1, grain));
    }
    this.sig.px = { idx: Int32Array.from(idx), t: Float32Array.from(T), a: Float32Array.from(A) };
    this.sig.out = this.sig.ctx.createImageData(c.width, c.height);
    const hex = o.ink.replace('#', ''); this.sig.rgb = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
    this.sig.mask = m;
    return m;
  }
  _drawSig(p) {
    const { ctx, canvas: c, mask, px, out, rgb } = this.sig; if (!mask) return;
    const d = out.data; d.fill(0);
    if (p > 0) {
      const soft = 0.006, { idx, t, a } = px;
      for (let k = 0; k < idx.length; k++) {
        const f = (p * (1 + 2 * soft) - t[k]) / soft; if (f <= 0) continue;
        const j = idx[k] * 4; d[j] = rgb[0]; d[j + 1] = rgb[1]; d[j + 2] = rgb[2]; d[j + 3] = 255 * a[k] * (f >= 1 ? 1 : f);
      }
    }
    ctx.putImageData(out, 0, 0);
    // keep a fully transparent border (the layer is clamped across the whole sheet)
    ctx.clearRect(0, 0, c.width, 2); ctx.clearRect(0, c.height - 2, c.width, 2); ctx.clearRect(0, 0, 2, c.height); ctx.clearRect(c.width - 2, 0, 2, c.height);
    this.sig.tex.needsUpdate = true; this.sig.p = p; this._dirty = true;
  }
  /** write the signature (returns a promise that resolves when the pen lifts) */
  async sign(duration = this.o.signature.duration) {
    await this._sigMask();
    if (this.signed) { this._drawSig(1); return; }
    const st = { p: 0 };
    await new Promise((res) => this._sigTw = gsap.to(st, {
      p: 1, duration,
      // a hand slows into the capital, speeds through the joins, eases off at the end
      ease: 'none',   // the path carries the hand's own rhythm (slow in turns, quick on straight runs)
      onUpdate: () => this._drawSig(clamp(st.p, 0, 1)), onComplete: res, onInterrupt: res,
    }));
    const done = this._sigTw && this._sigTw.progress() === 1; this._sigTw = null;
    if (!done) return;                                       // interrupted by unsign()/reset()
    this._drawSig(1); this.signed = true;
    this.o.onSigned && this.o.onSigned();
  }
  unsign() { if (this._sigTw) { const t = this._sigTw; this._sigTw = null; t.kill(); t.vars.onInterrupt && t.vars.onInterrupt(); } this.signed = false; if (this.sig) this._drawSig(0); }

  /**
   * Sheet deformation = (1) the flutter while it comes out of the envelope and drifts to the centre,
   * (2) a page curl when the viewer drags a corner: the corner rolls over a cylinder (paper
   * stiffness = curl radius) and lies back over the sheet, showing its back; on release it
   * springs back and flutters out (damped), like a real A4 sheet.
   */
  _deformDoc(amp, phase, mouthWorldY, rigY) {
    this._docState = { amp, phase, mouthWorldY, rigY };
    const c = this._curlNow();
    const key = amp.toFixed(5) + '|' + phase.toFixed(4) + '|' + (mouthWorldY - rigY).toFixed(4) + '|' + (c ? c.key : '');
    if (this.docLast === key) return; this.docLast = key;
    const pos = this.docGeom.attributes.position, B = this.docBase, H = this.docDims.H, W = this.docDims.W;
    for (let i = 0; i < pos.count; i++) {
      let x = B[i * 3], y = B[i * 3 + 1], z = 0;
      if (amp > 0) {
        const u = x / W + 0.5, v = y / H + 0.5;
        const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
        const free = Math.max(smooth(0.04, 1.35, rigY + y - mouthWorldY), this.p.docAbsMix);   // paper still in the envelope stays flat; the bend eases in over a long stretch (no sharp kink at the mouth)
        const wave = Math.sin(v * 5.2 - phase) * 0.7 + Math.sin(v * 2.3 - phase * 0.63 + 1.1) * 0.5;
        const rock = Math.sin(phase * 0.9 + v * 1.7) * ((u - 0.5) * 2);
        const cup = Math.cos(phase * 0.7 + 0.5) * ((u - 0.5) * 2) ** 2;
        const w = clamp((wave * 0.75 + rock * 0.55 + cup * 0.35) / 1.7, -1, 1);
        z += amp * free * (0.55 + 0.45 * edge) * (1 + 0.85 * w);
      }
      if (c) {
        // pressed: the whole sheet flaps, waves running out from where it was pressed
        const u = x / W + 0.5, v = y / H + 0.5;
        const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
        const d = Math.hypot(x - c.x, y - c.y);
        const wave = Math.sin(d * 3.2 - c.age * 13) * 0.7 + Math.sin(v * 2.3 - c.age * 8.5 + 1.1) * 0.4;
        const rock = Math.sin(c.age * 9 + v * 1.7) * ((u - 0.5) * 2);
        const w = clamp((wave * 0.8 + rock * 0.5) / 1.5, -1, 1);
        z += this.o.pressFlap * c.e * (0.5 + 0.5 * edge) * (1 + 0.85 * w);        // forward-biased: never into the envelope
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true; this.docGeom.computeVertexNormals(); this.docGeom.computeBoundingSphere();
  }

  /** current press-flutter (decays in ~2 s) */
  _curlNow() {
    const f = this.flapHit; if (!f) return null;
    const age = performance.now() / 1000 - f.t0;
    const e = f.s * Math.exp(-2.1 * age) * smooth(0, 0.07, age);
    if (age > 0.2 && e < 0.004) { this.flapHit = null; return null; }
    return { x: f.x, y: f.y, age, e, key: age.toFixed(4) };
  }
  /** press the sheet: it flaps. Returns true when the sheet was hit. */
  press(clientX, clientY) {
    if (!this.o.pressToFlap || this.p.docAbsMix < 1 || this._forcedSize) return false;
    const q = this._sheetPoint(clientX, clientY, true); if (!q) return false;
    const cur = this._curlNow();
    this.flapHit = { x: q.x, y: q.y, t0: performance.now() / 1000, s: Math.min(1.5, 1 + (cur ? cur.e * 0.5 : 0)) };
    if (this.o.sound) {
      this.paperSound = this.paperSound || new PaperSound({ volume: this.o.soundVolume });
      this.paperSound.volume = this.o.soundVolume;
      this.paperSound.flap(this.flapHit.s * (cur ? 0.85 : 1), q.x / (this.docDims.W / 2));   // a re-press mid-flap is a touch softer
    }
    this._dirty = true;
    return true;
  }
  /** paper sound on/off (it is on by default; nothing plays until the sheet is pressed) */
  setSound(on) { this.o.sound = !!on; }
  overSheet(clientX, clientY) { return this.p.docAbsMix >= 1 && !!this._sheetPoint(clientX, clientY, true); }

  /** pointer -> point on the (flat) sheet plane, in sheet-local coordinates */
  _sheetPoint(clientX, clientY, mustHit) {
    const rc = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rc.left) / rc.width) * 2 - 1, -((clientY - rc.top) / rc.height) * 2 + 1);
    this._ray = this._ray || new THREE.Raycaster();
    this._ray.setFromCamera(ndc, this.camera);
    if (mustHit) {
      const hit = this._ray.intersectObjects(this.docRig.children, false)[0];
      if (!hit || !hit.uv) return null;
      return new THREE.Vector2((hit.uv.x - 0.5) * this.docDims.W, (hit.uv.y - 0.5) * this.docDims.H);
    }
    this.docRig.updateMatrixWorld();
    const n = new THREE.Vector3(0, 0, 1).transformDirection(this.docRig.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, this.docRig.getWorldPosition(new THREE.Vector3()));
    const pt = this._ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!pt) return null;
    const l = this.docRig.worldToLocal(pt);
    return new THREE.Vector2(l.x, l.y);
  }
  /** is the pointer over a corner of the presented sheet? returns that corner */
  _cornerAt(clientX, clientY) {
    if (!this.o.cornerCurl || this.p.docAbsMix < 1 || this._forcedSize) return null;
    const q = this._sheetPoint(clientX, clientY, true); if (!q) return null;
    const W = this.docDims.W / 2, H = this.docDims.H / 2, zone = this.o.cornerZone;
    const cx = q.x < 0 ? -W : W, cy = q.y < 0 ? -H : H;
    return Math.abs(q.x - cx) < zone && Math.abs(q.y - cy) < zone ? { cx, cy } : null;
  }
  _stepCurl() {
    if (!this.flapHit || !this._docState) return false;
    const st = this._docState;
    this._deformDoc(st.amp, st.phase, st.mouthWorldY, st.rigY);
    const c = this._curlNow(), b = this._rigRot || { x: 0, y: 0 };
    const t = c ? c.age : 0, e = c ? c.e : 0;
    this.docRig.rotation.x = b.x + Math.sin(t * 7.5) * 0.16 * e;
    this.docRig.rotation.y = b.y + Math.sin(t * 6.1 + 0.8) * 0.26 * e;
    this.docRig.rotation.z = (this._rigRotZ || 0) + Math.sin(t * 5.3 + 0.3) * 0.035 * e;
    return true;
  }

  // ------------------------------------------------------------ timeline
  _buildTimeline() {
    const T = this.o.timing, p = this.p, R = this.o.envRest;
    const tl = gsap.timeline({ paused: true, onUpdate: () => this._apply(), onComplete: () => this._setState('done') });
    const envPre = -2.05;
    // flap opens straight from the click; the seal is attached to it
    if (this.o.flapStyle === 'peel') {
      // glued: the left corner lifts, the line where the glue lets go travels slowly to the right with a little
      // stick-slip, the hinge gives a touch; once the right corner is free the flap swings open and the curl relaxes
      const P = this.o.peel, go = T.flap + P.dur - 0.1, sw = P.swing;
      const stick = (t) => { const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; return Math.min(1, Math.max(0, e + 0.018 * Math.sin(t * Math.PI * 7) * Math.sin(t * Math.PI))); };
      tl.to(p, { peel: 1, duration: P.dur, ease: stick }, T.flap);
      tl.to(p, { peelAmp: 1, duration: P.dur * 0.35, ease: 'sine.out' }, T.flap);
      tl.to(p, { flap: Math.PI - 0.06, duration: P.dur, ease: 'sine.in' }, T.flap);
      tl.to(p, { flap: 0, duration: sw, ease: 'power3.out' }, go);
      tl.to(p, { peelAmp: 0, duration: sw * 0.6, ease: 'sine.out' }, go);
      tl.to(p, { flapBend: 0.6, duration: sw * 0.35, ease: 'sine.out' }, go);
      tl.to(p, { flapBend: 0, duration: sw * 0.6, ease: 'sine.inOut' }, go + sw * 0.35);
    } else {
      tl.to(p, { flap: 0, duration: T.flapDur, ease: 'sine.inOut' }, T.flap);
      tl.to(p, { flapBend: 1, duration: T.flapDur * 0.5, ease: 'sine.out' }, T.flap);
      tl.to(p, { flapBend: 0, duration: T.flapDur * 0.55, ease: 'sine.inOut' }, T.flap + T.flapDur * 0.5);
    }
    // room for a tall sheet: camera pulls back while the flap opens, a little more during the pull
    tl.to(p, { cam: 1, duration: 1.6, ease: 'sine.inOut' }, T.flap + 0.1);
    tl.to(p, { camMid: 1, duration: 0.9, ease: 'sine.inOut' }, T.extract);
    tl.to(p, { camMid: 0, duration: 1.2, ease: 'sine.inOut' }, T.present + 0.1);
    // the sheet loosens in the mouth, then one pull: sheet up and envelope down on the same curve, so the
    // paper visibly slides out of the mouth instead of the envelope dropping away first
    // the sheet loosens in the mouth as the flap clears, then one pull: sheet up and envelope down on the same
    // curve (two hands parting). The loosen and the pull overlap and add up, so the paper never stops between them.
    const loose = this.o.docPeek * 1.1;
    tl.to(p, { docLoose: loose, duration: 0.55, ease: 'sine.inOut' }, T.loosen);
    tl.to(p, { docRel: this.docOutRel - loose, duration: T.extractDur, ease: 'sine.inOut' }, T.extract);
    tl.to(p, { envY: envPre, duration: T.extractDur, ease: 'sine.inOut' }, T.extract);
    tl.to(p, { phase: 19, duration: T.present + 1.75 - T.extract, ease: 'sine.out' }, T.extract);
    tl.to(p, { flutter: 1, duration: 0.55, ease: 'sine.inOut' }, T.extract + 0.35);
    tl.to(p, { flutter: 0, duration: 1.5, ease: 'sine.inOut' }, T.present + 0.2);
    tl.to(p, { sway: 1, duration: 0.6, ease: 'sine.inOut' }, T.extract + 0.55);
    tl.to(p, { sway: 0, duration: 0.9, ease: 'sine.inOut' }, T.present + 0.2);
    // presentation: hand over to absolute placement, drift to the centre, lift in front of the envelope
    tl.set(p, { docAbsY: envPre + this.docInY + this.docOutRel }, T.present);
    tl.to(p, { docAbsMix: 1, duration: 0.4, ease: 'sine.inOut' }, T.present);   // blend, never switch
    tl.to(p, { docAbsY: this.docFinalY, duration: T.presentDur, ease: 'power2.inOut' }, T.present);
    tl.to(p, { docZ: 0.16, duration: 0.6, ease: 'power2.out' }, T.present);
    tl.to(p, { docZ: 0.12, duration: T.end - (T.present + 0.6), ease: 'sine.inOut' }, T.present + 0.6);
    // the envelope settles behind the sheet: offset to the right, tilted
    tl.to(p, { envY: R.y, envX: R.x, envRot: R.rot, duration: T.envRestDur, ease: 'sine.inOut' }, T.envRest);
    tl.set({}, {}, T.end);
    this.tl = tl;
  }

  _setState(s) { this.state = s; if (!this.o.host) this.renderer.domElement.style.cursor = s === 'idle' && this.o.clickToPlay ? 'pointer' : 'default'; this.o.onStateChange && this.o.onStateChange(s); }

  // ------------------------------------------------------------ per-frame application of params
  _apply() {
    const p = this.p;
    this._dirty = true;
    this.envelope.position.set(p.envX, p.envY, 0);
    this.envelope.rotation.z = p.envRot;
    if (this.sealDecal) this.sealDecal.material.opacity = 0.7 * clamp((p.flap - (Math.PI - 0.35)) / 0.3, 0, 1);
    // flap
    const kappa = p.flapBend * this.o.flapBend * Math.min(1, (Math.PI - p.flap) / 0.5);
    this._deformFlap(p.flap, kappa, p.peel, p.peelAmp);
    // a glued flap lies flush: no shadow line along its edge while it is shut (with VSM, receivers are drawn
    // into the shadow map too, so both flags go off); it casts normally as soon as it lifts
    if (this.o.flapStyle === 'peel') {
      const lifted = p.flap < Math.PI - 0.12 || p.peel * p.peelAmp > 0.08;
      if (this._flapCasts !== lifted) {
        this._flapCasts = lifted;
        for (const m of this.flap.group.children) if (m.isMesh && m.name.startsWith('Envelope_Flap')) { m.castShadow = lifted; m.receiveShadow = lifted; m.material.needsUpdate = true; }
      }
    }
    if (this.sealGroup) this._attachSeal(p.flap, kappa);
    // document
    const inside = this.envelope.position.y + this.docInY + p.docLoose + p.docRel;
    const y = lerp(inside, p.docAbsY, p.docAbsMix);
    this.docRig.position.set(0, y, p.docZ);
    const fl = p.flutter * p.docAbsMix * 1.4;                            // whole-sheet tilt only once it is fully out
    this.docRig.rotation.set(Math.sin(p.phase * 0.8) * 0.10 * fl, Math.sin(p.phase * 0.5 + 0.7) * 0.16 * fl, Math.sin(p.phase * 0.55) * 0.035 * p.sway);
    this._rigRot = { x: this.docRig.rotation.x, y: this.docRig.rotation.y }; this._rigRotZ = this.docRig.rotation.z;
    const mouthW = this.envelope.position.y + this.mouthY;
    this._deformDoc(this.o.flutter * p.flutter, p.phase, mouthW, y);
    this._updateCamera();
  }

  /** place the (rigid) seal on the flap surface at its attachment point, following the strip frame */
  _attachSeal(theta, kappa) {
    const F = this.flap, s = this.sealS;
    foldStrip([s], theta, F.La, kappa, F.L, this.sealTmp);
    const phiRaw = s < F.La ? theta * boxRamp(s / F.La) : theta + kappa * Math.pow((s - F.La) / (F.L - F.La), 1.35);
    const phi = Math.min(phiRaw, Math.PI);
    const ny = Math.sin(phi), nz = -Math.cos(phi);          // outer normal of the flap in (y,z)
    const off = 0.0006;
    this.sealGroup.position.set(this.sealCenter.x, this.sealTmp.u[0] + ny * off, this.sealTmp.w[0] + nz * off);
    this.sealGroup.rotation.set(phi + Math.PI, 0, 0);
  }

  _deformFlap(theta, kappa, peel = 0, amp = 0) {
    const F = this.flap;
    const key = theta.toFixed(5) + '|' + kappa.toFixed(5) + '|' + peel.toFixed(4) + '|' + amp.toFixed(4);
    if (F.last === key) return; F.last = key;
    foldStrip(F.rows, theta, F.La, kappa, F.L, F.tmp);
    const pos = F.geom.attributes.position;
    const nR = F.rows.length, C = F.COLS + 1;
    // glued flap peeling: everything left of the travelling 'glue front' has come free and curls up off the
    // envelope (along the flap's surface normal), most at the free edge; right of it the flap is still stuck
    const P = this.o.peel, s0 = F.L - P.len * (F.L - F.La);
    const tu = F.tmp.u, tw = F.tmp.w;
    if (F.xMin === undefined) { let a = Infinity, b = -Infinity; for (const x of F.flapX) { a = Math.min(a, x); b = Math.max(b, x); } F.xMin = a; F.xMax = b; }
    const front = -P.front + (1 + 2 * P.front) * peel;              // in 0..1 across the flap, left -> right
    const on = amp > 0 && peel > 0;
    for (let r = 0; r < nR; r++) {
      const y0 = tu[r], z0 = tw[r];
      let ny = 0, nz = 0, q = 0;
      if (on && F.rows[r] > s0) {
        q = Math.pow((F.rows[r] - s0) / (F.L - s0), P.curl);
        const r0 = Math.max(0, r - 1), r1 = Math.min(nR - 1, r + 1);
        const dy = tu[r1] - tu[r0], dz = tw[r1] - tw[r0], dl = Math.hypot(dy, dz) || 1;
        ny = -dz / dl; nz = dy / dl; if (nz < 0) { ny = -ny; nz = -nz; }
      }
      for (let c = 0; c < C; c++) {
        const i = r * C + c, x = F.flapX[i];
        let y = y0, z = z0;
        if (q > 0) {
          const xn = (x - F.xMin) / (F.xMax - F.xMin);
          const free = smooth(0, 1, (front - xn) / P.front);          // 0 = still glued, 1 = come free
          const lift = P.lift * amp * q * free * (0.75 + 0.25 * free);
          y += ny * lift; z += nz * lift;
        }
        pos.setXYZ(i, x, y, z);
      }
    }
    pos.needsUpdate = true;
    F.geom.computeVertexNormals(); F.geom.computeBoundingSphere();
  }

  _deformPanel(P, theta, kappa) {
    const key = theta.toFixed(5) + '|' + kappa.toFixed(5);
    if (P.last === key) return; P.last = key;
    foldStrip(P.rows, theta, P.La, kappa, P.len, P.tmp);
    const pos = P.geom.attributes.position;
    const nR = P.rows.length, C = P.COLS + 1;
    for (let r = 0; r < nR; r++) {
      const y = P.tmp.u[r] * P.dirSign, z = P.tmp.w[r];
      for (let c = 0; c < C; c++) { const i = r * C + c; pos.setY(i, y); pos.setZ(i, z); }
    }
    pos.needsUpdate = true;
    P.geom.computeVertexNormals(); P.geom.computeBoundingSphere();
  }

  _framingDistance(w, h, fill, aspect) {
    const vfov = THREE.MathUtils.degToRad(this.o.fov);
    const tanH = Math.tan(vfov / 2);
    const needH = h / fill / 2, needW = w / fill / 2 / aspect;
    return Math.max(needH, needW) / tanH;
  }
  _updateCamera() {
    const a = this.camera.aspect || 1;
    const d0 = this._framingDistance(this.envW, this.envH, this.o.envelopeFill, a) + 0.03;
    const d1 = this._framingDistance(this.docDims.W + 2 * Math.abs(this.o.envRest.x) + 0.3, this.docDims.H + 1.5, this.o.letterFill, a) + 0.12;
    const v = this._forcedSize || !this.view ? { yaw: 0, pitch: 0, zoom: 1 } : this.view;
    const d = lerp(d0, d1, this.p.cam) * (1 + 0.34 * this.p.camMid) * v.zoom;
    if (this.o.host) { this._camDist = d; this._dirty = true; return; }
    const cp = Math.cos(v.pitch);
    this.camera.position.set(d * Math.sin(v.yaw) * cp, d * Math.sin(v.pitch), d * Math.cos(v.yaw) * cp);
    this.camera.lookAt(0, 0, 0);
    this.camera.near = Math.max(0.05, d - 7); this.camera.far = d + 9; this.camera.updateProjectionMatrix();
    // painted highlight needs the light direction in view space
    this.camera.updateMatrixWorld();
    sharedU.uLightView.value.copy(this.Ldir).transformDirection(this.camera.matrixWorldInverse);
  }
  /** hosted mode: distance the host camera should keep from this experience right now */
  get camDist() { return this._camDist || 10; }
  syncLight() {
    this.camera.updateMatrixWorld();
    sharedU.uLightView.value.copy(this.Ldir).transformDirection(this.camera.matrixWorldInverse);
    // keep the light frustum on the action
    if (this.sun) { this.sun.position.copy(this.Ldir).multiplyScalar(12); this.sun.target.position.set(0, 0, 0); }
  }

  _resize() {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (this._forcedSize) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.o.pixelRatioCap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this._updateCamera();
    this._dirty = true;
  }

  _render() {
    if (this.o.host) return;
    this._dirty = false;
    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------ offline frame export
  /** Render every frame deterministically at a fixed size. yields {i, t, canvas} */
  async *frames({ fps = 30, width = 1920, height = 1080, from = 0, to = this.o.timing.end } = {}) {
    const prev = { pr: this.renderer.getPixelRatio(), size: this.renderer.getSize(new THREE.Vector2()), aspect: this.camera.aspect, state: this.state, t: this.tl.time() };
    this._forcedSize = true; this.flapHit = null;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const n = Math.round((to - from) * fps) + 1;
    try {
      for (let i = 0; i < n; i++) {
        const t = from + i / fps;
        this.tl.pause(Math.min(t, this.o.timing.end));
        this._apply(); this._render();
        yield { i, t, canvas: this.renderer.domElement };
      }
    } finally {
      this._forcedSize = false;
      this.renderer.setPixelRatio(prev.pr);
      this.renderer.setSize(prev.size.x, prev.size.y, false);
      this.camera.aspect = prev.aspect;
      this.tl.pause(prev.t); this._apply(); this._render();
    }
  }

  /** RGBA PNG sequence in an (uncompressed) ZIP. Returns a Blob. */
  async exportPNGSequence(opts = {}) {
    const files = [];
    for await (const f of this.frames(opts)) {
      const blob = await new Promise((r) => f.canvas.toBlob(r, 'image/png'));
      files.push({ name: `envelope_${String(f.i).padStart(4, '0')}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      opts.onProgress && opts.onProgress(f.i, files.length);
    }
    return zipStore(files);
  }

  /**
   * Transparent WebM (VP9, falls back to VP8) encoded in the browser with WebCodecs.
   * Colour and alpha are encoded as two streams and muxed the standard way
   * (alpha = BlockAdditional, AlphaMode=1) — the same layout libvpx/ffmpeg write,
   * so it plays with transparency in Chrome/Edge/Firefox and imports into editors.
   */
  async exportWebM(opts = {}) {
    const { fps = 30, width = 1920, height = 1080, bitrate = 10e6 } = opts;
    if (typeof VideoEncoder === 'undefined') throw new Error('WebCodecs is not available in this browser — use exportPNGSequence().');
    const W = width & ~1, H = height & ~1;
    let codec = null, codecId = null;
    for (const [c, id] of [['vp09.00.10.08', 'V_VP9'], ['vp8', 'V_VP8']]) {
      const s = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate, framerate: fps });
      if (s.supported) { codec = c; codecId = id; break; }
    }
    if (!codec) throw new Error('No VP9/VP8 encoder available — use exportPNGSequence().');
    const cfg = { codec, width: W, height: H, bitrate, framerate: fps, latencyMode: 'quality' };
    const color = new Map(), alpha = new Map();
    let err = null;
    const mk = (store) => new VideoEncoder({ output: (ch) => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); store.set(ch.timestamp, { d, key: ch.type === 'key' }); }, error: (e) => (err = e) });
    const encC = mk(color), encA = mk(alpha);
    encC.configure(cfg); encA.configure({ ...cfg, bitrate: bitrate / 4 });
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const x2 = c2.getContext('2d', { willReadFrequently: true });
    const ySize = W * H, cSize = (W / 2) * (H / 2);
    const yuv = new Uint8Array(ySize + 2 * cSize), ya = new Uint8Array(ySize + 2 * cSize);
    ya.fill(128, ySize);
    const cs = { primaries: 'smpte170m', transfer: 'smpte170m', matrix: 'smpte170m', fullRange: false };
    const times = [];
    for await (const f of this.frames({ fps, width: W, height: H })) {
      x2.clearRect(0, 0, W, H); x2.drawImage(f.canvas, 0, 0);
      const px = x2.getImageData(0, 0, W, H).data;           // straight (un-premultiplied) RGBA
      rgbaToI420(px, W, H, yuv, ya);
      const ts = Math.round((f.i * 1e6) / fps), dur = Math.round(1e6 / fps), key = f.i % fps === 0;
      times.push(ts);
      const vc = new VideoFrame(yuv, { format: 'I420', codedWidth: W, codedHeight: H, timestamp: ts, duration: dur, colorSpace: cs });
      const va = new VideoFrame(ya, { format: 'I420', codedWidth: W, codedHeight: H, timestamp: ts, duration: dur, colorSpace: { ...cs, fullRange: true } });
      encC.encode(vc, { keyFrame: key }); encA.encode(va, { keyFrame: key }); vc.close(); va.close();
      while (encC.encodeQueueSize > 3 || encA.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      opts.onProgress && opts.onProgress(f.i);
      if (err) throw err;
    }
    await encC.flush(); await encA.flush(); encC.close(); encA.close();
    if (err) throw err;
    const frames = times.map((t) => ({ t, c: color.get(t), a: alpha.get(t) }));
    return muxAlphaWebM(frames, { width: W, height: H, fps, codecId });
  }
}

// ---------------------------------------------------------------- RGBA -> I420 (BT.601 limited) + alpha plane
function rgbaToI420(px, W, H, out, aout) {
  const ySize = W * H, cw = W >> 1, ch = H >> 1, uOff = ySize, vOff = ySize + cw * ch;
  for (let i = 0, p = 0; i < ySize; i++, p += 4) {
    const r = px[p], g = px[p + 1], b = px[p + 2];
    out[i] = 16 + ((65.738 * r + 129.057 * g + 25.064 * b) / 256) | 0;
    aout[i] = px[p + 3];
  }
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let r = 0, g = 0, b = 0, w = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const p = ((2 * y + dy) * W + 2 * x + dx) * 4, a = px[p + 3] + 1e-3;   // alpha-weighted: no dark fringes
      r += px[p] * a; g += px[p + 1] * a; b += px[p + 2] * a; w += a;
    }
    r /= w; g /= w; b /= w;
    const k = y * cw + x;
    out[uOff + k] = 128 + ((-37.945 * r - 74.494 * g + 112.439 * b) / 256) | 0;
    out[vOff + k] = 128 + ((112.439 * r - 94.154 * g - 18.285 * b) / 256) | 0;
  }
}

// ---------------------------------------------------------------- minimal WebM (Matroska) muxer with alpha
function muxAlphaWebM(frames, { width, height, fps, codecId }) {
  const enc = new TextEncoder();
  const id = (n) => { const b = []; while (n > 0) { b.unshift(n & 0xff); n = Math.floor(n / 256); } return b; };
  const size = (n) => { const b = [0x01]; for (let i = 6; i >= 0; i--) b.push(Math.floor(n / 2 ** (8 * i)) & 0xff); return b; };
  const cat = (arrs) => { let L = 0; for (const a of arrs) L += a.length; const o = new Uint8Array(L); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return o; };
  const el = (i, payload) => cat([Uint8Array.from(id(i)), Uint8Array.from(size(payload.length)), payload]);
  const uint = (i, v) => { const b = []; do { b.unshift(v & 0xff); v = Math.floor(v / 256); } while (v > 0); return el(i, Uint8Array.from(b)); };
  const sint16 = (v) => Uint8Array.from([(v >> 8) & 0xff, v & 0xff]);
  const str = (i, s) => el(i, enc.encode(s));
  const flt = (i, v) => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); return el(i, new Uint8Array(d.buffer)); };
  const ms = (us) => Math.round(us / 1000);
  const ebml = el(0x1a45dfa3, cat([uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8), str(0x4282, 'webm'), uint(0x4287, 4), uint(0x4285, 2)]));
  const dur = ms(frames.length ? frames[frames.length - 1].t : 0) + 1000 / fps;
  const info = el(0x1549a966, cat([uint(0x2ad7b1, 1000000), str(0x4d80, 'EnvelopeExperience'), str(0x5741, 'EnvelopeExperience'), flt(0x4489, dur)]));
  const video = el(0xe0, cat([uint(0xb0, width), uint(0xba, height), uint(0x53c0, 1)]));
  const tracks = el(0x1654ae6b, el(0xae, cat([uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), str(0x86, codecId), uint(0x9c, 0), uint(0x55ee, 1), video])));
  const clusters = [];
  let cur = null, base = 0, prevMs = 0;
  const flush = () => { if (cur) clusters.push(el(0x1f43b675, cat(cur))); };
  for (const f of frames) {
    const t = ms(f.t);
    if (f.c.key || !cur) { flush(); cur = [uint(0xe7, t)]; base = t; }
    const block = el(0xa1, cat([Uint8Array.from([0x81]), sint16(t - base), Uint8Array.from([0x00]), f.c.d]));
    const parts = [block];
    if (!f.c.key) { const rel = prevMs - t; parts.push(el(0xfb, Uint8Array.from([(rel >> 8) & 0xff, rel & 0xff]))); }
    if (f.a) parts.push(el(0x75a1, el(0xa6, cat([uint(0xee, 1), el(0xa5, f.a.d)]))));
    cur.push(el(0xa0, cat(parts)));
    prevMs = t;
  }
  flush();
  const segment = el(0x18538067, cat([info, tracks, ...clusters]));
  return new Blob([ebml, segment], { type: 'video/webm' });
}

// ---------------------------------------------------------------- tiny ZIP (store) writer
function crc32(buf) {
  let c, crc = 0xffffffff;
  const t = crc32.t || (crc32.t = (() => { const a = new Uint32Array(256); for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; a[n] = c >>> 0; } return a; })());
  for (let i = 0; i < buf.length; i++) crc = t[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(c.buffer, name);
    offset += 30 + name.length + size;
  }
  const csize = central.reduce((s, b) => s + (b.byteLength || b.length), 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}

export default DocumentExperience;
