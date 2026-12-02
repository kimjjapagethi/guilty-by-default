// src/EnvelopeExperience.js
import * as THREE from "three";
import { gsap } from "gsap";
var DEFAULTS = {
  assetBase: "./assets/",
  assets: null,
  // optional map { 'envelope_flap.jpg': url, ... } (e.g. data-URLs)
  clickToPlay: true,
  orbit: true,
  // drag = rotate, wheel / pinch = zoom, double-click = reset view
  zoomRange: [0.3, 2.6],
  pixelRatioCap: 2,
  shadowMapSize: 4096,
  fov: 16,
  // framing: fraction of the viewport the envelope / the unfolded letter occupies
  envelopeFill: 0.78,
  letterFill: 0.92,
  // timing (seconds). Whole sequence ≈ 4.5 s; click starts at `crack`.
  timing: {
    // phase 2 = unsealing (release), wax stays on the flap
    flap: 0.5,
    flapDur: 1.1,
    extract: 1.8,
    extractDur: 0.8,
    unfoldOuter: 2.56,
    unfoldOuterDur: 0.66,
    unfoldInner: 3.06,
    unfoldInnerDur: 0.7,
    exitEnvelope: 2.72,
    exitEnvelopeDur: 1.4,
    settle: 3.8,
    end: 4.5
  },
  // physical feel
  flapBend: 0.32,
  // max lag (rad) of the flap tip while it swings open
  letterBend: 0.42,
  // max lag (rad) of the letter panel ends while unfolding
  envRest: { x: 0.62, rot: -0.16 },
  // where the envelope settles behind the open letter (offset right, tilted ~9°)
  waxThickness: 0.032,
  // world units at the rim crest (envelope width = 3)
  waxTint: 16777215,
  // albedo multiplier (calibrated against the photo)
  lightIntensity: 1,
  // overall exposure multiplier
  shadowStrength: 0.62,
  onStateChange: null
  // (state) => void   'idle' | 'playing' | 'done'
};
var clamp = (x, a, b) => Math.min(b, Math.max(a, x));
var smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
var lerp = (a, b, t) => a + (b - a) * t;
var boxRamp = (u) => 0.5 * smooth(0, 0.14, u) + 0.5 * smooth(0.86, 1, u);
function foldStrip(sRows, theta, La, kappa, L, out) {
  const n1 = 64, n2 = 360, N = n1 + n2;
  const S = foldStrip.S || (foldStrip.S = new Float64Array(N + 1));
  const U = foldStrip.U || (foldStrip.U = new Float64Array(N + 1));
  const Wz = foldStrip.W || (foldStrip.W = new Float64Array(N + 1));
  const phiAt = (s) => {
    const p = s < La ? theta * boxRamp(s / La) : theta + kappa * Math.pow((s - La) / Math.max(L - La, 1e-6), 1.35);
    return Math.min(p, Math.PI);
  };
  S[0] = 0;
  U[0] = 0;
  Wz[0] = 0;
  for (let i2 = 1; i2 <= N; i2++) {
    const s1 = i2 <= n1 ? La * i2 / n1 : La + (L - La) * (i2 - n1) / n2;
    const s0 = S[i2 - 1], ds = s1 - s0, p = phiAt((s0 + s1) * 0.5);
    S[i2] = s1;
    U[i2] = U[i2 - 1] + Math.cos(p) * ds;
    Wz[i2] = Wz[i2 - 1] + Math.sin(p) * ds;
  }
  let i = 0;
  for (let j = 0; j < sRows.length; j++) {
    const s = sRows[j];
    while (i < N - 1 && S[i + 1] < s) i++;
    const t = clamp((s - S[i]) / Math.max(S[i + 1] - S[i], 1e-12), 0, 1);
    out.u[j] = lerp(U[i], U[i + 1], t);
    out.w[j] = lerp(Wz[i], Wz[i + 1], t);
  }
  return out;
}
function foldOffset(La) {
  const o = { u: [0], w: [0] };
  foldStrip([La], Math.PI, La, 0, La, o);
  return o.w[0];
}
function solveLaForOffset(target) {
  let lo = 5e-4, hi = 0.5;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    foldOffset(m) < target ? lo = m : hi = m;
  }
  return (lo + hi) / 2;
}
function rowsFor(L, La, nCrease, nFlat) {
  const r = [];
  for (let i = 0; i <= nCrease; i++) r.push(La * i / nCrease);
  for (let i = 1; i <= nFlat; i++) r.push(La + (L - La) * i / nFlat);
  return r;
}
function makeSoftboxScene() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 657930, side: THREE.BackSide }));
  s.add(room);
  const box = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7, 7) }));
  box.position.set(-0.6, 4.2, 3.4);
  box.lookAt(0, 0, 0);
  s.add(box);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.03, 0.03) }));
  fill.position.set(0, -1, 6);
  fill.lookAt(0, 0, 0);
  s.add(fill);
  return s;
}
var PAINT = {
  bands: 3,
  soft: 0.13,
  quant: 0.9,
  brush: 0.22,
  lo: 0.5,
  hi: 1.22,
  light: new THREE.Color(1.07, 1, 0.88),
  lightLevel: 1.14,
  // a broad pool of warm light falling diagonally across the set (world space, like light on a wall)
  poolDir: new THREE.Vector2(-0.55, 0.83),
  poolLo: 0.92,
  poolHi: 1.17,
  poolScale: 0.26,
  shadow: new THREE.Color(0.7, 0.74, 0.98),
  shadowLevel: 0.72
};
var sharedU = { uLightView: { value: new THREE.Vector3(0, 0.6, 0.8) } };
function paintMat({ map, brush, side = THREE.FrontSide, aoMap = null, highlight = 0, hiColor = 15915460, bump = 0.9, vertexColors = false, tint = 16777215, pool = 1 } = {}) {
  const m = new THREE.MeshLambertMaterial({ map, side, vertexColors, color: tint });
  if (brush) {
    m.bumpMap = brush;
    m.bumpScale = bump;
  }
  if (aoMap) {
    m.aoMap = aoMap;
    m.aoMapIntensity = 1;
  }
  const U = {
    brushMap: { value: brush },
    uBands: { value: PAINT.bands },
    uSoft: { value: PAINT.soft },
    uQuant: { value: PAINT.quant },
    uBrush: { value: brush ? PAINT.brush : 0 },
    uLo: { value: PAINT.lo },
    uHi: { value: PAINT.hi },
    uLightTint: { value: PAINT.light },
    uLightLevel: { value: PAINT.lightLevel },
    uShadowTint: { value: PAINT.shadow },
    uShadowLevel: { value: PAINT.shadowLevel },
    uHi: { value: PAINT.hi },
    uHighlight: { value: highlight },
    uHiColor: { value: new THREE.Color(hiColor) },
    uLightView: sharedU.uLightView,
    uPoolDir: { value: PAINT.poolDir },
    uPool: { value: new THREE.Vector3(PAINT.poolLo, PAINT.poolHi, PAINT.poolScale) },
    uPoolAmt: { value: pool }
  };
  m.userData.paint = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPaintWorld;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPaintWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        uniform sampler2D brushMap; uniform float uBands, uSoft, uQuant, uBrush, uLo, uHi, uLightLevel, uShadowLevel, uHighlight;
        uniform vec3 uLightTint, uShadowTint, uHiColor, uLightView, uPool; uniform vec2 uPoolDir; uniform float uPoolAmt;
        varying vec3 vPaintWorld;`).replace("#include <opaque_fragment>", `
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
  m.customProgramCacheKey = () => "paint" + (highlight > 0 ? "H" : "") + (brush ? "B" : "");
  return m;
}
var EnvelopeExperience = class {
  constructor(container, options = {}) {
    this.container = container;
    this.o = { ...DEFAULTS, ...options, timing: { ...DEFAULTS.timing, ...options.timing || {} } };
    this.state = "idle";
    this.p = this._initialParams();
    this._dirty = true;
    this.ready = this._init();
  }
  // ------------------------------------------------------------ public API
  play() {
    if (!this.tl || this.state !== "idle") return false;
    this._setState("playing");
    this.tl.play(this.o.timing.flap);
    return true;
  }
  reset() {
    if (!this.tl) return;
    this.tl.pause(0);
    this._apply();
    this._setState("idle");
  }
  replay() {
    this.reset();
    requestAnimationFrame(() => this.play());
  }
  seek(t) {
    if (!this.tl) return;
    this.tl.pause(t);
    this._apply();
    this._render();
  }
  get duration() {
    return this.o.timing.end;
  }
  dispose() {
    cancelAnimationFrame(this._raf);
    this._ro && this._ro.disconnect();
    this.tl && this.tl.kill();
    this.renderer.dispose();
    this.scene.traverse((o) => {
      o.geometry && o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
    this.renderer.domElement.remove();
  }
  // ------------------------------------------------------------ setup
  async _init() {
    const o = this.o;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%;background:transparent;touch-action:manipulation;outline:none;";
    canvas.setAttribute("aria-label", "Sealed envelope. Click to open.");
    canvas.setAttribute("role", "button");
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    renderer.setClearColor(0, 0);
    renderer.setClearAlpha(0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer = renderer;
    const scene = new THREE.Scene();
    scene.background = null;
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(o.fov, 1, 0.5, 80);
    const url = (n) => o.assets && o.assets[n] || o.assetBase + n;
    const geo = await (await fetch(url("geometry.json"))).json();
    this.geo = geo;
    const tl = new THREE.TextureLoader();
    const load = (n, srgb = true) => new Promise((res, rej) => tl.load(url(n), (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      res(t);
    }, void 0, rej));
    const loadImg = (n) => new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url(n);
    });
    const [tFlap, tPocket, tInner, tLetter, tLetterBack, tWaxA, imgWaxH, bFlap, bPocket, bInner, bLetter, bWax, tTear] = await Promise.all([
      load("envelope_flap_paint.jpg"),
      load("envelope_pocket_paint.jpg"),
      load("envelope_inner_paint.jpg"),
      load("letter_front_paint.jpg"),
      load("letter_back_paint.jpg"),
      load("wax_paint.png"),
      loadImg("wax_height.png"),
      load("envelope_flap_brush.png", false),
      load("envelope_pocket_brush.png", false),
      load("envelope_inner_brush.png", false),
      load("letter_brush.png", false),
      load("wax_brush.png", false),
      load("wax_tear.png")
    ]);
    this.tex = { tFlap, tPocket, tInner, tLetter, tLetterBack, tWaxA, bFlap, bPocket, bInner, bLetter, bWax, tTear };
    const c = document.createElement("canvas");
    c.width = imgWaxH.width;
    c.height = imgWaxH.height;
    const cx = c.getContext("2d");
    cx.drawImage(imgWaxH, 0, 0);
    this.waxH = { w: c.width, h: c.height, d: cx.getImageData(0, 0, c.width, c.height).data };
    const Ldir = new THREE.Vector3(0.1, 0.78, 0.62).normalize();
    this.Ldir = Ldir;
    const k = o.lightIntensity;
    const dirShare = 0.5;
    const amb = new THREE.AmbientLight(16777215, Math.PI * (1 - dirShare) * k);
    const sun = new THREE.DirectionalLight(16777215, Math.PI * dirShare * k / Ldir.z);
    sun.castShadow = true;
    sun.shadow.mapSize.set(o.shadowMapSize, o.shadowMapSize);
    sun.shadow.radius = 7;
    sun.shadow.blurSamples = 16;
    sun.shadow.bias = -4e-4;
    sun.shadow.normalBias = 0;
    sun.shadow.intensity = o.shadowStrength;
    const sc = sun.shadow.camera;
    sc.left = -2.4;
    sc.right = 2.4;
    sc.top = 4.2;
    sc.bottom = -4.6;
    sc.near = 1;
    sc.far = 30;
    scene.add(amb, sun, sun.target);
    this.sun = sun;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTex = pmrem.fromScene(makeSoftboxScene(), 0.02).texture;
    pmrem.dispose();
    this._buildEnvelope();
    this._buildSeal();
    this._buildLetter();
    this._buildTimeline();
    const onActivate = (e) => {
      if (o.clickToPlay) {
        e.preventDefault && e.preventDefault();
        this.play();
      }
    };
    this._setupOrbit(canvas, onActivate);
    canvas.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") onActivate(e);
    });
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.container);
    this._resize();
    this._apply();
    const loop = () => {
      this._raf = requestAnimationFrame(loop);
      if (this._stepView()) this._dirty = true;
      if (this._dirty) this._render();
    };
    loop();
    return this;
  }
  // ------------------------------------------------------------ orbit / zoom (drag to rotate, wheel/pinch to zoom, double-click to reset)
  _setupOrbit(canvas, onActivate) {
    const v = this.view = { yaw: 0, pitch: 0, zoom: 1, ty: 0, tp: 0, tz: 1 };
    const ptrs = /* @__PURE__ */ new Map();
    let downAt = null, moved = 0, pinch0 = 0, zoom0 = 1;
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        downAt = { x: e.clientX, y: e.clientY };
        moved = 0;
      }
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
        zoom0 = v.tz;
        moved = 99;
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const p0 = ptrs.get(e.pointerId);
      if (!p0 || !this.o.orbit) return;
      const dx = e.clientX - p0.x, dy = e.clientY - p0.y;
      p0.x = e.clientX;
      p0.y = e.clientY;
      if (ptrs.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) {
          v.ty -= dx * 65e-4;
          v.tp = clamp(v.tp + dy * 65e-4, -1.35, 1.35);
          this._dirty = true;
        }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) v.tz = clamp(zoom0 * (pinch0 / d), this.o.zoomRange[0], this.o.zoomRange[1]);
      }
    });
    const up = (e) => {
      const wasTap = ptrs.size === 1 && moved <= 6;
      ptrs.delete(e.pointerId);
      if (wasTap && downAt) onActivate(e);
      if (ptrs.size === 0) downAt = null;
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", (e) => ptrs.delete(e.pointerId));
    canvas.addEventListener("wheel", (e) => {
      if (!this.o.orbit) return;
      e.preventDefault();
      v.tz = clamp(v.tz * Math.exp(e.deltaY * 12e-4), this.o.zoomRange[0], this.o.zoomRange[1]);
    }, { passive: false });
    canvas.addEventListener("dblclick", () => this.resetView());
  }
  resetView() {
    if (!this.view) return;
    this.view.ty = 0;
    this.view.tp = 0;
    this.view.tz = 1;
    this._dirty = true;
  }
  _stepView() {
    const v = this.view;
    if (!v) return false;
    const k = 0.16;
    const d = Math.abs(v.ty - v.yaw) + Math.abs(v.tp - v.pitch) + Math.abs(v.tz - v.zoom);
    if (d < 1e-4) {
      v.yaw = v.ty;
      v.pitch = v.tp;
      v.zoom = v.tz;
      return false;
    }
    v.yaw += (v.ty - v.yaw) * k;
    v.pitch += (v.tp - v.pitch) * k;
    v.zoom += (v.tz - v.zoom) * k;
    this._updateCamera();
    return true;
  }
  _initialParams() {
    return {
      hold: 0,
      flap: Math.PI,
      flapBend: 0,
      envY: 0,
      envX: 0,
      envRot: 0,
      letterY: null,
      letterZ: 0,
      unfoldOuter: Math.PI,
      unfoldInner: Math.PI,
      bendOuter: 0,
      bendInner: 0,
      cam: 0
    };
  }
  // ------------------------------------------------------------ envelope
  _buildEnvelope() {
    const g = this.geo, W = g.W, H = g.H;
    const k = 3 / W;
    this.k = k;
    this.envW = 3;
    this.envH = H * k;
    const top = this.envH / 2;
    this.envTop = top;
    const px2w = (x, y) => new THREE.Vector2(x * k - 1.5, (H / 2 - y) * k);
    const uvOf = (x, y) => [x / W, 1 - y / H];
    this.Z = { back: 0, letter: 3e-3, side: 0.02, bottom: 0.024, flapGap: 0.028 };
    this.envelope = new THREE.Group();
    this.envelope.name = "Envelope";
    this.scene.add(this.envelope);
    const T = this.tex;
    const brushOf = (map) => map === T.tFlap ? T.bFlap : map === T.tPocket ? T.bPocket : T.bInner;
    const paperMat = (map, extra = {}) => paintMat({ map, brush: brushOf(map), ...extra });
    const shapeMesh = (poly2, z, map, name) => {
      const shape = new THREE.Shape(poly2.map(([x, y]) => px2w(x, y)));
      const geom = new THREE.ShapeGeometry(shape, 24);
      const pos2 = geom.attributes.position, uv2 = geom.attributes.uv;
      for (let i = 0; i < pos2.count; i++) {
        const X = pos2.getX(i), Y = pos2.getY(i);
        const px = (X + 1.5) / k, py = H / 2 - Y / k;
        uv2.setXY(i, ...uvOf(px, py));
      }
      const m = new THREE.Mesh(geom, paperMat(map, { side: THREE.DoubleSide }));
      m.position.z = z;
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    {
      const geom = new THREE.PlaneGeometry(3, this.envH, 1, 1);
      const ao = this._makeInteriorAO();
      const mat = paperMat(this.tex.tInner, { aoMap: ao });
      geom.setAttribute("uv1", geom.attributes.uv);
      const m = new THREE.Mesh(geom, mat);
      m.name = "Envelope_Back";
      m.receiveShadow = true;
      m.castShadow = true;
      this.envelope.add(m);
      const outside = new THREE.Mesh(geom, paperMat(this.tex.tInner, { side: THREE.BackSide }));
      outside.name = "Envelope_Back_Outside";
      outside.receiveShadow = true;
      this.envelope.add(outside);
      this.envBack = m;
    }
    const sides = new THREE.Group();
    sides.name = "Envelope_Side_Folds";
    sides.add(shapeMesh(g.sideL, this.Z.side, this.tex.tPocket, "Envelope_Side_Fold_L"));
    sides.add(shapeMesh(g.sideR, this.Z.side, this.tex.tPocket, "Envelope_Side_Fold_R"));
    this.envelope.add(sides);
    this.envFront = shapeMesh(g.bottom, this.Z.bottom, this.tex.tPocket, "Envelope_Front");
    this.envelope.add(this.envFront);
    const flapZ = this.Z.bottom + this.Z.flapGap;
    const La = solveLaForOffset(flapZ);
    const tipY = g.tip[1];
    const L = La + tipY * k;
    const rows = rowsFor(L, La, 14, 90);
    const poly = g.flap;
    const extentAt = (py) => {
      let xl = Infinity, xr = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a[1] - py) * (b[1] - py) <= 0 && a[1] !== b[1]) {
          const x = a[0] + (py - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
          xl = Math.min(xl, x);
          xr = Math.max(xr, x);
        }
      }
      if (!isFinite(xl)) {
        xl = g.tip[0] - 0.5;
        xr = g.tip[0] + 0.5;
      }
      return [xl, xr];
    };
    const COLS = 96;
    const nR = rows.length;
    const pos = new Float32Array(nR * (COLS + 1) * 3), uv = new Float32Array(nR * (COLS + 1) * 2);
    const flapX = new Float32Array(nR * (COLS + 1));
    for (let r = 0; r < nR; r++) {
      const s = rows[r];
      const py = s >= La ? Math.max(0.5, (s - La) / k) : Math.max(0.5, (La - s) / k);
      const [xl, xr] = extentAt(Math.min(py, tipY - 0.01));
      for (let c = 0; c <= COLS; c++) {
        const px = lerp(xl, xr, c / COLS);
        const i = r * (COLS + 1) + c;
        flapX[i] = px * k - 1.5;
        uv[i * 2] = px / W;
        uv[i * 2 + 1] = 1 - py / H;
      }
    }
    const idx = [];
    for (let r = 0; r < nR - 1; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const fg = new THREE.BufferGeometry();
    const col = new Float32Array(nR * (COLS + 1) * 3);
    for (let r = 0; r < nR; r++) {
      const sh = rows[r] < La ? 0.78 : 1 - 0.22 * Math.exp(-(rows[r] - La) / 4e-3);
      for (let c = 0; c <= COLS; c++) {
        const i = (r * (COLS + 1) + c) * 3;
        col[i] = col[i + 1] = col[i + 2] = sh;
      }
    }
    fg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    fg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    fg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    fg.setIndex(idx);
    const flap = new THREE.Group();
    flap.name = "Envelope_Flap";
    const outer = new THREE.Mesh(fg, paperMat(this.tex.tFlap, { side: THREE.FrontSide, vertexColors: true }));
    const inner = new THREE.Mesh(fg, paperMat(this.tex.tInner, { side: THREE.BackSide }));
    outer.name = "Envelope_Flap_Outer";
    inner.name = "Envelope_Flap_Inner";
    for (const m of [outer, inner]) {
      m.castShadow = true;
      m.receiveShadow = true;
      flap.add(m);
    }
    flap.position.set(0, top, 0);
    this.envelope.add(flap);
    this.flap = { group: flap, geom: fg, rows, La, L, COLS, flapX, tmp: { u: new Float32Array(nR), w: new Float32Array(nR) }, last: null };
    this.flapZ = flapZ;
  }
  _makeInteriorAO() {
    const g = this.geo, W = 768, H = Math.round(768 * g.H / g.W);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, W, H);
    const s = W / g.W;
    x.filter = "blur(10px)";
    x.fillStyle = "rgb(150,150,150)";
    for (const poly of [g.sideL, g.sideR, g.bottom]) {
      x.beginPath();
      poly.forEach(([px, py], i) => i ? x.lineTo(px * s, py * s) : x.moveTo(px * s, py * s));
      x.closePath();
      x.fill();
    }
    x.filter = "none";
    const gr = x.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(1, "rgba(0,0,0,0.18)");
    x.fillStyle = gr;
    x.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }
  // ------------------------------------------------------------ wax seal
  _waxHeightAt(u, v) {
    const { w, h, d } = this.waxH;
    const S = this.geo.sealTex.size;
    const x = clamp(u / S * w, 0, w - 1.001), y = clamp(v / S * h, 0, h - 1.001);
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const p = (xx, yy) => d[(yy * w + xx) * 4] / 255;
    return lerp(lerp(p(x0, y0), p(x0 + 1, y0), fx), lerp(p(x0, y0 + 1), p(x0 + 1, y0 + 1), fx), fy) * 1.15;
  }
  _buildSeal() {
    const g = this.geo, k = this.k, st = g.sealTex, seal = g.seal;
    const NRAD = seal.r.length;
    const Rof = (th) => {
      const f = (th / (2 * Math.PI) % 1 + 1) % 1 * NRAD;
      const i = Math.floor(f), t = f - i;
      return lerp(seal.r[i % NRAD], seal.r[(i + 1) % NRAD], t);
    };
    const T = this.o.waxThickness;
    const ccx = st.cx, ccy = st.cy, S = st.size;
    const vert = (rho, th) => {
      const rr = rho * Rof(th) * 0.995;
      const px = ccx + rr * Math.cos(th), py = ccy + rr * Math.sin(th);
      const hgt = this._waxHeightAt(px, py) * T * (rho > 0.999 ? 0 : 1);
      return [rr * Math.cos(th) * k, -rr * Math.sin(th) * k, hgt, px / S, 1 - py / S];
    };
    const NR = 72, NS = 288;
    const buildSurface = (thA, thB, cols) => {
      const P = [], U = [], I = [];
      for (let r = 0; r <= NR; r++) {
        const rho = Math.pow(r / NR, 0.85);
        const a = thA(rho), b = thB(rho);
        for (let c = 0; c <= cols; c++) {
          const v = vert(rho, lerp(a, b, c / cols));
          P.push(v[0], v[1], v[2]);
          U.push(v[3], v[4]);
        }
      }
      for (let r = 0; r < NR; r++) for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
        I.push(a, b, d, b, e, d);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      geom.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      geom.setIndex(I);
      geom.computeVertexNormals();
      return geom;
    };
    const waxMat = paintMat({ map: this.tex.tWaxA, brush: this.tex.bWax, highlight: 0.5, hiColor: 9063006, bump: 0.7, tint: this.o.waxTint });
    Object.assign(waxMat.userData.paint, {});
    const sealGroup = new THREE.Group();
    sealGroup.name = "Wax_Seal_Root";
    const vertRef = vert;
    const sc = new THREE.Vector2(seal.cx * k - 1.5, (g.H / 2 - seal.cy) * k);
    this.sealCenter = sc;
    sealGroup.position.set(sc.x, sc.y, this.flapZ + 6e-4);
    this.envelope.add(sealGroup);
    {
      const N = 256, cv = document.createElement("canvas");
      cv.width = cv.height = N;
      const x = cv.getContext("2d"), gr = x.createRadialGradient(N / 2, N / 2 + 6, N * 0.2, N / 2, N / 2 + 10, N * 0.5);
      x.fillStyle = "#000";
      x.fillRect(0, 0, N, N);
      gr.addColorStop(0, "rgb(255,255,255)");
      gr.addColorStop(0.55, "rgb(190,190,190)");
      gr.addColorStop(0.8, "rgb(56,56,56)");
      gr.addColorStop(1, "rgb(0,0,0)");
      x.fillStyle = gr;
      x.fillRect(0, 0, N, N);
      const am = new THREE.CanvasTexture(cv);
      am.colorSpace = THREE.NoColorSpace;
      const R = 245 * 1.36 * k;
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshBasicMaterial({ color: 1703941, alphaMap: am, transparent: true, opacity: 0.7, depthWrite: false }));
      dec.position.set(0, -0.012, -3e-4);
      dec.renderOrder = 1;
      dec.name = "Wax_Seal_ContactShadow";
      sealGroup.add(dec);
      this.sealDecal = dec;
    }
    const intact = new THREE.Mesh(buildSurface(() => 0, () => Math.PI * 2, NS), waxMat);
    intact.name = "Wax_Seal";
    intact.castShadow = true;
    intact.receiveShadow = true;
    sealGroup.add(intact);
    {
      const P = [0, 0, 0], I = [], UV = [ccx / S, 1 - ccy / S];
      for (let j = 0; j <= NS; j++) {
        const v = vert(1, j / NS * Math.PI * 2);
        P.push(v[0], v[1], 2e-4);
        UV.push(v[3], v[4]);
      }
      for (let j = 1; j <= NS; j++) I.push(0, j + 1, j);
      const gb = new THREE.BufferGeometry();
      gb.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      gb.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
      gb.setIndex(I);
      gb.computeVertexNormals();
      const bottom = new THREE.Mesh(gb, paintMat({ map: this.tex.tWaxA, brush: this.tex.bWax, side: THREE.DoubleSide, tint: 11575456 }));
      bottom.name = "Wax_Seal_Base";
      sealGroup.add(bottom);
    }
    this.sealIntact = intact;
    this.sealGroup = sealGroup;
    this.envelope.remove(sealGroup);
    this.flap.group.add(sealGroup);
    this.sealS = this.flap.La + seal.cy * k;
    this.sealTmp = { u: new Float32Array(1), w: new Float32Array(1) };
    this.sealGroup.remove(this.sealDecal);
    this.sealDecal.position.set(sc.x, sc.y - 0.012, this.flapZ + 3e-4);
    this.envelope.add(this.sealDecal);
    {
      const Sz = S * k, tm = paintMat({ map: this.tex.tTear, brush: this.tex.bWax, bump: 0.3 });
      tm.transparent = true;
      tm.depthWrite = false;
      tm.polygonOffset = true;
      tm.polygonOffsetFactor = -2;
      const tear = new THREE.Mesh(new THREE.PlaneGeometry(Sz, Sz), tm);
      tear.position.set((st.x0 + S / 2) * k - 1.5, (g.H / 2 - (st.y0 + S / 2)) * k, this.Z.bottom + 4e-4);
      tear.name = "Envelope_Seal_Tear";
      tear.receiveShadow = true;
      tear.renderOrder = 0;
      this.envelope.add(tear);
    }
  }
  _makeCrackTexture(cracks, Rof, ccx, ccy, S) {
    const N = 1024, s = N / S;
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const x = c.getContext("2d");
    x.fillStyle = "rgb(0,0,0)";
    x.fillRect(0, 0, N, N);
    x.lineCap = "round";
    x.lineJoin = "round";
    const STEPS = 80;
    for (const fn of cracks) {
      for (let i = 0; i < STEPS; i++) {
        const r0 = i / STEPS, r1 = (i + 1) / STEPS;
        const p = (rho) => {
          const th = fn(rho), rr = rho * Rof(th);
          return [(ccx + rr * Math.cos(th)) * s, (ccy + rr * Math.sin(th)) * s];
        };
        const a = p(r0), b = p(r1);
        const prog = Math.round(r0 * 255);
        x.strokeStyle = `rgb(255,${prog},0)`;
        x.lineWidth = 3.4 + 2.2 * (1 - r0);
        x.beginPath();
        x.moveTo(a[0], a[1]);
        x.lineTo(b[0], b[1]);
        x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.flipY = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    return t;
  }
  // ------------------------------------------------------------ letter
  _buildLetter() {
    const g = this.geo.letter;
    const LW = 2.6, s = LW / g.W;
    const ht = g.folds[0] * s, hm = (g.folds[1] - g.folds[0]) * s, hb = (g.H - g.folds[1]) * s;
    this.letterDims = { LW, ht, hm, hb, H: g.H * s };
    const rig = new THREE.Group();
    rig.name = "Letter";
    this.scene.add(rig);
    this.letterRig = rig;
    const matF = paintMat({ map: this.tex.tLetter, brush: this.tex.bLetter, side: THREE.FrontSide, bump: 0.4, pool: 0.55 });
    const matB = paintMat({ map: this.tex.tLetterBack, brush: this.tex.bLetter, side: THREE.BackSide, bump: 0.4, pool: 0.55 });
    const COLS = 36;
    const LaT = solveLaForOffset(0.0115), LaB = solveLaForOffset(42e-4);
    const makePanel = (name, len, La, vFrom, vTo, dirSign) => {
      const rows = La > 0 ? rowsFor(len, La, 10, 60) : Array.from({ length: 41 }, (_, i) => len * i / 40);
      const nR = rows.length;
      const pos = new Float32Array(nR * (COLS + 1) * 3), uv = new Float32Array(nR * (COLS + 1) * 2);
      for (let r = 0; r < nR; r++) {
        const v = lerp(vFrom, vTo, rows[r] / len);
        for (let c = 0; c <= COLS; c++) {
          const i = r * (COLS + 1) + c;
          uv[i * 2] = c / COLS;
          uv[i * 2 + 1] = v;
          pos[i * 3] = (c / COLS - 0.5) * LW;
        }
      }
      const idx = [];
      for (let r = 0; r < nR - 1; r++) for (let c = 0; c < COLS; c++) {
        const a = r * (COLS + 1) + c, b2 = a + 1, d = a + COLS + 1, e = d + 1;
        if (dirSign > 0) idx.push(a, b2, d, b2, e, d);
        else idx.push(a, d, b2, b2, d, e);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geom.setIndex(idx);
      const grp = new THREE.Group();
      grp.name = name;
      const f = new THREE.Mesh(geom, matF), b = new THREE.Mesh(geom, matB);
      f.name = name + "_Front";
      b.name = name + "_Back";
      for (const m of [f, b]) {
        m.castShadow = true;
        m.receiveShadow = true;
        grp.add(m);
      }
      rig.add(grp);
      return { grp, geom, rows, len, La, dirSign, COLS, tmp: { u: new Float32Array(nR), w: new Float32Array(nR) }, last: null };
    };
    const H = g.H;
    const vTopCrease = 1 - g.folds[0] / H, vBotCrease = 1 - g.folds[1] / H;
    this.panelTop = makePanel("Letter_Top", ht, LaT, vTopCrease, 1, 1);
    this.panelMid = makePanel("Letter_Middle", hm, 0, vBotCrease, vTopCrease, 1);
    this.panelBot = makePanel("Letter_Bottom", hb, LaB, vBotCrease, 0, -1);
    this.panelTop.grp.position.y = hm / 2;
    this.panelBot.grp.position.y = -hm / 2;
    {
      const p = this.panelMid.geom.attributes.position;
      const nR = this.panelMid.rows.length;
      for (let r = 0; r < nR; r++) for (let c = 0; c <= COLS; c++) {
        const i = r * (COLS + 1) + c;
        p.setY(i, -hm / 2 + this.panelMid.rows[r]);
        p.setZ(i, 0);
      }
      p.needsUpdate = true;
      this.panelMid.geom.computeVertexNormals();
      this.panelMid.geom.computeBoundingSphere();
    }
    this.letterInY = -this.envH / 2 + 0.045 + hm / 2;
    const g2 = this.geo, k = this.k;
    const xEdgePx = (1.5 - LW / 2) / k;
    const sl = g2.sideL, yEdgePx = sl[0][1] + (sl[1][1] - sl[0][1]) * xEdgePx / sl[1][0];
    const yEdge = (g2.H / 2 - yEdgePx) * k;
    this.letterOutY = yEdge + 0.05 + hm / 2;
    this.letterFinalY = -(ht - hb) / 2 + 0.24;
    this.envRestY = -1.06;
  }
  // ------------------------------------------------------------ timeline
  _buildTimeline() {
    const T = this.o.timing, p = this.p;
    const tl = gsap.timeline({ paused: true, onUpdate: () => this._apply(), onComplete: () => this._setState("done") });
    const envPre = -0.86;
    p.letterY = this.letterInY;
    p.letterZ = this.Z.letter;
    tl.to(p, { flap: 0, duration: T.flapDur, ease: "sine.inOut" }, T.flap);
    tl.to(p, { flapBend: 1, duration: T.flapDur * 0.5, ease: "sine.out" }, T.flap);
    tl.to(p, { flapBend: 0, duration: T.flapDur * 0.55, ease: "sine.inOut" }, T.flap + T.flapDur * 0.5);
    tl.to(p, { cam: 1, duration: 1.6, ease: "sine.inOut" }, T.flap + 0.15);
    tl.to(p, { envY: envPre, duration: 1.1, ease: "sine.inOut" }, T.flap + 0.2);
    tl.to(p, { letterY: this.letterOutY + envPre, duration: T.extractDur, ease: "power2.inOut" }, T.extract);
    tl.to(p, { letterZ: 0.16, duration: 0.5, ease: "power2.out" }, T.extract + T.extractDur - 0.16);
    tl.to(p, { letterY: this.letterFinalY, duration: 1.25, ease: "power2.inOut" }, T.unfoldOuter - 0.06);
    tl.to(p, { unfoldOuter: 0, duration: T.unfoldOuterDur, ease: "sine.inOut" }, T.unfoldOuter);
    tl.to(p, { bendOuter: 1, duration: T.unfoldOuterDur * 0.5, ease: "sine.out" }, T.unfoldOuter);
    tl.to(p, { bendOuter: 0, duration: T.unfoldOuterDur * 0.6, ease: "sine.inOut" }, T.unfoldOuter + T.unfoldOuterDur * 0.5);
    tl.to(p, { unfoldInner: 0, duration: T.unfoldInnerDur, ease: "sine.inOut" }, T.unfoldInner);
    tl.to(p, { bendInner: 1, duration: T.unfoldInnerDur * 0.5, ease: "sine.out" }, T.unfoldInner);
    tl.to(p, { bendInner: 0, duration: T.unfoldInnerDur * 0.6, ease: "sine.inOut" }, T.unfoldInner + T.unfoldInnerDur * 0.5);
    tl.to(p, { envY: this.envRestY, envX: this.o.envRest.x, envRot: this.o.envRest.rot, duration: T.exitEnvelopeDur, ease: "sine.inOut" }, T.exitEnvelope);
    tl.to(p, { letterZ: 0.12, duration: T.end - T.settle, ease: "power2.out" }, T.settle);
    tl.set({}, {}, T.end);
    this.tl = tl;
  }
  _setState(s) {
    this.state = s;
    this.renderer.domElement.style.cursor = s === "idle" && this.o.clickToPlay ? "pointer" : "default";
    this.o.onStateChange && this.o.onStateChange(s);
  }
  // ------------------------------------------------------------ per-frame application of params
  _apply() {
    const p = this.p;
    this._dirty = true;
    this.envelope.position.set(p.envX, p.envY, 0);
    this.envelope.rotation.z = p.envRot;
    this.sealDecal.material.opacity = 0.7 * clamp((p.flap - (Math.PI - 0.35)) / 0.3, 0, 1);
    const kappa = p.flapBend * this.o.flapBend * Math.min(1, (Math.PI - p.flap) / 0.5) + p.hold * 0.07;
    this._deformFlap(p.flap, kappa);
    this._attachSeal(p.flap, kappa);
    this.letterRig.position.set(0, p.letterY + (p.letterY === this.letterInY ? p.envY : 0), p.letterZ);
    if (this.tl && this.tl.time() < this.o.timing.extract) this.letterRig.position.y = this.letterInY + p.envY;
    const bo = p.bendOuter * this.o.letterBend * Math.min(1, (Math.PI - p.unfoldOuter) / 0.6);
    const bi = p.bendInner * this.o.letterBend * Math.min(1, (Math.PI - p.unfoldInner) / 0.6);
    this._deformPanel(this.panelTop, p.unfoldOuter, bo);
    this._deformPanel(this.panelBot, p.unfoldInner, bi);
    this._updateCamera();
  }
  /** place the (rigid) seal on the flap surface at its attachment point, following the strip frame */
  _attachSeal(theta, kappa) {
    const F = this.flap, s = this.sealS;
    foldStrip([s], theta, F.La, kappa, F.L, this.sealTmp);
    const phiRaw = s < F.La ? theta * boxRamp(s / F.La) : theta + kappa * Math.pow((s - F.La) / (F.L - F.La), 1.35);
    const phi = Math.min(phiRaw, Math.PI);
    const ny = Math.sin(phi), nz = -Math.cos(phi);
    const off = 6e-4;
    this.sealGroup.position.set(this.sealCenter.x, this.sealTmp.u[0] + ny * off, this.sealTmp.w[0] + nz * off);
    this.sealGroup.rotation.set(phi + Math.PI, 0, 0);
  }
  _deformFlap(theta, kappa) {
    const F = this.flap;
    const key = theta.toFixed(5) + "|" + kappa.toFixed(5);
    if (F.last === key) return;
    F.last = key;
    foldStrip(F.rows, theta, F.La, kappa, F.L, F.tmp);
    const pos = F.geom.attributes.position;
    const nR = F.rows.length, C = F.COLS + 1;
    for (let r = 0; r < nR; r++) {
      const y = F.tmp.u[r], z = F.tmp.w[r];
      for (let c = 0; c < C; c++) {
        const i = r * C + c;
        pos.setXYZ(i, F.flapX[i], y, z);
      }
    }
    pos.needsUpdate = true;
    F.geom.computeVertexNormals();
    F.geom.computeBoundingSphere();
  }
  _deformPanel(P, theta, kappa) {
    const key = theta.toFixed(5) + "|" + kappa.toFixed(5);
    if (P.last === key) return;
    P.last = key;
    foldStrip(P.rows, theta, P.La, kappa, P.len, P.tmp);
    const pos = P.geom.attributes.position;
    const nR = P.rows.length, C = P.COLS + 1;
    for (let r = 0; r < nR; r++) {
      const y = P.tmp.u[r] * P.dirSign, z = P.tmp.w[r];
      for (let c = 0; c < C; c++) {
        const i = r * C + c;
        pos.setY(i, y);
        pos.setZ(i, z);
      }
    }
    pos.needsUpdate = true;
    P.geom.computeVertexNormals();
    P.geom.computeBoundingSphere();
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
    const d1 = this._framingDistance(this.envW + 2 * Math.abs(this.o.envRest.x), this.letterDims.H + 0.55, this.o.letterFill, a) + 0.12;
    const v = this._forcedSize || !this.view ? { yaw: 0, pitch: 0, zoom: 1 } : this.view;
    const d = lerp(d0, d1, this.p.cam) * v.zoom;
    const cp = Math.cos(v.pitch);
    this.camera.position.set(d * Math.sin(v.yaw) * cp, d * Math.sin(v.pitch), d * Math.cos(v.yaw) * cp);
    this.camera.lookAt(0, 0, 0);
    this.camera.near = Math.max(0.05, d - 7);
    this.camera.far = d + 9;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    sharedU.uLightView.value.copy(this.Ldir).transformDirection(this.camera.matrixWorldInverse);
    this.sun.position.copy(this.Ldir).multiplyScalar(12);
    this.sun.target.position.set(0, 0, 0);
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
    this._dirty = false;
    this.renderer.render(this.scene, this.camera);
  }
  // ------------------------------------------------------------ offline frame export
  /** Render every frame deterministically at a fixed size. yields {i, t, canvas} */
  async *frames({ fps = 30, width = 1920, height = 1080, from = 0, to = this.o.timing.end } = {}) {
    const prev = { pr: this.renderer.getPixelRatio(), size: this.renderer.getSize(new THREE.Vector2()), aspect: this.camera.aspect, state: this.state, t: this.tl.time() };
    this._forcedSize = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const n = Math.round((to - from) * fps) + 1;
    try {
      for (let i = 0; i < n; i++) {
        const t = from + i / fps;
        this.tl.pause(Math.min(t, this.o.timing.end));
        this._apply();
        this._render();
        yield { i, t, canvas: this.renderer.domElement };
      }
    } finally {
      this._forcedSize = false;
      this.renderer.setPixelRatio(prev.pr);
      this.renderer.setSize(prev.size.x, prev.size.y, false);
      this.camera.aspect = prev.aspect;
      this.tl.pause(prev.t);
      this._apply();
      this._render();
    }
  }
  /** RGBA PNG sequence in an (uncompressed) ZIP. Returns a Blob. */
  async exportPNGSequence(opts = {}) {
    const files = [];
    for await (const f of this.frames(opts)) {
      const blob = await new Promise((r) => f.canvas.toBlob(r, "image/png"));
      files.push({ name: `envelope_${String(f.i).padStart(4, "0")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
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
    const { fps = 30, width = 1920, height = 1080, bitrate = 1e7 } = opts;
    if (typeof VideoEncoder === "undefined") throw new Error("WebCodecs is not available in this browser \u2014 use exportPNGSequence().");
    const W = width & ~1, H = height & ~1;
    let codec = null, codecId = null;
    for (const [c, id] of [["vp09.00.10.08", "V_VP9"], ["vp8", "V_VP8"]]) {
      const s = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate, framerate: fps });
      if (s.supported) {
        codec = c;
        codecId = id;
        break;
      }
    }
    if (!codec) throw new Error("No VP9/VP8 encoder available \u2014 use exportPNGSequence().");
    const cfg = { codec, width: W, height: H, bitrate, framerate: fps, latencyMode: "quality" };
    const color = /* @__PURE__ */ new Map(), alpha = /* @__PURE__ */ new Map();
    let err = null;
    const mk = (store) => new VideoEncoder({ output: (ch) => {
      const d = new Uint8Array(ch.byteLength);
      ch.copyTo(d);
      store.set(ch.timestamp, { d, key: ch.type === "key" });
    }, error: (e) => err = e });
    const encC = mk(color), encA = mk(alpha);
    encC.configure(cfg);
    encA.configure({ ...cfg, bitrate: bitrate / 4 });
    const c2 = document.createElement("canvas");
    c2.width = W;
    c2.height = H;
    const x2 = c2.getContext("2d", { willReadFrequently: true });
    const ySize = W * H, cSize = W / 2 * (H / 2);
    const yuv = new Uint8Array(ySize + 2 * cSize), ya = new Uint8Array(ySize + 2 * cSize);
    ya.fill(128, ySize);
    const cs = { primaries: "smpte170m", transfer: "smpte170m", matrix: "smpte170m", fullRange: false };
    const times = [];
    for await (const f of this.frames({ fps, width: W, height: H })) {
      x2.clearRect(0, 0, W, H);
      x2.drawImage(f.canvas, 0, 0);
      const px = x2.getImageData(0, 0, W, H).data;
      rgbaToI420(px, W, H, yuv, ya);
      const ts = Math.round(f.i * 1e6 / fps), dur = Math.round(1e6 / fps), key = f.i % fps === 0;
      times.push(ts);
      const vc = new VideoFrame(yuv, { format: "I420", codedWidth: W, codedHeight: H, timestamp: ts, duration: dur, colorSpace: cs });
      const va = new VideoFrame(ya, { format: "I420", codedWidth: W, codedHeight: H, timestamp: ts, duration: dur, colorSpace: { ...cs, fullRange: true } });
      encC.encode(vc, { keyFrame: key });
      encA.encode(va, { keyFrame: key });
      vc.close();
      va.close();
      while (encC.encodeQueueSize > 3 || encA.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      opts.onProgress && opts.onProgress(f.i);
      if (err) throw err;
    }
    await encC.flush();
    await encA.flush();
    encC.close();
    encA.close();
    if (err) throw err;
    const frames = times.map((t) => ({ t, c: color.get(t), a: alpha.get(t) }));
    return muxAlphaWebM(frames, { width: W, height: H, fps, codecId });
  }
};
function rgbaToI420(px, W, H, out, aout) {
  const ySize = W * H, cw = W >> 1, ch = H >> 1, uOff = ySize, vOff = ySize + cw * ch;
  for (let i = 0, p = 0; i < ySize; i++, p += 4) {
    const r = px[p], g = px[p + 1], b = px[p + 2];
    out[i] = 16 + (65.738 * r + 129.057 * g + 25.064 * b) / 256 | 0;
    aout[i] = px[p + 3];
  }
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let r = 0, g = 0, b = 0, w = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const p = ((2 * y + dy) * W + 2 * x + dx) * 4, a = px[p + 3] + 1e-3;
      r += px[p] * a;
      g += px[p + 1] * a;
      b += px[p + 2] * a;
      w += a;
    }
    r /= w;
    g /= w;
    b /= w;
    const k = y * cw + x;
    out[uOff + k] = 128 + (-37.945 * r - 74.494 * g + 112.439 * b) / 256 | 0;
    out[vOff + k] = 128 + (112.439 * r - 94.154 * g - 18.285 * b) / 256 | 0;
  }
}
function muxAlphaWebM(frames, { width, height, fps, codecId }) {
  const enc = new TextEncoder();
  const id = (n) => {
    const b = [];
    while (n > 0) {
      b.unshift(n & 255);
      n = Math.floor(n / 256);
    }
    return b;
  };
  const size = (n) => {
    const b = [1];
    for (let i = 6; i >= 0; i--) b.push(Math.floor(n / 2 ** (8 * i)) & 255);
    return b;
  };
  const cat = (arrs) => {
    let L = 0;
    for (const a of arrs) L += a.length;
    const o = new Uint8Array(L);
    let p = 0;
    for (const a of arrs) {
      o.set(a, p);
      p += a.length;
    }
    return o;
  };
  const el = (i, payload) => cat([Uint8Array.from(id(i)), Uint8Array.from(size(payload.length)), payload]);
  const uint = (i, v) => {
    const b = [];
    do {
      b.unshift(v & 255);
      v = Math.floor(v / 256);
    } while (v > 0);
    return el(i, Uint8Array.from(b));
  };
  const sint16 = (v) => Uint8Array.from([v >> 8 & 255, v & 255]);
  const str = (i, s) => el(i, enc.encode(s));
  const flt = (i, v) => {
    const d = new DataView(new ArrayBuffer(8));
    d.setFloat64(0, v);
    return el(i, new Uint8Array(d.buffer));
  };
  const ms = (us) => Math.round(us / 1e3);
  const ebml = el(440786851, cat([uint(17030, 1), uint(17143, 1), uint(17138, 4), uint(17139, 8), str(17026, "webm"), uint(17031, 4), uint(17029, 2)]));
  const dur = ms(frames.length ? frames[frames.length - 1].t : 0) + 1e3 / fps;
  const info = el(357149030, cat([uint(2807729, 1e6), str(19840, "EnvelopeExperience"), str(22337, "EnvelopeExperience"), flt(17545, dur)]));
  const video = el(224, cat([uint(176, width), uint(186, height), uint(21440, 1)]));
  const tracks = el(374648427, el(174, cat([uint(215, 1), uint(29637, 1), uint(131, 1), str(134, codecId), uint(156, 0), uint(21998, 1), video])));
  const clusters = [];
  let cur = null, base = 0, prevMs = 0;
  const flush = () => {
    if (cur) clusters.push(el(524531317, cat(cur)));
  };
  for (const f of frames) {
    const t = ms(f.t);
    if (f.c.key || !cur) {
      flush();
      cur = [uint(231, t)];
      base = t;
    }
    const block = el(161, cat([Uint8Array.from([129]), sint16(t - base), Uint8Array.from([0]), f.c.d]));
    const parts = [block];
    if (!f.c.key) {
      const rel = prevMs - t;
      parts.push(el(251, Uint8Array.from([rel >> 8 & 255, rel & 255])));
    }
    if (f.a) parts.push(el(30113, el(166, cat([uint(238, 1), el(165, f.a.d)]))));
    cur.push(el(160, cat(parts)));
    prevMs = t;
  }
  flush();
  const segment = el(408125543, cat([info, tracks, ...clusters]));
  return new Blob([ebml, segment], { type: "video/webm" });
}
function crc32(buf) {
  let c, crc = 4294967295;
  const t = crc32.t || (crc32.t = (() => {
    const a = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      a[n] = c >>> 0;
    }
    return a;
  })());
  for (let i = 0; i < buf.length; i++) crc = t[(crc ^ buf[i]) & 255] ^ crc >>> 8;
  return (crc ^ 4294967295) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 67324752, true);
    h.setUint16(4, 20, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, size, true);
    h.setUint32(22, size, true);
    h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 33639248, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(c.buffer, name);
    offset += 30 + name.length + size;
  }
  const csize = central.reduce((s, b) => s + (b.byteLength || b.length), 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 101010256, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e.buffer], { type: "application/zip" });
}

// src/envelope-element.js
var EnvelopeOpeningElement = class extends HTMLElement {
  connectedCallback() {
    if (this.exp) return;
    if (!this.style.display) this.style.display = "block";
    if (getComputedStyle(this).position === "static") this.style.position = "relative";
    this.style.background = "transparent";
    this.exp = new EnvelopeExperience(this, {
      assetBase: this.getAttribute("asset-base") || "./assets/",
      clickToPlay: !this.hasAttribute("no-click"),
      onStateChange: (s) => this.dispatchEvent(new CustomEvent("statechange", { detail: s })),
      ...this.options || {}
    });
    this.exp.ready.then(() => {
      this.dispatchEvent(new Event("ready"));
      if (this.hasAttribute("autoplay")) this.exp.play();
    });
  }
  disconnectedCallback() {
    this.exp && this.exp.dispose();
    this.exp = null;
  }
  play() {
    return this.exp && this.exp.play();
  }
  reset() {
    this.exp && this.exp.reset();
  }
  replay() {
    this.exp && this.exp.replay();
  }
  seek(t) {
    this.exp && this.exp.seek(t);
  }
  exportPNGSequence(o) {
    return this.exp.exportPNGSequence(o);
  }
  exportWebM(o) {
    return this.exp.exportWebM(o);
  }
};
if (!customElements.get("envelope-opening")) customElements.define("envelope-opening", EnvelopeOpeningElement);
export {
  EnvelopeExperience,
  EnvelopeOpeningElement
};
