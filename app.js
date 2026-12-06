import { PRESETS, buildTimeline, stepAt, fmt } from "./timeline.js";
import { AudioEngine } from "./audio.js";
import { VoiceManager, PROMPT_IDS } from "./voice.js";
import { STR } from "./i18n.js";
import { startScene } from "./scene.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const DOT = { settle: "#b9a8e0", ujjayi: "#8fd3c8", bhastrika: "#f2a96a", om: "#d2a6ef", kriya: "#f4a443", rest: "#ffd99a" };

// ── persisted settings ──────────────────────────────────────
const store = {
  get(k, d) { try { const v = localStorage.getItem("sudarshan." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("sudarshan." + k, JSON.stringify(v)); } catch (e) {} },
};
const DEFAULTS = {
  lang: "hi", preset: "standard", voiceMode: "auto", deviceVoice: "", voiceCounts: "first",
  cueStyle: "breath", omDrone: true, scene: "jungle", ambOn: true, drone: false, soHum: true,
  volVoice: 0.9, volCues: 0.55, volAmb: 0.55, volMantra: 0.8, kriyaRounds: 3, restMin: 5, pace: {},
};
const cfg = Object.assign({}, DEFAULTS, store.get("cfg", {}));
// migrate settings from earlier versions
if (typeof cfg.voiceCounts === "boolean") cfg.voiceCounts = cfg.voiceCounts ? "all" : "first";
if ("ambience" in cfg) {
  const map = { ocean: "ocean", wind: "forest", drone: "tanpura" };
  if (cfg.ambience === "none") cfg.ambOn = false; else if (map[cfg.ambience]) cfg.scene = map[cfg.ambience];
  delete cfg.ambience;
}

// Soundscapes: layer mixes of real recordings (see /sounds and CREDITS.md)
const SCENES = {
  jungle: { birds: 0.85, "summer-night": 0.35, stream: 0.3, wind: 0.12 },
  forest: { stream: 0.8, birds: 0.4, wind: 0.22 },
  ocean: { waves: 0.95, wind: 0.2 },
  rain: { rain: 0.9, "summer-night": 0.12 },
  night: { "summer-night": 0.85, stream: 0.18 },
  tanpura: {},
};
function playScene() {
  audio.ambOn = cfg.ambOn;
  if (!cfg.ambOn) { audio.stopAmbience(); return; }
  audio.startScene(cfg.scene, SCENES[cfg.scene], cfg.drone || cfg.scene === "tanpura");
}
const save = () => store.set("cfg", cfg);
let L = STR[cfg.lang] || STR.hi;

function practiceParams() {
  const p = Object.assign({}, PRESETS[cfg.preset] || PRESETS.standard);
  p.kriyaRounds = +cfg.kriyaRounds; p.restMin = +cfg.restMin;
  return Object.assign(p, cfg.pace);
}

// ── engines ─────────────────────────────────────────────────
const audio = new AudioEngine();
const voice = new VoiceManager(audio);
voice.lang = cfg.lang;
let tl = null;

// Scheduler tick from a worker, so it isn't throttled in background tabs.
const ticker = new Worker(URL.createObjectURL(new Blob(
  ["let t=null;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),25)}"],
  { type: "text/javascript" })));

const P = {
  running: false, pos: 0, anchor: 0, schedIdx: 0, voiceIdx: 0, chimeIdx: 0, started: false,
  clock() { return this.running ? audio.now() - this.anchor : this.pos; },
};

function startPlayback() {
  audio.init();
  P.anchor = audio.now() - P.pos + 0.06;
  P.schedIdx = stepAt(tl.steps, P.pos);
  if (tl.steps[P.schedIdx].start < P.pos - 1e-6) P.schedIdx++;
  P.chimeIdx = tl.stages.findIndex((s) => s.start >= P.pos - 1e-6);
  if (P.chimeIdx < 0) P.chimeIdx = tl.stages.length;
  P.voiceIdx = tl.voices.findIndex((v) => v.t + (voice.duration(v.id) ?? 6) > P.pos);
  if (P.voiceIdx < 0) P.voiceIdx = tl.voices.length;
  P.running = true;
  ticker.postMessage(1);
  playScene();
  wake(true); setPlayIcon(); nudge();
  schedule();
}

function pausePlayback() {
  if (!P.running) return;
  P.pos = P.clock(); P.running = false;
  ticker.postMessage(0);
  audio.stopScheduled(); voice.stop(); audio.stopAmbience();
  wake(false); setPlayIcon(); nudge();
}

function seek(pos) {
  const was = P.running;
  if (was) pausePlayback();
  P.pos = Math.max(0, Math.min(pos, tl.total - 0.01));
  if (was) startPlayback(); else render();
}

function schedule() {
  if (!P.running) return;
  const pos = P.clock(), horizon = pos + 0.25;
  const at = (t) => P.anchor + t;
  while (P.schedIdx < tl.steps.length && tl.steps[P.schedIdx].start < horizon) {
    cue(tl.steps[P.schedIdx], at(tl.steps[P.schedIdx].start));
    P.schedIdx++;
  }
  while (P.chimeIdx < tl.stages.length && tl.stages[P.chimeIdx].start < horizon) {
    const s = tl.stages[P.chimeIdx];
    if (cfg.cueStyle !== "silent") audio.bowl(at(s.start), s.key === "rest" ? 174.6 : 196, 6, 0.2);
    P.chimeIdx++;
  }
  while (P.voiceIdx < tl.voices.length && tl.voices[P.voiceIdx].t < horizon) {
    const v = tl.voices[P.voiceIdx];
    const offset = Math.max(0, pos - v.t);
    voice.play(v.id, offset > 0 ? audio.now() : at(v.t), offset);
    P.voiceIdx++;
  }
  if (pos >= tl.total) finish(true);
}
ticker.onmessage = schedule;

function cue(step, when) {
  const style = cfg.cueStyle;
  if (step.kind === "chant" && step.phase === "chant") { if (cfg.omDrone) audio.om(when, step.dur); return; }
  if (step.kind === "chant" && step.phase === "in") { if (style !== "silent") audio.breath("in", when, step.dur, "ujjayi"); return; }
  if (step.kind !== "breath" || style === "silent") return;
  if (step.phase === "hold" || step.phase === "holdOut") {
    if (step.style === "ujjayi") audio.pip(step.phase === "hold" ? 880 : 587, when, 0.25, 0.05);
    return;
  }
  const mantra = cfg.soHum && step.style && step.style.startsWith("kriya");
  if (mantra) {
    const clip = voice.pickMantra(step.phase === "in" ? "so" : "hum", step.dur);
    if (clip) audio.playMantra(clip[1], when, step.dur * 0.95);
  }
  if (style === "breath") audio.breath(step.phase, when, step.dur, step.style, mantra);
  else if (style === "bowl" && step.dur >= 1.2) audio.bowl(when, step.phase === "in" ? 329.6 : 261.6, Math.min(3, step.dur * 1.4), 0.09);
  else audio.pip(step.phase === "in" ? 660 : 440, when, 0.1, 0.12, "triangle");
}

// ── rendering ───────────────────────────────────────────────
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
const SMALL = 0.78, BIG = 1.0;
let lastStage = null;

function buildTrack() {
  const st = $("scrubTrack"); st.innerHTML = "";
  tl.stages.forEach((s) => {
    const seg = document.createElement("div");
    seg.className = "seg"; seg.style.flex = String(s.end - s.start);
    seg.style.setProperty("--c", DOT[s.key]); seg.innerHTML = "<i></i>";
    st.appendChild(seg);
  });
  $("scrub").setAttribute("aria-valuemax", String(Math.round(tl.total)));
  $("totalTime2").textContent = fmt(tl.total);
  const track = $("track"); track.innerHTML = "";
  tl.stages.forEach((s) => {
    const seg = document.createElement("div");
    seg.className = "seg"; seg.style.flex = String(s.end - s.start);
    seg.title = s.title;
    seg.innerHTML = "<i></i>";
    seg.onclick = () => seek(s.start);
    track.appendChild(seg);
  });
}

function render() {
  if (!tl) return;
  const pos = Math.min(P.clock(), tl.total);
  const st = tl.steps[stepAt(tl.steps, pos)];
  const x = st.dur ? (pos - st.start) / st.dur : 0;
  const stage = tl.stages.find((s) => pos >= s.start && pos < s.end) || tl.stages[tl.stages.length - 1];

  if (stage.key !== lastStage) {
    lastStage = stage.key;
    document.body.dataset.stage = stage.key;
    $("stageName").textContent = L.stage[stage.key];
    $("stageDeva").textContent = L.stageAlt[stage.key];
  }

  // Fast rhythms move the sun less, so it pulses gently instead of flickering.
  const amp = st.dur < 0.6 ? 0.45 : st.dur < 1 ? 0.7 : 1;
  const top = SMALL + (BIG - SMALL) * amp;
  let b = 0.88, word = "", glow = 0.5, calm = false;
  switch (st.phase) {
    case "in": b = SMALL + (top - SMALL) * ease(x); word = st.kind === "chant" ? L.phase.chantIn : L.phase.in; glow = 0.4 + 0.4 * x; break;
    case "hold": b = top; word = L.phase.hold; glow = 0.8; break;
    case "out": b = top - (top - SMALL) * ease(x); word = L.phase.out; glow = 0.8 - 0.4 * x; break;
    case "holdOut": b = SMALL; word = st.kind === "chant" ? "" : L.phase.holdOut; glow = 0.4; break;
    case "chant": b = BIG - 0.16 * x; word = x < 0.25 ? L.phase.a : x < 0.5 ? L.phase.u : L.phase.m; glow = 0.75 + 0.1 * Math.sin(pos * 9); break;
    default: b = 0.86 + 0.03 * Math.sin((pos * 2 * Math.PI) / 10); glow = 0.55; calm = true;
  }
  if (cfg.soHum && st.style && st.style.startsWith("kriya") && (st.phase === "in" || st.phase === "out"))
    word = st.phase === "in" ? L.phase.so : L.phase.hum;
  if (!P.running && P.started) { word = L.phase.paused; calm = true; }

  root.style.setProperty("--breath", b.toFixed(4));
  root.style.setProperty("--glow", glow.toFixed(3));
  root.style.setProperty("--rise", Math.pow(pos / tl.total, 0.85).toFixed(4));

  const ph = $("phase");
  if (ph.textContent !== word) ph.textContent = word;
  ph.classList.toggle("calm", calm);
  $("count").textContent = st.kind === "breath" || st.kind === "chant" ? L.count(st.i, st.n) : "";
  $("sub").textContent = st.sub || "";
  $("bpm").textContent = st.bpm ? String(Math.round(st.bpm * 10) / 10) : "—";
  $("stageLeft").textContent = fmt(stage.end - pos);
  const shown = drag.on ? drag.pos : pos;
  $("elapsed").textContent = fmt(shown);
  const scrubSegs = $("scrubTrack").children;
  [...$("track").children].forEach((seg, i) => {
    const s = tl.stages[i];
    const f = pos >= s.end ? 1 : pos <= s.start ? 0 : (pos - s.start) / (s.end - s.start);
    seg.firstChild.style.transform = `scaleX(${f.toFixed(4)})`;
    const g = shown >= s.end ? 1 : shown <= s.start ? 0 : (shown - s.start) / (s.end - s.start);
    if (scrubSegs[i]) scrubSegs[i].firstChild.style.transform = `scaleX(${g.toFixed(4)})`;
  });
  placeThumb(shown);
  $("scrub").setAttribute("aria-valuenow", String(Math.round(shown)));
  $("scrub").setAttribute("aria-valuetext", `${L.stage[stage.key]}, ${fmt(shown)}`);
}

function frame() {
  if ($("practice").classList.contains("active")) render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const ICON_PAUSE = '<path d="M9 6v12M15 6v12"/>', ICON_PLAY = '<path d="M8 5.5v13l11-6.5z"/>';
function setPlayIcon() {
  $("playIcon").innerHTML = P.running ? ICON_PAUSE : ICON_PLAY;
  $("playBtn").setAttribute("aria-label", P.running ? "Pause" : "Resume");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = P.running ? "playing" : "paused";
}

// Controls fade while you practise; any touch, key or mouse move brings them back.
// A tap on hidden controls only reveals them, so nothing gets pressed by accident.
let idleT = null, swallowClick = false;
document.addEventListener("pointerdown", () => {
  if (document.body.classList.contains("immersed")) { swallowClick = true; setTimeout(() => (swallowClick = false), 500); }
}, true);
document.addEventListener("click", (e) => {
  if (swallowClick && e.target.closest(".chrome")) { e.preventDefault(); e.stopPropagation(); }
  swallowClick = false;
}, true);
function nudge() {
  document.body.classList.remove("immersed");
  clearTimeout(idleT);
  if (P.running) idleT = setTimeout(() => document.body.classList.add("immersed"), 5000);
}
["pointermove", "pointerdown", "keydown"].forEach((e) => document.addEventListener(e, nudge, { passive: true }));

// ── touch timeline ──────────────────────────────────────────
// Segment widths are proportional to stage length; map a pixel to a session time
// through the same segment layout (segments are separated by 3px gaps).
const drag = { on: false, pos: 0 };
function segRects() { return [...$("scrubTrack").children].map((el) => el.getBoundingClientRect()); }
function timeAtX(x) {
  const r = segRects();
  for (let i = 0; i < r.length; i++) {
    const s = tl.stages[i];
    if (x <= r[i].right || i === r.length - 1) {
      const f = Math.min(1, Math.max(0, (x - r[i].left) / r[i].width));
      return s.start + f * (s.end - s.start);
    }
  }
  return 0;
}
function xAtTime(t) {
  const r = segRects(), host = $("scrub").getBoundingClientRect();
  const i = Math.max(0, tl.stages.findIndex((s) => t >= s.start && t < s.end));
  const s = tl.stages[i], rr = r[i] || r[r.length - 1];
  if (!rr) return 0;
  return rr.left - host.left + rr.width * Math.min(1, (t - s.start) / (s.end - s.start));
}
function placeThumb(t) { if (tl) $("scrubThumb").style.left = xAtTime(t) + "px"; }
function showTip(t) {
  const tip = $("scrubTip"), s = tl.stages.find((x) => t >= x.start && t < x.end) || tl.stages[tl.stages.length - 1];
  tip.hidden = false;
  tip.innerHTML = `<b>${L.stage[s.key]}</b>${fmt(t)}`;
  const host = $("scrub").getBoundingClientRect(), x = xAtTime(t);
  tip.style.left = Math.min(host.width - 70, Math.max(70, x)) + "px";
}
(function bindScrub() {
  const el = $("scrub");
  el.addEventListener("pointerdown", (e) => {
    if (!tl) return;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* some browsers refuse; drag still works inside the bar */ }
    drag.on = true; el.classList.add("dragging"); $("chrome").classList.add("dragging");
    drag.pos = timeAtX(e.clientX); showTip(drag.pos); render();
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag.on) return;
    drag.pos = timeAtX(e.clientX); showTip(drag.pos); render(); nudge();
  });
  const end = () => {
    if (!drag.on) return;
    drag.on = false; el.classList.remove("dragging"); $("chrome").classList.remove("dragging"); $("scrubTip").hidden = true;
    seek(drag.pos);
  };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  window.addEventListener("pointerup", end);
  el.addEventListener("keydown", (e) => {
    if (!tl) return;
    const step = e.shiftKey ? 30 : 5;
    if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); seek(P.clock() + step); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); seek(P.clock() - step); }
    else if (e.key === "Home") { e.preventDefault(); seek(0); }
  });
})();
$("back15").onclick = () => tl && seek(P.clock() - 15);
$("fwd15").onclick = () => tl && seek(P.clock() + 15);

