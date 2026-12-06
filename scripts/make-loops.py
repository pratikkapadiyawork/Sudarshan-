# Turn each recording into a seamless loop (equal-power crossfade of tail into head),
# trim to a sensible length, loudness-match, and encode as stereo MP3.
import sys, subprocess, numpy as np, soundfile as sf
SRC, OUT = sys.argv[1], sys.argv[2]
SPEC = {  # name: (max seconds, crossfade seconds, target LUFS)
  "birds": (80, 6, -26), "stream": (80, 6, -27), "waves": (90, 8, -25),
  "rain": (75, 6, -27), "summer-night": (49, 5, -29), "wind": (14.8, 3, -29),
}
for name, (mx, xf, lufs) in SPEC.items():
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{SRC}/{name}.ogg", "-ar", "44100", "-ac", "2", f"/tmp/{name}.wav"], check=True)
    a, sr = sf.read(f"/tmp/{name}.wav", dtype="float32")
    n = min(len(a), int((mx + xf) * sr)); a = a[:n]
    x = int(xf * sr)
    t = np.linspace(0, np.pi / 2, x)[:, None]
    head = a[:x] * np.sin(t) + a[-x:] * np.cos(t)       # tail fades out as head fades in
    loop = np.concatenate([head, a[x:-x]])
    sf.write(f"/tmp/{name}_loop.wav", loop, sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/{name}_loop.wav",
                    "-af", f"loudnorm=I={lufs}:TP=-3:LRA=11", "-ar", "44100",
                    "-c:a", "libmp3lame", "-b:a", "96k", f"{OUT}/{name}.mp3"], check=True)
    print(name, round(len(loop) / sr, 1), "s")
