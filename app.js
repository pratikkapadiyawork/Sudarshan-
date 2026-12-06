import { PRESETS, STAGES, buildTimeline, stepAt, fmt } from "./timeline.js";
import { AudioEngine } from "./audio.js";
import { VoiceManager, PROMPT_IDS } from "./voice.js";

const $ = (id) => document.getElementById(id);
const COLORS = { settle: "#9aa6c8", ujjayi: "#7fd4c1", bhastrika: "#f0b45a", om: "#b99cf0", kriya: "#e98a5f", rest: "#6f8fd8" };
const STAGE_INFO = {
  settle: "Sit upright, eyes closed",
  ujjayi: "Victorious breath · 3 hand positions",
  bhastrika: "Bellows breath · rounds of fast breaths",
  om: "Three long chants",
  kriya: "Cyclical breath · slow, medium, fast",
  rest: "Lying down in stillness",
};

// ── persisted settings ──────────────────────────────────────
const store = {
  get(k, d) { try { const v = localStorage.getItem("sudarshan." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("sudarshan." + k, JSON.stringify(v)); } catch (e) {} },
};
const DEFAULTS = {
  preset: "standard", voiceMode: "auto", deviceVoice: "", voiceCounts: false,
  cueStyle: "breath", omDrone: true, ambience: "drone",
  volVoice: 0.9, volCues: 0.65, volAmb: 0.3, kriyaRounds: 3, restMin: 5, pace: {},
};
const cfg = Object.assign({}, DEFAULTS, store.get("cfg", {}));
const save = () => store.set("cfg", cfg);

function practiceParams() {
  const p = Object.assign({}, PRESETS[cfg.preset] || PRESETS.standard);
  p.kriyaRounds = +cfg.kriyaRounds; p.restMin = +cfg.restMin;
  Object.assign(p, cfg.pace);
  return p;
}

// ── engines ─────────────────────────────────────────────────
const audio = new AudioEngine();
const voice = new VoiceManager(audio);
let tl = null;

// Timer in a worker so scheduling isn't throttled in background tabs.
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
  if (tl.steps[P.schedIdx].start < P.pos - 1e-6) P.schedIdx++; // current step's cue already passed
  P.chimeIdx = tl.stages.findIndex((s) => s.start >= P.pos - 1e-6);
  if (P.chimeIdx < 0) P.chimeIdx = tl.stages.length;
  // resume any prompt we paused in the middle of
  P.voiceIdx = tl.voices.findIndex((v) => v.t + (voice.duration(v.id) ?? 6) > P.pos);
  if (P.voiceIdx < 0) P.voiceIdx = tl.voices.length;
  P.running = true;
  ticker.postMessage(1);
  if (cfg.ambience !== "none" && !audio.amb) audio.startAmbience(cfg.ambience);
  wake(true);
  setPlayIcon();
  schedule();
}

function pausePlayback() {
  if (!P.running) return;
  P.pos = P.clock(); P.running = false;
  ticker.postMessage(0);
  audio.stopScheduled(); voice.stop(); audio.stopAmbience();
  wake(false); setPlayIcon();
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
  if (step.kind === "chant" && step.phase === "chant") {
    if (cfg.omDrone) audio.om(when, step.dur);
    return;
  }
  if (step.kind === "chant" && step.phase === "in") { if (style !== "silent") audio.breath("in", when, step.dur, "ujjayi"); return; }
  if (step.kind !== "breath" || style === "silent") return;
  if (step.phase === "hold" || step.phase === "holdOut") {
    if (step.style === "ujjayi") audio.pip(step.phase === "hold" ? 880 : 587, when, 0.25, 0.05);
    return;
  }
  if (style === "breath") audio.breath(step.phase, when, step.dur, step.style);
  else if (style === "bowl" && step.dur >= 1.2) audio.bowl(when, step.phase === "in" ? 329.6 : 261.6, Math.min(3, step.dur * 1.4), 0.09);
  else audio.pip(step.phase === "in" ? 660 : 440, when, 0.1, 0.12, "triangle");
}

// ── rendering ───────────────────────────────────────────────
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
const SMALL = 0.7, BIG = 1.0;
let lastStage = null;

function buildTrack() {
  const track = $("track"); track.innerHTML = "";
  tl.stages.forEach((s) => {
    const seg = document.createElement("div");
    seg.className = "seg"; seg.style.flex = String(s.end - s.start);
    seg.title = s.title;
    seg.innerHTML = `<i style="background:${COLORS[s.key]}"></i>`;
    seg.onclick = () => seek(s.start);
    track.appendChild(seg);
  });
}