// ── sound: scenes, background on/off, So-Hum ───────────────
function setVolumes() {
  audio.setVolume("voice", cfg.volVoice); audio.setVolume("cues", cfg.volCues);
  audio.setVolume("ambience", cfg.volAmb); audio.setVolume("mantra", cfg.volMantra);
}
function renderSound() {
  $("scenes").innerHTML = Object.keys(SCENES).map((k) =>
    `<button type="button" role="radio" data-scene="${k}" aria-checked="${k === cfg.scene}"><b>${L.scene[k]}</b><span>${L.sceneSub[k]}</span></button>`).join("");
  $("scenes").classList.toggle("disabled", !cfg.ambOn);
  $("scenes").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    cfg.scene = b.dataset.scene; save(); renderSound(); audio.init(); setVolumes(); playScene(); previewing = !P.running;
  }));
  $("ambOn").checked = cfg.ambOn; $("drone").checked = cfg.drone; $("soHum").checked = cfg.soHum;
  $("volAmb").value = cfg.volAmb; $("volMantra").value = cfg.volMantra; $("volVoice").value = cfg.volVoice; $("volCues").value = cfg.volCues;
  const t = L.snd;
  $("sndTitle").textContent = t.title; $("sndBg").textContent = t.bg; $("sndDrone").textContent = t.drone;
  $("sndBgVol").textContent = t.bgVol; $("sndSohum").textContent = t.sohum; $("sndSohumSub").textContent = t.sohumSub;
  $("sndMantraVol").textContent = t.mantraVol; $("sndVoiceH").textContent = L.ui.settings; $("sndVoiceVol").textContent = t.voiceVol; $("sndCueVol").textContent = t.cueVol;
  // two independent switches: background sound and the So-Hum chant
  for (const id of ["ambPill", "homeAmb"]) {
    $(id).setAttribute("aria-pressed", String(cfg.ambOn));
    $(id).lastElementChild.textContent = `${L.scene[cfg.scene]} · ${cfg.ambOn ? t.on : t.off}`;
    $(id).setAttribute("aria-label", `${t.bg}: ${L.scene[cfg.scene]}`);
  }
  for (const id of ["sohumPill", "homeSohum"]) {
    $(id).setAttribute("aria-pressed", String(cfg.soHum));
    $(id).lastElementChild.textContent = `${t.sohumShort} · ${cfg.soHum ? t.on : t.off}`;
    $(id).setAttribute("aria-label", t.sohum);
  }
}
let previewing = false;
function bindSound() {
  $("ambOn").onchange = (e) => { cfg.ambOn = e.target.checked; save(); renderSound(); audio.init(); setVolumes(); playScene(); previewing = !P.running && cfg.ambOn; };
  $("drone").onchange = (e) => { cfg.drone = e.target.checked; save(); if (P.running || previewing) playScene(); };
  $("soHum").onchange = (e) => { cfg.soHum = e.target.checked; save(); renderSound(); if (cfg.soHum) { audio.init(); voice.loadMantra(); } };
  for (const [id, bus] of [["volAmb", "ambience"], ["volMantra", "mantra"], ["volVoice", "voice"], ["volCues", "cues"]])
    $(id).addEventListener("input", (e) => { cfg[id] = +e.target.value; audio.setVolume(bus, cfg[id]); save(); });
  const toggleAmb = () => { cfg.ambOn = !cfg.ambOn; save(); renderSound(); if (P.running) playScene(); };
  const toggleSohum = () => { cfg.soHum = !cfg.soHum; save(); renderSound(); if (cfg.soHum) { audio.init(); voice.loadMantra(); } };
  $("ambPill").onclick = toggleAmb; $("homeAmb").onclick = toggleAmb;
  $("sohumPill").onclick = toggleSohum; $("homeSohum").onclick = toggleSohum;
  // stop a home-screen preview when the sheet closes
  $("sound").addEventListener("close", () => { if (previewing && !P.running) audio.stopAmbience(); previewing = false; });
}

