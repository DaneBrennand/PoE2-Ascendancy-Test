# Cloud noise volumes for the volumetric sky (src/sky.js), after Schneider's "Nubis" (Horizon Zero Dawn, SIGGRAPH 2015/17):
#   cloud_shape.bin  64^3 RGBA8, tileable:  R = Perlin-Worley (billowy base shapes), G/B/A = Worley fBm at 3 frequencies
#   cloud_detail.bin 32^3 RGBA8, tileable:  R/G/B = Worley fBm at 3 higher frequencies (edge erosion), A = 255
# Raw bytes, x fastest then y then z (Data3DTexture layout). Deterministic (seeded).
import numpy as np, os, sys
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sky')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(1234)

def grid(n):
    a = (np.arange(n) + 0.5) / n
    return np.meshgrid(a, a, a, indexing='ij')   # x, y, z in [0,1)

def worley(n, cells, seed):
    r = np.random.default_rng(seed)
    pts = r.random((cells, cells, cells, 3))
    X, Y, Z = grid(n)
    P = np.stack([X, Y, Z], -1) * cells
    ci = np.floor(P).astype(int); f = P - ci
    best = np.full(X.shape, 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = (ci + np.array([dx, dy, dz])) % cells
                fp = pts[c[..., 0], c[..., 1], c[..., 2]] + np.array([dx, dy, dz])
                d = np.sum((fp - f) ** 2, -1)
                best = np.minimum(best, d)
    return 1.0 - np.clip(np.sqrt(best), 0, 1)   # inverted: 1 at the feature points (puffy)

def perlin(n, period, seed):
    r = np.random.default_rng(seed)
    g = r.normal(size=(period, period, period, 3)); g /= np.linalg.norm(g, axis=-1, keepdims=True)
    X, Y, Z = grid(n)
    P = np.stack([X, Y, Z], -1) * period
    i0 = np.floor(P).astype(int); f = P - i0
    fade = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    u = fade(f)
    acc = 0
    def dot(ox, oy, oz):
        c = (i0 + np.array([ox, oy, oz])) % period
        gg = g[c[..., 0], c[..., 1], c[..., 2]]
        return np.sum(gg * (f - np.array([ox, oy, oz])), -1)
    n000, n100, n010, n110 = dot(0, 0, 0), dot(1, 0, 0), dot(0, 1, 0), dot(1, 1, 0)
    n001, n101, n011, n111 = dot(0, 0, 1), dot(1, 0, 1), dot(0, 1, 1), dot(1, 1, 1)
    lx = lambda a, b: a + (b - a) * u[..., 0]
    x00, x10, x01, x11 = lx(n000, n100), lx(n010, n110), lx(n001, n101), lx(n011, n111)
    y0 = x00 + (x10 - x00) * u[..., 1]; y1 = x01 + (x11 - x01) * u[..., 1]
    return y0 + (y1 - y0) * u[..., 2]

def wfbm(n, base, seed):
    return worley(n, base, seed) * 0.625 + worley(n, base * 2, seed + 1) * 0.25 + worley(n, base * 4, seed + 2) * 0.125

def remap(v, a, b, c, d): return c + (v - a) / (b - a) * (d - c)

def build():
    N = 64
    pf = perlin(N, 4, 7) * 0.5 + perlin(N, 8, 8) * 0.25 + perlin(N, 16, 9) * 0.125
    pf = np.clip(pf / 0.875 * 0.5 + 0.5, 0, 1)
    w = wfbm(N, 4, 20)
    pw = np.clip(remap(pf, 0.0, 1.0, w, 1.0), 0, 1)   # Perlin-Worley: Perlin remapped by Worley (billows)
    pw = np.clip(remap(pw, 0.05, 0.95, 0, 1), 0, 1)
    g, b, a = wfbm(N, 4, 30), wfbm(N, 8, 40), wfbm(N, 16, 50)
    shape = np.stack([pw, g, b, a], -1)
    # x fastest: array index [x, y, z] -> transpose to [z, y, x]
    (np.clip(shape, 0, 1) * 255 + 0.5).astype(np.uint8).transpose(2, 1, 0, 3).tofile(os.path.join(OUT, 'cloud_shape.bin'))
    M = 32
    d = np.stack([wfbm(M, 2, 60), wfbm(M, 4, 70), wfbm(M, 8, 80), np.ones((M, M, M))], -1)
    (np.clip(d, 0, 1) * 255 + 0.5).astype(np.uint8).transpose(2, 1, 0, 3).tofile(os.path.join(OUT, 'cloud_detail.bin'))
    print('shape', shape.shape, [round(float(shape[..., i].mean()), 3) for i in range(4)], 'detail', [round(float(d[..., i].mean()), 3) for i in range(3)])

if __name__ == '__main__':
    build()
