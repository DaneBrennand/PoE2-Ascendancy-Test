# Offline generator for the tileable limestone PBR set used by every environment surface (src/limestone.js).
#   assets/tex/limestone_albedo.webp  (sRGB)   warm pale grey-beige, tonal mottling, sediment banding, pits, shell fragments
#   assets/tex/limestone_normal.webp  (linear) OpenGL convention (+Y = up the image), pores / pits / weathering / tooling
#   assets/tex/limestone_orm.webp     (linear) R = cavity AO, G = roughness, B = height
# Everything is built from periodic (FFT-filtered) noise and wrap-around stamping, so the tile is seamless.
# One tile covers TILE_M metres in the game (src/limestone.js), ~1.2 mm per texel at 2048.
import numpy as np
from PIL import Image
from scipy import ndimage
import sys, os

N = 2048
rng = np.random.default_rng(7)
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/tex'

fy = np.fft.fftfreq(N)[:, None]; fx = np.fft.fftfreq(N)[None, :]
FR = np.sqrt(fx * fx + fy * fy) * N   # radial frequency in cycles per tile

def band(lo, hi, aniso=1.0, seed=None):
    """periodic band-limited noise, features between N/hi and N/lo pixels; normalised to zero mean / unit std"""
    r = np.random.default_rng(seed) if seed is not None else rng
    w = r.standard_normal((N, N))
    F = np.fft.fft2(w)
    fr = np.sqrt((fx * N * aniso) ** 2 + (fy * N / aniso) ** 2)
    filt = np.exp(-(fr / hi) ** 2) * (1 - np.exp(-(fr / max(lo, 1e-3)) ** 2))
    n = np.real(np.fft.ifft2(F * filt)); n -= n.mean(); n /= n.std() + 1e-9
    return n

def fbm(o0, o1, gain=0.55, seed=0):
    s = np.zeros((N, N)); a = 1.0; tot = 0
    for i, f in enumerate(range(o0, o1)):
        fq = 2.0 ** f
        s += a * band(fq * 0.7, fq * 1.4, seed=seed * 31 + i); tot += a; a *= gain
    return s / tot

def pblur(img, sig):
    return ndimage.gaussian_filter(img, sig, mode='wrap')

def warp(img, wx, wy):
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    return ndimage.map_coordinates(img, [yy + wy, xx + wx], order=1, mode='grid-wrap')

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

print('noise...')
macro = fbm(1, 5, 0.6, seed=1)                 # 1/2..1/16 tile: tonal clouds
mid = fbm(4, 8, 0.55, seed=2)                  # 128..8 px
fine = fbm(7, 11, 0.6, seed=3)                 # grain, 16..1 px
wx = fbm(2, 6, 0.5, seed=4) * 30; wy = fbm(2, 6, 0.5, seed=5) * 30   # domain warp (px)

# sediment banding: faint layered beds (warped so they never read as stripes)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float64)
bedPhase = (yy / N) * 7.0 + warp(macro, wx, wy) * 0.35 + mid * 0.05
beds = np.sin(2 * np.pi * bedPhase) * 0.5 + 0.5
beds = beds * (0.6 + 0.4 * sstep(-0.5, 1.0, fbm(2, 5, 0.5, seed=6)))

# weathering: shallow dissolution channels (ridged, domain-warped noise) and soft erosion hollows
rid = 1 - np.abs(warp(fbm(3, 7, 0.55, seed=7), wx * 1.5, wy * 1.5))
channels = pblur(sstep(0.86, 0.985, rid), 2.5) * sstep(-0.2, 0.9, fbm(2, 5, 0.5, seed=8))
hollows = sstep(0.3, 1.6, -warp(fbm(3, 6, 0.6, seed=9), wx, wy))

# pits / pores: wrap-stamped soft discs, clustered by a noise density
print('pits...')
pits = np.zeros((N, N))
dens = sstep(-0.6, 1.2, fbm(2, 5, 0.5, seed=10))
def stamp(img, cx, cy, r, amp, shape=None):
    R = int(np.ceil(r * 2.2)) + 1
    ys = (np.arange(-R, R + 1) + int(cy)) % N; xs = (np.arange(-R, R + 1) + int(cx)) % N
    dy = np.arange(-R, R + 1)[:, None] + int(cy) - cy; dx = np.arange(-R, R + 1)[None, :] + int(cx) - cx
    k = np.exp(-(dx * dx + dy * dy) / (r * r)) if shape is None else shape(dx, dy)
    img[np.ix_(ys, xs)] += amp * k
cands = rng.integers(0, N, size=(26000, 2))
for (cx, cy) in cands:
    if rng.random() > dens[cy, cx] * 0.9 + 0.1: continue
    r = rng.choice([0.7, 1.0, 1.4, 2.0, 3.0, 4.5], p=[0.3, 0.27, 0.2, 0.13, 0.07, 0.03]) * (0.8 + 0.4 * rng.random())
    stamp(pits, cx + rng.random(), cy + rng.random(), r, -(0.6 + 0.6 * rng.random()))