// ── wake lock ───────────────────────────────────────────────
let lock = null;
async function wake(on) {
  try {
    if (on && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.onrelease = () => (lock = null); }
    if (!on && lock) { lock.release(); lock = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (audio.ctx && audio.ctx.state !== "running") audio.ctx.resume();
  if (P.running) wake(true);
});

// ── screens & flow ──────────────────────────────────────────
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  if (id !== "practice") {
    document.body.dataset.stage = id;
    root.style.setProperty("--rise", id === "done" ? (innerHeight < 720 ? "0.3" : "0.5") : "0");
    root.style.setProperty("--breath", "0.9");
  }
  document.body.classList.remove("immersed");
  window.scrollTo(0, 0);
}

async function begin() {
  audio.init();
  setVolumes();
  voice.voiceURI = cfg.deviceVoice; voice.lang = cfg.lang;
  if (cfg.soHum) voice.loadMantra();
  const needed = PROMPT_IDS.filter((id) => cfg.voiceCounts !== "off" || !id.startsWith("cue_"));
  if (cfg.voiceMode === "auto") {
    const dlg = $("preparing");
    const t = setTimeout(() => dlg.showModal(), 250);
    await voice.prepare("auto", needed, (f) => {
      $("prepBar").style.width = Math.round(f * 100) + "%";
      $("prepText").textContent = L.loading(Math.round(f * 100));
    });
    clearTimeout(t); if (dlg.open) dlg.close();
  } else await voice.prepare(cfg.voiceMode, needed);

  if (cfg.soHum) await voice.loadMantra();
  tl = buildTimeline(practiceParams(), { voiceDur: (id) => voice.duration(id), voiceCounts: cfg.voiceCounts, lang: cfg.lang });
  P.pos = 0; P.started = true; lastStage = null;
  buildTrack();
  show("practice");
  startPlayback();
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: "Sudarshan", artist: L.stage.kriya });
      navigator.mediaSession.setActionHandler("play", () => !P.running && startPlayback());
      navigator.mediaSession.setActionHandler("pause", () => pausePlayback());
    } catch (e) {}
  }
}

