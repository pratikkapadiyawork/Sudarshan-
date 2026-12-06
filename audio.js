// Web Audio engine: every cue is scheduled on the audio clock, so rhythm stays
// exact even at 80 breaths/min and when the tab is in the background.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.scheduled = new Set();
    this.amb = null;
    this.vol = { voice: 0.9, cues: 0.7, ambience: 0.35, mantra: 0.8 };
    this.loops = new Map();   // name -> AudioBuffer
    this.scene = null;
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
    this.duckNode = ctx.createGain(); this.duckNode.connect(comp);
    for (const k of ["voice", "cues", "ambience", "mantra"]) {
      const g = ctx.createGain(); g.gain.value = this.vol[k] ?? 0.8;
      g.connect(k === "ambience" ? this.duckNode : comp); this.bus[k] = g;
    }
    this.ambOn = true;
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
  breath(phase, when, dur, style, quiet = false) {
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
    if (style && style.startsWith("kriya") && !quiet) this.pip(phase === "in" ? 660 : 440, when, 0.12, 0.10);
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
    const t0 = Math.max(when, this.ctx.currentTime);
    s.start(t0, Math.max(0, offset));
    this.duck(t0, buffer.duration - offset);
    return this._track(s);
  }

  /** Lower the background gently while the guide speaks. */
  duck(t0, dur) {
    if (!this.duckNode || dur <= 0) return;
    const g = this.duckNode.gain, end = t0 + dur;
    this._duckUntil = Math.max(this._duckUntil || 0, end);
    g.cancelScheduledValues(t0);
    g.setTargetAtTime(0.45, t0, 0.25);
    g.setTargetAtTime(1, this._duckUntil + 0.2, 0.6);
  }
  unduck() {
    if (!this.duckNode) return;
    const t = this.ctx.currentTime; this._duckUntil = 0;
    this.duckNode.gain.cancelScheduledValues(t); this.duckNode.gain.setTargetAtTime(1, t, 0.3);
  }

  /** "So" / "Hum" mantra clip that fits exactly inside one breath phase. */
  playMantra(buffer, when, maxDur) {
    if (!this.ctx || !buffer) return;
    const s = this.ctx.createBufferSource(); s.buffer = buffer;
    s.connect(this.bus.mantra);
    s.start(when, 0, Math.min(buffer.duration, maxDur));
    this._track(s);
  }

  // ── Soundscapes: real nature recordings as seamless loops, plus a synth drone
  async loadLoop(name) {
    if (this.loops.has(name)) return this.loops.get(name);
    const p = fetch(`/sounds/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b));
    this.loops.set(name, p);
    try { const buf = await p; this.loops.set(name, buf); return buf; }
    catch (e) { this.loops.delete(name); return null; }
  }

  /** layers: {birds: 0.8, stream: 0.3, ...}; drone: bool */
  async startScene(key, layers, drone) {
    if (!this.ctx) return;
    const id = (this._sceneId = (this._sceneId || 0) + 1);
    this.stopAmbience(1.2);
    if (!this.ambOn) return;
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(this.bus.ambience);
    const nodes = [];
    const scene = (this.scene = { key, g, nodes });
    if (drone) this._drone(g, nodes);
    const names = Object.keys(layers || {});
    const bufs = await Promise.all(names.map((n) => this.loadLoop(n)));
    if (id !== this._sceneId) return;           // a newer scene took over while loading
    names.forEach((n, i) => {
      const buf = bufs[i]; if (!buf) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const lg = ctx.createGain(); lg.gain.value = layers[n];
      src.connect(lg).connect(g);
      src.start(ctx.currentTime + 0.05, Math.random() * buf.duration);  // random start so layers don't phase
      nodes.push(src);
    });
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 3);
  }

  _drone(out, nodes) {
    const ctx = this.ctx;
    const dg = ctx.createGain(); dg.gain.value = 0.55; dg.connect(out);
    [[138.6, 0.12], [207.7, 0.07], [277.2, 0.05], [69.3, 0.08]].forEach(([f, a], i) => {
      const o = ctx.createOscillator(), og = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = i === 3 ? "sine" : "triangle"; o.frequency.value = f; og.gain.value = a;
      lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = a * 0.5;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(dg); o.start(); lfo.start(); nodes.push(o, lfo);
    });
  }

  stopAmbience(fade = 0.6) {
    if (!this.scene || !this.ctx) return;
    const { g, nodes } = this.scene, t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, fade / 3);
    setTimeout(() => nodes.forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) {} }), fade * 1000 + 600);
    this.scene = null;
  }
}
