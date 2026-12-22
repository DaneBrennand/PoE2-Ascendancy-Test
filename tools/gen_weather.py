# Weathering texture set for the limestone shader (src/limestone.js): tileable 1024^2
#   assets/tex/weather_mask.webp  R: crack lines (1 core -> soft halo)   G: grime / stain blotches
#                                 B: vertical run-off streaks            A: spall / chip depth
#   assets/tex/weather_normal.webp  tangent normal of the crack grooves + spalled pits (+ fine grain)
# All features are periodic (wrapped Voronoi / wrapped value noise) so the texture tiles seamlessly.
import numpy as np, cv2, sys
N = 1024
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N   # [0,1)

def vnoise(f, seed, ax=1.0, ay=1.0):
    """periodic value noise, f cells per tile (ax/ay stretch the cell counts)"""
    fx, fy = max(1, int(round(f * ax))), max(1, int(round(f * ay)))
    g = np.random.default_rng(seed).random((fy, fx)).astype(np.float32)
    big = cv2.resize(np.tile(g, (3, 3)), (N * 3, N * 3), interpolation=cv2.INTER_CUBIC)
    return big[N:2 * N, N:2 * N]

def fbm(f, seed, oct=5, ax=1.0, ay=1.0):
    s, a, t = 0, 1.0, 0
    for o in range(oct):
        s = s + a * vnoise(f * 2 ** o, seed + o * 31, ax, ay); t += a; a *= 0.5
    return s / t

def voronoi_edges(cells, seed, px, py):
    """periodic Voronoi: returns F2-F1 (metres in tile units) and a per-edge hash in [0,1)"""
    r = np.random.default_rng(seed)
    jit = r.random((cells, cells, 2)).astype(np.float32) * 0.85 + 0.075
    cid = r.random((cells, cells)).astype(np.float32)
    gx, gy = px * cells, py * cells
    ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int)
    d1 = np.full(px.shape, 9.0, np.float32); d2 = d1.copy(); id1 = np.zeros(px.shape, np.float32); id2 = id1.copy()
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx, cy = ix + ox, iy + oy
            wx, wy = cx % cells, cy % cells
            p = jit[wy, wx]
            dx, dy = cx + p[..., 0] - gx, cy + p[..., 1] - gy
            d = np.sqrt(dx * dx + dy * dy); c = cid[wy, wx]
            m1 = d < d1; m2 = (~m1) & (d < d2)
            d2 = np.where(m1, d1, np.where(m2, d, d2)); id2 = np.where(m1, id1, np.where(m2, c, id2))
            d1 = np.where(m1, d, d1); id1 = np.where(m1, c, id1)
    lo, hi = np.minimum(id1, id2), np.maximum(id1, id2)
    h = np.modf(np.sin(lo * 127.1 + hi * 311.7) * 43758.5453)[0]
    return (d2 - d1) / cells, np.abs(h)

# --- cracks: domain-warped Voronoi edges at two scales, each edge kept / dropped at random, width varies
wx = (fbm(6, 11, 4) - 0.5) * 0.06 + (fbm(24, 12, 3) - 0.5) * 0.012
wy = (fbm(6, 13, 4) - 0.5) * 0.06 + (fbm(24, 14, 3) - 0.5) * 0.012
px, py = (xx + wx) % 1.0, (yy + wy) % 1.0
crack = np.zeros((N, N), np.float32)
for cells, seed, keep, w0 in ((5, 101, 0.62, 1.6), (13, 202, 0.42, 1.0), (29, 303, 0.10, 0.6)):
    e, h = voronoi_edges(cells, seed, px, py)
    wv = w0 * (0.55 + 0.9 * fbm(9, seed + 1, 3)) / N            # crack half-width (tile units)
    kept = (h < keep).astype(np.float32)
    # fade edges out along their length too (cracks end, they don't make closed cells)
    seg = np.clip((fbm(4 + cells // 3, seed + 2, 3) - 0.38) * 5.0, 0, 1)
    core = np.clip(1.0 - e / np.maximum(wv, 1e-6), 0, 1)
    halo = np.clip(1.0 - e / (wv * 7.0), 0, 1) ** 2 * 0.35
    crack = np.maximum(crack, np.maximum(core, halo) * kept * seg)
crack = np.clip(crack, 0, 1)

# --- grime / stains: contrasty blotches with ragged edges
g = fbm(3, 401, 6); g2 = fbm(11, 402, 4)
grime = np.clip((g * 0.75 + g2 * 0.25 - 0.42) * 2.6, 0, 1) ** 1.4

# --- run-off streaks: thin vertical bands (x high freq, y low freq), tile vertically
st = fbm(44, 501, 4, ax=1.0, ay=0.06)
st2 = fbm(70, 502, 3, ax=1.0, ay=0.05)
lenv = fbm(2, 503, 3, ax=4.0, ay=1.0)     # per-column length variation
streak = np.clip((st * 0.7 + st2 * 0.3 - 0.5) * 4.5, 0, 1) ** 1.3 * np.clip((lenv - 0.3) * 2.5, 0, 1)

# --- spalls: chipped-out pits (Voronoi cells thresholded, ragged)
e2, h2 = voronoi_edges(17, 601, (xx + wx * 2) % 1, (yy + wy * 2) % 1)
f1 = fbm(17, 602, 5)
pit = np.clip((f1 - 0.6) * 6.0, 0, 1) * np.clip((fbm(5, 603, 3) - 0.45) * 4, 0, 1)
pit = cv2.GaussianBlur(np.tile(pit, (3, 3)), (0, 0), 1.2)[N:2 * N, N:2 * N]

# --- normal from height (periodic sobel)
grain = fbm(160, 701, 2) - 0.5
hgt = (-crack * 1.0 - pit * 0.8 + grain * 0.06).astype(np.float32)
H3 = np.tile(hgt, (3, 3))
dx = cv2.Sobel(H3, cv2.CV_32F, 1, 0, ksize=3)[N:2 * N, N:2 * N]
dy = cv2.Sobel(H3, cv2.CV_32F, 0, 1, ksize=3)[N:2 * N, N:2 * N]
k = 2.2
nx, ny, nz = -dx * k, dy * k, np.ones_like(dx)     # flipY texture: +y up
l = np.sqrt(nx * nx + ny * ny + nz * nz)
nrm = np.stack([(nx / l) * 0.5 + 0.5, (ny / l) * 0.5 + 0.5, (nz / l) * 0.5 + 0.5], -1)

u8 = lambda a: np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
mask = np.stack([u8(crack), u8(grime), u8(streak), np.maximum(u8(pit), 1)], -1)   # alpha >= 1: lossless WebP drops the RGB of fully transparent pixels
out = sys.argv[1] if len(sys.argv) > 1 else 'assets/tex/'
cv2.imwrite(out + 'weather_mask.webp', cv2.cvtColor(mask, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_WEBP_QUALITY, 101])
cv2.imwrite(out + 'weather_normal.webp', cv2.cvtColor(u8(nrm), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, 95])
cv2.imwrite('/tmp/weather_preview.png', np.concatenate([np.concatenate([u8(crack), u8(grime)], 1), np.concatenate([u8(streak), u8(pit)], 1)], 0))
print('ok')