function finish(completed) {
  const pos = P.clock();
  pausePlayback(); P.started = false; ticker.postMessage(0);
  if (completed) { voice.play("complete", audio.now() + 0.4); audio.bowl(audio.now() + 0.1, 196, 7, 0.22); }
  const minutes = Math.round(pos / 60);
  const hist = store.get("history", []);
  hist.push({ ts: Date.now(), preset: cfg.preset, minutes, completed: !!completed });
  store.set("history", hist.slice(-400));
  $("doneSummary").textContent = completed ? L.doneSummary(minutes, L.preset[cfg.preset]) : L.endedEarly(minutes);
  document.querySelectorAll("#feel button").forEach((b) => b.classList.remove("on"));
  show("done");
}

// ── language & home ─────────────────────────────────────────
function applyLang() {
  L = STR[cfg.lang] || STR.hi;
  root.lang = L.htmlLang;
  voice.lang = cfg.lang;
  const extra = { l_stage: L.left.stage, l_total: L.left.total, l_bpm: L.left.bpm };
  document.querySelectorAll("[data-i]").forEach((el) => {
    const v = L.ui[el.dataset.i] ?? extra[el.dataset.i];
    if (typeof v === "string") el.textContent = v;
  });
  $("titleMain").textContent = cfg.lang === "hi" ? "सुदर्शन" : "Sudarshan";
  $("titleAlt").textContent = cfg.lang === "hi" ? "Sudarshan" : "सुदर्शन";
  $("contra").innerHTML = L.ui.contra.map((c) => `<li>${c}</li>`).join("");
  document.querySelectorAll("#feel button").forEach((b, i) => (b.textContent = L.ui.feel[i]));
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === cfg.lang)));
  fillDeviceVoices();
  renderHome(); syncSettings(); renderSound();
}

