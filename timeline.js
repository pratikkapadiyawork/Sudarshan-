// Builds the whole session as a flat, second-accurate timeline.
// Pure functions only: no DOM, no audio. Tested by test/timeline.test.mjs.
//
// Defaults follow published descriptions of Sudarshan Kriya Yoga (SKY):
//  - Ujjayi 2-4 breaths/min, Bhastrika ~30 breaths/min (Zope & Zope 2013,
//    Int J Yoga 6:4-10; Brown & Gerbarg 2005, J Altern Complement Med)
//  - Om x3 with long exhale, ~15 s rest; Kriya 3 rounds of 20 slow (20 bpm),
//    40 medium (40-50 bpm), 40 fast (60-80 bpm), ending with 8-10 slow breaths
//    and 5 min supine rest (Frontiers in Psychology 2024, 15:1327119, Table 2)

import { prompt } from "./prompts.js";
import { STR } from "./i18n.js";

export const PRESETS = {
  gentle: {
    label: "Gentle",
    ujjayiBpm: 3.5, ujjayiBreaths: 6,
    bhastrikaBpm: 20, bhastrikaBreaths: 15, bhastrikaRounds: 3,
    kriyaRounds: 3, slowBpm: 18, slowN: 20, medBpm: 40, medN: 40, fastBpm: 60, fastN: 40,
    finalSlowN: 8, restMin: 5,
  },
  standard: {
    label: "Standard",
    ujjayiBpm: 3, ujjayiBreaths: 8,
    bhastrikaBpm: 30, bhastrikaBreaths: 20, bhastrikaRounds: 3,
    kriyaRounds: 3, slowBpm: 20, slowN: 20, medBpm: 45, medN: 40, fastBpm: 70, fastN: 40,
    finalSlowN: 10, restMin: 5,
  },
  deep: {
    label: "Deep",
    ujjayiBpm: 2.5, ujjayiBreaths: 8,
    bhastrikaBpm: 30, bhastrikaBreaths: 20, bhastrikaRounds: 3,
    kriyaRounds: 3, slowBpm: 20, slowN: 20, medBpm: 50, medN: 40, fastBpm: 80, fastN: 40,
    finalSlowN: 10, restMin: 10,
  },
};

// Ujjayi count ratio in : hold : out : hold (a commonly taught ratio).
export const UJJAYI_RATIO = [4, 4, 6, 2];

export const STAGES = [
  { key: "settle", title: "Settle" },
  { key: "ujjayi", title: "Ujjayi" },
  { key: "bhastrika", title: "Bhastrika" },
  { key: "om", title: "Om" },
  { key: "kriya", title: "Kriya" },
  { key: "rest", title: "Rest" },
];

const WORDS_PER_SEC = 2.15;

/** Estimated spoken length of a prompt, in seconds. */
export function estimateSpeech(id, lang = "hi") {
  const text = prompt(lang, id) || "";
  const words = text.split(/\s+/).filter(Boolean).length;
  const pauses = (text.match(/[.,]/g) || []).length * 0.25;
  return words / WORDS_PER_SEC + pauses;
}

/**
 * @param {object} p  preset values (see PRESETS)
 * @param {object} opt { voiceDur(id) -> seconds|undefined, voiceCounts: bool }
 * @returns {{steps, voices, stages, total}}
 *  steps: [{start,dur,stage,kind,phase,label,sub,i,n,round,rounds,bpm}]
 *  voices: [{t,id,stage}]
 */