function render() {
  if (!tl) return;
  const pos = Math.min(P.clock(), tl.total);
  const idx = stepAt(tl.steps, pos);
  const st = tl.steps[idx];
  const x = st.dur ? (pos - st.start) / st.dur : 0;
  const stage = tl.stages.find((s) => pos >= s.start && pos < s.end) || tl.stages[tl.stages.length - 1];

  if (stage.key !== lastStage) {
    lastStage = stage.key;
    document.documentElement.style.setProperty("--accent", COLORS[stage.key]);
    $("stageName").textContent = stage.title;
  }

  let scale = 0.8, phase = "", halo = 0.45;
  switch (st.phase) {
    case "in": scale = SMALL + (BIG - SMALL) * ease(x); phase = st.kind === "chant" ? "Breathe in" : "In"; halo = 0.35 + 0.35 * x; break;
    case "hold": scale = BIG; phase = "Hold"; halo = 0.7; break;
    case "out": scale = BIG - (BIG - SMALL) * ease(x); phase = "Out"; halo = 0.7 - 0.35 * x; break;
    case "holdOut": scale = SMALL; phase = st.kind === "chant" ? "" : "Hold"; halo = 0.3; break;
    case "chant": scale = BIG - 0.18 * x; phase = x < 0.25 ? "Aaa" : x < 0.5 ? "Ooo" : "Mmm"; halo = 0.55 + 0.15 * Math.sin(pos * 9); break;
    case "rest": scale = 0.8 + 0.03 * Math.sin((pos * 2 * Math.PI) / 10); phase = st.label; break;
    default: scale = 0.8 + 0.025 * Math.sin((pos * 2 * Math.PI) / 8); phase = st.label;
  }
  if (st.kind === "breath" && st.dur < 0.6) phase = st.phase === "in" ? "In" : "Out";
  if (!P.running && P.started) phase = "Paused";

  $("orb").style.transform = `scale(${scale.toFixed(4)})`;
  $("halo").style.opacity = halo.toFixed(3);
  $("phase").textContent = phase;

  let count = "";
  if (st.kind === "breath") count = `${st.i} / ${st.n}${st.tier ? " · " + st.tier : ""}`;
  else if (st.kind === "chant") count = `${st.i} / ${st.n}`;
  $("count").textContent = count;
  $("sub").textContent = st.sub || "";
  $("bpm").textContent = st.bpm ? (Math.round(st.bpm * 10) / 10).toString() : "—";
  $("stageLeft").textContent = fmt(stage.end - pos);
  $("totalLeft").textContent = fmt(tl.total - pos);

  const stageFrac = (pos - stage.start) / (stage.end - stage.start);
  $("ringFg").style.strokeDashoffset = (590.6 * (1 - stageFrac)).toFixed(1);
  [...$("track").children].forEach((seg, i) => {
    const s = tl.stages[i];
    const f = pos >= s.end ? 1 : pos <= s.start ? 0 : (pos - s.start) / (s.end - s.start);
    seg.firstChild.style.transform = `scaleX(${f.toFixed(4)})`;
  });
}

function frame() {
  if ($("practice").classList.contains("active")) render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function setPlayIcon() {
  $("playBtn").textContent = P.running ? "❚❚" : "▶";
  $("playBtn").setAttribute("aria-label", P.running ? "Pause" : "Resume");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = P.running ? "playing" : "paused";
}

// ── wake lock ───────────────────────────────────────────────
let lock = null;
async function wake(on) {
  try {
    if (on && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.onrelease = () => (lock = null); }
    if (!on && lock) { lock.release(); lock = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && P.running) wake(true); });

// ── screens & flow ──────────────────────────────────────────
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  window.scrollTo(0, 0);
}

async function begin() {
  audio.init();
  audio.setVolume("voice", cfg.volVoice); audio.setVolume("cues", cfg.volCues); audio.setVolume("ambience", cfg.volAmb);
  voice.voiceURI = cfg.deviceVoice;
  const needed = PROMPT_IDS.filter((id) => cfg.voiceCounts || !id.startsWith("cue_"));
  let prepTimer = null;
  if (cfg.voiceMode === "auto") {
    const dlg = $("preparing");
    prepTimer = setTimeout(() => dlg.showModal(), 250);
    await voice.prepare("auto", needed, (f) => {
      $("prepBar").style.width = Math.round(f * 100) + "%";
      $("prepText").textContent = `Loading voice… ${Math.round(f * 100)}%`;
    });
    clearTimeout(prepTimer); if (dlg.open) dlg.close();
  } else await voice.prepare(cfg.voiceMode, needed);

  tl = buildTimeline(practiceParams(), { voiceDur: (id) => voice.duration(id), voiceCounts: cfg.voiceCounts });
  P.pos = 0; P.started = true; lastStage = null;
  buildTrack();
  show("practice");
  startPlayback();
  sessionStart = Date.now();
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: "Sudarshan practice", artist: "Guided breath" });
      navigator.mediaSession.setActionHandler("play", () => !P.running && startPlayback());
      navigator.mediaSession.setActionHandler("pause", () => pausePlayback());
    } catch (e) {}
  }
}

