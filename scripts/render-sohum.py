# "So" (in-breath) and "Hum" (out-breath) clips at a ladder of exact durations,
# so the app can always pick one that fits the current breath phase.
import sys, wave, subprocess, warnings, json, numpy as np, soundfile as sf
warnings.filterwarnings("ignore")
from piper import PiperVoice, SynthesisConfig
M, OUT = sys.argv[1], sys.argv[2]
d = f"{M}/vits-piper-hi_IN-rohan-medium"
v = PiperVoice.load(f"{d}/hi_IN-rohan-medium.onnx", config_path=f"{d}/hi_IN-rohan-medium.onnx.json")
WORDS = {"so": "सो", "hum": "हम्"}
LADDER = [0.30, 0.36, 0.42, 0.50, 0.58, 0.68, 0.80, 0.94, 1.10, 1.28, 1.48]
def tts(text, ls):
    with wave.open("/tmp/_sh.wav", "wb") as w:
        v.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=ls, noise_scale=0.5, noise_w_scale=0.6))
    # trim silence at both ends
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/_sh.wav", "-af",
        "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
        "/tmp/_sh_t.wav"], check=True)
    a, sr = sf.read("/tmp/_sh_t.wav"); return len(a) / sr
manifest = {}
for key, word in WORDS.items():
    bases = {}
    for ls in (1.0, 1.6, 2.4, 3.2):
        dur = tts(word, ls); subprocess.run(["cp", "/tmp/_sh_t.wav", f"/tmp/base_{key}_{ls}.wav"]); bases[ls] = dur
    print(key, {k: round(x, 2) for k, x in bases.items()})
    files = []
    for target in LADDER:
        ls = min(bases, key=lambda k: abs(np.log(bases[k] / target)))
        f = bases[ls] / target
        chain = []
        while f > 2.0: chain.append("atempo=2.0"); f /= 2.0
        while f < 0.5: chain.append("atempo=0.5"); f /= 0.5
        chain.append(f"atempo={f:.4f}")
        fade = min(0.08, target * 0.25)
        fx = ",".join(chain + [f"asetrate=22050*0.93,aresample=44100,atempo={1/0.93:.4f}",
              "bass=g=4:f=140,treble=g=-3:f=6000", "aecho=0.8:0.45:40|85:0.14|0.08", "loudnorm=I=-20:TP=-3",
              "aresample=22050", f"apad=whole_dur={target}", f"atrim=end={target}",
              f"afade=t=in:d=0.015,afade=t=out:st={target-fade:.3f}:d={fade:.3f}"])
        name = f"{key}_{int(target*100):03d}.wav"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/base_{key}_{ls}.wav", "-af", fx, "-ac", "1",
                        "-ar", "22050", "-c:a", "pcm_s16le", f"{OUT}/{name}"], check=True)
        files.append([target, name])
    manifest[key] = files
json.dump({"ladder": LADDER, "clips": manifest}, open(f"{OUT}/manifest.json", "w"), indent=1)
print("ok", sum(len(x) for x in manifest.values()), "clips")