export function buildTimeline(p, opt = {}) {
  const lang = STR[opt.lang] ? opt.lang : "hi";
  const L = STR[lang];
  const speech = (id) => {
    const d = opt.voiceDur && opt.voiceDur(id);
    return d && isFinite(d) ? d : estimateSpeech(id, lang);
  };
  const steps = [];
  const voices = [];
  const stageSpans = [];
  let t = 0;
  let stageKey = null;

  const r3 = (x) => Math.round(x * 1000) / 1000;
  const beginStage = (key) => {
    if (stageKey) stageSpans[stageSpans.length - 1].end = r3(t);
    stageKey = key;
    stageSpans.push({ key, title: L.stage[key], start: r3(t), end: null });
  };
  const push = (s) => {
    steps.push({ start: r3(t), stage: stageKey, ...s, dur: r3(s.dur) });
    t += s.dur;
  };
  const say = (id, at = t) => voices.push({ t: r3(at), id, stage: stageKey });

  /** Spoken instruction while breathing normally; the gap fits the speech. */
  const guide = (id, label, sub, minDur = 0, after = 1.6) => {
    say(id);
    push({ kind: "guide", phase: "guide", label, sub, dur: Math.max(minDur, speech(id) + after) });
  };
  const rest = (dur, label, sub, id) => {
    if (id) say(id);
    push({ kind: "rest", phase: "rest", label, sub, dur });
  };

  // ── Settle ───────────────────────────────────────────────
  beginStage("settle");
  guide("welcome", L.stage.settle, L.sub.settle1, 0, 2);
  guide("settle", L.stage.settle, L.sub.settle2, 14, 6);

  // ── Ujjayi: three stages (hand positions) ────────────────
  beginStage("ujjayi");
  guide("ujjayi_intro", L.stage.ujjayi, L.sub.ujjayi);
  const cyc = 60 / p.ujjayiBpm;
  const sum = UJJAYI_RATIO.reduce((a, b) => a + b, 0);
  const [uin, uhi, uout, uho] = UJJAYI_RATIO.map((r) => (r / sum) * cyc);
  const hands = L.hands;
  for (let s = 1; s <= 3; s++) {
    guide(`ujjayi_s${s}`, L.stage.ujjayi, L.sub.ujStage(s, hands[s - 1]), 0, 1.2);
    for (let i = 1; i <= p.ujjayiBreaths; i++) {
      const base = { kind: "breath", label: "Ujjayi", sub: L.sub.ujStage(s, hands[s - 1]),
        i, n: p.ujjayiBreaths, round: s, rounds: 3, bpm: p.ujjayiBpm, style: "ujjayi" };
      // Spoken counts: "first" guides the first two breaths of each stage, like a teacher would.
      const count = opt.voiceCounts === true || opt.voiceCounts === "all" || (opt.voiceCounts === "first" && i <= 2);
      if (count) say("cue_in");
      push({ ...base, phase: "in", dur: uin });
      if (count) say("cue_hold");
      push({ ...base, phase: "hold", dur: uhi });
      if (count) say("cue_out");
      push({ ...base, phase: "out", dur: uout });
      push({ ...base, phase: "holdOut", dur: uho });
    }
    rest(s < 3 ? 20 : 15, L.label.rest, L.sub.rest, "ujjayi_rest");
    // ensure the rest is long enough for the spoken prompt
    const last = steps[steps.length - 1];
    const need = speech("ujjayi_rest") + 4;
    if (last.dur < need) { t += need - last.dur; last.dur = r3(need); }
  }

  // ── Bhastrika: rounds of bellows breath ─────────────────
  beginStage("bhastrika");
  guide("bhastrika_intro", L.stage.bhastrika, L.sub.bhastrika);
  const bc = 60 / p.bhastrikaBpm;
  for (let r = 1; r <= p.bhastrikaRounds; r++) {
    guide(`bhastrika_r${Math.min(r, 3)}`, L.stage.bhastrika, L.sub.bhRound(r, p.bhastrikaRounds), 0, 0.6);
    for (let i = 1; i <= p.bhastrikaBreaths; i++) {
      const base = { kind: "breath", label: "Bhastrika", sub: L.sub.bhRound(r, p.bhastrikaRounds),
        i, n: p.bhastrikaBreaths, round: r, rounds: p.bhastrikaRounds, bpm: p.bhastrikaBpm, style: "bhastrika" };
      push({ ...base, phase: "in", dur: bc / 2 });
      push({ ...base, phase: "out", dur: bc / 2 });
    }
    rest(Math.max(20, speech("bhastrika_rest") + 6), L.label.rest, L.sub.bhRest, "bhastrika_rest");
  }

  // ── Om ×3 ───────────────────────────────────────────────
  beginStage("om");
  guide("om_intro", L.stage.om, L.sub.om);
  for (let c = 1; c <= 3; c++) {
    const base = { kind: "chant", label: "Om", sub: L.sub.chant(c), i: c, n: 3, style: "om" };
    push({ ...base, phase: "in", dur: 4 });
    push({ ...base, phase: "chant", dur: 12 });
    push({ ...base, phase: "holdOut", dur: 1.5 });
  }
  rest(15, L.label.silence, L.sub.silence, "om_rest");

  // ── Sudarshan Kriya: cyclical slow / medium / fast ─────
  beginStage("kriya");
  guide("kriya_intro", L.stage.kriya, L.sub.kriya);
  const block = (tier, bpm, n, r) => {
    const c = 60 / bpm;
    for (let i = 1; i <= n; i++) {
      const base = { kind: "breath", label: "Kriya", sub: L.sub.kRound(r, p.kriyaRounds, L.tier[tier]),
        i, n, round: r, rounds: p.kriyaRounds, bpm, tier, style: "kriya-" + tier.toLowerCase() };
      push({ ...base, phase: "in", dur: c / 2 });
      push({ ...base, phase: "out", dur: c / 2 });
    }
  };
  for (let r = 1; r <= p.kriyaRounds; r++) {
    say(`kriya_r${Math.min(r, 3)}`);
    push({ kind: "guide", phase: "guide", label: L.stage.kriya, sub: L.sub.ready(r), dur: speech(`kriya_r${Math.min(r, 3)}`) + 0.8 });
    block("Slow", p.slowBpm, p.slowN, r);
    say("kriya_medium", t - 0.9);
    block("Medium", p.medBpm, p.medN, r);
    say("kriya_fast", t - 0.7);
    block("Fast", p.fastBpm, p.fastN, r);
    if (r < p.kriyaRounds) rest(Math.max(8, speech("kriya_between") + 4), L.label.normal, L.sub.between, "kriya_between");
  }
  guide("kriya_final", L.stage.kriya, L.sub.longSlow, 0, 0.8);
  block("Slow", p.slowBpm, p.finalSlowN, p.kriyaRounds);

  // ── Rest (supine) ───────────────────────────────────────
  beginStage("rest");
  const restDur = p.restMin * 60;
  const restStart = t;
  say("rest_intro", restStart + 0.5);
  say("rest_body", restStart + Math.min(45, restDur * 0.15));
  if (restDur >= 240) say("rest_deep", restStart + restDur * 0.45);
  const endPromptAt = restStart + restDur - speech("rest_end") - 8;
  say("rest_end", endPromptAt);
  push({ kind: "rest", phase: "rest", label: L.stage.rest, sub: L.sub.lie, dur: restDur });
  stageSpans[stageSpans.length - 1].end = r3(t);

  voices.sort((a, b) => a.t - b.t);
  return { steps, voices, stages: stageSpans, total: r3(t) };
}

/** Index of the step containing time `pos` (binary search). */
export function stepAt(steps, pos) {
  let lo = 0, hi = steps.length - 1;
  if (pos <= 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (steps[mid].start <= pos) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function fmt(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