pits = np.clip(pits, -2.0, 0)

# shell fragments (fossil hash): small curved crescents / ellipses, slightly proud and paler, a few darker
print('fossils...')
foss = np.zeros((N, N)); fossTone = np.zeros((N, N))
for i in range(420):
    cx, cy = rng.random() * N, rng.random() * N
    L = 5 + rng.random() ** 2 * 26; th = rng.random() * np.pi; curv = (rng.random() - 0.5) * 0.12; wdt = 0.9 + rng.random() * 1.6
    c, s = np.cos(th), np.sin(th)
    def shape(dx, dy, c=c, s=s, L=L, curv=curv, wdt=wdt):
        u = dx * c + dy * s; v = -dx * s + dy * c
        v = v - curv * u * u                       # bend into an arc
        along = np.exp(-(u / L) ** 6)
        return along * np.exp(-(v / wdt) ** 2)
    amp = 0.5 + rng.random() * 0.6
    stamp(foss, cx, cy, L * 0.55, amp, shape)
    stamp(fossTone, cx, cy, L * 0.55, 1.0 if rng.random() < 0.8 else -0.8, shape)

# tooling: very faint claw-chisel strokes (anisotropic, patchy) - the stone is dressed but weathered
tool = band(40, 220, aniso=7.0, seed=11) * sstep(0.0, 1.2, fbm(1, 4, 0.5, seed=12)) * 0.5

print('compose...')
H = (macro * 0.55 + mid * 0.35 + fine * 0.12 + rid * 0.0
     - channels * 0.5 - hollows * 0.6 + pits * 0.5 + foss * 0.45 + tool * 0.12 + (beds - 0.5) * 0.12)
H = (H - H.min()) / (H.max() - H.min())

# normal from height (periodic central differences); strength tuned for ~1.2 mm texels
S = 2.4
dHx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 0.5 * N / 64
dHy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 0.5 * N / 64
# fine detail adds crisp pores on top of the smooth height
nx = -dHx * S; ny = dHy * S                         # +v is up the image (rows decrease)
nz = np.ones_like(nx); l = np.sqrt(nx * nx + ny * ny + nz * nz)
nrm = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5

# cavity AO: how far below its neighbourhood each texel sits
cav = pblur(H, 6) - H; cav2 = pblur(H, 1.5) - H
ao = np.clip(1 - cav * 3.2 - cav2 * 4.0, 0.35, 1.0)
ao = np.clip(ao - np.clip(-pits, 0, 1) * 0.25, 0.3, 1.0)

# roughness: mostly rough, worn high spots a little smoother, pits / channels rougher
rough = 0.82 + 0.05 * mid + 0.035 * fine + np.clip(-pits, 0, 1) * 0.06 + channels * 0.05 - sstep(0.62, 0.9, H) * 0.12 - sstep(0.3, 1.5, macro) * 0.04
rough = np.clip(rough, 0.6, 0.95)

# albedo: warm pale grey-beige, tonal clouds, beds, faint ochre staining, pale shell fragments, darker grain / pits
base = np.array([0.700, 0.665, 0.600])           # sRGB-ish base (pale warm limestone)
col = np.ones((N, N, 3)) * base
tone = 1 + 0.07 * macro + 0.035 * mid + 0.03 * fine
col *= tone[..., None]
col *= (1 + (beds - 0.5)[..., None] * np.array([0.05, 0.045, 0.03]))
ochre = sstep(0.7, 1.9, warp(fbm(2, 6, 0.55, seed=13), wx, wy)) * 0.55
col = col * (1 - ochre[..., None] * 0.12) + ochre[..., None] * np.array([0.66, 0.55, 0.40]) * 0.12
grey = sstep(0.6, 1.8, fbm(2, 5, 0.55, seed=14))  # cooler grey patches (lichen-free weathered skin)
col = col * (1 - grey[..., None] * 0.18) + grey[..., None] * np.array([0.58, 0.58, 0.57]) * 0.18
col *= (1 - np.clip(-pits, 0, 1.2)[..., None] * 0.28)
col *= (1 - channels[..., None] * 0.045)
col = col + np.clip(fossTone, 0, 1)[..., None] * 0.10 - np.clip(-fossTone, 0, 1)[..., None] * 0.08
speck = sstep(2.2, 3.4, band(300, 1000, seed=15))   # dark mineral specks
col *= (1 - speck[..., None] * 0.25)
col *= (0.86 + 0.14 * ao)[..., None]
col = np.clip(col, 0, 1)

def save(arr, name, q=88):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))
    p = os.path.join(OUT, name); im.save(p, 'WEBP', quality=q, method=6); print(p, os.path.getsize(p) // 1024, 'KB')

save(col, 'limestone_albedo.webp', 90)
save(nrm, 'limestone_normal.webp', 88)
orm = np.stack([ao, rough, H], -1)
orm_s = np.array(Image.fromarray((orm * 255 + 0.5).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS)) / 255.0
save(orm_s, 'limestone_orm.webp', 90)
