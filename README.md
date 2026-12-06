# Sudarshan · Guided cyclical breath practice

Free for everyone: open the site and practise. Hindi by default, with an English switch.

A web app that guides a full ~30-minute breath practice inspired by **Sudarshan Kriya Yoga (SKY)**, with voice guidance, breath sounds and visual pacing. Every cue is scheduled on the Web Audio clock, so the rhythm stays exact even at 80 breaths per minute and in a background tab.

> Not affiliated with or endorsed by the Art of Living Foundation. Sudarshan Kriya is taught in person by certified teachers. This app is a home-practice companion, not a replacement for that instruction or for medical advice.

## The sequence (Standard preset)

| Stage | What happens | Timing |
|---|---|---|
| Settle | Sit upright, eyes closed | ~30 s |
| Ujjayi | 3 hand positions × 8 breaths, count 4 : 4 : 6 : 2 (in : hold : out : hold) | 3 breaths/min (20 s per breath), 20 s rest between stages |
| Bhastrika | 3 rounds × 20 bellows breaths, arms pumping | 30 breaths/min, ≥20 s rest after each round |
| Om | 3 chants (4 s in, 12 s A-U-M) | 15 s silence after |
| Kriya | 3 rounds of 20 slow → 40 medium → 40 fast, then 10 slow | 20 / 45 / 70 breaths/min |
| Rest | Lying down, light body-relaxation guidance | 5 min (5–20 adjustable) |

Presets: **Gentle** (~27 min), **Standard** (~29 min), **Deep** (~35 min). Paces, kriya rounds and rest length can be changed in Settings.

### Sources for the timings
- Zope & Zope, *Sudarshan kriya yoga: Breathing for health*, Int J Yoga 2013;6(1):4-10 — Ujjayi 2–4 breaths/min, Bhastrika 30 breaths/min, Om ×3.
- Frontiers in Psychology 2024;15:1327119, Table 2 — kriya rates (20 / 40–50 / 60–80 per min), 3 × (20 slow, 40 medium, 40 fast), end with 8–10 slow breaths and 5 min supine rest.
- Brown & Gerbarg, J Altern Complement Med 2005;11(4):711-7 — clinical guidelines.
- Contraindications listed in the app follow the medical information form used by Art of Living (seizure disorder, bipolar disorder, schizophrenia / schizoaffective disorder, major surgery in the last 8 weeks, pregnancy).

The Ujjayi count ratio and hand positions are those commonly taught; they're adjustable, not quoted from the papers above.

## Voice

The bundled voice in `/voice` is a designed voice made with the open-source Kokoro TTS model (Apache-2.0): two Hindi male voices blended 65/35, slowed, pitched down about 6%, warmed and given a soft room sound (see `scripts/design-voice.py`). It's served as static MP3s, so the site costs nothing to run.


Voice prompts are in `prompts.js` (original wording, Hindi and English). Interface strings are in `i18n.js`. The app picks the best source available:

1. **Pre-recorded ElevenLabs files** in `/voice/hi` and `/voice/en` — run `ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... npm run voice` and commit the folder. No runtime cost, so the site stays free.
2. **Live ElevenLabs** via `/api/tts` — set `ELEVENLABS_API_KEY` (and optionally `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL`) in Vercel → Project → Settings → Environment Variables, then redeploy. The function only speaks prompts from `prompts.js` and responses are CDN-cached.
3. **Device voice** (Web Speech API, e.g. Google हिन्दी in Chrome) as fallback.

When natural audio is loaded, the gaps for each instruction are sized to the real clip length.

## Sound

- **Soundscapes** — Jungle, Forest river, Ocean, Rain, Night and Tanpura, mixed from real nature recordings (CC0 / CC BY / public domain, see `CREDITS.md`) made into seamless loops. Background sound can be switched on and off at any time, and dips automatically while the guide speaks.
- **So Hum** — during Kriya, "So" is chanted on every in-breath and "Hum" on every out-breath. Clips come in 11 exact lengths (0.30–1.48 s); for each breath the app picks the longest one that ends before the breath turns, so the chant stays locked to the rhythm at any pace. It can be switched off.
- **Touch timeline** — drag along the stage-coloured timeline to jump anywhere; ±15 s buttons and arrow keys for fine moves.

## Develop

No build step. Serve the folder (e.g. `npx serve .` or `python3 -m http.server`) and open it. Tests: `npm test` (timeline accuracy: breath counts, rates, contiguity, prompt spacing).

Files: `timeline.js` (session builder), `audio.js` (Web Audio cues), `voice.js` (voice sources), `app.js` (UI and scheduler), `api/tts.js` (ElevenLabs proxy).
