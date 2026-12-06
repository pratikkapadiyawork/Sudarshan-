#!/usr/bin/env node
// Pre-render every prompt with ElevenLabs into /voice so the site needs no
// API key at runtime (and no per-visit cost). Run, then commit /voice:
//   ELEVENLABS_API_KEY=... [ELEVENLABS_VOICE_ID=...] node scripts/generate-voice.mjs
import { writeFile, mkdir } from "node:fs/promises";
import { PROMPTS } from "../prompts.js";

const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error("Set ELEVENLABS_API_KEY"); process.exit(1); }
const voiceId = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
const model = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
const outDir = new URL("../voice/", import.meta.url);
await mkdir(outDir, { recursive: true });

const files = {};
for (const [id, text] of Object.entries(PROMPTS)) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model,
      voice_settings: { stability: 0.72, similarity_boost: 0.75, style: 0.12, use_speaker_boost: true, speed: 0.9 } }),
  });
  if (!r.ok) { console.error(id, r.status, await r.text()); process.exit(1); }
  const name = `${id}.mp3`;
  await writeFile(new URL(name, outDir), Buffer.from(await r.arrayBuffer()));
  files[id] = name;
  console.log("✓", id);
}
await writeFile(new URL("manifest.json", outDir), JSON.stringify({ voiceId, model, files }, null, 2));
console.log("Done →", Object.keys(files).length, "files in /voice");
