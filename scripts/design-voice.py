# Voice design: blend two Kokoro voice styles, then shape tone with ffmpeg.
import sys, json, subprocess, os, numpy as np, soundfile as sf
sys.path.insert(0, os.path.abspath(sys.argv[2]))
from kokoro_onnx import Kokoro
model_dir, repo, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
only = sys.argv[4].split(",") if len(sys.argv) > 4 else None
import importlib.util
spec = importlib.util.spec_from_file_location("prompts_shim", os.path.join(outdir, "prompts.json"))
P = json.load(open(os.path.join(outdir, "prompts.json")))
k = Kokoro(model_dir + "/kokoro-v1.0.onnx", model_dir + "/voices-v1.0.bin")
DESIGN = {
  "hi": dict(mix={"hm_omega": 0.65, "hm_psi": 0.35}, speed=0.82, lang="hi"),
  "en": dict(mix={"bm_george": 0.6, "am_michael": 0.4}, speed=0.84, lang="en-us"),
}
# warm, slightly deeper, soft room: pitch -6% (tempo compensated), low-shelf warmth, gentle de-ess, short reverb
FX = ("asetrate=24000*0.94,aresample=44100,atempo=1/0.94,"
      "bass=g=3:f=140,treble=g=-2.5:f=6500,highpass=f=60,"
      "aecho=0.8:0.55:45|90:0.18|0.10,"
      "loudnorm=I=-18:TP=-2:LRA=9,afade=t=in:d=0.04")
manifest = {"engine": "kokoro-v1.0 (Apache-2.0), blended voice", "langs": {}}
for lang, d in DESIGN.items():
    style = sum(k.get_voice_style(v) * w for v, w in d["mix"].items())
    os.makedirs(f"{outdir}/{lang}", exist_ok=True)
    files = {}
    for pid, text in P[lang].items():
        name = f"{pid}.mp3"; files[pid] = name
        if only and pid not in only: continue
        s, sr = k.create(text, voice=style, speed=d["speed"], lang=d["lang"])
        pad = np.zeros(int(sr * 0.25), dtype=s.dtype)
        sf.write("/tmp/_v.wav", np.concatenate([pad, s, pad, pad]), sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/_v.wav", "-af", FX,
                        "-ac", "1", "-c:a", "libmp3lame", "-b:a", "80k", f"{outdir}/{lang}/{name}"], check=True)
        print(lang, pid, round(len(s) / sr, 1), flush=True)
    manifest["langs"][lang] = {"voice": "+".join(f"{v}:{w}" for v, w in d["mix"].items()), "speed": d["speed"], "files": files}
json.dump(manifest, open(f"{outdir}/manifest.json", "w"), ensure_ascii=False, indent=1)
