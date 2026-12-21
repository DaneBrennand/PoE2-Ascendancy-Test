# Offline generator for the training-dummy (pell) PBR sets used by src/dummy.js. All tiles are seamless (periodic
# FFT-filtered noise, wrap-around warps / stamps). Each set: <name>_albedo.webp (sRGB), <name>_normal.webp (linear,
# OpenGL +Y up the image), <name>_orm.webp (linear: R = cavity AO, G = roughness, B = height).
#   dwood   weathered hewn oak, grain running along V (the post / beams are mapped with V along the timber)
#   burlap  coarse plain-weave jute sackcloth (64 x 64 threads per tile), irregular threads, fuzz, grime and sweat stains
#   rope    three-strand twisted hemp rope; U around the rope (one turn = 1 tile), V along it (one tile = 3 strand pitches)
import numpy as np
from PIL import Image
from scipy import ndimage
import sys, os

N = 1024
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/tex'
os.makedirs(OUT, exist_ok=True)
fy = np.fft.fftfreq(N)[:, None]; fx = np.fft.fftfreq(N)[None, :]
YY, XX = np.mgrid[0:N, 0:N].astype(np.float64)

def band(lo, hi, ax=1.0, ay=1.0, seed=0):
    """periodic band-limited noise (features N/hi..N/lo px), anisotropy: ax / ay scale the frequency per axis"""
    r = np.random.default_rng(seed); w = r.standard_normal((N, N)); F = np.fft.fft2(w)
    fr = np.sqrt((fx * N * ax) ** 2 + (fy * N * ay) ** 2)
    filt = np.exp(-(fr / hi) ** 2) * (1 - np.exp(-(fr / max(lo, 1e-3)) ** 2))
    n = np.real(np.fft.ifft2(F * filt)); n -= n.mean(); n /= n.std() + 1e-9
    return n
def fbm(o0, o1, gain=0.55, seed=0, ax=1.0, ay=1.0):
    s = np.zeros((N, N)); a = 1.0; t = 0
    for i, f in enumerate(range(o0, o1)):
        q = 2.0 ** f; s += a * band(q * 0.7, q * 1.4, ax, ay, seed=seed * 31 + i); t += a; a *= gain
    return s / t
def warp(img, wx, wy): return ndimage.map_coordinates(img, [YY + wy, XX + wx], order=1, mode='grid-wrap')
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def pblur(img, s): return ndimage.gaussian_filter(img, s, mode='wrap')
def normal_from(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)   # +Y up the image (row index grows downward)
    return n * 0.5 + 0.5
def save(arr, name, q=90):
    a = np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8); Image.fromarray(a).save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
def cavity(h, s=6): return np.clip(1 - np.maximum(pblur(h, s) - h, 0) * 3.0, 0, 1)
def lerp(a, b, t): return a + (b - a) * t[..., None] if np.ndim(t) == 2 and np.ndim(a) == 3 else a + (b - a) * t
def col(rgb): return np.array(rgb, dtype=np.float64)[None, None, :]

