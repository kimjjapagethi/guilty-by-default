/**
 * Desk — the letter envelope and the document envelope lying obliquely on top of each other in
 * one transparent 3D scene. Click one: it comes forward (the other slides aside) and its own
 * interaction plays. Drag = orbit, wheel / pinch = zoom, double-click = reset view,
 * Esc / desk.back() = return both to the desk. Pressing the document sheet makes it flap.
 *
 *   const desk = new Desk(el, { assetBase: './assets/' });   // expects assets/letter/ and assets/document/
 *   await desk.ready;
 *   desk.open('letter' | 'document'); desk.back();
 */
import * as THREE from 'three';
import { gsap } from 'gsap';
import { EnvelopeExperience } from '../../env3dp/src/EnvelopeExperience.js';
import { DocumentExperience } from '../../docexp/src/DocumentExperience.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const DESK_DEFAULTS = {
  assetBase: './assets/',
  fov: 16,
  pixelRatioCap: 2,
  zoomRange: [0.3, 2.6],
  scale: { letter: 0.75, document: 1 },   // letter envelope at ~75% of its original size, next to the document envelope
  // resting layout on the desk (world units; document envelope is 2.4 wide, the scaled letter envelope 2.25)
  layout: {
    document: { x: -0.62, y: 0.22, z: -0.06, rot: 0.15 },
    letter: { x: 0.78, y: -0.78, z: 0.06, rot: -0.13 },
  },
  // while one is open the other waits close beside it (easy to click across)
  aside: {
    document: { x: -2.75, y: 0.15, z: -0.5, rot: 0.18 },
    letter: { x: 2.85, y: -1.05, z: -0.5, rot: -0.17 },
  },
  focusDur: 0.95,
  readDepth: -0.24,        // a read (open) document lies a little deeper on the desk so its paper clears the letter
  paperWidthFill: 0.84,    // '자세히 보기': the paper fills this much of the view WIDTH (reading size); drag / scroll moves down the page
  askDelay: 10,    // seconds after both papers are fully out before '동의하시겠습니까?' appears
  pinBottom: 80,   // reading mode: distance of the pinned '축소하기' button from the bottom edge (px)
  labels: { detail: '자세히 보기', overview: '축소하기', openLetter: '남은 편지 열기', openDocument: '남은 서류 열기', seeLetter: '편지 보기', seeDocument: '동의서 보기', consent: '동의하시겠습니까?', yes: '예', no: '아니요' },
  onConsent: null,         // (answer: 'yes' | 'no') => void ; 'yes' also signs the document
  onChange: null,          // (activeName | null) => void
};

export class Desk {
  constructor(container, options = {}) {
    this.container = container;
    this.o = { ...DESK_DEFAULTS, ...options, scale: { ...DESK_DEFAULTS.scale, ...(options.scale || {}) }, layout: { ...DESK_DEFAULTS.layout, ...(options.layout || {}) }, aside: { ...DESK_DEFAULTS.aside, ...(options.aside || {}) }, labels: { ...DESK_DEFAULTS.labels, ...(options.labels || {}) } };
    this.active = null;
    this.view = { yaw: 0, pitch: 0, zoom: 1, ty: 0, tp: 0, tz: 1 };
    this.camDist = 20;
    this.focus = { on: false, k: 0, panX: 0, panY: 0, z: 1 };
    this.ready = this._init();
  }

