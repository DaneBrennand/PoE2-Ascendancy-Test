# Split multi-take recordings into individual takes (onset / silence detection) -> takes.json
# usage: python3 takes.py <wav_dir> <out.json>
import os, sys, json, numpy as np
from scipy.io import wavfile
W, OUT = sys.argv[1], sys.argv[2]; res = {}
for f in sorted(os.listdir(W)):
    sr, x = wavfile.read(os.path.join(W, f)); x = x.astype(float)
    if len(x) < 100 or not np.any(x): continue
    e = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, 'same')); pk = e.max()
    on = e > pk * 10 ** (-38 / 20)   # within 38 dB of the loudest moment
    # close gaps shorter than 120 ms
    idx = np.nonzero(on)[0]; segs = []
    if len(idx):
        s = idx[0]; p = idx[0]
        for i in idx[1:]:
            if i - p > 0.12 * sr: segs.append((s, p)); s = i
            p = i
        segs.append((s, p))
    out = []
    for s, t in segs:
        if (t - s) / sr < 0.04: continue
        seg = x[s:t]; spk = np.max(np.abs(seg))
        if spk < np.max(np.abs(x)) * 0.12: continue
        X = np.abs(np.fft.rfft(seg)); fr = np.fft.rfftfreq(len(seg), 1 / sr)
        out.append([round(max(0, s / sr - 0.01), 3), round(t / sr + 0.03, 3), round(20 * np.log10(spk + 1e-9), 1), int((X * fr).sum() / (X.sum() + 1e-9))])
    res[f[:-4]] = out
json.dump(res, open(OUT, 'w'), indent=0)