# ------------------------------------------------------------------ weathered oak (grain along V = image rows)
def wood():
    print('wood')
    wx = fbm(1, 5, 0.6, seed=1, ax=1, ay=6) * 30 + fbm(4, 7, 0.5, seed=2, ax=1, ay=8) * 3; wy = fbm(1, 4, 0.5, seed=3) * 60
    # growth rings seen edge-on as long wavy lines: phase across U, warped by low-frequency noise (knots bend them)
    knots = np.zeros((N, N)); rng = np.random.default_rng(11)
    for _ in range(3):
        cx, cy, r = rng.random() * N, rng.random() * N, 18 + rng.random() * 26
        dx = (XX - cx + N / 2) % N - N / 2; dy = (YY - cy + N / 2) % N - N / 2
        knots += np.exp(-(dx * dx / (r * r) + dy * dy / (r * r * 9)))
    ph = (XX + wx + knots * 22 * np.tanh(fbm(1, 3, seed=4) * 3)) / N * 46.0
    ph = ph + fbm(2, 5, 0.5, seed=5, ax=1, ay=5) * 0.5
    ring = 0.5 + 0.5 * np.sin(2 * np.pi * ph); late = sstep(0.55, 0.95, ring)        # latewood: harder, darker, stands proud when weathered
    fib = fbm(6, 10, 0.6, seed=6, ax=0.3, ay=6.0)                                    # fibre streaks along the grain
    # checks (drying cracks): long thin splits along the grain, tapering at both ends
    chk = np.zeros((N, N))
    for k in range(16):
        cx = rng.random() * N; cy = rng.random() * N; L = 90 + rng.random() * 380; w = 0.8 + rng.random() * 2.2
        dx = (XX - cx + N / 2) % N - N / 2; dy = (YY - cy + N / 2) % N - N / 2
        dx = dx + 6 * np.sin(dy / L * 3.0 + k) + wx * 0.2
        tap = np.clip(1 - (dy / (L * 0.5)) ** 2, 0, 1)
        chk = np.maximum(chk, np.exp(-(dx / (w * (0.25 + tap))) ** 2) * tap)
    chk = chk * sstep(0.2, 0.6, chk)
    weath = sstep(-0.6, 1.0, fbm(1, 5, 0.6, seed=7))                                   # silvered, sun-bleached patches
    grime = sstep(-0.2, 1.4, fbm(2, 6, 0.55, seed=8))
    h = late * 0.45 + fib * 0.08 - chk * 1.6 + fbm(3, 7, 0.5, seed=9) * 0.08 - knots * 0.15
    base = lerp(col([0.30, 0.21, 0.13]), col([0.20, 0.135, 0.08]), late)              # oak: pale earlywood, darker latewood
    base = base * (0.88 + 0.12 * fib[..., None])
    grey = lerp(col([0.36, 0.33, 0.29]), col([0.25, 0.23, 0.205]), late)              # weathered grey
    a = lerp(base, grey, weath * 0.55)
    a = lerp(a, col([0.07, 0.055, 0.04]), np.clip(chk * 1.4 + knots * 0.35, 0, 1))
    a = a * (1 - 0.35 * grime[..., None])
    ao = cavity(h, 4) * (1 - chk * 0.6)
    rough = np.clip(0.78 + weath * 0.1 - late * 0.06 + chk * 0.15 + fib * 0.02, 0.55, 1)
    save(srgb(a), 'dwood_albedo.webp'); save(normal_from(h, 5.0), 'dwood_normal.webp')
    save(np.stack([ao, rough, np.clip(h * 0.3 + 0.5, 0, 1)], -1), 'dwood_orm.webp')

