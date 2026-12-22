# static / grain meter for the Berserk ignition layers: python3 tools/audio/grain.py a.wav b.wav ...
# Over the audible part of a sound (frames within 40 dB of its loudest), two measures of broadband grain ("TV static"):
#   flat  - spectral flatness of 2 - 12 kHz per 21 ms frame where that band is audible (within 35 dB of the
#           sound's peak): steady hiss reads high (1 = white noise; clean voices / real booms ~0.05-0.2). Reports the
#           longest run (s) of frames above 0.30 and the fraction of audible frames above it.
#   strv  - short-time spectral variance: per 5 ms frame the 400 Hz - 5 kHz band energy; the std (dB) of its frame-to-frame
#           change over 60 ms. Crackle / granular / bitcrush grain flickers (> 4 dB); smooth sources stay low.
#           Reports the fraction of audible 60 ms windows whose high band is itself audible (within 30 dB of the peak
#           high-band level) and flickers > 4 dB, plus the longest such run.
import sys, numpy as np
from scipy.io import wavfile
from scipy import signal


def load(f):
    sr, x = wavfile.read(f); x = x.astype(float)
    if x.ndim > 1: x = x.mean(1)
    return sr, x / (np.abs(x).max() + 1e-12)


def runs(m, hop):
    best = cur = 0
    for v in m: cur = cur + 1 if v else 0; best = max(best, cur)
    return best * hop


def measure(sr, x):
    f, t, S = signal.stft(x, sr, nperseg=1024, noverlap=0, boundary=None)
    P = np.abs(S) ** 2; band = (f > 2000) & (f < 12000)
    e = 10 * np.log10(P.sum(0) + 1e-20); aud = e > e.max() - 40
    Pb = P[band] + 1e-20; flat = np.exp(np.log(Pb).mean(0)) / Pb.mean(0)
    aud = aud & (10 * np.log10(P[band].sum(0) + 1e-20) > e.max() - 35)   # a hiss band you can hear
    fm = (flat > 0.30) & aud
    f2, t2, S2 = signal.stft(x, sr, nperseg=256, noverlap=0, boundary=None)
    hb = (f2 > 400) & (f2 < 5000); eh = 10 * np.log10((np.abs(S2[hb]) ** 2).sum(0) + 1e-20)
    ea = 10 * np.log10((np.abs(S2) ** 2).sum(0) + 1e-20)
    w = 12; d = np.diff(eh, prepend=eh[0]); k = len(d) // w
    sv = d[:k * w].reshape(k, w).std(1); hl = eh[:k * w].reshape(k, w).mean(1); al = ea[:k * w].reshape(k, w).mean(1)
    ok = (al > ea.max() - 40) & (hl > ea.max() - 30)   # the band itself must be audible against the whole sound
    sm = (sv > 4.0) & ok
    return dict(flat_run=runs(fm, 1024 / sr), flat_frac=fm.sum() / max(1, aud.sum()), flat_med=float(np.median(flat[aud])) if aud.any() else 0,
                strv_frac=sm.sum() / max(1, ok.sum()), strv_run=runs(sm, w * 256 / sr), strv_med=float(np.median(sv[ok])) if ok.any() else 0)


if __name__ == '__main__':
    print('%-34s %8s %8s %8s %8s %8s %8s' % ('file', 'flatRun', 'flat%', 'flatMed', 'strv%', 'strvRun', 'strvMed'))
    for fn in sys.argv[1:]:
        r = measure(*load(fn))
        print('%-34s %7.2fs %7.0f%% %8.2f %7.0f%% %7.2fs %7.1fdB' % (fn.split('/')[-1][:34], r['flat_run'], 100 * r['flat_frac'], r['flat_med'], 100 * r['strv_frac'], r['strv_run'], r['strv_med']))
