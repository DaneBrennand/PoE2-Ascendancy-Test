#!/usr/bin/env python3
"""Film-print emulation LUTs for the final grade pass (src/filmgrade.js).

Builds 33^3 display LUTs (sRGB-encoded in -> sRGB-encoded out) from an analytic negative + print model - no third-party
LUT data. The input is the game's AgX-tonemapped display image, so each preset is written as a *re-print*: the display
image is read back to a log exposure, run through a negative (gamma, per-layer balance, dye crosstalk) and a print stock
(per-channel logistic density curve between Dmin and Dmax, i.e. toe + shoulder), and projected (normalised so the
neutral ramp keeps its white point and roughly its mid grey). A final saturation-by-luminance step mimics how print
stocks hold colour in the mid tones but desaturate into the shoulder and the toe.

    python3 tools/filmlut.py                    -> assets/lut/film.png  (atlas: 1089 x 33*N, preset i = rows 33i..33i+32)
    python3 tools/filmlut.py --preview in.jpg   -> in_<preset>.jpg previews + curves plot (offline look-dev)

Atlas layout per preset: 33 slices side by side; slice b (blue index) occupies x = 33b..33b+32, x within = red, y = green.
"""
import sys, os, numpy as np
from PIL import Image

N = 33

def s2l(v): v = np.clip(v, 0, 1); return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def l2s(l): l = np.clip(l, 0, 1); return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055)
def sig(x): return 1 / (1 + np.exp(-x))
LUMA = np.array([0.2126, 0.7152, 0.0722])

# ---- presets -------------------------------------------------------------------------------------------------------
# gn: negative gamma (density per log10 exposure). R: print density range (Dmax - Dmin) per channel. gamma: log-log
# contrast at mid grey per channel (higher in red than blue = warm highlights / cool-teal shadows, the classic print
# crossover); calibrate() solves each layer's curve steepness and print light from it. X: dye crosstalk in log-exposure (density) space, rows sum to 1 - off-diagonal
# negatives = interlayer-interimage effects (purer, richer primaries); positives = unwanted dye absorption (muted).
# mid / white: neutral mid grey and white targets (display linear, per channel) - the print's colour balance.
# lift: print black (display linear) - film blacks are deep but never clipped. sat: (mid boost, shoulder, toe) desat.
PRESETS = {
  'kodak2383': dict(   # Cineon/DPX log -> Kodak 2383-style print: punchy S, warm highlights, teal shadows, rich red
    gn=0.6, R=np.array([2.9, 2.75, 2.6]), gamma=np.array([1.22, 1.14, 1.05]),
    X=np.array([[1.10, -0.06, -0.04], [-0.05, 1.08, -0.03], [-0.02, -0.08, 1.10]]),
    mid=np.array([0.188, 0.180, 0.168]), white=np.array([1.0, 0.975, 0.92]), lift=np.array([0.0009, 0.0012, 0.0016]),
    sat=(0.10, 0.30, 0.25)),
  'fuji3513': dict(    # Fuji Eterna / 3513-style: softer contrast, cyan-green shadows, muted saturation, neutral highs
    gn=0.6, R=np.array([2.6, 2.65, 2.6]), gamma=np.array([1.1, 1.04, 1.0]),
    X=np.array([[0.96, 0.05, -0.01], [0.02, 0.97, 0.01], [-0.01, 0.06, 0.95]]),
    mid=np.array([0.166, 0.184, 0.176]), white=np.array([0.985, 1.0, 0.97]), lift=np.array([0.0006, 0.0011, 0.0010]),
    sat=(-0.10, 0.35, 0.3)),
  'vision500t': dict(  # Kodak Vision3 500T neg + print: tungsten-balanced night feel - cool mids, warm practicals, rich toe
    gn=0.6, R=np.array([2.8, 2.75, 2.7]), gamma=np.array([1.22, 1.12, 1.02]),
    X=np.array([[1.07, -0.05, -0.02], [-0.03, 1.05, -0.02], [-0.01, -0.06, 1.07]]),
    mid=np.array([0.168, 0.180, 0.194]), white=np.array([1.0, 0.965, 0.88]), lift=np.array([0.0006, 0.0009, 0.0015]),
    sat=(0.06, 0.32, 0.22)),
}
ORDER = ['kodak2383', 'fuji3513', 'vision500t']

E_MIN = np.log10(1e-4 / 0.18)

def channel(E, P, o):
    """print transmittance (unnormalised) for log10 exposure E (re mid grey); o = (k, offset) per channel."""
    k, off = o
    logH = -P['gn'] * E + off                                      # light through the negative onto the print
    return 10 ** -(P['R'] * sig(k * logH))                         # print density Dmin(0) .. R: logistic toe + shoulder