function renderHome() {
  const pres = $("presets"); pres.innerHTML = "";
  for (const [key, p] of Object.entries(PRESETS)) {
    const pp = Object.assign({}, p, { kriyaRounds: +cfg.kriyaRounds }, key === cfg.preset ? { restMin: +cfg.restMin, ...cfg.pace } : {});
    const t = buildTimeline(pp, { lang: cfg.lang });
    const b = document.createElement("button");
    b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(key === cfg.preset));
    b.innerHTML = `<b>${L.preset[key]}</b><span>${L.min(Math.round(t.total / 60))}</span>`;
    b.onclick = () => { cfg.preset = key; cfg.pace = {}; cfg.restMin = p.restMin; save(); renderHome(); syncSettings(); };
    pres.appendChild(b);
  }
  const p = practiceParams();
  const t = buildTimeline(p, { lang: cfg.lang });
  const d = L.detail(p);
  $("sequence").innerHTML = t.stages.map((s) =>
    `<li style="--dot:${DOT[s.key]}"><div><span class="nm">${L.stage[s.key]}</span><span class="alt">${L.stageAlt[s.key]}</span><small>${d[s.key]}</small></div><time>${fmt(s.end - s.start)}</time></li>`).join("");

  const hist = store.get("history", []).filter((h) => h.completed);
  $("history").textContent = "";
  if (hist.length) {
    const days = new Set(hist.map((h) => new Date(h.ts).toDateString()));
    let streak = 0; const day = new Date();
    if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
    while (days.has(day.toDateString())) { streak++; day.setDate(day.getDate() - 1); }
    $("history").textContent = L.history(hist.length, streak);
  }
}