# ------------------------------------------------------------------ jute burlap (plain weave)
def burlap():
    print('burlap')
    T = 64; P = N / T                                                                 # threads per tile, px per thread (16)
    wx = fbm(1, 4, 0.5, seed=21) * 5 + fbm(4, 6, 0.5, seed=22) * 1.2; wy = fbm(1, 4, 0.5, seed=23) * 5 + fbm(4, 6, 0.5, seed=24) * 1.2
    X = XX + wx; Y = YY + wy
    rng = np.random.default_rng(5)
    jw = rng.random(T) * 0.25 + 0.72; jb = rng.random(T); jw2 = rng.random(T) * 0.25 + 0.72; jb2 = rng.random(T)   # per-thread width / tone
    iu = np.floor(X / P).astype(int) % T; iv = np.floor(Y / P).astype(int) % T
    fu = (X / P) % 1.0; fv = (Y / P) % 1.0
    # thread profiles: rounded cross-section, slubs (thickness varies along each thread)
    slubU = 1 + 0.25 * fbm(3, 6, 0.5, seed=25, ax=8, ay=0.5); slubV = 1 + 0.25 * fbm(3, 6, 0.5, seed=26, ax=0.5, ay=8)
    wU = jw[iu] * slubU; wV = jw2[iv] * slubV                                            # warp (runs along V) / weft (runs along U)
    profU = np.sqrt(np.clip(1 - ((fu - 0.5) / (0.5 * wU)) ** 2, 0, 1))                 # across the warp thread
    profV = np.sqrt(np.clip(1 - ((fv - 0.5) / (0.5 * wV)) ** 2, 0, 1))
    over = ((iu + iv) % 2 == 0)                                                          # plain weave: alternate over / under
    undul = np.sin(np.pi * fv)                                                           # the warp rises over a weft, dips under the next
    hU = profU * (0.55 + 0.45 * np.where(over, undul, -undul)); hV = profV * (0.55 + 0.45 * np.where(over, -np.sin(np.pi * fu), np.sin(np.pi * fu)))
    top = np.where(hU >= hV, 0, 1)
    h = np.maximum(hU, hV)
    fuzzU = fbm(7, 10, 0.6, seed=27, ax=0.25, ay=5); fuzzV = fbm(7, 10, 0.6, seed=28, ax=5, ay=0.25)   # fibres along each thread
    fuzz = np.where(top == 0, fuzzU, fuzzV)
    h = h + fuzz * 0.07 * (h > 0.05)
    gap = 1 - sstep(0.0, 0.18, h)                                                         # holes through the weave: dark straw behind
    tone = np.where(top == 0, jb[iu], jb2[iv])
    macro = fbm(1, 4, 0.6, seed=29)
    stains = sstep(0.4, 1.6, warp(fbm(1, 5, 0.6, seed=30), wx * 6, wy * 6))             # damp / sweat stains, domain warped
    grime = sstep(-0.4, 1.5, fbm(2, 6, 0.55, seed=31))
    jute = lerp(col([0.43, 0.33, 0.19]), col([0.33, 0.24, 0.13]), tone * 0.7 + 0.15 * (macro * 0.5 + 0.5))
    jute = jute * (0.86 + 0.14 * np.clip(fuzz * 0.5 + 0.5, 0, 1))[..., None] * (0.75 + 0.25 * np.clip(h, 0, 1))[..., None]
    a = lerp(jute, col([0.20, 0.15, 0.08]), stains * 0.6)
    a = a * (1 - 0.3 * grime[..., None])
    a = lerp(a, col([0.13, 0.10, 0.05]), gap * 0.85)                                            # straw stuffing in shadow behind the gaps
    ao = np.clip(0.35 + 0.65 * sstep(0.0, 0.8, h), 0, 1) * cavity(h, 3)
    rough = np.clip(0.9 + 0.06 * fuzz - stains * 0.08, 0.7, 1)
    save(srgb(a), 'burlap_albedo.webp'); save(normal_from(pblur(h, 0.6), 7.0), 'burlap_normal.webp')
    save(np.stack([ao, rough, np.clip(h, 0, 1)], -1), 'burlap_orm.webp')

# ------------------------------------------------------------------ three-strand hemp rope
def rope():
    print('rope')
    u = XX / N; v = YY / N                                                               # u: around, v: along (tile = 3 strand pitches)
    S = 3                                                                                # strands
    ph = (u * S - v * S * 1.0) % 1.0                                                      # helix: each strand a diagonal band
    ph = (ph + fbm(2, 5, 0.5, seed=41) * 0.015) % 1.0
    prof = np.sqrt(np.clip(1 - ((ph - 0.5) / 0.5) ** 2, 0, 1))
    # yarns twisted the other way inside each strand: fine diagonal ridges at the opposite angle
    yarn = 0.5 + 0.5 * np.sin(2 * np.pi * (u * 18 + v * 54) + fbm(4, 7, 0.5, seed=42) * 0.6)
    fib = fbm(6, 10, 0.6, seed=43)
    h = prof * 0.8 + yarn * 0.2 * prof + fib * 0.05
    sid = np.floor((u * S - v * S) % S).astype(int) % S; tones = np.array([0.0, 0.5, 0.9])
    grime = sstep(-0.3, 1.5, fbm(1, 5, 0.6, seed=44))
    a = lerp(col([0.47, 0.38, 0.24]), col([0.36, 0.28, 0.17]), tones[sid] * 0.6 + 0.2 * (fib * 0.5 + 0.5))
    a = a * (0.55 + 0.45 * prof)[..., None] * (0.8 + 0.2 * yarn)[..., None] * (0.9 + 0.1 * np.clip(fib, -1, 1))[..., None] * (1 - 0.3 * grime[..., None])
    ao = np.clip(0.3 + 0.7 * sstep(0.0, 0.7, prof), 0, 1)
    rough = np.clip(0.88 + 0.06 * fib, 0.7, 1)
    save(srgb(a), 'rope_albedo.webp'); save(normal_from(h, 9.0), 'rope_normal.webp')
    save(np.stack([ao, rough, np.clip(h, 0, 1)], -1), 'rope_orm.webp')

wood(); burlap(); rope()
print('done')
