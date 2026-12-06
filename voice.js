// Voice-over: uses natural ElevenLabs audio when available, otherwise the
// browser's speech synthesis. Order of preference:
//   1. pre-rendered files in /voice/ (scripts/generate-voice.mjs)
//   2. /api/tts proxy (needs ELEVENLABS_API_KEY on Vercel)
//   3. window.speechSynthesis

import { prompt, PROMPT_IDS } from "./prompts.js";

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export class VoiceManager {
  constructor(audio) {
    this.audio = audio;
    this.source = "browser";      // "static" | "api" | "browser" | "off"
    this.lang = "hi";
    this.buffers = new Map();
    this.manifest = null;
    this.browserVoices = [];
    this.voiceURI = "";
    this.rate = 0.88;
    this.timers = new Set();
    this.playing = new Set();
    if ("speechSynthesis" in window) {
      const load = () => { this.browserVoices = speechSynthesis.getVoices() || []; this.onvoices && this.onvoices(); };
      load(); speechSynthesis.onvoiceschanged = load;
    }
  }

  /** Find out which natural-voice source this deployment offers. */
  async detect() {
    try {
      const r = await fetch("/voice/manifest.json?t=" + Date.now(), { cache: "no-store" });
      if (r.ok) { this.manifest = await r.json(); return (this.available = "static"); }
    } catch (e) {}
    try {
      const r = await fetch("/api/tts?status=1", { cache: "no-store" });
      if (r.ok && (await r.json()).enabled) return (this.available = "api");
    } catch (e) {}
    return (this.available = "browser");
  }

  key(id) { return this.lang + ":" + id; }
  hasStatic(id) {
    const m = this.manifest && this.manifest.langs && this.manifest.langs[this.lang];
    return !!(m && m.files[id]);
  }
  url(id) {
    if (this.hasStatic(id)) return `/voice/${this.lang}/${this.manifest.langs[this.lang].files[id]}?v=${this.manifest.version || 1}`;
    return `/api/tts?lang=${this.lang}&id=${encodeURIComponent(id)}&v=${hash(prompt(this.lang, id))}`;
  }

  /**
   * Decide the source for this session and preload natural audio.
   * mode: "auto" | "natural" | "browser" | "off"
   */
  async prepare(mode, ids, onProgress) {
    if (mode === "off") return (this.source = "off");
    if (mode === "browser" || !this.audio.ok || this.available === "browser")
      return (this.source = "speechSynthesis" in window ? "browser" : "off");
    const need = ids.filter((id) => !this.buffers.has(this.key(id)));
    let done = ids.length - need.length, failed = 0;
    onProgress && onProgress(done / ids.length);
    const queue = need.slice();
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        try {
          const r = await fetch(this.url(id));
          if (!r.ok) throw new Error(r.status);
          const buf = await this.audio.ctx.decodeAudioData(await r.arrayBuffer());
          this.buffers.set(this.key(id), buf);
        } catch (e) { failed++; }
        done++; onProgress && onProgress(done / ids.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (failed && failed === need.length && !ids.some((id) => this.buffers.has(this.key(id))))
      return (this.source = "speechSynthesis" in window ? "browser" : "off");
    return (this.source = this.available);
  }

  /** Load the "So" / "Hum" clip ladders (exact lengths, see scripts). */
  loadMantra() {
    if (this.mantra || !this.audio.ok) return Promise.resolve(this.mantra);
    return (this._mantraP = this._mantraP || this._loadMantra());
  }
  async _loadMantra() {
    try {
      const m = await fetch("/voice/sohum/manifest.json?t=" + Date.now(), { cache: "no-store" }).then((r) => r.json());
      const out = { so: [], hum: [] };
      await Promise.all(["so", "hum"].flatMap((k) => m.clips[k].map(async ([d, f]) => {
        const b = await fetch(`/voice/sohum/${f}?v=${m.version || 1}`).then((r) => r.arrayBuffer());
        out[k].push([d, await this.audio.ctx.decodeAudioData(b)]);
      })));
      out.so.sort((a, b) => a[0] - b[0]); out.hum.sort((a, b) => a[0] - b[0]);
      return (this.mantra = out);
    } catch (e) { this._mantraP = null; return null; }
  }

  /** Longest clip that still ends before the breath phase does. */
  pickMantra(kind, phaseDur) {
    const list = this.mantra && this.mantra[kind];
    if (!list) return null;
    let best = null;
    for (const c of list) if (c[0] <= phaseDur * 0.9) best = c;
    return best;
  }

  duration(id) {
    const b = this.buffers.get(this.key(id));
    return b ? b.duration : undefined;
  }

  /** Play prompt `id` at audio time `when`; `offset` = seconds already elapsed. */
  play(id, when, offset = 0, posNow = 0) {
    if (this.source === "off") return;
    const buf = this.buffers.get(this.key(id));
    if (buf && this.source !== "browser") {
      if (offset >= buf.duration) return;
      const n = this.audio.playVoice(buf, when, offset);
      if (n) this.playing.add(n);
      return;
    }
    // Browser speech: fire on a timer; restart from the top if resumed mid-prompt.
    if (!("speechSynthesis" in window)) return;
    const delay = Math.max(0, (when - this.audio.now()) * 1000);
    const tm = setTimeout(() => {
      this.timers.delete(tm); this.speak(prompt(this.lang, id));
      const words = prompt(this.lang, id).split(/\s+/).length;
      this.audio.duck(this.audio.now(), words / 2.2 + 0.5);
    }, delay);
    this.timers.add(tm);
  }

  speak(text) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      const v = this.browserVoices.find((x) => x.voiceURI === this.voiceURI) || this.pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = this.lang === "hi" ? "hi-IN" : "en-US";
      u.rate = this.rate; u.pitch = 0.95; u.volume = Math.min(1, this.audio.vol.voice + 0.1);
      if (speechSynthesis.speaking) speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  pickVoice() {
    if (this.lang === "hi") {
      const hi = this.browserVoices.filter((v) => /^hi/i.test(v.lang));
      return hi.find((v) => /natural|neural|google|swara|madhur/i.test(v.name)) || hi[0] || null;
    }
    const en = this.browserVoices.filter((v) => /^en/i.test(v.lang));
    return (
      en.find((v) => /natural|neural|premium|enhanced/i.test(v.name)) ||
      en.find((v) => /en-IN/i.test(v.lang)) ||
      en.find((v) => /samantha|karen|moira|serena|aria|jenny|google uk english female|zira/i.test(v.name)) ||
      en[0] || this.browserVoices[0]
    );
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const n of this.playing) { try { n.stop(); } catch (e) {} }
    this.playing.clear();
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
    this.audio.unduck && this.audio.ok && this.audio.unduck();
  }

  /** Speak once, outside a session (voice test). */
  async preview(id = "settle") {
    this.stop();
    if (this.source === "off") return;
    if (this.source !== "browser" && this.available !== "browser" && this.audio.ok) {
      try {
        if (!this.buffers.has(this.key(id))) {
          const r = await fetch(this.url(id));
          if (r.ok) this.buffers.set(this.key(id), await this.audio.ctx.decodeAudioData(await r.arrayBuffer()));
        }
        const b = this.buffers.get(this.key(id));
        if (b) { this.playing.add(this.audio.playVoice(b, this.audio.now())); return; }
      } catch (e) {}
    }
    this.speak(prompt(this.lang, id));
  }
}

export { PROMPT_IDS };