// ── settings ────────────────────────────────────────────────
function syncSettings() {
  $("voiceMode").value = cfg.voiceMode;
  [...$("voiceCounts").options].forEach((o) => (o.textContent = L.counts[o.value]));
  $("voiceCounts").value = cfg.voiceCounts;
  $("cueStyle").value = cfg.cueStyle; $("omDrone").checked = cfg.omDrone;
  $("kriyaRounds").value = cfg.kriyaRounds; $("restMin").value = cfg.restMin;
  const p = practiceParams();
  for (const [id, out] of [["ujjayiBpm", "oUjj"], ["bhastrikaBpm", "oBh"], ["medBpm", "oMed"], ["fastBpm", "oFast"]]) {
    $(id).value = p[id]; $(out).textContent = `${p[id]} / min`;
  }
  $("deviceVoiceField").style.display = cfg.voiceMode === "off" ? "none" : "";
  const avail = voice.available === "static" && !voice.hasStatic("welcome") ? "browser" : voice.available;
  $("voiceStatus").textContent = cfg.voiceMode === "auto" && avail ? L.voiceStatus[avail] || "" : "";
}
function fillDeviceVoices() {
  const sel = $("deviceVoice");
  const re = cfg.lang === "hi" ? /^hi/i : /^en/i;
  const list = voice.browserVoices.filter((v) => re.test(v.lang));
  const all = list.length ? list : voice.browserVoices;
  sel.innerHTML = `<option value="">${L.deviceAuto}</option>` + all.map((v) => `<option value="${v.voiceURI}">${v.name} (${v.lang})</option>`).join("");
  sel.value = all.some((v) => v.voiceURI === cfg.deviceVoice) ? cfg.deviceVoice : "";
}
voice.onvoices = fillDeviceVoices;

