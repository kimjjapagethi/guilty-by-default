/**
 * PaperSound — a soft, synthesised sheet-of-paper flap (no audio files).
 *
 * A flap of a loose A4 sheet is mostly moving air, not hiss and not a thump:
 *   1. a soft "fwup" — warm noise through a lowpass that opens on the swing (≈0.4→2 kHz), with a fast
 *      loudness flutter (the sheet vibrating, ~30 Hz slowing to ~15 Hz) and a smaller swing back;
 *   2. a faint dry rustle — soft rounded grains in the mid band, no clicks.
 * Nothing is boosted above ~5 kHz, so it never turns harsh.
 * Every press is slightly different (random timing, colour and grain pattern), and the level follows
 * how hard the sheet was set moving. The AudioContext is created on the first press (a user gesture).
 */
export class PaperSound {
  constructor({ volume = 0.55 } = {}) {
    this.volume = volume;
    this.muted = false;
    this.ac = null;
  }

  _context() {
    if (this.ac) return this.ac;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    this.ac = new AC();
    return this.ac;
  }

  static noiseBuffer(ac) {
    if (ac.__paperNoise) return ac.__paperNoise;
    const len = Math.floor(ac.sampleRate * 1.6);
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    // slightly pink-ish noise: paper is not hiss
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
    }
    ac.__paperNoise = buf;
    return buf;
  }

  /** play a flap. strength ≈ 0.6–1.5, pan −1…1 (where on the sheet it was pressed) */
  flap(strength = 1, pan = 0) {
    if (this.muted || this.volume <= 0) return;
    const ac = this._context(); if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    PaperSound.render(ac, ac.destination, ac.currentTime + 0.01, strength, pan, this.volume);
  }

  /** schedule one flap into any (online or offline) audio context */
  static render(ac, dest, t, strength = 1, pan = 0, volume = 0.55) {
    // A loose sheet flapping is mostly moving air: a soft low-mid "fwup" whose loudness flutters quickly
    // (the sheet vibrating), a faint dry rustle on top, and almost nothing up in the hiss range.
    const rnd = (a, b) => a + Math.random() * (b - a);
    const S = Math.max(0.35, Math.min(1.6, strength));
    const noise = PaperSound.noiseBuffer(ac);
    const out = ac.createGain(); out.gain.value = volume * 2.2;
    let tail = out;
    if (ac.createStereoPanner) { const pn = ac.createStereoPanner(); pn.pan.value = Math.max(-0.4, Math.min(0.4, pan * 0.35)); out.connect(pn); tail = pn; }
    tail.connect(dest);
    // gentle overall top cut: paper never sounds bright up close
    const top = ac.createBiquadFilter(); top.type = 'lowpass'; top.frequency.value = 4800; top.Q.value = 0.5;
    const top2 = ac.createBiquadFilter(); top2.type = 'lowpass'; top2.frequency.value = 6500; top2.Q.value = 0.5;
    top.connect(top2); top2.connect(out);
    const src = (offset) => { const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; n.start(t, offset); n.stop(t + 1.3); return n; };
    const dur = rnd(0.5, 0.6), back = rnd(0.2, 0.25);

    // 1. the air "fwup": warm noise through a lowpass that opens on the swing and closes again
    {
      const n = src(rnd(0, 1.2));
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
      const f0 = rnd(2300, 2900);
      lp.frequency.setValueAtTime(700, t);
      lp.frequency.exponentialRampToValueAtTime(f0, t + 0.06);
      lp.frequency.exponentialRampToValueAtTime(1100, t + back);
      lp.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + back + 0.05);
      lp.frequency.exponentialRampToValueAtTime(650, t + dur);
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380; hp.Q.value = 0.6;
      const hp2 = ac.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 260; hp2.Q.value = 0.5;   // no wind rumble
      const env = ac.createGain(); const G = env.gain, A = 0.5 * S;
      G.setValueAtTime(0.0001, t);
      G.exponentialRampToValueAtTime(A, t + rnd(0.045, 0.06));                   // soft onset, no click
      G.exponentialRampToValueAtTime(A * 0.3, t + back - 0.03);
      G.exponentialRampToValueAtTime(A * 0.5, t + back + 0.04);                   // swing back
      G.exponentialRampToValueAtTime(0.0001, t + dur);
      // flutter: the sheet's quick vibration modulates the air noise (slows down as it settles)
      const flut = ac.createGain(); flut.gain.value = 1;
      const osc = ac.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(rnd(26, 32), t); osc.frequency.exponentialRampToValueAtTime(rnd(13, 16), t + dur);
      const depth = ac.createGain(); depth.gain.value = 0.45;
      osc.connect(depth); depth.connect(flut.gain); osc.start(t); osc.stop(t + dur + 0.05);
      n.connect(hp2); hp2.connect(hp); hp.connect(lp); lp.connect(flut); flut.connect(env); env.connect(top);
    }
    // 2. faint dry rustle of the fibres: soft, rounded grains (no clicks), mid band only
    {
      const n = src(rnd(0, 1.2));
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(2200, 2900); bp.Q.value = 0.8;
      const g = ac.createGain(); const G = g.gain;
      G.setValueAtTime(0, t);
      let tg = t + rnd(0.01, 0.03); const end = t + dur * 0.85;
      while (tg < end) {
        const a = 0.15 * S * rnd(0.4, 1) * Math.exp(-(tg - t) * 3.5);
        const up = rnd(0.008, 0.016), down = rnd(0.02, 0.045);
        G.setValueAtTime(0, tg); G.linearRampToValueAtTime(a, tg + up); G.linearRampToValueAtTime(0, tg + up + down);
        tg += up + down + rnd(0.005, 0.03);
      }
      n.connect(bp); bp.connect(g); g.connect(top);
    }
  }
}