let sessionStart = 0;
function finish(completed) {
  const pos = P.clock();
  pausePlayback(); P.started = false; ticker.postMessage(0);
  if (completed) {
    voice.play("complete", audio.now() + 0.4);
    audio.bowl(audio.now() + 0.1, 196, 7, 0.22);
  }
  const minutes = Math.round(pos / 60);
  const hist = store.get("history", []);
  hist.push({ ts: Date.now(), preset: cfg.preset, minutes, completed: !!completed });
  store.set("history", hist.slice(-400));
  $("doneSummary").textContent = completed
    ? `${minutes} minutes · ${PRESETS[cfg.preset].label} practice`
    : `Ended after ${minutes} minute${minutes === 1 ? "" : "s"}. Rest a moment before you get up.`;
  document.querySelectorAll("#feel button").forEach((b) => b.classList.remove("on"));
  show("done");
}

function renderHome() {
  const pres = $("presets"); pres.innerHTML = "";
  for (const [key, p] of Object.entries(PRESETS)) {
    const t = buildTimeline(Object.assign({}, p, { kriyaRounds: +cfg.kriyaRounds, restMin: key === cfg.preset ? +cfg.restMin : p.restMin }, key === cfg.preset ? cfg.pace : {}));
    const b = document.createElement("button");
    b.className = "preset"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(key === cfg.preset));
    b.innerHTML = `<b>${p.label}</b><span>${Math.round(t.total / 60)} min</span>`;
    b.onclick = () => { cfg.preset = key; cfg.pace = {}; cfg.restMin = p.restMin; save(); renderHome(); syncSettings(); };
    pres.appendChild(b);
  }
  const p = practiceParams();
  const t = buildTimeline(p);
  $("totalTime").textContent = `≈ ${Math.round(t.total / 60)} min`;
  const detail = {
    settle: "Arrive and settle",
    ujjayi: `${p.ujjayiBreaths} breaths × 3 stages · ${p.ujjayiBpm}/min`,
    bhastrika: `${p.bhastrikaRounds} rounds × ${p.bhastrikaBreaths} · ${p.bhastrikaBpm}/min`,
    om: "3 chants, then silence",
    kriya: `${p.kriyaRounds} × (${p.slowN} slow · ${p.medN} medium · ${p.fastN} fast)`,
    rest: `${p.restMin} min lying down`,
  };
  $("sequence").innerHTML = t.stages.map((s) =>
    `<li><i style="background:${COLORS[s.key]}"></i><div>${s.title}<small>${detail[s.key]}</small></div><time>${fmt(s.end - s.start)}</time></li>`).join("");

  const hist = store.get("history", []).filter((h) => h.completed);
  if (hist.length) {
    const days = new Set(hist.map((h) => new Date(h.ts).toDateString()));
    let streak = 0; const d = new Date();
    if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
    while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
    $("history").textContent = `${hist.length} session${hist.length > 1 ? "s" : ""} completed` + (streak > 1 ? ` · ${streak}-day streak` : "");
  }
}

// ── settings ────────────────────────────────────────────────
function syncSettings() {
  $("voiceMode").value = cfg.voiceMode; $("voiceCounts").checked = cfg.voiceCounts;
  $("cueStyle").value = cfg.cueStyle; $("omDrone").checked = cfg.omDrone; $("ambience").value = cfg.ambience;
  $("volVoice").value = cfg.volVoice; $("volCues").value = cfg.volCues; $("volAmb").value = cfg.volAmb;
  $("kriyaRounds").value = cfg.kriyaRounds; $("restMin").value = cfg.restMin;
  const p = practiceParams();
  for (const [id, out, unit] of [["ujjayiBpm", "oUjj", "/min"], ["bhastrikaBpm", "oBh", "/min"], ["medBpm", "oMed", "/min"], ["fastBpm", "oFast", "/min"]]) {
    $(id).value = p[id]; $(out).textContent = p[id] + unit;
  }
  $("deviceVoiceField").style.display = cfg.voiceMode === "off" ? "none" : "";
  const status = { static: "Natural voice ready (pre-recorded).", api: "Natural voice ready (ElevenLabs).", browser: "Using your device's voice. Add an ElevenLabs key on the server for a natural voice." };
  $("voiceStatus").textContent = cfg.voiceMode === "auto" ? status[voice.available] || "" : "";
}
function fillDeviceVoices() {
  const sel = $("deviceVoice");
  const list = voice.browserVoices.filter((v) => /^en/i.test(v.lang));
  const all = list.length ? list : voice.browserVoices;
  sel.innerHTML = `<option value="">Automatic</option>` + all.map((v) => `<option value="${v.voiceURI}">${v.name} · ${v.lang}</option>`).join("");
  sel.value = cfg.deviceVoice;
}
voice.onvoices = fillDeviceVoices;