function bindSettings() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on("voiceMode", "change", (e) => { cfg.voiceMode = e.target.value; save(); syncSettings(); });
  on("deviceVoice", "change", (e) => { cfg.deviceVoice = e.target.value; voice.voiceURI = e.target.value; save(); });
  on("voiceCounts", "change", (e) => { cfg.voiceCounts = e.target.value; save(); });
  on("cueStyle", "change", (e) => { cfg.cueStyle = e.target.value; save(); });
  on("omDrone", "change", (e) => { cfg.omDrone = e.target.checked; save(); });
  on("kriyaRounds", "change", (e) => { cfg.kriyaRounds = +e.target.value; save(); renderHome(); });
  on("restMin", "change", (e) => { cfg.restMin = +e.target.value; save(); renderHome(); });
  for (const id of ["ujjayiBpm", "bhastrikaBpm", "medBpm", "fastBpm"])
    on(id, "input", (e) => { cfg.pace = Object.assign({}, cfg.pace, { [id]: +e.target.value }); save(); syncSettings(); renderHome(); });
  on("resetPace", "click", () => { cfg.pace = {}; save(); syncSettings(); renderHome(); });
  on("testVoice", "click", () => {
    audio.init(); setVolumes(); voice.voiceURI = cfg.deviceVoice; voice.lang = cfg.lang;
    if (cfg.voiceMode === "off") return;
    if (cfg.voiceMode === "browser") { voice.source = "browser"; voice.speak(L.sample); return; }
    voice.source = voice.available; voice.preview("settle");
  });
}

