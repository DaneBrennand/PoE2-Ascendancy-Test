"""Human base character + human weapon textures -> assets/tex/human/*.webp in the project's packed layout:
  <mat>_albedo.webp (sRGB, RGBA when the material is cut out), <mat>_normal.webp (tangent XYZ, DirectX Y like BeastShell),
  <mat>_orm.webp (R = AO, G = roughness, B = metalness), <mat>_sss.webp (skin scatter colour), <mat>_glow.webp, hair _flow.webp.
Sources are the textures the game materials (.mat.texprops next to the PNGs) actually use; PoE packs NormalGlossAO as
RG = normal XY, B = AO, A = roughness (verified on the skin set: B is cavity/AO, A is dark on the wet eyes/lips).
usage: python3 tools/human_tex.py <art root (D:/4.0/art mirror)> <out dir>"""
import sys, os, numpy as np
from PIL import Image
ART = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/uploads/art/'
O = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'assets', 'tex', 'human')
os.makedirs(O, exist_ok=True)
CH = ART + 'Models/CharactersFour/Textures/'
def load(p, mode='RGBA'): return np.asarray(Image.open(p).convert(mode)).astype(np.float32) / 255
def s2l(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def l2s(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def save(a, name, q=90, size=None):
    a = np.clip(a, 0, 1); im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
    if size and im.size[0] > size: im = im.resize((size, int(size * im.size[1] / im.size[0])), Image.LANCZOS)
    im.save(os.path.join(O, name), quality=q, method=6); print(name, im.size, im.mode)
def normal_from(n):   # RG -> XYZ (keep DirectX convention: runtime flips Y with normalScale)
    x = n[..., 0] * 2 - 1; y = n[..., 1] * 2 - 1; z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
    return np.stack([n[..., 0], n[..., 1], z * 0.5 + 0.5], -1)
def packed(name, nrm_path, metal=None, ao_ch=2, rough_ch=3, size=None, rough_mul=1.0):
    n = load(nrm_path)
    save(normal_from(n), name + '_normal.webp', 92, size)
    m = np.zeros(n.shape[:2], np.float32) if metal is None else metal
    save(np.stack([n[..., ao_ch], np.clip(n[..., rough_ch] * rough_mul, 0, 1), m], -1), name + '_orm.webp', 90, size)

# ---- skin (C set = what Body_STRDEX_Mc.mat uses)
B = CH + 'Body/STRDEX/C/'
save(load(B + 'Body_STRDEX_M_Colour.png', 'RGB'), 'HumanSkin_albedo.webp', 92)
packed('HumanSkin', B + 'Body_STRDEX_M_Normal.png')
save(load(B + 'Body_STRDEX_M_SSS.png', 'RGB'), 'HumanSkin_sss.webp', 90)
# ---- eyes: Eye_Colour (rgb albedo, a = AO) with the material's iris colour (Eye Colour) through the iris ring (Eye_Mask a)
e = load(B + 'Eye_Colour.png'); mk = load(B + 'Eye_Mask.png')
from PIL import Image as _I
ring = np.asarray(_I.fromarray((mk[..., 3] * 255).astype(np.uint8)).resize(e.shape[1::-1], _I.BILINEAR)).astype(np.float32) / 255
lum = (s2l(e[..., :3]) @ np.array([0.3, 0.55, 0.15]))[..., None]
# the material's Eye Colour as a hue only: its chroma at the texture's own iris luminance (keeps the iris dark and
# fibrous, never an amber glow), blended 75 % over the authored grey-blue iris
tint = np.array([0.279, 0.144, 0.077]); tint = tint / float(tint @ np.array([0.3, 0.55, 0.15]))
iris = s2l(e[..., :3]) * 0.25 + lum * tint * 0.75 * 0.8
alb = s2l(e[..., :3]) * (1 - ring[..., None]) + iris * ring[..., None]
save(l2s(alb), 'HumanEyes_albedo.webp', 92)
save(np.stack([e[..., 3] * 0.6 + 0.4, np.full(e.shape[:2], 0.12, np.float32), np.zeros(e.shape[:2], np.float32)], -1), 'HumanEyes_orm.webp', 90)
# ---- hair family: greyscale strand albedo x the material's Hair Colour (linear), alpha kept
def hair(name, colour_path, nrm_path, tint, gain=1.0, size=None, desat=0.3):
    tint = np.array(tint); tint = tint * (1 - desat) + float(tint @ np.array([0.3, 0.55, 0.15])) * desat   # the engine's hair shading reads less saturated than the raw Hair Colour
    c = load(colour_path); lin = s2l(c[..., :3].mean(-1)); a = c[..., 3]
    mean = float((lin * (a > 0.5)).sum() / max(1, (a > 0.5).sum()))
    alb = np.array(tint)[None, None, :] * (lin / max(mean, 1e-4))[..., None] * gain
    save(np.dstack([l2s(alb), a]), name + '_albedo.webp', 92, size)
    packed(name, nrm_path, size=size)
H = CH + 'Hair/STRDEX/'
hair('HumanHair', H + 'C/Hair_STRDEX_C_Colour.png', H + 'C/Hair_STRDEX_C_Normal.png', [0.0426, 0.0238, 0.0157], 0.95)
f = load(H + 'C/Hair_STRDEX_C_Flow.png', 'RGB'); save(f, 'HumanHair_flow.webp', 90, 1024)
hair('HumanScalp', H + 'A/Hair_STRDEX_A_Skull_Colour.png', H + 'A/Hair_STRDEX_A_Skull_Normal.png', [0.0388, 0.0160, 0.0081], 1.0, desat=0.4)
hair('HumanBrows', H + 'A/Hair_STRDEX_M_Eyes_Colour.png', H + 'A/Hair_STRDEX_M_Eyes_Normal.png', [0.0465, 0.0202, 0.0138], 0.9, desat=0.45)
# ---- outfit (StrDex C)
OF = CH + 'Outfits/STRDEX/C/'
save(load(OF + 'OutfitBodyC_STRDEX_colour.png'), 'HumanTunic_albedo.webp', 92)
packed('HumanTunic', OF + 'OutfitBodyC_STRDEX_normal.png', metal=load(OF + 'OutfitBodyC_STRDEX_metal.png', 'L'))
save(load(OF + 'OutfitPantsC_STRDEX_colour.png'), 'HumanBoots_albedo.webp', 92)
packed('HumanBoots', OF + 'OutfitPantsC_STRDEX_normal.png')
save(load(OF + 'OutfitGlovesC_STRDEX_colour.png'), 'HumanGloves_albedo.webp', 92)
packed('HumanGloves', OF + 'OutfitGlovesC_STRDEX_normal.png')
# ---- weapons: AlbedoMetallic (a = metal) + NormalOcclusionGloss (roughness toggle on)
W = ART + 'Models/Items/Weapons/'
for name, d, base in (('HumanFalchion', 'OneHandWeapons/OneHandSwords/Basetypes/Falchion/Textures/', 'Falchion'),
                      ('HumanCommander', 'OneHandWeapons/OneHandSwords/Basetypes/CommanderSword/Textures/', 'CommanderSword'),
                      ('HumanMontante', 'TwoHandWeapons/TwoHandSwords/Basetypes/Montante/Textures/', 'Montante')):
    c = load(W + d + base + '_Colour.png'); save(c[..., :3], name + '_albedo.webp', 92)
    packed(name, W + d + base + '_Normal.png', metal=c[..., 3])
# ---- Worldcutter (MetalRoughBN + GlowAdd x2)
WC = ART + 'Models/Effects/Worldcutter/Textures/'
for part in ('Primary', 'Secondary', 'Tertiary'):
    n = 'Worldcutter' + part
    save(load(WC + n + '_colour.png', 'RGB'), n + '_albedo.webp', 92)
    packed(n, WC + n + '_normal.png', metal=load(WC + n + '_metal.png', 'L'))
    save(load(WC + n + '_glow.png', 'RGB'), n + '_glow.webp', 90)
