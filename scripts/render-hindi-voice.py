# Render Hindi prompts with the Piper "rohan" voice + the same designed tone chain,
# then score each clip with Whisper so mispronounced lines can be fixed.
import sys, json, os, wave, subprocess, warnings, numpy as np, soundfile as sf
warnings.filterwarnings("ignore")
from piper import PiperVoice, SynthesisConfig
M, OUT, PJ = sys.argv[1], sys.argv[2], sys.argv[3]
only = sys.argv[4].split(",") if len(sys.argv) > 4 and sys.argv[4] else None
P = json.load(open(PJ))["hi"]
d = f"{M}/vits-piper-hi_IN-rohan-medium"
v = PiperVoice.load(f"{d}/hi_IN-rohan-medium.onnx", config_path=f"{d}/hi_IN-rohan-medium.onnx.json")
FX = ("asetrate=22050*0.95,aresample=44100,atempo=1/0.95,"
      "bass=g=3.5:f=150,treble=g=-2:f=7000,highpass=f=60,"
      "aecho=0.8:0.5:50|95:0.16|0.09,"
      "loudnorm=I=-18:TP=-2:LRA=9,afade=t=in:d=0.03")
os.makedirs(OUT, exist_ok=True)
for pid, text in P.items():
    if only and pid not in only: continue
    if pid.startswith("cue_") or pid in ("kriya_medium", "kriya_fast"):
        ls = 1.05
    else:
        ls = 1.22                      # slower, unhurried delivery
    cfg = SynthesisConfig(length_scale=ls, noise_scale=0.6, noise_w_scale=0.75)
    with wave.open("/tmp/_r.wav", "wb") as w:
        v.synthesize_wav(text, w, syn_config=cfg)
    a, sr = sf.read("/tmp/_r.wav", dtype="float32")
    pad = np.zeros(int(sr * 0.2), dtype=np.float32)
    sf.write("/tmp/_r2.wav", np.concatenate([pad, a, pad, pad]), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/_r2.wav", "-af", FX, "-ac", "1",
                    "-c:a", "libmp3lame", "-b:a", "80k", f"{OUT}/{pid}.mp3"], check=True)
    print(pid, round(len(a) / sr, 1), flush=True)
