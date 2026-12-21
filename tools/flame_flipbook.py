# Offline 2D fire fluid sim -> 8x8 flipbook atlas (R = temperature/emission, G = smoke density, B = flame mask soft)
# Stable-fluids: semi-Lagrangian advection, buoyancy, vorticity confinement, curl-noise forcing, Jacobi pressure projection.
import numpy as np, sys
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from PIL import Image
rng = np.random.default_rng(7)
SIM_W, SIM_H = 160, 320          # sim grid (x, y) ; y up
FW, FH = 128, 256                # frame size in atlas
N = 64; L = 12                   # frames, loop crossfade length
dt = 0.6
Y, X = np.mgrid[0:SIM_H, 0:SIM_W].astype(np.float32)
u = np.zeros((SIM_H, SIM_W), np.float32); v = np.zeros_like(u)
T = np.zeros_like(u); D = np.zeros_like(u)

def adv(f, u, v, o=1):
    return map_coordinates(f, [np.clip(Y - v * dt, 0, SIM_H - 1), np.clip(X - u * dt, 0, SIM_W - 1)], order=o, mode='nearest').astype(np.float32)
def adv_mc(f, u, v):   # MacCormack (less numerical diffusion -> crisper licks)
    f1 = adv(f, u, v, 3); f0 = adv(f1, -u, -v, 3); r = f1 + 0.5 * (f - f0)
    lo = np.minimum.reduce([np.roll(f, s, a) for a in (0, 1) for s in (-1, 1)] + [f]); hi = np.maximum.reduce([np.roll(f, s, a) for a in (0, 1) for s in (-1, 1)] + [f])
    return np.clip(r, lo, hi)
def project(u, v, it=50):
    div = 0.5 * (np.roll(u, -1, 1) - np.roll(u, 1, 1) + np.roll(v, -1, 0) - np.roll(v, 1, 0))
    p = np.zeros_like(u)
    for _ in range(it):
        p = (np.roll(p, 1, 0) + np.roll(p, -1, 0) + np.roll(p, 1, 1) + np.roll(p, -1, 1) - div) * 0.25
        p[0, :] = p[1, :]; p[-1, :] = 0; p[:, 0] = p[:, 1]; p[:, -1] = p[:, -2]
    u = u - 0.5 * (np.roll(p, -1, 1) - np.roll(p, 1, 1)); v = v - 0.5 * (np.roll(p, -1, 0) - np.roll(p, 1, 0))
    return u, v
def vort_conf(u, v, eps):
    w = 0.5 * (np.roll(v, -1, 1) - np.roll(v, 1, 1) - np.roll(u, -1, 0) + np.roll(u, 1, 0))
    aw = np.abs(w); gx = 0.5 * (np.roll(aw, -1, 1) - np.roll(aw, 1, 1)); gy = 0.5 * (np.roll(aw, -1, 0) - np.roll(aw, 1, 0))
    l = np.sqrt(gx * gx + gy * gy) + 1e-5; gx /= l; gy /= l
    return eps * gy * w, -eps * gx * w
# smooth evolving noise for the burner + turbulence
def noise_field(t, scale, seed):
    r = np.random.default_rng(seed + int(t))
    a = gaussian_filter(r.standard_normal((SIM_H, SIM_W)).astype(np.float32), scale)
    r2 = np.random.default_rng(seed + int(t) + 1)
    b = gaussian_filter(r2.standard_normal((SIM_H, SIM_W)).astype(np.float32), scale)
    f = t - int(t); f = f * f * (3 - 2 * f)
    n = a * (1 - f) + b * f
    return n / (n.std() + 1e-6)
