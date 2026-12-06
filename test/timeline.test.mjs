import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildTimeline, stepAt, UJJAYI_RATIO } from "../timeline.js";
import { PROMPTS_BY_LANG } from "../prompts.js";

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

for (const [name, p] of Object.entries(PRESETS)) {
  test(`${name}: timeline is contiguous and gap-free`, () => {
    const tl = buildTimeline(p);
    let t = 0;
    for (const s of tl.steps) { near(s.start, t, 0.005); assert.ok(s.dur > 0); t = s.start + s.dur; }
    near(tl.total, t, 0.01);
    assert.equal(tl.stages[0].start, 0);
    near(tl.stages.at(-1).end, tl.total);
    for (let i = 1; i < tl.stages.length; i++) assert.equal(tl.stages[i].start, tl.stages[i - 1].end);
  });

  test(`${name}: breath counts and rates match the protocol`, () => {
    const tl = buildTimeline(p);
    const ins = (f) => tl.steps.filter((s) => s.phase === "in" && f(s));
    assert.equal(ins((s) => s.label === "Ujjayi" && s.kind === "breath").length, 3 * p.ujjayiBreaths);
    assert.equal(ins((s) => s.label === "Bhastrika").length, p.bhastrikaRounds * p.bhastrikaBreaths);
    assert.equal(ins((s) => s.kind === "chant").length, 3);
    assert.equal(ins((s) => s.tier === "Slow").length, p.kriyaRounds * p.slowN + p.finalSlowN);
    assert.equal(ins((s) => s.tier === "Medium").length, p.kriyaRounds * p.medN);
    assert.equal(ins((s) => s.tier === "Fast").length, p.kriyaRounds * p.fastN);

    // one full Ujjayi cycle = 60 / bpm seconds, split 4:4:6:2
    const u = tl.steps.filter((s) => s.label === "Ujjayi" && s.kind === "breath").slice(0, 4);
    near(u.reduce((a, s) => a + s.dur, 0), 60 / p.ujjayiBpm);
    const unit = 60 / p.ujjayiBpm / UJJAYI_RATIO.reduce((a, b) => a + b);
    u.forEach((s, i) => near(s.dur, unit * UJJAYI_RATIO[i]));

    for (const [tier, bpm] of [["Slow", p.slowBpm], ["Medium", p.medBpm], ["Fast", p.fastBpm]]) {
      const s = tl.steps.find((x) => x.tier === tier && x.phase === "in");
      near(s.dur * 2, 60 / bpm, 0.002);
    }
    const b = tl.steps.find((x) => x.label === "Bhastrika" && x.phase === "in");
    near(b.dur * 2, 60 / p.bhastrikaBpm, 0.002);

    // a kriya round's slow→medium→fast is continuous (no gap)
    const k = tl.steps.filter((s) => s.label === "Kriya" && s.kind === "breath" && s.round === 1);
    for (let i = 1; i < k.length; i++) near(k[i].start, k[i - 1].start + k[i - 1].dur, 0.005);

    const rest = tl.stages.find((s) => s.key === "rest");
    near(rest.end - rest.start, p.restMin * 60);
  });

  for (const lang of ["hi", "en"]) test(`${name}/${lang}: every spoken prompt exists and fits before the next one`, () => {
    const PROMPTS = PROMPTS_BY_LANG[lang];
    const tl = buildTimeline(p, { lang });
    for (const v of tl.voices) assert.ok(PROMPTS[v.id], v.id);
    // long prompts must not overlap: give each its estimated duration
    const long = tl.voices.filter((v) => !["kriya_medium", "kriya_fast"].includes(v.id) && !v.id.startsWith("cue_"));
    for (let i = 1; i < long.length; i++) {
      const prev = long[i - 1], words = PROMPTS[prev.id].split(/\s+/).length;
      assert.ok(long[i].t - prev.t >= words / 2.6, `${prev.id} → ${long[i].id} overlaps`);
    }
  });
}

test("stepAt finds the right step", () => {
  const tl = buildTimeline(PRESETS.standard);
  for (const s of tl.steps.filter((_, i) => i % 37 === 0)) {
    assert.equal(tl.steps[stepAt(tl.steps, s.start + s.dur / 2)], s);
  }
  assert.equal(stepAt(tl.steps, -5), 0);
  assert.equal(stepAt(tl.steps, 1e9), tl.steps.length - 1);
});

test("real voice durations stretch guide gaps", () => {
  const a = buildTimeline(PRESETS.standard);
  const b = buildTimeline(PRESETS.standard, { voiceDur: (id) => (id === "kriya_intro" ? 40 : undefined) });
  assert.ok(b.total > a.total);
  const g = b.steps.find((s) => s.kind === "guide" && s.stage === "kriya");
  assert.ok(g.dur >= 40);
});