function bindSettings() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on("voiceMode", "change", (e) => { cfg.voiceMode = e.target.value; save(); syncSettings(); });
  on("deviceVoice", "change", (e) => { cfg.deviceVoice = e.target.value; voice.voiceURI = e.target.value; save(); });
  on("voiceCounts", "change", (e) => { cfg.voiceCounts = e.target.checked; save(); });
  on("cueStyle", "change", (e) => { cfg.cueStyle = e.target.value; save(); });
  on("omDrone", "change", (e) => { cfg.omDrone = e.target.checked; save(); });
  on("ambience", "change", (e) => { cfg.ambience = e.target.value; save(); if (P.running) audio.startAmbience(cfg.ambience); });
  for (const [id, key, bus] of [["volVoice", "volVoice", "voice"], ["volCues", "volCues", "cues"], ["volAmb", "volAmb", "ambience"]])
    on(id, "input", (e) => { cfg[key] = +e.target.value; audio.setVolume(bus, cfg[key]); save(); });
  on("kriyaRounds", "change", (e) => { cfg.kriyaRounds = +e.target.value; save(); renderHome(); });
  on("restMin", "change", (e) => { cfg.restMin = +e.target.value; save(); renderHome(); });
  for (const id of ["ujjayiBpm", "bhastrikaBpm", "medBpm", "fastBpm"])
    on(id, "input", (e) => { cfg.pace = Object.assign({}, cfg.pace, { [id]: +e.target.value }); save(); syncSettings(); renderHome(); });
  on("resetPace", "click", () => { cfg.pace = {}; save(); syncSettings(); renderHome(); });
  on("testVoice", "click", async () => {
    audio.init(); audio.setVolume("voice", cfg.volVoice); voice.voiceURI = cfg.deviceVoice;
    if (cfg.voiceMode === "off") return;
    if (cfg.voiceMode === "browser") { voice.source = "browser"; voice.speak("Breathe in slowly, and let the breath go."); return; }
    voice.source = voice.available; voice.preview("settle");
  });
}

// ── wiring ──────────────────────────────────────────────────
document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { syncSettings(); $(b.dataset.open).showModal(); }));
$("beginBtn").onclick = () => { $("safeOk").checked = store.get("safeAck", false); $("safeGo").disabled = !$("safeOk").checked; $("safety").showModal(); };
$("safeOk").onchange = (e) => ($("safeGo").disabled = !e.target.checked);
$("safety").addEventListener("close", () => {
  if ($("safety").returnValue === "ok") { store.set("safeAck", true); begin(); }
});
$("playBtn").onclick = () => (P.running ? pausePlayback() : startPlayback());
$("prevBtn").onclick = () => {
  const pos = P.clock();
  let i = tl.stages.findIndex((s) => pos >= s.start && pos < s.end);
  if (pos - tl.stages[i].start < 3 && i > 0) i--;
  seek(tl.stages[i].start);
};
$("nextBtn").onclick = () => {
  const pos = P.clock();
  const nxt = tl.stages.find((s) => s.start > pos + 0.01);
  if (nxt) seek(nxt.start); else finish(false);
};
$("endBtn").onclick = () => finish(P.clock() >= tl.total - 1);
$("homeBtn").onclick = () => { renderHome(); show("home"); };
document.querySelectorAll("#feel button").forEach((b) => b.onclick = () => {
  document.querySelectorAll("#feel button").forEach((x) => x.classList.toggle("on", x === b));
  const hist = store.get("history", []); if (hist.length) { hist[hist.length - 1].feel = +b.dataset.v; store.set("history", hist); }
});
document.addEventListener("keydown", (e) => {
  if (!$("practice").classList.contains("active") || document.querySelector("dialog[open]")) return;
  if (e.code === "Space") { e.preventDefault(); $("playBtn").click(); }
  else if (e.key === "ArrowRight") $("nextBtn").click();
  else if (e.key === "ArrowLeft") $("prevBtn").click();
  else if (e.key === "Escape") { e.preventDefault(); $("endBtn").click(); }
});

bindSettings();
renderHome();
syncSettings();
voice.detect().then(syncSettings);

// Small hook for automated checks and power users (e.g. sudarshan.seek(600)).
window.sudarshan = { seek: (s) => tl && seek(s), get position() { return P.clock(); }, get timeline() { return tl; } };
