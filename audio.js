// Web Audio engine: every cue is scheduled on the audio clock, so rhythm stays
// exact even at 80 breaths/min and when the tab is in the background.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.scheduled = new Set();
    this.amb = null;
    this.vol = { voice: 0.9, cues: 0.7, ambience: 0.35 };
  }

  get ok() { return !!this.ctx; }
  now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }

  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = (this.ctx = new AC({ latencyHint: "interactive" }));
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 3;
    comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    comp.connect(this.master).connect(ctx.destination);
    this.bus = {};
    for (const k of ["voice", "cues", "ambience"]) {
      const g = ctx.createGain(); g.gain.value = this.vol[k]; g.connect(comp); this.bus[k] = g;
    }
    this.white = this._noise(2, "white");
    this.pink = this._noise(6, "pink");
    this.brown = this._noise(6, "brown");
    // iOS unlock
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(comp); s.start(0);
    return ctx;
  }

  setVolume(kind, v) {
    this.vol[kind] = v;
    if (this.bus) this.bus[kind].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  _noise(seconds, type) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === "white") d[i] = w * 0.5;
      else if (type === "pink") {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return buf;
  }

  _track(node, stopAt) {
    this.scheduled.add(node);
    node.onended = () => this.scheduled.delete(node);
    if (stopAt != null) node.stop(stopAt);
    return node;
  }

  /** Stop everything scheduled ahead (pause / seek). Ambience keeps going. */
  stopScheduled() {
    for (const n of this.scheduled) { try { n.stop(); } catch (e) {} }
    this.scheduled.clear();
  }

  // ── Breath sound: filtered noise that rises on the in-breath and falls on the out-breath
  breath(phase, when, dur, style) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const fast = style === "bhastrika" || style === "kriya-fast" || style === "kriya-medium";
    const src = ctx.createBufferSource(); src.buffer = this.white; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
    bp.Q.value = style === "ujjayi" ? 1.4 : 0.9;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bp).connect(g).connect(this.bus.cues);

    const peak = style === "ujjayi" ? 0.55 : style === "bhastrika" ? 0.75 : fast ? 0.42 : 0.5;
    const lo = style === "ujjayi" ? 380 : 600, hi = style === "ujjayi" ? 1100 : 2200;
    const end = when + dur;
    const att = Math.min(dur * (phase === "in" ? 0.55 : 0.12), style === "bhastrika" ? 0.08 : 2.5);

    g.gain.setValueAtTime(0.0001, when);
    if (phase === "in") {
      bp.frequency.setValueAtTime(lo, when);
      bp.frequency.linearRampToValueAtTime(hi, end);
      g.gain.linearRampToValueAtTime(peak, when + att);
      g.gain.setValueAtTime(peak, Math.max(when + att, end - Math.min(0.25, dur * 0.2)));
      g.gain.linearRampToValueAtTime(0.0001, end);
    } else {
      bp.frequency.setValueAtTime(hi * 0.8, when);
      bp.frequency.exponentialRampToValueAtTime(lo * 0.7, end);
      g.gain.linearRampToValueAtTime(peak * (style === "bhastrika" ? 1.1 : 0.95), when + att);
      g.gain.linearRampToValueAtTime(0.0001, end);
    }
    src.start(when, Math.random());
    this._track(src, end + 0.05);

    // A soft pitched pip marks the phase change so the rhythm is clear at speed.
    if (style && style.startsWith("kriya")) this.pip(phase === "in" ? 660 : 440, when, 0.12, 0.10);
    if (style === "bhastrika") this.pip(phase === "in" ? 520 : 260, when, 0.08, 0.09);
  }

  pip(freq, when, dur, vol, type = "sine") {
    if (!this.ctx) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.bus.cues);
    o.start(when); this._track(o, when + dur + 0.05);
  }

  // ── Singing bowl: inharmonic partials with slow beating
  bowl(when, f0 = 196, dur = 5, vol = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = vol; out.connect(this.bus.cues);
    [[1, 1, 1], [2.71, 0.5, 0.7], [5.18, 0.28, 0.48], [8.47, 0.14, 0.32]].forEach(([r, gn, dc]) => {
      [-0.9, 0.9].forEach((det) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f0 * r + det;
        const d = dur * dc;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(gn * 0.5, when + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, when + d);
        o.connect(g).connect(out); o.start(when); this._track(o, when + d + 0.1);
      });
    });
  }

  // ── Om drone to chant along with: A → U → M by closing a low-pass filter
  om(when, dur) {
    if (!this.ctx) return;
    const ctx = this.ctx, f0 = 136.1;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 3;
    const g = ctx.createGain(); g.gain.value = 0;
    lp.connect(g).connect(this.bus.cues);
    [[1, 0.5, "sawtooth"], [2, 0.22, "sine"], [0.5, 0.3, "sine"]].forEach(([m, a, type]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = f0 * m; og.gain.value = a;
      o.connect(og).connect(lp); o.start(when); this._track(o, when + dur + 0.1);
    });
    lp.frequency.setValueAtTime(1400, when);
    lp.frequency.linearRampToValueAtTime(900, when + dur * 0.25);
    lp.frequency.linearRampToValueAtTime(420, when + dur * 0.5);
    lp.frequency.exponentialRampToValueAtTime(180, when + dur * 0.6);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.16, when + 0.6);
    g.gain.setValueAtTime(0.16, when + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, when + dur);
  }

  /** Play a decoded voice buffer at `when`, starting `offset` seconds in. */
  playVoice(buffer, when, offset = 0) {
    if (!this.ctx || !buffer) return null;
    const s = this.ctx.createBufferSource(); s.buffer = buffer;
    s.connect(this.bus.voice);
    s.start(Math.max(when, this.ctx.currentTime), Math.max(0, offset));
    return this._track(s);
  }

  // ── Ambience
  startAmbience(kind) {
    this.stopAmbience();
    if (!this.ctx || kind === "none") return;
    const ctx = this.ctx, now = ctx.currentTime;
    const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(this.bus.ambience);
    const nodes = [g];
    if (kind === "drone") {
      // soft tanpura-like drone: Sa (C#3) and Pa with slow shimmer
      [[138.6, 0.12], [207.7, 0.07], [277.2, 0.05], [69.3, 0.08]].forEach(([f, a], i) => {
        const o = ctx.createOscillator(), og = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        o.type = i === 3 ? "sine" : "triangle"; o.frequency.value = f; og.gain.value = a;
        lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = a * 0.5;
        lfo.connect(lg).connect(og.gain);
        o.connect(og).connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
      });
    } else {
      const src = ctx.createBufferSource(); src.buffer = kind === "ocean" ? this.brown : this.pink; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = kind === "ocean" ? 500 : 900;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(), lg2 = ctx.createGain();
      lfo.frequency.value = kind === "ocean" ? 0.09 : 0.17;
      lg.gain.value = kind === "ocean" ? 260 : 300; lg2.gain.value = 0.25;
      const swell = ctx.createGain(); swell.gain.value = 0.75;
      lfo.connect(lg).connect(f.frequency); lfo.connect(lg2).connect(swell.gain);
      src.connect(f).connect(swell).connect(g); src.start(); lfo.start(); nodes.push(src, lfo);
    }
    g.gain.exponentialRampToValueAtTime(kind === "ocean" ? 0.5 : 0.35, now + 2.5);
    this.amb = { g, nodes, kind };
  }

  stopAmbience() {
    if (!this.amb) return;
    const { g, nodes } = this.amb, t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, 0.4);
    setTimeout(() => nodes.forEach((n) => { try { n.stop && n.stop(); n.disconnect(); } catch (e) {} }), 1800);
    this.amb = null;
  }
}
