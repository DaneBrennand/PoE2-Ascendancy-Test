#!/usr/bin/env python3
"""Offline grade of the HUD skill icons into three form sets (reproducible, Pillow + numpy).

    python3 tools/icon_grade.py [--sheet /tmp/out/icons/sheet.png]

From assets/ui/hud/icons/<name>.webp (the painted PoE2-style base art) writes, next to it:
  <name>_h.webp  human   - warm beige / parchment, desaturated, gentle contrast (the vanilla look)
  <name>_b.webp  bone    - ghostflame: luminance gradient deep green-teal -> emerald / aqua-green -> mint-white, soft glow on bright edges
  <name>_z.webp  Berserk - red evil: black / deep crimson -> blood red -> hot red-orange, darker vignette
Icons with dedicated Berserk art (BZ_ART values) get only a _z (graded from that art); their base partner gets _h/_b.
Grades are float throughout (cubic gradient interpolation, local contrast kept by an unsharp pass on luminance,
+-0.5 LSB triangular dither before quantising) so there is no banding or posterisation.
The originals are never modified; re-running reproduces the same files (fixed dither seed).
"""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'ui', 'hud', 'icons')

# base art -> dedicated Berserk art (hudframe.js iconFor picks the Berserk name while in Berserk)
BZ_ART = {
    'jump': 'jump_bz', 'buff_frost': 'buff_flame', 'dash': 'bloodychannelleddash', 'coatedinsand': 'coatedinblood',
    'plungingblade': 'perforate', 'dashreadied': 'bloodlossslashreadied', 'readiedattackwave': 'readiedattackwaveblood',
    'bigswordworldcutterbase': 'bigswordworldcutterblood', 'shieldthrowcharge': 'shieldthrowchargemorphed',
    'slicingwinds': 'bloodlossslash', 'swordcyclone': 'bloodlossslash',
}
BASES = ['parry', 'twohandparry', 'swordstormrain', 'jump', 'buff_frost', 'dash', 'coatedinsand', 'slicingwinds', 'swordcyclone',
         'dashreadied', 'plungingblade', 'engage', 'readiedattackwave', 'shieldthrowcharge', 'bigswordworldcutterbase']

# X slot (18:45, user-supplied art): bone small nova / Berserk nova / human War Cry - one form each
X_ART = {'xnova': 'b', 'xnova_bz': 'z', 'warcry': 'h'}

LW = np.array([0.2126, 0.7152, 0.0722], np.float32)


def load(name):
    return np.asarray(Image.open(os.path.join(ROOT, name + '.webp')).convert('RGB'), np.float32) / 255.0


def blur(a, r):
    """Separable float Gaussian blur (edge-clamped) of an HxW array."""
    n = int(np.ceil(r * 3)); x = np.arange(-n, n + 1, dtype=np.float32); k = np.exp(-0.5 * (x / r) ** 2); k /= k.sum()
    p = np.pad(a, n, mode='edge')
    p = sum(k[i] * p[i:i + a.shape[0], :] for i in range(2 * n + 1))
    return sum(k[i] * p[:, i:i + a.shape[1]] for i in range(2 * n + 1)).astype(np.float32)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gradient(L, stops):
    """Monotone-ish smooth gradient map: positions + colours, smoothstep blend between neighbouring stops."""
    pos = [p for p, _ in stops]; cols = [np.array(c, np.float32) for _, c in stops]
    out = np.zeros(L.shape + (3,), np.float32) + cols[0]
    for i in range(1, len(stops)):
        w = smooth(L, pos[i - 1], pos[i])[..., None]
        out = out * (1 - w) + cols[i] * w
    return out


def lum_detail(img, amt, r=2.2, vmix=0.0):
    """Brightness (luminance, optionally mixed with max channel so saturated reds / blues are not read as dark)
    with local contrast lifted (unsharp), so a 1-D gradient map keeps the painting's forms readable."""
    L = (img @ LW) * (1 - vmix) + img.max(-1) * vmix
    return np.clip(L + amt * (L - blur(L, r)), 0, 1), L


def vignette(h, w, k):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) / 0.7071
    return 1 - k * smooth(d, 0.35, 1.0)


def g_human(img):
    """Beige / parchment, desaturated, gentle contrast: sepia gradient of luminance with ~30% of the original colour."""
    Ld, L = lum_detail(img, 0.25)
    T = np.clip(Ld * 0.92 + 0.035, 0, 1)       # lift the floor a touch, hold the top: gentle contrast
    sep = gradient(np.clip(T, 0, 1), [(0.0, (0.035, 0.028, 0.020)), (0.30, (0.25, 0.20, 0.145)), (0.62, (0.62, 0.54, 0.42)),
                                     (0.88, (0.90, 0.84, 0.71)), (1.0, (0.98, 0.95, 0.87))])
    orig = img * (T / np.maximum(L, 1e-4))[..., None]          # original hue at the graded luminance
    gray = (orig @ LW)[..., None]
    orig = gray + (orig - gray) * 0.55
    return sep * 0.72 + np.clip(orig, 0, 1) * 0.28


