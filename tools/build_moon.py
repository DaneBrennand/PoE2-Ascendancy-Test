# The Moon's near side as seen from Earth, baked to a disc (orthographic) from NASA SVS's CGI Moon Kit (public domain,
# credit NASA's Scientific Visualization Studio / LROC WAC + LOLA; tools/moon_src):
#   assets/sky/moon_albedo.webp  1024^2 sRGB albedo of the visible hemisphere (alpha = disc mask)
#   assets/sky/moon_normal.webp  1024^2 surface normal (view frame: x right, y up, z toward the viewer), from the LOLA
#                                height map, so the terminator shows real crater relief
import numpy as np, os
from PIL import Image
D = os.path.dirname(__file__); OUT = os.path.join(D, '..', 'assets', 'sky')
alb = np.asarray(Image.open(os.path.join(D, 'moon_src', 'lroc_color_poles_4k.png')).convert('RGB'), np.float32) / 255
hgt = np.asarray(Image.open(os.path.join(D, 'moon_src', 'ldem_3_8bit.jpg')).convert('L'), np.float32) / 255
N = 1024
y, x = np.mgrid[0:N, 0:N]; x = (x + 0.5) / N * 2 - 1; y = 1 - (y + 0.5) / N * 2
r2 = x * x + y * y; inside = r2 < 1
z = np.sqrt(np.clip(1 - r2, 0, 1))
lat = np.arcsin(np.clip(y, -1, 1)); lon = np.arctan2(x, z)   # near side centred on lon 0
def samp(img, lon, lat):
    h, w = img.shape[:2]
    u = (lon / (2 * np.pi) + 0.5) * w; v = (0.5 - lat / np.pi) * h
    u0 = np.floor(u).astype(int); v0 = np.floor(v).astype(int); fu = u - u0; fv = v - v0
    u0 %= w; u1 = (u0 + 1) % w; v0 = np.clip(v0, 0, h - 1); v1 = np.clip(v0 + 1, 0, h - 1)
    if img.ndim == 3: fu = fu[..., None]; fv = fv[..., None]
    return (img[v0, u0] * (1 - fu) + img[v0, u1] * fu) * (1 - fv) + (img[v1, u0] * (1 - fu) + img[v1, u1] * fu) * fv
A = samp(alb, lon, lat)
# height -> normal: finite differences on the sphere (relief exaggerated for the small disc)
H = samp(hgt, lon, lat)
k = 6.0
gx = np.gradient(H, axis=1) * k * N / 64; gy = -np.gradient(H, axis=0) * k * N / 64
nx, ny, nz = x.copy(), y.copy(), z.copy()
# tangent frame on the sphere: east = d/dlon, north = d/dlat
ex = np.stack([np.cos(lon), np.zeros_like(lon), -np.sin(lon)], -1)
nn = np.stack([nx, ny, nz], -1)
no = np.cross(nn, ex)
Nrm = nn - ex * gx[..., None] - no * gy[..., None]
Nrm /= np.linalg.norm(Nrm, axis=-1, keepdims=True) + 1e-9
alpha = np.clip((1 - np.sqrt(r2)) * N * 0.5, 0, 1)
Ai = np.concatenate([np.clip(A, 0, 1), alpha[..., None]], -1); Ai[~inside] = 0
Ni = np.concatenate([Nrm * 0.5 + 0.5, alpha[..., None]], -1); Ni[~inside] = [0.5, 0.5, 1, 0]
Image.fromarray((Ai * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'moon_albedo.webp'), quality=92)
Image.fromarray((Ni * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'moon_normal.webp'), lossless=True)
print('ok', A[inside].mean(0))