cx = SIM_W / 2
frames = []
STEPS_PER_FRAME = 3; WARM = 420
total = WARM + (N + L) * STEPS_PER_FRAME
for step in range(total):
    t = step * 0.035 * dt
    # burner: a wide-ish base at the bottom, flicker modulated along x and in time
    bn = noise_field(t * 6, 3.0, 11)[8, :]
    prof = np.exp(-((X[0] - cx) / (SIM_W * 0.2)) ** 4)
    pulse = 0.75 + 0.35 * np.sin(t * 9.0 + X[0] * 0.07) * np.sin(t * 5.3 - X[0] * 0.04 + 1.0)
    src = np.clip(prof * (0.7 + 0.5 * bn) * pulse, 0, 1.3)
    rows = slice(4, 18)
    T[rows, :] = np.maximum(T[rows, :], src[None, :] * 1.0)
    D[rows, :] = np.maximum(D[rows, :], src[None, :] * 0.6)
    v[rows, :] += src[None, :] * 0.25 * dt
    # buoyancy, turbulence, vorticity confinement
    v += (0.2 * T - 0.01 * D) * dt
    nx = noise_field(t * 3.0, 5.0, 101); ny = noise_field(t * 3.0, 5.0, 202)
    # curl of scalar noise potential -> divergence-free turbulence, stronger higher up
    pot = noise_field(t * 2.2, 7.0, 303) * 0.7 + noise_field(t * 4.0, 3.0, 404) * 0.45 + noise_field(t * 6.0, 1.6, 505) * 0.18
    cu = 0.5 * (np.roll(pot, -1, 0) - np.roll(pot, 1, 0)); cv = -0.5 * (np.roll(pot, -1, 1) - np.roll(pot, 1, 1))
    hgt = np.clip(Y / SIM_H, 0, 1)
    u += cu * (0.6 + 2.2 * hgt) * 0.9 * dt; v += cv * (0.6 + 2.2 * hgt) * 0.5 * dt
    fu, fv = vort_conf(u, v, 0.18); u += fu * dt; v += fv * dt
    u *= 0.97 ** dt; v *= 0.985 ** dt; sp = np.sqrt(u*u+v*v); k_ = np.minimum(1, 3.5 / (sp + 1e-6)); u *= k_; v *= k_
    u[:, :2] = 0; u[:, -2:] = 0; v[-2:, :] = np.maximum(v[-2:, :], 0)
    u, v = project(u, v)
    T = adv_mc(T, u, v); D = adv_mc(D, u, v); u2 = adv(u, u, v); v = adv(v, u, v); u = u2
    # cooling: hot gas cools fast once it leaves the core (tips detach into licks), smoke dissipates slowly
    T = np.maximum(T - dt * (0.0016 + 0.0065 * T * T), 0); D *= 0.985 ** dt
    if step >= WARM and (step - WARM) % STEPS_PER_FRAME == 0:
        frames.append((T.copy(), D.copy()))
    if step % 50 == 0: print('step', step, '/', total, float(T.max()), float(np.abs(v).max()), file=sys.stderr)
# loop: crossfade the last L frames into the frames just before the first one
out = []
for k in range(N):
    a = frames[k + L]
    if k >= N - L:
        w = (k - (N - L) + 1) / (L + 1); w = w * w * (3 - 2 * w)
        b = frames[k + L - N]
        a = (a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w)
    out.append(a)
atlas = np.zeros((FH * 8, FW * 8, 3), np.float32)
for k, (t_, d_) in enumerate(out):
    tz = zoom(t_, (FH / SIM_H, FW / SIM_W), order=1); dz = zoom(d_, (FH / SIM_H, FW / SIM_W), order=1)
    tz = np.flipud(tz); dz = np.flipud(dz)          # image rows: top = up
    # fade the frame border to exactly zero (no quad edges)
    ex = np.minimum(np.arange(FW), FW - 1 - np.arange(FW)) / 10.0; ey = np.minimum(np.arange(FH), FH - 1 - np.arange(FH)) / 14.0
    edge = np.clip(np.minimum(ey[:, None], ex[None, :]), 0, 1)
    tz = np.clip(tz * edge, 0, 1.2); dz = np.clip(dz * edge, 0, 1)
    r, c = divmod(k, 8)
    atlas[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW, 0] = np.clip(tz / 1.0, 0, 1) ** 0.75   # temperature (gamma-lifted for precision in the dim tail)
    atlas[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW, 1] = np.clip(dz / 0.6, 0, 1) ** 0.75
    atlas[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW, 2] = np.clip(gaussian_filter(tz, 2.0) / 0.8, 0, 1)
img = Image.fromarray((np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
np.save('/tmp/fire_gen/prof.npy', np.mean([o[0] for o in out], 0))
img.save(sys.argv[1], 'WEBP', quality=95, method=6)
img.resize((img.width // 2, img.height // 2)).save(sys.argv[1] + '.preview.png')
print('saved', img.size)
