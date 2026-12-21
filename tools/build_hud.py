# Builds assets/ui/hud/ from the user's HUD source PNGs (frame layers, skill icons, input glyphs).
# usage: python3 tools/build_hud.py <src dir with layers/, inputs/, *.png icons>
#        python3 tools/build_hud.py --icons <dir with the utility-slot PNGs from SkillIcons/4K>   (EXTRA icons only)
# - frame / boss layers: webp q95 (alpha 100), aligned 1:1 with the source (2356x424 / 1332x230)
# - hud_glow.webp: Berserk light-up masks from the frame art (R = gold trim emission, G = trim bloom, B = outer halo)
# - inputs/blank_*.webp: the glyph plates with the lettering replaced by matching leather (keycaps, PS buttons, L2/R2)
import sys, os, numpy as np, cv2
from PIL import Image
ICONS_ONLY = sys.argv[1] == '--icons'; SRC = sys.argv[-1]; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'assets/ui/hud')
os.makedirs(OUT + '/icons', exist_ok=True); os.makedirs(OUT + '/inputs', exist_ok=True)
def webp(im, path, lossless=False): im.save(path, 'webp', lossless=True, method=6) if lossless else im.save(path, 'webp', quality=95, alpha_quality=100, method=6)
# utility / new-action slot icons (SkillIcons/4K, 86 px like the Duelist set; bone form = sand/frost, Berserk = blood/flame)
EXTRA = {'townportal': 'warp_sanctum', 'RecallSigil': 'warp_hub', 'SorceressEyeofWinter': 'debug', 'HinekorasSightUnique': 'camera',
         'MonkVaultingImpact': 'jump', 'iconleapslam': 'jump_bz', 'IceStrike': 'buff_frost', 'SmithOfKitavaImbueWeaponSkillIcon': 'buff_flame',
         'WitchTransformDemon': 'ascend'}   # Ascend (human form D↑: the transformation into the bone Ascendancy)
def extra_icons():   # flattened on black (some sources carry alpha), resized to the Duelist icons' 86 px if needed
    for n, o in EXTRA.items():
        im = Image.open(f'{SRC}/{n}.png').convert('RGBA'); bg = Image.new('RGBA', im.size, (0, 0, 0, 255)); bg.alpha_composite(im)
        im = bg.convert('RGB'); im = im if im.size == (86, 86) else im.resize((86, 86), Image.LANCZOS)
        webp(im, f'{OUT}/icons/{o}.webp', lossless=True)
if ICONS_ONLY: extra_icons(); print('ok'); sys.exit(0)
for n, o in [('HUD_Back', 'back'), ('HUD_Front', 'front'), ('HUD_Bars', 'bars'), ('HUD_BOSS_Back', 'boss_back'), ('HUD_BOSS_Bar', 'boss_bar'), ('HUD_BOSS_Front', 'boss_front')]:
    webp(Image.open(f'{SRC}/layers/{n}.png').convert('RGBA'), f'{OUT}/{o}.webp')
# Berserk glow masks
F = np.array(Image.open(f'{SRC}/layers/HUD_Front.png').convert('RGBA')).astype(np.float32)
Bk = np.array(Image.open(f'{SRC}/layers/HUD_Back.png').convert('RGBA')).astype(np.float32)
r, g, b, al = [F[:, :, i] for i in range(4)]
mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b); sat = (mx - mn) / np.maximum(mx, 1)
w = np.clip((sat - 0.22) / 0.15, 0, 1) * np.clip((mx - 55) / 50, 0, 1) * (r > g) * (g > b) * (al / 255)
trim = np.clip(w * (0.55 + mx / 255), 0, 1)
bloom = cv2.GaussianBlur(trim, (0, 0), 5); bloom = np.clip(bloom / max(1e-3, np.percentile(bloom, 99.7)), 0, 1)
sil = np.maximum(al, Bk[:, :, 3]) / 255
halo = cv2.GaussianBlur(sil, (0, 0), 16); halo = np.clip(halo * (1 - sil * 0.0), 0, 1)
webp(Image.fromarray((np.dstack([trim, bloom, halo]) * 255).astype(np.uint8), 'RGB'), f'{OUT}/glow.webp')
# icons
ICONS = ['DuelistParry', 'DuelistTwoHandParry', 'DuelistSwordStormRain', 'DuelistBloodRage', 'DuelistDash', 'DuelistBloodyChannelledDash',
         'DuelistCoatedInSand', 'DuelistCoatedInBlood', 'DuelistSlicingWinds', 'DuelistSwordCyclone', 'DuelistBloodlossSlash', 'DuelistPlungingBlade',
         'DuelistPerforate', 'DuelistDashReadied', 'DuelistBloodlossSlashReadied', 'DuelistEngage', 'DuelistShieldThrowCharge', 'DuelistShieldThrowChargeMorphed',
         'DuelistBigSwordWorldCutterBase', 'DuelistBigSwordWorldCutterBlood', 'DuelistReadiedAttackWave', 'DuelistReadiedAttackWaveBlood']
for n in ICONS: webp(Image.open(f'{SRC}/{n}.png').convert('RGB'), f'{OUT}/icons/{n.replace("Duelist", "").lower()}.webp', lossless=True)
# input glyphs used as-is (Xbox + shared)
for n in ['Button1', 'Button2', 'Button3', 'Button4', 'DPadUp', 'DPadRight', 'DPadDown', 'DPadLeft', 'ShoulderButtonLeft', 'ShoulderButtonRight',
          'TriggerLeft', 'TriggerRight', 'ShoulderLeft', 'ShoulderRight']:
    webp(Image.open(f'{SRC}/inputs/{n}.png').convert('RGBA'), f'{OUT}/inputs/{n.lower()}.webp', lossless=True)
# blank plates: keep the rim, replace the lettered interior with synthesized leather matching the plate
rng = np.random.default_rng(7)
def leather(h, w):
    t = np.zeros((h, w), np.float32)
    for s, a in [(1, 0.35), (2, 0.3), (4, 0.25), (8, 0.2)]:
        n = rng.normal(0, 1, (h // s + 2, w // s + 2)).astype(np.float32); t += a * cv2.resize(n, (w + 2 * s, h + 2 * s), interpolation=cv2.INTER_CUBIC)[s:s + h, s:s + w]
    n = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 3); n /= n.std(); t -= 0.9 * np.exp(-(n * n) / 0.02)
    return t
def blank(src, erode, name):
    a = np.array(Image.open(f'{SRC}/inputs/{src}.png').convert('RGBA')).astype(np.float32); al = a[:, :, 3]
    inner = cv2.GaussianBlur(cv2.erode((al > 200).astype(np.uint8), np.ones((3, 3), np.uint8), iterations=erode).astype(np.float32), (0, 0), 1.0)
    lum = a[:, :, :3].mean(2); core = (inner > 0.9) & (lum < 45)
    base = np.median(a[:, :, :3][core], 0); sd = lum[core].std()
    fill = (base[None, None, :] + leather(*al.shape)[:, :, None] * sd * 1.1) * np.linspace(1.08, 0.9, al.shape[0])[:, None, None]
    a[:, :, :3] = a[:, :, :3] * (1 - inner[:, :, None]) + fill * inner[:, :, None]
    webp(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), f'{OUT}/inputs/{name}.webp', lossless=True)
blank('Button4', 11, 'blank_round'); blank('BackButtonLeft1', 8, 'blank_key'); blank('TriggerLeft', 9, 'blank_trig_l'); blank('TriggerRight', 9, 'blank_trig_r')
extra_icons() if os.path.exists(f'{SRC}/{next(iter(EXTRA))}.png') else None
print('ok')