// ── wiring ──────────────────────────────────────────────────
document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { syncSettings(); renderSound(); $(b.dataset.open).showModal(); }));
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => { cfg.lang = b.dataset.lang; save(); applyLang(); }));
$("beginBtn").onclick = () => { $("safeOk").checked = store.get("safeAck", false); $("safeGo").disabled = !$("safeOk").checked; $("safety").showModal(); };
$("safeOk").onchange = (e) => ($("safeGo").disabled = !e.target.checked);
$("safeGo").addEventListener("click", () => {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
  audio.init();
  try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
});
$("safety").addEventListener("close", () => { if ($("safety").returnValue === "ok") { store.set("safeAck", true); begin(); } });
$("playBtn").onclick = () => (P.running ? pausePlayback() : startPlayback());
$("prevBtn").onclick = () => {
  const pos = P.clock();
  let i = tl.stages.findIndex((s) => pos >= s.start && pos < s.end);
  if (i < 0) i = tl.stages.length - 1;
  if (pos - tl.stages[i].start < 3 && i > 0) i--;
  seek(tl.stages[i].start);
};
$("nextBtn").onclick = () => {
  const nxt = tl.stages.find((s) => s.start > P.clock() + 0.01);
  if (nxt) seek(nxt.start); else finish(false);
};
$("endBtn").onclick = () => finish(P.clock() >= tl.total - 1);
$("homeBtn").onclick = () => { renderHome(); show("home"); };
document.querySelectorAll("#feel button").forEach((b) => (b.onclick = () => {
  document.querySelectorAll("#feel button").forEach((x) => x.classList.toggle("on", x === b));
  const hist = store.get("history", []); if (hist.length) { hist[hist.length - 1].feel = +b.dataset.v; store.set("history", hist); }
}));
document.addEventListener("keydown", (e) => {
  if (!$("practice").classList.contains("active") || document.querySelector("dialog[open]") || e.target === $("scrub")) return;
  if (e.code === "Space") { e.preventDefault(); $("playBtn").click(); }
  else if (e.key === "ArrowRight") $("nextBtn").click();
  else if (e.key === "ArrowLeft") $("prevBtn").click();
  else if (e.key === "Escape") { e.preventDefault(); $("endBtn").click(); }
});

bindSettings();
bindSound();
applyLang();
voice.detect().then(syncSettings);

// ── 3D scene ────────────────────────────────────────────────
// The shader reads the sun's live position and size from the CSS sun element,
// so the phase word, the mandala and the rendered sun always line up.
try {
  const sunEl = $("orb"), upper = document.querySelector(".upper");
  const ok = startScene($("scene"), () => {
    const r = sunEl.getBoundingClientRect(), u = upper.getBoundingClientRect();
    const cs = getComputedStyle(root);
    return {
      stage: document.body.dataset.stage,
      glow: parseFloat(cs.getPropertyValue("--glow")) || 0.5,
      rise: parseFloat(cs.getPropertyValue("--rise")) || 0,
      sunX: r.left + r.width / 2, sunY: r.top + r.height / 2, sunR: r.width / 2, horizon: u.bottom,
    };
  });
  if (ok) document.body.classList.add("gl");
} catch (e) { /* CSS sky stays */ }

// Small hook for automated checks and power users, e.g. sudarshan.seek(600).
window.sudarshan = { seek: (s) => tl && seek(s), get position() { return P.clock(); }, get timeline() { return tl; } };
