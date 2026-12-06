// Guidance script for every spoken prompt in the session.
// Shared by the browser app and by /api/tts (ElevenLabs proxy), which only
// speaks text listed here, so the API key can't be used for arbitrary text.
// All wording is original; it is not a transcript of any teacher's recording.

export const PROMPTS = {
  welcome:
    "Welcome. Sit comfortably, cross-legged or kneeling, with your spine upright and your shoulders relaxed. Gently close your eyes. Breathe in and out through the nose, and let the body settle.",
  settle:
    "Let go of the day. Notice the breath as it is, without changing it.",

  ujjayi_intro:
    "We begin with Ujjayi, the victorious breath. Gently narrow the back of your throat, so the breath makes a soft sound, like the ocean. Breathe in, hold, breathe out, and hold, following the sound and the circle.",
  ujjayi_s1:
    "Stage one. Rest your hands on your waist, thumbs facing back. Let the breath fill the lower belly.",
  ujjayi_s2:
    "Stage two. Place your hands on the sides of your chest, just under the armpits, thumbs facing forward. Let the breath fill the ribs.",
  ujjayi_s3:
    "Stage three. Place your hands behind your shoulders, elbows pointing up. Let the breath fill the upper chest.",
  ujjayi_rest:
    "Release the hands to your lap. Breathe normally, and feel the body.",

  bhastrika_intro:
    "Next is Bhastrika, the bellows breath. Make soft fists and bring them to your shoulders. Breathe in forcefully as you raise your arms straight up and open the hands. Breathe out forcefully as you pull the fists back down to the shoulders. Keep a steady rhythm, strong but not strained.",
  bhastrika_r1: "Round one. Begin.",
  bhastrika_r2: "Round two. Begin.",
  bhastrika_r3: "Round three. Begin.",
  bhastrika_rest:
    "Stop. Hands in your lap, eyes closed. Breathe normally and feel the sensations in the body.",

  om_intro:
    "Now we chant Om three times. Breathe in deeply. Then, on one long exhale, let the sound flow. Aaa from the belly, Ooo from the chest, and Mmm humming in the head.",
  om_rest: "Sit in silence. Feel the vibration fade into stillness.",

  kriya_intro:
    "Now, Sudarshan Kriya, the rhythmic cyclical breath. Keep your eyes closed, hands resting on your knees, and breathe through the nose in time with the sound. Each round moves from slow, to medium, to fast. Never strain. If you feel uncomfortable at any point, simply return to normal breathing.",
  kriya_r1: "Round one. Slow breaths.",
  kriya_r2: "Round two. Slow.",
  kriya_r3: "Round three. Slow.",
  kriya_medium: "Medium.",
  kriya_fast: "Fast.",
  kriya_between: "Take a couple of normal breaths.",
  kriya_final: "Now, a few long, slow breaths.",

  rest_intro:
    "Now lie down on your back. Arms by your sides, palms facing up, legs relaxed. Let go of every effort. Simply rest.",
  rest_body:
    "Relax the feet, the legs, the hips. Relax the belly, the chest, the shoulders. Soften the face.",
  rest_deep: "Rest in the stillness. There is nothing to do.",
  rest_end:
    "Slowly become aware of the breath and the body. Move your fingers and toes. Roll onto your right side, and when you are ready, gently sit up.",
  complete:
    "Your practice is complete. Keep the eyes closed a moment longer, and carry this calm with you.",

  cue_in: "In.",
  cue_hold: "Hold.",
  cue_out: "Out.",
};

export const PROMPT_IDS = Object.keys(PROMPTS);
