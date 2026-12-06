#!/usr/bin/env node
// Pre-render every prompt with ElevenLabs into /voice so the site needs no
// API key at runtime (and no per-visit cost). Run, then commit /voice:
//   ELEVENLABS_API_KEY=... [ELEVENLABS_VOICE_ID=...] node scripts/generate-voice.mjs
import { writeFile, mkdir } from "node:fs/promises";
import { PROMPTS_BY_LANG } from "../prompts.js";

const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error("Set ELEVENLABS_API_KEY"); process.exit(1); }
const voiceId = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
const model = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
const outDir = new URL("../voice/", import.meta.url);
await mkdir(outDir, { recursive: true });

const langs = (process.env.LANGS || "hi,en").split(",");
const manifest = { model, langs: {} };
for (const lang of langs) {
const files = {};
const dir = new URL(`${lang}/`, outDir);
await mkdir(dir, { recursive: true });
for (const [id, text] of Object.entries(PROMPTS_BY_LANG[lang])) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model,
      voice_settings: { stability: 0.72, similarity_boost: 0.75, style: 0.12, use_speaker_boost: true, speed: 0.9 } }),
  });
  if (!r.ok) { console.error(id, r.status, await r.text()); process.exit(1); }
  const name = `${id}.mp3`;
  await writeFile(new URL(name, dir), Buffer.from(await r.arrayBuffer()));
  files[id] = name;
  console.log("✓", lang, id);
}
manifest.langs[lang] = { voiceId, files };
}
await writeFile(new URL("manifest.json", outDir), JSON.stringify(manifest, null, 2));
console.log("Done →", langs.join(", "));
