# spectrogram contact sheet for a list of wavs: python3 spec.py out.png a.wav b.wav ...
import sys, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy.io import wavfile; from scipy import signal
fs = sys.argv[2:]; n = len(fs); cols = 3; rows = (n + cols - 1) // cols
fig, ax = plt.subplots(rows, cols, figsize=(cols * 4.2, rows * 2.4), squeeze=False)
for i, f in enumerate(fs):
    sr, x = wavfile.read(f); x = x.astype(float); x = x.mean(1) if x.ndim > 1 else x
    a = ax[i // cols][i % cols]
    fr, t, S = signal.spectrogram(x, sr, nperseg=1024, noverlap=896)
    L = 10 * np.log10(S + 1e-14); a.pcolormesh(t, fr, L, vmin=L.max() - 75, vmax=L.max(), shading='auto', cmap='magma'); a.set_yscale('symlog', linthresh=200); a.set_ylim(30, 20000)
    a2 = a.twinx(); e = np.sqrt(np.convolve(x**2, np.ones(480)/480, 'same')); a2.plot(np.arange(len(x)) / sr, 20*np.log10(e+1e-9), color='c', lw=0.8); a2.set_ylim(-70, 0); a2.set_yticks([])
    a.set_title(f.split('/')[-1] + f'  {len(x)/sr:.2f}s  rms {20*np.log10(np.sqrt(np.mean(x**2))+1e-9):.0f}dB', fontsize=8); a.tick_params(labelsize=6)
for j in range(n, rows * cols): ax[j // cols][j % cols].axis('off')
plt.tight_layout(); plt.savefig(sys.argv[1], dpi=70)
