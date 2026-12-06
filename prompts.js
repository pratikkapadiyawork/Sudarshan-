// Guidance script for every spoken prompt, in Hindi (default) and English.
// Shared by the browser app and by /api/tts (ElevenLabs proxy), which only
// speaks text listed here, so an API key can't be used for arbitrary text.
// All wording is original; it is not a transcript of any teacher's recording.

export const LANGS = ["hi", "en"];

export const PROMPTS_BY_LANG = {
  hi: {
    welcome:
      "स्वागत है। आराम से बैठ जाइए, पालथी मारकर या वज्रासन में। रीढ़ सीधी रखें और कंधे ढीले छोड़ दें। धीरे से आँखें बंद करें। नाक से सहज साँस लें, और शरीर को स्थिर होने दें।",
    settle:
      "दिन की सारी बातें यहीं छोड़ दीजिए। साँस जैसी चल रही है, बस उसे महसूस कीजिए।",

    ujjayi_intro:
      "हम उज्जायी प्राणायाम से शुरू करते हैं। गले के पिछले हिस्से को हल्का सा संकरा करें, ताकि साँस में समुद्र जैसी धीमी आवाज़ आए। ध्वनि के साथ साँस लें, रोकें, छोड़ें, और फिर रोकें।",
    ujjayi_s1:
      "पहला चरण। हाथ कमर पर रखें, अँगूठे पीछे की ओर। साँस को पेट के निचले हिस्से तक भरने दें।",
    ujjayi_s2:
      "दूसरा चरण। हाथ छाती के दोनों ओर, बगलों के ठीक नीचे रखें, अँगूठे आगे की ओर। साँस को पसलियों तक भरने दें।",
    ujjayi_s3:
      "तीसरा चरण। हाथ कंधों के पीछे रखें, कोहनियाँ ऊपर की ओर। साँस को छाती के ऊपरी हिस्से तक भरने दें।",
    ujjayi_rest:
      "हाथ गोद में रख लें। सामान्य साँस लें, और शरीर को महसूस करें।",

    bhastrika_intro:
      "अब भस्त्रिका प्राणायाम। हल्की मुट्ठियाँ बनाकर कंधों के पास लाएँ। ज़ोर से साँस लेते हुए हाथ सीधे ऊपर उठाएँ और हथेलियाँ खोलें। ज़ोर से साँस छोड़ते हुए मुट्ठियाँ वापस कंधों पर लाएँ। लय स्थिर रखें, बल लगाएँ पर तनाव नहीं।",
    bhastrika_r1: "पहला चक्र। शुरू कीजिए।",
    bhastrika_r2: "दूसरा चक्र। शुरू कीजिए।",
    bhastrika_r3: "तीसरा चक्र। शुरू कीजिए।",
    bhastrika_rest:
      "रुकिए। हाथ गोद में, आँखें बंद। सामान्य साँस लें और शरीर में हो रही अनुभूतियों को महसूस करें।",

    om_intro:
      "अब तीन बार ओम का उच्चारण करेंगे। गहरी साँस लें। फिर एक लंबी साँस छोड़ते हुए ध्वनि को बहने दें। आ, पेट से। ऊ, छाती से। और म, सिर में गूँजता हुआ।",
    om_rest: "मौन में बैठें। कंपन को धीरे-धीरे शांति में घुलते हुए महसूस करें।",

    kriya_intro:
      "अब सुदर्शन क्रिया, लयबद्ध चक्रीय श्वास। आँखें बंद रखें, हाथ घुटनों पर, और ध्वनि की लय के साथ नाक से साँस लें। हर चक्र में पहले धीमी, फिर मध्यम, फिर तेज़ साँसें होंगी। कभी ज़ोर न डालें। असहज लगे तो सामान्य साँस पर लौट आएँ।",
    kriya_r1: "पहला चक्र। धीमी साँसें।",
    kriya_r2: "दूसरा चक्र। धीमी।",
    kriya_r3: "तीसरा चक्र। धीमी।",
    kriya_medium: "मध्यम।",
    kriya_fast: "तेज़।",
    kriya_between: "दो-तीन सामान्य साँसें लें।",
    kriya_final: "अब कुछ लंबी, धीमी साँसें।",

    rest_intro:
      "अब पीठ के बल लेट जाइए। हाथ शरीर के दोनों ओर, हथेलियाँ ऊपर की ओर, पैर ढीले। हर प्रयास छोड़ दीजिए। बस विश्राम कीजिए।",
    rest_body:
      "पैरों को ढीला छोड़ें, टाँगों को, कूल्हों को। पेट, छाती और कंधों को ढीला छोड़ें। चेहरे को कोमल होने दें।",
    rest_deep: "इस स्थिरता में विश्राम करें। कुछ भी करने की ज़रूरत नहीं है।",
    rest_end:
      "धीरे-धीरे साँस और शरीर के प्रति सजग हों। उँगलियाँ हिलाएँ। दाईं करवट लें, और जब तैयार हों, धीरे से उठकर बैठ जाएँ।",
    complete:
      "आपका अभ्यास पूरा हुआ। कुछ क्षण और आँखें बंद रखें, और इस शांति को अपने साथ ले जाएँ।",

    cue_in: "साँस लें।",
    cue_hold: "रोकें।",
    cue_out: "छोड़ें।",
  },

  en: {
    welcome:
      "Welcome. Sit comfortably, cross-legged or kneeling, with your spine upright and your shoulders relaxed. Gently close your eyes. Breathe in and out through the nose, and let the body settle.",
    settle:
      "Let go of the day. Notice the breath as it is, without changing it.",

    ujjayi_intro:
      "We begin with Ujjayi, the victorious breath. Gently narrow the back of your throat, so the breath makes a soft sound, like the ocean. Breathe in, hold, breathe out, and hold, following the sound.",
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
  },
};

export const PROMPT_IDS = Object.keys(PROMPTS_BY_LANG.en);
export const prompt = (lang, id) => (PROMPTS_BY_LANG[lang] || PROMPTS_BY_LANG.hi)[id];
// Back-compat: English map
export const PROMPTS = PROMPTS_BY_LANG.en;
