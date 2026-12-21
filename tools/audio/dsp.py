# Offline sound-design toolkit (numpy/scipy): noise, time-varying filters, oscillators, modal synthesis,
# formant choir, saturation, synthetic room IRs. Used by gen.py to render every game sound.
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
rng = np.random.default_rng(1)


def seed(s):
    global rng
    rng = np.random.default_rng(s)


def R(a=0.0, b=1.0):
    return float(rng.uniform(a, b))


def N(d):
    return int(round(d * SR))


def T(d):
    return np.arange(N(d)) / SR


# ------------------------------------------------------------------ noise
def white(n):
    return rng.standard_normal(n)


def colored(n, slope):   # slope: 0 white, 0.5 pink, 1 brown (amplitude ~ f^-slope)
    X = np.fft.rfft(rng.standard_normal(n + 64))
    f = np.fft.rfftfreq(n + 64, 1 / SR)
    X *= (np.maximum(f, 25.0) / 1000.0) ** (-slope)   # flat below 25 Hz: no sub-sonic wander (it would pump any saturation)
    X[f < 12] = 0
    x = np.fft.irfft(X)[:n]
    return x / (np.std(x) + 1e-12)


def pink(n): return colored(n, 0.5)
def brown(n): return colored(n, 1.0)


# ------------------------------------------------------------------ envelopes
def bp(n, pts, curve=1.0):
    """breakpoint envelope: pts = [(t_seconds, value), ...]; curve>1 = exponential-ish segments"""
    t = np.arange(n) / SR
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    e = np.interp(t, xs, ys)
    return e


def expdec(n, tau, a=0.002):
    t = np.arange(n) / SR
    e = np.exp(-t / max(tau, 1e-4))
    if a > 0: e *= np.clip(t / a, 0, 1)
    return e


def bell_env(n, peak, rise_pow=2.0, fall_pow=2.0):
    """asymmetric swell: rises to 1 at 'peak' (0..1 of n), then falls"""
    u = np.linspace(0, 1, n)
    e = np.where(u < peak, (u / peak) ** rise_pow, ((1 - u) / (1 - peak)) ** fall_pow)
    return e


def fade(x, a=0.003, b=0.01):
    x = x.copy(); na, nb = N(a), N(b)
    if na > 0: x[:na] *= np.linspace(0, 1, na) ** 2
    if nb > 0: x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