def calibrate(P):
    """per channel, solve the print curve's steepness k and print-light offset so that a neutral mid grey lands on
    P['mid'] (relative to white) with a log-log contrast of P['gamma'] there."""
    Ew = np.log10(1.0 / 0.18); m = -np.log10(P['mid'] / P['white'])
    K, O = np.zeros(3), np.zeros(3)
    for ch in range(3):
        R, g = P['R'][ch], P['gamma'][ch]
        best = None
        for x0 in np.linspace(-4, 0.5, 4501):                      # sigmoid argument at mid grey (print toe side)
            sp = sig(x0) * (1 - sig(x0)); D = g * Ew / (R * sp)    # slope condition -> argument span mid..white
            err = R * (sig(x0) - sig(x0 - D)) - m[ch]
            if best is None or abs(err) < abs(best[0]): best = (err, x0, D)
        err, x0, D = best
        k = D / (P['gn'] * Ew); K[ch] = k; O[ch] = x0 / k
    P['o'] = (K, O)
    P['Tw'] = channel(np.full(3, Ew), P, P['o'])
    P['Tb'] = channel(np.full(3, E_MIN), P, P['o'])
    print('  k', K.round(3), 'mid arg', (K * O).round(3))
    return P

def film(rgb, P):
    """rgb: (...,3) sRGB-encoded display values -> film print, sRGB-encoded."""
    L = s2l(rgb)
    E = np.log10(np.maximum(L, 1e-4) / 0.18)
    E = E @ P['X'].T                                               # dye crosstalk in density space
    T = channel(E, P, P['o'])
    out = (T - P['Tb']) / (P['Tw'] - P['Tb']) * P['white']         # projected: neutral white keeps the print's white
    out = P['lift'] + out * (1 - P['lift'])
    Y = out @ LUMA
    a_mid, a_hi, a_lo = P['sat']
    ys = l2s(Y)
    s = 1 + a_mid * np.exp(-((ys - 0.45) / 0.22) ** 2) - a_hi * np.clip((ys - 0.72) / 0.28, 0, 1) ** 2 - a_lo * np.clip(1 - ys / 0.12, 0, 1) ** 2
    out = Y[..., None] + (out - Y[..., None]) * s[..., None]
    return l2s(np.clip(out, 0, 1))

def build():
    g = np.linspace(0, 1, N)
    b, gg, r = np.meshgrid(g, g, g, indexing='ij')                 # [b][g][r]
    rgb = np.stack([r, gg, b], -1)
    rows = []
    for name in ORDER:
        P = calibrate(dict(PRESETS[name]))
        o = film(rgb, P)                                           # (b, g, r, 3)
        rows.append(np.concatenate([o[i] for i in range(N)], axis=1))   # slices side by side: (g, b*33 + r, 3)
        n = film(np.stack([g, g, g], -1), P)
        print(name, 'neutral ramp', ' '.join(f'{x:.3f}->{y[0]:.3f},{y[1]:.3f},{y[2]:.3f}' for x, y in zip(g[::8], n[::8])))
    atlas = np.concatenate(rows, axis=0)
    os.makedirs('assets/lut', exist_ok=True)
    Image.fromarray(np.round(atlas * 255).astype(np.uint8)).save('assets/lut/film.png', optimize=True)
    print('wrote assets/lut/film.png', atlas.shape)

def preview(paths, strength=1.0):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(1, len(ORDER), figsize=(5 * len(ORDER), 4.4))
    g = np.linspace(0, 1, 256)
    for i, name in enumerate(ORDER):
        P = calibrate(dict(PRESETS[name]))
        n = film(np.stack([g, g, g], -1), P)
        ax[i].plot(g, g, 'k:', lw=0.8)
        for ch, col in enumerate('rgb'): ax[i].plot(g, n[:, ch], col)
        ax[i].set_title(name); ax[i].set_xlim(0, 1); ax[i].set_ylim(0, 1); ax[i].grid(alpha=0.3)
        for p in paths:
            im = np.asarray(Image.open(p).convert('RGB')) / 255.0
            o = im + (film(im, P) - im) * strength
            Image.fromarray(np.round(np.clip(o, 0, 1) * 255).astype(np.uint8)).save(os.path.splitext(p)[0] + f'_{name}.jpg', quality=90)
    fig.tight_layout(); fig.savefig(os.path.join(os.path.dirname(paths[0]) if paths else '.', 'curves.png'), dpi=70)

if __name__ == '__main__':
    if '--preview' in sys.argv: preview([a for a in sys.argv[1:] if not a.startswith('--')], float(os.environ.get('K', '1')))
    else: build()
