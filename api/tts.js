// ElevenLabs text-to-speech proxy.
// Only speaks prompts from prompts.js (by id), so the key can't be abused for
// arbitrary text. Responses are cached on Vercel's CDN for a year; the client
// adds ?v=<hash of text> so edited prompts get fresh audio.
//
// Env vars (Vercel → Project → Settings → Environment Variables):
//   ELEVENLABS_API_KEY   required for natural voice
//   ELEVENLABS_VOICE_ID  optional, defaults to a calm premade voice
//   ELEVENLABS_MODEL     optional, defaults to eleven_multilingual_v2
import { PROMPTS_BY_LANG } from "../prompts.js";

export default async function handler(req, res) {
  const key = process.env.ELEVENLABS_API_KEY;
  const url = new URL(req.url, "http://localhost");

  if (url.searchParams.has("status")) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ enabled: Boolean(key) });
  }

  const lang = PROMPTS_BY_LANG[url.searchParams.get("lang")] ? url.searchParams.get("lang") : "hi";
  const map = PROMPTS_BY_LANG[lang];
  const id = url.searchParams.get("id");
  const text = id && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null;
  if (!text) return res.status(404).json({ error: "unknown prompt" });
  if (!key) return res.status(503).json({ error: "ELEVENLABS_API_KEY not set" });

  const voiceId = process.env[`ELEVENLABS_VOICE_ID_${lang.toUpperCase()}`] || process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
  const model = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";

  try {
    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({
          text,
          model_id: model,
          voice_settings: { stability: 0.72, similarity_boost: 0.75, style: 0.12, use_speaker_boost: true, speed: 0.9 },
        }),
      }
    );
    if (!r.ok) {
      const detail = await r.text();
      return res.status(502).json({ error: "elevenlabs " + r.status, detail: detail.slice(0, 300) });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=31536000, immutable");
    return res.status(200).send(buf);
  } catch (e) {
    return res.status(502).json({ error: String(e) });
  }
}