# ------------------------------------------------------------------ filters
def _biquad(kind, f, q, gain_db=0.0):
    f = float(np.clip(f, 10, SR * 0.48)); w = 2 * np.pi * f / SR; c = np.cos(w); s = np.sin(w); al = s / (2 * q)
    A = 10 ** (gain_db / 40)
    if kind == 'lp': b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'hp': b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'bp': b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]   # 0 dB peak
    elif kind == 'peak': b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'ls':
        sq = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq)]
        a = [(A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq]
    elif kind == 'hs':
        sq = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq)]
        a = [(A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq]
    else: raise ValueError(kind)
    b = np.array(b) / a[0]; a = np.array(a) / a[0]
    return b, a


def filt(x, kind, f, q=0.707, gain_db=0.0, order=1):
    """static or time-varying (f / q arrays) biquad; time-varying is processed in 32-sample blocks with carried state"""
    for _ in range(order):
        if np.isscalar(f) and np.isscalar(q):
            b, a = _biquad(kind, f, q, gain_db); x = signal.lfilter(b, a, x)
            continue
        n = len(x); fa = np.broadcast_to(np.asarray(f, float), (n,)) if not np.isscalar(f) else np.full(n, f)
        qa = np.broadcast_to(np.asarray(q, float), (n,)) if not np.isscalar(q) else np.full(n, q)
        y = np.empty(n); zi = np.zeros(2); B = 32
        for i in range(0, n, B):
            b, a = _biquad(kind, fa[i], qa[i], gain_db)
            y[i:i + B], zi = signal.lfilter(b, a, x[i:i + B], zi=zi)
        x = y
    return x


def lp(x, f, q=0.707, o=1): return filt(x, 'lp', f, q, order=o)
def hp(x, f, q=0.707, o=1): return filt(x, 'hp', f, q, order=o)
def bpf(x, f, q=1.0, o=1): return filt(x, 'bp', f, q, order=o)
def peq(x, f, g, q=1.0): return filt(x, 'peak', f, q, g)
def lshelf(x, f, g): return filt(x, 'ls', f, 0.707, g)
def hshelf(x, f, g): return filt(x, 'hs', f, 0.707, g)


# ------------------------------------------------------------------ oscillators
def phase(freq, n):
    f = np.broadcast_to(np.asarray(freq, float), (n,)) if not np.isscalar(freq) else np.full(n, float(freq))
    return 2 * np.pi * np.cumsum(f) / SR


def sine(freq, n, ph0=0.0): return np.sin(phase(freq, n) + ph0)


def saw_bl(freq, n, maxh=None, ph0=0.0):
    """band-limited saw by additive partials (freq may be an array)"""
    p = phase(freq, n) + ph0
    f0 = float(np.max(freq)) if not np.isscalar(freq) else float(freq)
    H = int(min(maxh or 200, (SR * 0.45) // max(f0, 20)))
    y = np.zeros(n)
    for h in range(1, H + 1): y += np.sin(h * p) / h
    return y * 0.6


def glide(n, f0, f1, curve=1.0):
    u = np.linspace(0, 1, n) ** curve
    return f0 * (f1 / f0) ** u


def modal(n, freqs, decays, amps, jitter=0.0):
    """sum of exponentially decaying sinusoids (inharmonic metal / bells / stone)"""
    t = np.arange(n) / SR; y = np.zeros(n)
    for f, d, a in zip(freqs, decays, amps):
        f = f * (1 + jitter * (R() - 0.5))
        y += a * np.sin(2 * np.pi * f * t + R(0, 6.28)) * np.exp(-t / d)
    return y


# ------------------------------------------------------------------ shaping
def sat(x, drive=2.0):
    return np.tanh(x * drive) / np.tanh(drive)


def norm(x, peak=0.89):
    m = np.max(np.abs(x)) + 1e-12
    return x * (peak / m)


def rms(x): return float(np.sqrt(np.mean(x ** 2)) + 1e-12)


def place(dst, src, at, gain=1.0):
    i = N(at)
    if i >= len(dst): return dst
    m = min(len(src), len(dst) - i)
    dst[i:i + m] += src[:m] * gain
    return dst


def pad(x, d):
    return np.concatenate([x, np.zeros(N(d))])


def buf(d): return np.zeros(N(d))


def resample(x, ratio):
    """pitch/speed change by ratio (>1 = higher/shorter)"""
    n = int(len(x) / ratio)
    return np.interp(np.arange(n) * ratio, np.arange(len(x)), x)


def crackle(n, rate, fmin=1500, fmax=7000, dec=(0.0008, 0.004), amp_pow=2.0):
    """sparse poisson clicks, each a tiny decaying resonant ping (fire crackle, sparks, gravel)"""
    y = np.zeros(n); k = rng.poisson(rate * n / SR)
    for _ in range(k):
        i = int(R(0, n - 1)); d = R(*dec); L = min(n - i, N(d * 6) + 2)
        t = np.arange(L) / SR; f = R(fmin, fmax)
        y[i:i + L] += (R() ** amp_pow) * np.sin(2 * np.pi * f * t) * np.exp(-t / d) * (1 if R() < 0.5 else -1)
    return y


# ------------------------------------------------------------------ choir (formant voices)
VOWELS = {'a': [(800, 1.0, 80), (1150, 0.5, 90), (2900, 0.25, 120), (3900, 0.1, 130)],
          'o': [(450, 1.0, 70), (800, 0.35, 80), (2830, 0.1, 100), (3800, 0.05, 120)],
          'u': [(325, 1.0, 50), (700, 0.2, 60), (2530, 0.05, 170)],
          'e': [(400, 1.0, 60), (1600, 0.4, 80), (2700, 0.25, 120), (3300, 0.1, 150)]}


def voice(n, f0, vowel='a', vib=5.0, vibd=0.012, breath=0.08, drift=0.004):
    t = np.arange(n) / SR
    v = 1 + vibd * np.sin(2 * np.pi * (vib + R(-0.6, 0.6)) * t + R(0, 6.28)) * np.clip(t / 0.6, 0, 1)
    v *= 1 + drift * lp(white(n), 3.0) * 8
    src = saw_bl(f0 * v, n, maxh=60, ph0=R(0, 6.28))
    src += breath * white(n)
    y = np.zeros(n)
    for F, g, bw in VOWELS[vowel]: y += g * bpf(src, F, F / bw, 2)
    return y


def choir(n, notes, vowel='a', per=4, detune=0.008, **kw):
    y = np.zeros(n)
    for f in notes:
        for _ in range(per): y += voice(n, f * (1 + R(-detune, detune)), vowel, **kw)
    return y / (len(notes) * per) ** 0.5


# ------------------------------------------------------------------ space
def make_ir(dur=2.5, pre=0.015, lo_t=None, hi_t=None, er=8, stereo=False, seed_=7):
    """synthetic hall IR: sparse early reflections + decorrelated noise tail with frequency-dependent decay"""
    r = np.random.default_rng(seed_)
    n = N(dur); t = np.arange(n) / SR
    lo_t = lo_t or dur / 6.9 * 2.3; hi_t = hi_t or dur / 6.9 * 0.9   # T60-ish -> time constants
    chans = []
    for c in range(2 if stereo else 1):
        z = r.standard_normal(n)
        lo = signal.lfilter(*_biquad('lp', 900, 0.7), z) * np.exp(-t / lo_t)
        hi = signal.lfilter(*_biquad('hp', 900, 0.7), z) * np.exp(-t / hi_t)
        tail = (lo + hi * 0.7) * np.clip((t - pre) / 0.03, 0, 1)
        e = np.zeros(n)
        for k in range(er):
            i = int((pre + r.uniform(0.003, 0.09)) * SR); e[i] += r.uniform(0.3, 0.8) * (1 if r.uniform() < 0.5 else -1)
        chans.append(e + tail * 0.35)
    ir = np.stack(chans, 1) if stereo else chans[0]
    return ir / np.sqrt(np.sum(np.asarray(ir) ** 2))


def reverb(x, ir, wet=0.3):
    y = signal.fftconvolve(x, ir)[:len(x) + len(ir) - 1]
    out = np.zeros(len(y)); out[:len(x)] += x
    return out * (1 - wet * 0.3) + y * wet


def write(path, x):
    x = np.asarray(x, np.float32)
    wavfile.write(path, SR, np.clip(x, -1, 1))