def g_bone(img):
    """Ghostflame (18:41, the locked bone-form GHOST palette in src/theme.js): deep green-teal shadows -> emerald / aqua-green
    mids -> mint-white highlights + a soft aqua-green glow on bright edges (cold fire, no icy blue-white)."""
    Ld, L = lum_detail(img, 0.45, vmix=0.25)
    T = np.clip(Ld, 0, 1) ** 0.95
    c = gradient(T, [(0.0, (0.006, 0.030, 0.024)), (0.18, (0.012, 0.125, 0.095)), (0.42, (0.04, 0.40, 0.30)),
                     (0.66, (0.22, 0.80, 0.63)), (0.86, (0.62, 0.97, 0.86)), (1.0, (0.93, 1.0, 0.96))])
    hi = np.clip((T - 0.55) / 0.45, 0, 1) ** 1.5
    glow = blur(hi, 2.6) * 0.55 + blur(hi, 6.0) * 0.35
    c = c + glow[..., None] * np.array([0.08, 0.44, 0.34], np.float32)
    lick = (blur(L, 0.6) - blur(L, 3.0))                # fine detail lifted toward mint (was a frost-rime lift to ice white)
    c = c + np.clip(lick, 0, 1)[..., None] * np.array([0.20, 0.36, 0.30], np.float32)
    return c * vignette(*L.shape, 0.18)[..., None]


def g_bz(img):
    """Red evil: black / deep crimson shadows -> blood red mids -> hot red-orange highlights, darker vignette."""
    Ld, L = lum_detail(img, 0.45, vmix=0.5)
    T = np.clip(Ld, 0, 1) ** 1.12
    c = gradient(T, [(0.0, (0.006, 0.0, 0.0)), (0.20, (0.10, 0.006, 0.006)), (0.42, (0.40, 0.025, 0.02)),
                     (0.64, (0.78, 0.07, 0.035)), (0.84, (1.0, 0.30, 0.10)), (1.0, (1.0, 0.72, 0.45))])
    hi = np.clip((T - 0.6) / 0.4, 0, 1) ** 1.5
    c = c + (blur(hi, 3.0) * 0.4)[..., None] * np.array([0.55, 0.06, 0.02], np.float32)
    return c * vignette(*L.shape, 0.42)[..., None]


def save(arr, name, rng):
    a = np.clip(arr, 0, 1) * 255 + (rng.random(arr.shape, np.float32) - rng.random(arr.shape, np.float32)) * 0.5
    im = Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8), 'RGB')
    im.save(os.path.join(ROOT, name + '.webp'), 'WEBP', quality=95, method=6)
    return im


def grade_x():
    G = {'b': g_bone, 'z': g_bz, 'h': g_human}
    for n, k in X_ART.items(): save(G[k](load(n)), n + '_' + k, np.random.default_rng(99))
    print('graded X-slot icons', len(X_ART))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--sheet', default=''); ap.add_argument('--bone-only', action='store_true'); ap.add_argument('--x-only', action='store_true')
    a = ap.parse_args()
    if a.bone_only:   # only the bone-form set (+ the Ascend icon); _h / _z and the originals untouched
        rng = np.random.default_rng(4321)
        for b in BASES + ['ascend']: save(g_bone(load(b)), b + '_b', rng)
        print('graded bone set', len(BASES) + 1)
    if a.bone_only or a.x_only:
        grade_x(); return
    rng = np.random.default_rng(1234)
    rows = []
    done_z = set()
    for b in BASES:
        img = load(b)
        h = save(g_human(img), b + '_h', rng); bo = save(g_bone(img), b + '_b', rng)
        zsrc = BZ_ART.get(b, b)
        if zsrc not in done_z:
            z = save(g_bz(load(zsrc)), zsrc + '_z', rng); done_z.add(zsrc)
        else:
            z = Image.open(os.path.join(ROOT, zsrc + '_z.webp')).convert('RGB')
        rows.append((b, zsrc, Image.open(os.path.join(ROOT, b + '.webp')).convert('RGB'), h, bo, z,
                     Image.open(os.path.join(ROOT, zsrc + '.webp')).convert('RGB') if zsrc != b else None))
    grade_x()
    if a.sheet:
        S, P, TW = 128, 6, 230
        cols = ['original', 'human _h', 'bone _b', 'Berserk _z', 'Berserk source']
        W = TW + len(cols) * (S + P) + P; H = 30 + len(rows) * (S + P) + P
        sh = Image.new('RGB', (W, H), (18, 16, 14)); d = ImageDraw.Draw(sh)
        try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 14)
        except Exception: f = ImageFont.load_default()
        for i, c in enumerate(cols): d.text((TW + P + i * (S + P), 8), c, fill=(220, 210, 190), font=f)
        for r, (b, zs, o, h, bo, z, src) in enumerate(rows):
            y = 30 + P + r * (S + P)
            d.text((8, y + S // 2 - 16), b, fill=(230, 222, 205), font=f)
            if zs != b: d.text((8, y + S // 2 + 4), 'bz art: ' + zs, fill=(200, 120, 110), font=f)
            for i, im in enumerate([o, h, bo, z, src]):
                if im is not None: sh.paste(im.resize((S, S), Image.LANCZOS), (TW + P + i * (S + P), y))
        os.makedirs(os.path.dirname(a.sheet), exist_ok=True); sh.save(a.sheet)
        print('sheet', a.sheet)
    print('graded', len(rows), 'bases;', len(done_z), 'Berserk sets')


if __name__ == '__main__':
    main()