  async _init() {
    const o = this.o;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;background:transparent;touch-action:none;outline:none;';
    canvas.tabIndex = 0; canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'A letter envelope and a document envelope on a desk. Click one to open it.');
    this.container.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0); renderer.setClearAlpha(0);
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer = renderer;
    const scene = new THREE.Scene(); scene.background = null; this.scene = scene;
    const camera = new THREE.PerspectiveCamera(o.fov, 1, 0.5, 120); this.camera = camera;

    // shared lighting: identical calibration to the single experiences
    const Ldir = new THREE.Vector3(0.1, 0.78, 0.62).normalize(); this.Ldir = Ldir;
    scene.add(new THREE.AmbientLight(0xffffff, Math.PI * 0.5));
    const sun = new THREE.DirectionalLight(0xffffff, (Math.PI * 0.5) / Ldir.z);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.radius = 7; sun.shadow.blurSamples = 16; sun.shadow.bias = -0.0004; sun.shadow.intensity = 0.62;
    Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 40 });
    sun.position.copy(Ldir).multiplyScalar(16); scene.add(sun, sun.target);
    this.sun = sun;

    const host = { renderer, scene, camera, lightDir: Ldir };
    const onState = () => (this._dirty = true);
    this.items = {
      letter: new EnvelopeExperience(this.container, { host, name: 'Letter_Envelope', assetBase: o.assetBase + 'letter/', onStateChange: onState }),
      document: new DocumentExperience(this.container, { host, name: 'Document_Envelope', assetBase: o.assetBase + 'document/', onStateChange: onState }),
    };
    await Promise.all(Object.values(this.items).map((e) => e.ready));
    for (const [n, e] of Object.entries(this.items)) { e.root.scale.setScalar(o.scale[n]); this._place(e.root, o.layout[n]); }

    this._setupInput(canvas);
    this._buildButton();
    this._ro = new ResizeObserver(() => this._resize()); this._ro.observe(this.container); this._resize();
    const loop = () => {
      this._raf = requestAnimationFrame(loop);
      let dirty = this._dirty;
      if (this._stepView()) dirty = true;
      for (const e of Object.values(this.items)) {
        if (e._dirty) { dirty = true; e._dirty = false; }
        if (e._stepCurl && e._stepCurl()) dirty = true;
      }
      if (this._stepCamDist()) dirty = true;
      const ready = this.paperReady() || this.focus.on, ask = this.askVisible();
      if (ready !== this._btnShown || ask !== this._askShown) { this._btnShown = ready; this._askShown = ask; this._syncButton(); }
      if (ready && dirty) this._placeButtons();
      if (dirty) this._render();
    };
    this._dirty = true; loop();
    return this;
  }

  _place(root, t) { root.position.set(t.x, t.y, t.z); root.rotation.set(0, 0, t.rot); }
  /**
   * Move a root on the desk. role 'out' = getting out of the way: drops back in depth first, then
   * slides. role 'in' = coming forward: slides, and only rises in depth once the other has cleared.
   * Keeping the two in separate depth lanes means they never pass through each other.
   */
  _tweenRoot(root, t, dur, role = 'in') {
    const ease = 'power2.inOut', on = () => (this._dirty = true);
    // out   : drop back in depth first, then slide (it is below or clear of the other)
    // slide : it lies ON TOP of the one coming in -> slide clear first, change depth at the end
    // in    : slide in, rise in depth only after the other has cleared ('inLate' waits longer)
    const R = {
      out: { zDelay: 0, zDur: 0.45, zEase: 'power2.out', xyDelay: 0 },
      slide: { zDelay: 0.6, zDur: 0.4, zEase: 'power2.inOut', xyDelay: 0 },
      in: { zDelay: 0.45, zDur: 0.55, zEase: 'power2.inOut', xyDelay: 0.12 },
      inLate: { zDelay: 0.62, zDur: 0.38, zEase: 'power2.inOut', xyDelay: 0.18 },
      zFirst: { zDelay: 0, zDur: 0.4, zEase: 'power2.inOut', xyDelay: 0.3 },   // apart in xy: settle depth first, then slide together
    }[role];
    const zDur = dur * R.zDur, zDelay = dur * R.zDelay, zEase = R.zEase, xyDelay = dur * R.xyDelay;
    return Promise.all([
      new Promise((r) => gsap.to(root.position, { x: t.x, y: t.y, duration: dur - xyDelay, delay: xyDelay, ease, onUpdate: on, onComplete: r })),
      new Promise((r) => gsap.to(root.position, { z: t.z, duration: zDur, delay: zDelay, ease: zEase, onUpdate: on, onComplete: r })),
      new Promise((r) => gsap.to(root.rotation, { z: t.rot, duration: dur - xyDelay, delay: xyDelay, ease, onComplete: r })),
    ]);
  }
  /** play the open experience backwards (paper goes back in, flap closes), then reset cleanly */
  _putBack(e) {
    e.flapHit = null; e.curl = null;
    return new Promise((res) => {
      if (!e.tl || e.tl.time() <= e.o.timing.flap + 0.01) { e.reset(); return res(); }
      const tl = e.tl;
      e.state = 'closing';
      tl.timeScale(this.o.closeSpeed);
      tl.eventCallback('onReverseComplete', () => { tl.eventCallback('onReverseComplete', null); tl.timeScale(1); e.reset(); res(); });
      tl.reverse();
    });
  }

  /** desk position of an item; a read document sits deeper so the open papers never touch */
  _layoutOf(n) {
    const L = { ...this.o.layout[n] };
    if (n === 'document' && this.items.document.state !== 'idle') L.z = Math.min(L.z, this.o.readDepth);
    return L;
  }
  /** bring one envelope forward; it plays once, and stays open afterwards (no closing again) */
  async open(name) {
    if (this._busy || !this.items[name]) return;
    if (this.active === name) { const e = this.items[name]; if (e.state === 'idle') e.play(); return; }
    this._busy = true;
    this.focusPaper(false);
    const other = name === 'letter' ? 'document' : 'letter';
    const e = this.items[name], o = this.items[other];
    this.active = name; this.o.onChange && this.o.onChange(name);
    if (this.consent === 'no') this.consent = null;
    const d = this.o.focusDur;
    const outAbove = o.root.position.z > e.root.position.z;   // e.g. the letter lying on top of the document
    await Promise.all([
      this._tweenRoot(o.root, this.o.aside[other], d, outAbove ? 'slide' : 'out'),
      this._tweenRoot(e.root, { x: 0, y: 0, z: 0.3, rot: 0 }, d, outAbove ? 'inLate' : 'in'),
    ]);
    this._busy = false;
    if (e.state === 'idle') e.play();                         // already read -> it simply stays open
    this._btnShown = null;
  }

  /** put both back on the desk, as they are (a read one stays open) */
  async back() {
    if (!this.active || this._busy) return;
    this._busy = true;
    this.focusPaper(false);
    this.active = null; this.o.onChange && this.o.onChange(null);
    const d = this.o.focusDur;
    // they start apart (one waits aside), so set the final stacking depth first, then slide them together
    await Promise.all(Object.keys(this.items).map((n) => this._tweenRoot(this.items[n].root, this._layoutOf(n), d * 1.1, 'zFirst')));
    this._busy = false;
  }

  /** back to the default viewing angle and zoom (eases there) */
  resetView() { this.view.ty = 0; this.view.tp = 0; this.view.tz = 1; this._dirty = true; }

  /** start over: both envelopes sealed again, signature and consent cleared, back on the desk */
  async replay() {
    this._epoch = (this._epoch || 0) + 1;
    const ep = this._epoch;
    gsap.killTweensOf(this.focus);
    for (const e of Object.values(this.items)) {
      gsap.killTweensOf(e.root.position); gsap.killTweensOf(e.root.rotation);
      if (e.tl) { e.tl.eventCallback('onReverseComplete', null); e.tl.timeScale(1); }
      e.flapHit = null; e.curl = null; e.reset();
    }
    this._busy = false; this._signing = false; this.consent = null; this._bothReadAt = null;
    this.focusPaper(false);
    this.active = null; this.o.onChange && this.o.onChange(null);
    this._btnShown = null; this._syncButton();
    this.resetView();
    this._busy = true;
    await Promise.all(Object.keys(this.items).map((n) => this._tweenRoot(this.items[n].root, this._layoutOf(n), this.o.focusDur * 1.1, 'zFirst')));
    if (ep === this._epoch) this._busy = false;
    this._dirty = true;
  }

  // ---------------------------------------------------------------- "자세히 보기": frame the paper
  /** paper of an item: rig, size and its vertical extent in rig-local units (unfolded) */
  _paperOf(name) {
    const e = this.items[name], s = e.root.scale.x;
    if (name === 'letter') { const L = e.letterDims; return { rig: e.letterRig, s, w: L.LW, h: L.H, top: L.hm / 2 + L.ht, bottom: -(L.hm / 2 + L.hb) }; }
    return { rig: e.docRig, s, w: e.docDims.W, h: e.docDims.H, top: e.docDims.H / 2, bottom: -e.docDims.H / 2 };
  }
  paperReady() {
    if (!this.active || this._busy) return false;
    const e = this.items[this.active];
    return e.state === 'done' || (e.tl && e.tl.time() > e.o.timing.end - 0.35);
  }
  /** zoom the camera onto the paper so it can be read (true), or back to the whole view (false) */
  focusPaper(on = !this.focus.on) {
    if (on && !this.paperReady()) return;
    this.focus.on = on;
    const to = { k: on ? 1 : 0 };
    if (on) {
      this.view.ty = 0; this.view.tp = 0; this.view.tz = 1; this.focus.z = 1; this.focus.panX = 0;
      const F = this._paperFrame(true);
      this.focus.panY = F ? F.maxPan : 0;                    // start reading at the top of the page
    }
    gsap.to(this.focus, { ...to, duration: 0.9, ease: 'power2.inOut', onUpdate: () => { this._applyCamera(); this._dirty = true; } });
    this._syncButton();
  }
  /** reading frame: paper centre, reading distance and how far one can scroll from the centre */
  _paperFrame(raw) {
    if (!this.active) return null;
    const P = this._paperOf(this.active);
    P.rig.updateMatrixWorld();
    const c = new THREE.Vector3(0, (P.top + P.bottom) / 2, 0).applyMatrix4(P.rig.matrixWorld);   // true centre of the sheet
    P.w *= P.s; P.h *= P.s;
    const a = this.camera.aspect || 1, t = Math.tan(THREE.MathUtils.degToRad(this.o.fov) / 2);
    const fitW = P.w / this.o.paperWidthFill / 2 / a / t, fitH = P.h / 0.94 / 2 / t;
    // landscape: width-fit is already much closer than the whole page; portrait: go a bit closer still
    const d = (a < 0.85 ? Math.min(fitW, fitH) / 1.45 : Math.min(fitW, fitH)) / (raw ? 1 : this.focus.z);
    const hh = d * t, hw = hh * a;
    const maxPan = Math.max(0, P.h / 2 - hh + 0.06), maxPanX = Math.max(0, P.w / 2 - hw + 0.06);
    return { c, d, hh, maxPan, maxPanX };
  }
  _pan(dxPx, dyPx) {
    const F = this._paperFrame(); if (!F) return;
    const wpp = (2 * F.hh) / (this.renderer.domElement.clientHeight || 1);
    this.focus.panX = clamp(this.focus.panX - dxPx * wpp, -F.maxPanX, F.maxPanX);
    this.focus.panY = clamp(this.focus.panY + dyPx * wpp, -F.maxPan, F.maxPan);
    this._applyCamera(); this._dirty = true;
  }
  _focusZoom(f) {
    this.focus.z = clamp(this.focus.z * f, 0.7, 2.4);
    const F = this._paperFrame(); if (F) { this.focus.panX = clamp(this.focus.panX, -F.maxPanX, F.maxPanX); this.focus.panY = clamp(this.focus.panY, -F.maxPan, F.maxPan); }
    this._applyCamera(); this._dirty = true;
  }
  _buildButton() {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;left:0;top:0;z-index:3;display:flex;flex-direction:column;align-items:center;gap:10px;opacity:0;pointer-events:none;transition:opacity .35s;will-change:transform;';
    // consent: its own card in the middle of the view (not tied to the paper)
    const ask = document.createElement('div');
    ask.style.cssText = 'position:absolute;left:50%;top:50%;z-index:4;display:flex;flex-direction:column;align-items:center;gap:16px;padding:26px 30px 22px;border-radius:20px;background:rgba(255,250,246,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 12px 40px rgba(30,8,16,.22);font:600 18px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#2a1018;white-space:nowrap;opacity:0;pointer-events:none;transform:translate(-50%,-46%) scale(.97);transition:opacity .35s ease,transform .45s cubic-bezier(.2,.8,.2,1);';
    ask.setAttribute('role', 'dialog'); ask.setAttribute('aria-modal', 'false');
    ask.addEventListener('pointerdown', (e) => e.stopPropagation());
    const q = document.createElement('div'); ask.appendChild(q);
    const askRow = document.createElement('div'); askRow.style.cssText = 'display:flex;gap:10px;'; ask.appendChild(askRow);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:nowrap;';
    bar.appendChild(row);
    const mk = (primary, parent = row) => {
      const b = document.createElement('button'); b.type = 'button';
      b.style.cssText = 'border:0;cursor:pointer;white-space:nowrap;font:500 14px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:12px 18px;min-height:44px;border-radius:999px;backdrop-filter:blur(8px);box-shadow:0 4px 18px rgba(0,0,0,.18);'
        + (primary ? 'color:#fff;background:rgba(40,16,24,.82);' : 'color:#2a1018;background:rgba(255,250,246,.88);');
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      parent.appendChild(b); return b;
    };
    this.btn = mk(true); this.btnOther = mk(false);
    this.askBox = ask; this.askText = q; this.btnYes = mk(true, askRow); this.btnNo = mk(false, askRow);
    this.btnYes.style.minWidth = this.btnNo.style.minWidth = '92px';
    this.btnYes.addEventListener('click', (e) => { e.stopPropagation(); this.answer('yes'); });
    this.btnNo.addEventListener('click', (e) => { e.stopPropagation(); this.answer('no'); });
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.focusPaper(); });
    this.btnOther.addEventListener('click', (e) => { e.stopPropagation(); if (this.active) this.open(this.active === 'letter' ? 'document' : 'letter'); });
    if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
    this.container.appendChild(bar); this.container.appendChild(ask);
    this.bar = bar; this._syncButton();
  }
  _syncButton() {
    if (!this.btn) return;
    const show = this.paperReady() || this.focus.on;
    this.btn.textContent = this.focus.on ? this.o.labels.overview : this.o.labels.detail;
    const other = this.active === 'letter' ? 'document' : 'letter';
    const read = this.items[other] && this.items[other].state !== 'idle';
    const lb = this.o.labels;
    this.btnOther.textContent = other === 'letter' ? (read ? lb.seeLetter : lb.openLetter) : (read ? lb.seeDocument : lb.openDocument);
    this.btnOther.style.display = this.focus.on ? 'none' : '';
    this.askText.textContent = lb.consent; this.btnYes.textContent = lb.yes; this.btnNo.textContent = lb.no;
    const asking = this.askVisible();
    this.askBox.style.opacity = asking ? '1' : '0';
    this.askBox.style.pointerEvents = asking ? 'auto' : 'none';
    this.askBox.style.transform = asking ? 'translate(-50%,-50%) scale(1)' : 'translate(-50%,-46%) scale(.97)';
    this.askBox.setAttribute('aria-hidden', asking ? 'false' : 'true');
    this.askBox.style.display = 'flex';
    this.bar.style.opacity = show ? '1' : '0';
    this.bar.style.pointerEvents = show ? 'auto' : 'none';
    this.bar.setAttribute('aria-hidden', show ? 'false' : 'true');
    this._placeButtons();
  }
  /** keep the buttons just under the bottom edge of the paper (clamped inside the view) */
  _placeButtons() {
    if (!this.bar || !this.active) return;
    if (this.focus.on) { const W = this.container.clientWidth, H = this.container.clientHeight, bw = this.bar.offsetWidth || 120, bh = this.bar.offsetHeight || 44; this.bar.style.transform = `translate(${Math.round((W - bw) / 2)}px, ${Math.round(H - bh - this.o.pinBottom)}px)`; return; }
    const P = this._paperOf(this.active);
    P.rig.updateMatrixWorld();
    const v = new THREE.Vector3(0, P.bottom, 0).applyMatrix4(P.rig.matrixWorld).project(this.camera);
    const W = this.container.clientWidth, H = this.container.clientHeight;
    const bw = this.bar.offsetWidth || 260, bh = this.bar.offsetHeight || 44;
    let x = clamp((v.x + 1) / 2 * W - bw / 2, 12, W - bw - 12);
    let y = clamp((1 - v.y) / 2 * H + 14, 12, H - bh - 18);
    this.bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ---------------------------------------------------------------- consent: both opened -> ask, 'yes' signs the document
  askVisible() {
    const L = this.items.letter, D = this.items.document;
    if (!(L && D)) return false;
    if (L.state === 'idle' || D.state === 'idle') this._bothReadAt = null;
    // start the clock once both papers have come all the way out (they stay open afterwards)
    if (this._bothReadAt == null && L.state === 'done' && D.state === 'done') this._bothReadAt = performance.now();
    if (this._bothReadAt == null || performance.now() - this._bothReadAt < this.o.askDelay * 1000) return false;
    return !!(L.state !== 'idle' && D.state !== 'idle' && !D.signed && !this._signing && this.consent !== 'no' && this.paperReady() && !this.focus.on);
  }
  async answer(a) {
    this.consent = a; this.o.onConsent && this.o.onConsent(a);
    this._syncButton();
    if (a !== 'yes') { this.back(); return; }                 // 아니요 = same as '← 책상으로'
    this._signing = true; this._syncButton();
    const ep = this._epoch;
    if (this.active !== 'document') await this.open('document');
    if (ep !== this._epoch) return;
    const D = this.items.document;
    // wait until the sheet is out (it is, once read), then bring the signature field close and sign
    await new Promise((r) => { const w = () => (this.paperReady() || ep !== this._epoch ? r() : setTimeout(w, 50)); w(); });
    if (ep !== this._epoch) return;
    this.focusPaper(true);
    const F = this._paperFrame(true);
    if (F) gsap.to(this.focus, { panY: -F.maxPan, duration: 0.9, ease: 'power2.inOut', onUpdate: () => { this._applyCamera(); this._dirty = true; } });
    await new Promise((r) => setTimeout(r, 1000));
    if (ep !== this._epoch) return;
    await D.sign();
    if (ep !== this._epoch) return;
    this._signing = false; this._syncButton();
  }

  // ---------------------------------------------------------------- camera
  _deskDist() {
    const a = this.camera.aspect || 1, t = Math.tan(THREE.MathUtils.degToRad(this.o.fov) / 2);
    return Math.max(5.0 / 0.9 / 2, 5.4 / 0.9 / 2 / a) / t;
  }
  _targetDist() {
    if (!this.active) return this._deskDist();
    const e = this.items[this.active];
    e._updateCamera();                                 // computes its framing for the current aspect + timeline
    return e.camDist * e.root.scale.x + 0.3;
  }
  _stepCamDist() {
    const want = this._targetDist();
    // follow the active experience's own (animated) framing; smooth only the handover
    const k = this._camSnap ? 1 : 0.12;
    if (Math.abs(want - this.camDist) < 1e-4) return false;
    this.camDist += (want - this.camDist) * k;
    this._applyCamera();
    return true;
  }
  _stepView() {
    const v = this.view, k = 0.16;
    const d = Math.abs(v.ty - v.yaw) + Math.abs(v.tp - v.pitch) + Math.abs(v.tz - v.zoom);
    if (d < 1e-4) return false;
    v.yaw += (v.ty - v.yaw) * k; v.pitch += (v.tp - v.pitch) * k; v.zoom += (v.tz - v.zoom) * k;
    this._applyCamera();
    return true;
  }
  _applyCamera() {
    const v = this.view, cp = Math.cos(v.pitch);
    let d = this.camDist, tx = 0, ty = 0, tz = 0;
    const k = this.focus ? this.focus.k : 0;
    if (k > 0) { const F = this._paperFrame(); if (F) { d = d + (F.d - d) * k; tx = (F.c.x + this.focus.panX) * k; ty = (F.c.y + this.focus.panY) * k; tz = F.c.z * k; } }
    d *= v.zoom;
    this.camera.position.set(tx + d * Math.sin(v.yaw) * cp, ty + d * Math.sin(v.pitch), tz + d * Math.cos(v.yaw) * cp);
    this.camera.lookAt(tx, ty, tz);
    this.camera.near = Math.max(0.05, d - 10); this.camera.far = d + 14; this.camera.updateProjectionMatrix();
    for (const e of Object.values(this.items)) e.syncLight();
  }
  _resize() {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.o.pixelRatioCap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this._camSnap = true; this.camDist = this._targetDist(); this._applyCamera(); this._camSnap = false;
    this._dirty = true;
  }
  _render() { this._dirty = false; this.renderer.render(this.scene, this.camera); }

  // ---------------------------------------------------------------- input
  _pick(clientX, clientY) {
    const rc = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rc.left) / rc.width) * 2 - 1, -((clientY - rc.top) / rc.height) * 2 + 1);
    this._ray = this._ray || new THREE.Raycaster();
    this._ray.setFromCamera(ndc, this.camera);
    const hits = this._ray.intersectObjects(Object.values(this.items).map((e) => e.root), true);
    for (const h of hits) {
      if (!h.object.visible) continue;
      for (const [n, e] of Object.entries(this.items)) {
        let o = h.object; while (o && o !== e.root) o = o.parent;
        if (o) return n;
      }
    }
    return null;
  }
  _setupInput(canvas) {
    const v = this.view, ptrs = new Map();
    let downAt = null, moved = 0, pinch0 = 0, zoom0 = 1, pressed = false;
    const doc = () => (this.active && !this._busy && this.items[this.active].press ? this.items[this.active] : null);   // open paper: consent sheet flaps, letter flexes like a postcard
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        downAt = { x: e.clientX, y: e.clientY }; moved = 0;
        const d = doc(); pressed = !!(d && d.press(e.clientX, e.clientY));    // press the paper -> it reacts
      }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = v.tz; moved = 99; }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ptrs.size) {
        const d = doc();
        if (d && d.overSheet(e.clientX, e.clientY)) { canvas.style.cursor = 'pointer'; return; }
        const over = this._pick(e.clientX, e.clientY);
        const clickable = over && !this._busy && (over !== this.active || this.items[over].state === 'idle');
        canvas.style.cursor = clickable ? 'pointer' : 'default';
        return;
      }
      const p0 = ptrs.get(e.pointerId); if (!p0) return;
      const dx = e.clientX - p0.x, dy = e.clientY - p0.y; p0.x = e.clientX; p0.y = e.clientY;
      if (ptrs.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) {
          if (this.focus.on) this._pan(dx, dy);                 // reading: drag moves the page
          else { v.ty -= dx * 0.0065; v.tp = clamp(v.tp + dy * 0.0065, -1.35, 1.35); }
        }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], dd = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) {
          if (this.focus.on) { this._focusZoom(this._lastPinch ? this._lastPinch / dd : 1); this._lastPinch = dd; }
          else v.tz = clamp(zoom0 * (pinch0 / dd), this.o.zoomRange[0], this.o.zoomRange[1]);
        }
      }
    });
    const up = (e) => {
      const wasTap = ptrs.size === 1 && moved <= 6;
      ptrs.delete(e.pointerId);
      if (wasTap && downAt && !pressed && !this.focus.on) {
        const n = this._pick(e.clientX, e.clientY);
        if (n) this.open(n);
      }
      if (!ptrs.size) { downAt = null; pressed = false; }
      if (ptrs.size < 2) this._lastPinch = 0;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); pressed = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.focus.on) {                                     // reading: wheel scrolls the page, ctrl/pinch-wheel zooms
        if (e.ctrlKey) this._focusZoom(Math.exp(e.deltaY * 0.004)); else this._pan(-e.deltaX * 0.6, -e.deltaY * 0.6);
        return;
      }
      v.tz = clamp(v.tz * Math.exp(e.deltaY * 0.0012), this.o.zoomRange[0], this.o.zoomRange[1]);
    }, { passive: false });
    canvas.addEventListener('dblclick', () => this.resetView());
    canvas.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.back(); });
  }

  dispose() {
    cancelAnimationFrame(this._raf); this._ro && this._ro.disconnect();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

export default Desk;
