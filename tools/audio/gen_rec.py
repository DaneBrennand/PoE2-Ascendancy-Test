# v2 sound set: every event built from REAL RECORDINGS (CC0, see assets/audio/CREDITS.md), edited and layered:
# trimmed takes, peak-aligned to the engine's timing, pitched, EQ'd, 2-4 recorded layers per event; procedural only as a
# quiet sub sweetener under the biggest impacts. Usage:
#   python3 gen_rec.py <recordings_wav_dir> <takes.json> <old_wav_dir (UI ticks / drone reused)> <out_wav_dir> [only_prefix]
# recordings_wav_dir: the CC0 source files decoded to 48 kHz mono float wav named <oga-pack-slug>__<file>.wav
# (sources in CREDITS.md; takes.json from takes.py splits multi-take recordings).
import sys, os, json, zlib, numpy as np
from scipy.io import wavfile
from dsp import SR, N, lp, hp, sine, glide, expdec, sat, norm, rms, write
import dsp

SRC, TAKES, OLD, OUT = sys.argv[1:5]
ONLY = sys.argv[5] if len(sys.argv) > 5 else ''
os.makedirs(OUT, exist_ok=True)
TK = json.load(open(TAKES)); _c = {}; USED = set()
rng = np.random.default_rng(1)


def R(a=0.0, b=1.0): return float(rng.uniform(a, b))
def pick(lst): return lst[int(R(0, len(lst)))]


def F(key):
    if key not in _c:
        sr, x = wavfile.read(os.path.join(SRC, key + '.wav')); _c[key] = x.astype(np.float64)
    USED.add(key)
    return _c[key]


def take(key, i=None, pre=0.0, post=0.0):
    x = F(key); segs = TK.get(key) or [[0, len(x) / SR]]
    s = segs[int(R(0, len(segs)))] if i is None else segs[i % len(segs)]
    a, b = max(0, int((s[0] - pre) * SR)), min(len(x), int((s[1] + post) * SR))
    return x[a:b].copy()


def seg(key, t0, t1): x = F(key); return x[int(t0 * SR):int(t1 * SR)].copy()
def old(name, v=0):
    sr, x = wavfile.read(os.path.join(OLD, f'{name}_{v}.wav')); return x.astype(np.float64)


def pitch(x, semis):
    r = 2 ** (semis / 12); n = int(len(x) / r)
    return np.interp(np.arange(n) * r, np.arange(len(x)), x)


def nrm(x, db=0.0): return x / (np.max(np.abs(x)) + 1e-9) * 10 ** (db / 20)
def fade(x, a=0.002, b=0.03):
    x = x.copy(); na, nb = min(len(x) // 2, N(a)), min(len(x) // 2, N(b))
    if na: x[:na] *= np.linspace(0, 1, na)
    if nb: x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def align(x, at):
    """shift so the loudest moment sits at `at` s (the engine starts each swing so that point lands mid hit-window)"""
    e = np.convolve(x ** 2, np.ones(240) / 240, 'same'); p = int(np.argmax(e)); d = N(at) - p
    return np.concatenate([np.zeros(d), x]) if d > 0 else x[-d:]


def mix(dur, *layers):
    y = np.zeros(N(dur))
    for x, at, g in layers:
        i = N(at); m = min(len(x), len(y) - i)
        if m > 0: y[i:i + m] += x[:m] * 10 ** (g / 20)
    return y


def cut(x, d): return fade(x[:N(d)], 0.001, d * 0.5)   # first hit of a multi-hit take


def sub(dur=0.6, f0=70, f1=35, tau=0.18): n = N(dur); return sat(sine(glide(n, f0, f1, 0.5), n) * expdec(n, tau, 0.002), 1.4)


def trimtail(x, db=-60):
    e = np.convolve(np.abs(x), np.ones(480) / 480, 'same'); nz = np.nonzero(e > np.max(e) * 10 ** (db / 20))[0]
    return x[:nz[-1] + 1] if len(nz) else x


def loopify(x, xf=0.5):
    nx = N(xf); L = len(x) - nx; out = x[:L].copy(); u = np.linspace(0, 1, nx)
    if x.ndim == 2: u = u[:, None]
    out[:nx] = x[:nx] * np.sqrt(u) + x[L:L + nx] * np.sqrt(1 - u); return out


# ---------------------------------------------------------------- source groups
M = 'medieval-sound-effects-weapon-textures__'; MI = 'medieval-sound-effects-weapon-impacts__'
SWING_FAST = [M + 'Katana_Swing', M + 'Dagger_Swing']
CLASH = [MI + k for k in ['Axe_Norse_Sword_Blade_on_Blade', 'Axe_Sabre_Blade_on_Blade', 'Dagger_Katana_Blade_on_Blade', 'Dagger_Norse_Sword_Blade_on_Blade',
                          'Seax_Katana_Blade_on_Blade', 'Seax_Norse_Sword_Blade_on_Blade', 'Spear_Katana_Blade_on_Blade', 'Mace_Norse_Sword_Blade', 'Mace_Katana_Blade']]
TOWEL = [f'40-wet-towel-clubpoundhitattack-sounds__wet_towel_on_body-{i:02d}' for i in range(1, 41)]
WETBR = [f'fleshy-bone-breaksnap-sfx__Wet_Break_{i}' for i in range(1, 11)]
SPLAT = [f'8-wet-squish-slurp-impacts__impactsplat0{i}.mp3' for i in range(1, 9)]
PUNCH = [f'37-hitspunches__hit{i:02d}.mp3' for i in range(1, 38)]
METALHIT = ['hit-sounds__Metal_Hit', 'hit-sounds__Metal_Hit_1', 'hit-sounds__Metal_Hit_2', 'hit-sounds__Metal_Hit_4', 'hit-sounds__Metal_Hit_5', 'hit-sounds__Metal_Hit_6']
SHIELD = [f'10-impactshield-blocks__impact.{i}' for i in range(1, 11)]
STONE = [f'fantozzis-footsteps-grasssand-stone__Fantozzi-Stone{s}{i}' for s in 'LR' for i in (1, 2, 3)]
BOOT = [f'fantasy-weapons-and-apparel-sfx-library__boots-leather-step-0{i}' for i in range(1, 5)]
BOOTJ = [f'fantasy-weapons-and-apparel-sfx-library__boots-leather-jump-0{i}' for i in range(1, 4)]
ARMOR = ['footsteps-leather-cloth-armor__step_metal', 'footsteps-leather-cloth-armor__step_metal_2', 'footsteps-leather-cloth-armor__step_metal_3', 'footsteps-leather-cloth-armor__step_metal_4']
BUCKLE = [f'fantasy-weapons-and-apparel-sfx-library__belt-buckle-0{i}' for i in range(1, 6)]
SQUEEZE = [f'fantasy-weapons-and-apparel-sfx-library__sheath-squeeze-0{i}' for i in range(1, 6)]
SWISH = [f'swishes-sound-pack__swish-{i}' for i in range(1, 14)] + ['battle-sound-effects__swish_2', 'battle-sound-effects__swish_3', 'battle-sound-effects__swish_4']
FIRESTAFF = [f'fire-staff-sound-effects__LEGIT_FIR_Fire_Staff_{i}-Audio' for i in (1, 3, 7, 9)]
EXPL_S = ['explosions-4__explosion2', 'explosions-4__explosions4', 'explosion-0__explosion', 'explosion-8__explosion_1']
CURE = [f'cure-magic__Cure{i}' for i in range(1, 9)]
ICE = ['ice-breakingshattering__LedasLuzta', 'ice-breakingshattering__LedasLuzta2', 'ice-breakingshattering__LedasLuzta33', 'ice-breakingshattering__LedasLuzta4', 'ice-breakingshattering__LedasLuzta5']
E = 'electricity-game-sound-pack__'
FIRE1, FIRE2 = 'fire-crackling__fire-1', 'fire-crackling__fire-1_0'
FB = 'fireball-1__105016__julien-matthey__jm-fx-fireball-01'
def THUNDER(): return lp(seg('rain-long-thunder__rain-thunder', 20.9 + R(0, 0.3), 27.5), 5000)
def FIRELOOP(): return np.concatenate([seg(FIRE1, 0, 2.87), seg(FIRE2, 0, 3.59)])
def swing_fast(semis): return pitch(take(pick(SWING_FAST), pre=0.02, post=0.05), semis)


# ================================================================== COMBAT
def sw_dual():
    a = align(swing_fast(R(1, 3.5)), 0.16); b = align(swing_fast(R(3, 5.5)), 0.16 + R(0.035, 0.06)); s = align(take(pick(SWISH)), 0.16)
    return mix(0.42, (nrm(a), 0, 0), (nrm(b), 0, -5), (hp(nrm(s), 1500), 0, -12))


def sw_dual_heavy():
    a = align(pitch(take(M + 'Dagger_Swing', pre=0.02, post=0.05), R(0, 1.5)), 0.22); b = align(swing_fast(R(2, 4)), 0.22 + R(0.04, 0.07))
    return mix(0.55, (nrm(a), 0, 0), (nrm(b), 0, -4), (align(sub(0.4, 90, 50, 0.1), 0.22), 0, -16))


def sw_gs():
    a = align(pitch(take(M + 'Axe_Swing', pre=0.03, post=0.08), R(-2.5, -0.5)), 0.27)
    b = align(pitch(take(M + 'Seax_Swing', pre=0.02, post=0.05), R(-3, -1)), 0.27)
    return mix(0.7, (nrm(a), 0, 0), (nrm(b), 0, -6), (align(sub(0.5, 80, 40, 0.12), 0.27), 0, -14))


def sw_gs_heavy():
    a = align(pitch(take(M + 'Axe_Swing', pre=0.03, post=0.1), R(-5, -3.5)), 0.36)
    b = align(pitch(take('air-woosh-move__air_move'), R(-4, -2)), 0.36)
    return mix(0.85, (nrm(a), 0, 0), (nrm(b), 0, -7), (align(sub(0.6, 70, 32, 0.16), 0.36), 0, -11))


def sw_fire():
    a = take(pick(FIRESTAFF))[:N(0.6)]
    return fade(mix(0.65, (nrm(hp(a, 150)), 0.0, 0), (nrm(take('catching-fire__flame_0')), 0.05, -5)), 0.005, 0.12)


def hit_flesh():
    body = take(pick(TOWEL)); wet = hp(cut(take(pick(WETBR)), 0.22), 400); edge = hp(take(M + 'Dagger_Draw_Fast')[:N(0.09)], 2500)
    return fade(mix(0.7, (nrm(body), 0, 0), (nrm(wet), 0.004, -6), (nrm(fade(edge, 0.001, 0.04)), 0, -10), (nrm(cut(take(pick(PUNCH)), 0.3)), 0.002, -9)), 0.001, 0.1)


def hit_armor():
    c = take(pick(CLASH), post=0.25); m = cut(take(pick(METALHIT)), 0.35); s = cut(take(pick(SHIELD)), 0.3)
    return fade(mix(1.1, (nrm(c), 0, 0), (nrm(lp(m, 6000)), 0.003, -7), (nrm(s), 0, -8), (nrm(take(pick(TOWEL))), 0, -10)), 0.001, 0.25)


def hit_heavy():
    return fade(mix(1.0, (nrm(take(pick(TOWEL))), 0, -1), (nrm(take(pick(PUNCH))), 0, -3), (nrm(hp(cut(take(pick(WETBR)), 0.22), 300)), 0.005, -6),
                    (nrm(take('5-break-crunch-impacts__impactcrunch0%d.mp3' % int(R(1, 6)))), 0, -8), (sub(0.7, 85, 35, 0.15), 0, -6)), 0.001, 0.2)


def wave_launch():
    f = take(pick(FIRESTAFF))[:N(0.7)]
    return fade(mix(0.8, (nrm(f), 0, 0), (nrm(align(swing_fast(R(-2, 0)), 0.12)), 0, -4), (nrm(take('electricity-sound-effects-0__spark')), 0.02, -12)), 0.002, 0.15)


def wave_hit():
    return fade(mix(0.9, (hit_flesh(), 0, -3), (nrm(take(pick(EXPL_S))), 0, -5), (nrm(take('catching-fire__flame_0')), 0.02, -8)), 0.001, 0.2)


def cx_explode():
    return fade(mix(1.6, (nrm(take(pick(EXPL_S))), 0, 0), (nrm(take('explosions-4__explosion3')), 0, -5), (nrm(seg(FIRE1, R(0, 1), 2.8)), 0.05, -14), (sub(0.8, 80, 30, 0.2), 0, -8)), 0.001, 0.3)


def scorch(): return fade(mix(1.6, (nrm(seg(FIRE2, R(0, 1.5), 3.5)), 0, -2), (nrm(take('catching-fire__flame_0')), 0, -4)), 0.02, 0.6)
def frost(): return fade(mix(1.3, (nrm(take('ice-spells__ice')), 0, -2), (nrm(hp(take(pick(ICE)), 2000)), 0.05, -8)), 0.01, 0.4)
def blood(): return fade(mix(0.5, (nrm(take(pick(SPLAT))[:N(0.4)]), 0, 0), (nrm(take(pick(TOWEL))), 0, -10)), 0.002, 0.15)


# ---------------------------------------------------------------- foley / locomotion
def foot_walk(): return fade(mix(0.4, (nrm(take(pick(STONE))), 0, 0), (nrm(lp(take(pick(BOOT)), 5000)), 0, -9)), 0.001, 0.08)
def foot_run(): return fade(mix(0.4, (nrm(take(pick(STONE))), 0, 0), (nrm(take(pick(ARMOR))), 0.005, -7), (nrm(take(pick(BOOT))), 0, -10)), 0.001, 0.08)
def foot_scuff(): return fade(mix(0.5, (nrm(take('different-steps-on-wood-stone-leaves-gravel-and-mud__gravel')), 0, -1), (nrm(take(pick(STONE))), 0.03, -4)), 0.002, 0.1)
def land(): return fade(mix(0.7, (nrm(take(pick(BOOTJ))), 0, 0), (nrm(take(pick(STONE))), 0.01, -3), (nrm(take(pick(ARMOR))), 0.015, -6), (sub(0.3, 100, 45, 0.06), 0, -12)), 0.001, 0.1)


def roll():
    return fade(mix(1.0, (nrm(align(take(pick(SWISH)), 0.08)), 0, -6), (nrm(take(pick(BOOTJ))), 0.16, 0), (nrm(take(pick(SQUEEZE))[:N(0.4)]), 0.14, -9),
                    (nrm(take(pick(BUCKLE))), 0.18, -9), (nrm(take(pick(ARMOR))), 0.2, -7), (nrm(take(pick(STONE))), 0.62, -3), (nrm(take(pick(STONE))), 0.74, -5)), 0.002, 0.1)


def backstep():
    return fade(mix(0.6, (nrm(align(take(pick(SWISH)), 0.08)), 0, -5), (nrm(take(pick(BOOT))), 0.18, -1), (nrm(take(pick(STONE))), 0.21, -3), (nrm(take(pick(BUCKLE))), 0.19, -11), (nrm(take(pick(STONE))), 0.34, -5)), 0.002, 0.08)


def sidestep():
    return fade(mix(0.55, (nrm(align(take(pick(SWISH)), 0.09)), 0, -5), (nrm(take(pick(BOOT))), 0.12, -2), (nrm(take(pick(ARMOR))), 0.13, -9), (nrm(take(pick(STONE))), 0.3, -3)), 0.002, 0.08)


def bz_dash():
    return fade(mix(1.0, (nrm(pitch(take('air-woosh-move__air_move'), R(-1, 1))), 0, 0), (nrm(take(FB)[:N(0.9)]), 0, -3),
                    (nrm(take('catching-fire__flame_0')), 0.05, -6), (sub(0.4, 80, 35, 0.1), 0, -10), (nrm(take(pick(STONE))), 0.55, -6)), 0.002, 0.2)


def r_dash(): return fade(mix(0.75, (nrm(pitch(take('air-woosh-move__air_move'), R(2, 4))), 0, -2), (nrm(align(swing_fast(R(0, 2)), 0.18)), 0, 0), (nrm(take(E + 'teleport_1')), 0.12, -12)), 0.002, 0.15)
def swap_rip(): return fade(mix(0.9, (nrm(take(M + 'Sabre_Draw_Fast')), 0, 0), (nrm(take(M + 'Dagger_Draw_Fast')), 0.05, -3), (nrm(take(pick(CLASH))), 0.07, -8)), 0.002, 0.2)
def swap_snap(): return fade(mix(1.0, (nrm(align(swing_fast(0), 0.1)), 0, -8), (nrm(take(pick(CLASH), post=0.3)), 0.13, 0), (nrm(take(pick(BUCKLE))), 0.15, -8), (nrm(cut(take(pick(METALHIT)), 0.35)), 0.14, -9)), 0.002, 0.3)
def stance(): return fade(nrm(take(M + 'Katana_Draw_Fast')), 0.002, 0.1)


def hurt(heavy=False):
    L = [(nrm(take(pick(PUNCH))), 0, 0), (nrm(take(pick(TOWEL))), 0, -4), (nrm(take(pick(ARMOR))), 0.01, -6), (nrm(take(pick(BUCKLE))), 0.02, -10)]
    if heavy: L += [(nrm(cut(take('hit-sounds__Hard_Hits'), 0.3)), 0, -4), (nrm(hp(cut(take(pick(WETBR)), 0.22), 300)), 0.005, -8), (sub(0.6, 80, 32, 0.14), 0, -8)]
    return fade(mix(0.8, *L), 0.001, 0.2)


def burn_tick(): return fade(mix(0.45, (nrm(take('catching-fire__flame_0')), 0, 0), (nrm(take('electricity-sound-effects-0__spark')), 0, -10)), 0.002, 0.1)


def player_death():
    return fade(mix(2.2, (hurt(True), 0, 0), (nrm(pitch(take(pick(BOOTJ)), -3)), 0.55, 0), (nrm(take(pick(ARMOR))), 0.57, -4),
                    (nrm(cut(take(pick(METALHIT)), 0.4)), 0.9, -6), (nrm(cut(take(pick(METALHIT)), 0.4)), 1.05, -9), (sub(0.5, 80, 35, 0.12), 0.55, -8)), 0.001, 0.4)


# ---------------------------------------------------------------- big arts / spells
def charge_start(): return fade(nrm(seg(E + 'chargestart', 0, 1.4)), 0.01, 0.2)
def charge_loop(): return loopify(nrm(seg(E + 'snaploop', 0, 4.9)) * 0.8 + 0.5 * nrm(np.resize(seg(FIRE1, 0, 2.8), N(4.9))), 0.6)


def tier(k):
    L = [(nrm(seg(E + 'powerup', 0, 1.2)), 0, -4 if k == 1 else -6), (nrm(pitch(take('4-metal-dingsrings__ding.1'), -7 if k == 1 else -12)), 0.25, -3),
         (nrm(take(E + 'shieldhit')), 0.25, -2), (sub(1.0, 70, 30, 0.3), 0.25, -6)]
    if k == 2: L += [(nrm(take('earth-element-magic-spell__Earth_Element_Magic_Spell_0')), 0.2, -4)]
    return fade(mix(2.2, *L), 0.002, 0.4)


def splitter_impact(t):
    L = [(nrm(take('breaking-rock__rock_break_0')), 0, -2), (nrm(take('5-break-crunch-impacts__impactcrunch0%d.mp3' % int(R(1, 6)))), 0, -4), (sub(1.4, 75, 25, 0.35 + 0.15 * t), 0, -3)]
    if t == 0: L += [(nrm(take('explosions-4__explosion3')), 0, -1)]
    if t >= 1: L += [(nrm(take('chunky-explosion__Chunky_Explosion')), 0, 0), (nrm(take(pick(CLASH))), 0, -8)]
    if t == 2: L += [(nrm(take('cave-in__cave_in_-_starninjas_0')), 0.15, -3), (nrm(take(E + 'deathboom')), 0, -3), (nrm(take('cannon-hit__cannon_hit_0')), 0, -6)]
    return fade(mix([2.2, 3.2, 4.4][t], *L), 0.001, 0.6)


def ice_lance():
    return fade(mix(1.6, (nrm(take('freeze-spell-0__freeze')), 0, 0), (nrm(take('ice-spells__coldsnap')), 0, -3), (nrm(take(pick(ICE))), 0.05, -6),
                    (nrm(align(swing_fast(-1), 0.12)), 0, -6)), 0.002, 0.3)


def ice_impact(): return fade(mix(1.1, (nrm(take(pick(ICE))), 0, 0), (nrm(take('ice-spells__ice')), 0, -5), (nrm(take(pick(TOWEL))), 0, -10)), 0.001, 0.25)
def bz_gather(): return fade(mix(0.75, (nrm(take('3-dark-magic-spells__fout-03')[:N(0.75)]), 0, 0), (nrm(seg('heartbeat-sounds__heartbeat_slow_0', 0, 0.5)), 0.2, -4)), 0.03, 0.01)


def bz_nova(enter):
    if enter:
        return fade(mix(3.4, (nrm(take('chunky-explosion__Chunky_Explosion')), 0, 0), (nrm(take(FB)), 0, -4), (nrm(take('3-dark-magic-spells__fout-01')), 0, -4),
                        (nrm(take(E + 'deathboom')), 0, -4), (nrm(seg(FIRE2, 0, 3)), 0.2, -10)), 0.001, 0.6)
    return fade(mix(2.4, (nrm(take('explosion-somewhere-far__explosion_somewhere_far')), 0, 0), (nrm(take('3-dark-magic-spells__fout-02')), 0, -4), (nrm(seg(FIRE1, 0, 2)), 0.1, -12)), 0.001, 0.5)


def heart(): return fade(seg('heartbeat-sounds__heartbeat_slow_0', 0, 0.886), 0.001, 0.01)
def bz_burn(): return loopify(nrm(FIRELOOP()), 0.5)
def bz_ready(): return fade(mix(2.0, (nrm(take('3-dark-magic-spells__fout-02')), 0, 0), (nrm(pitch(take('4-metal-dingsrings__ding.2'), -12)), 0.1, -6), (nrm(take(E + 'shieldhit')), 0.1, -6)), 0.002, 0.5)
def ghost_loop(): return loopify(nrm(lp(np.resize(take('ghost-breath__ghostbreath'), N(7)), 2500)) * 0.7 + nrm(np.resize(seg(FIRE1, 0, 2.87), N(7))) * 0.35, 0.8)
def flame_wall(): f = FIRELOOP(); return loopify(nrm(f) + 0.4 * nrm(lp(np.roll(f, N(1.7)), 400)), 0.5)


# ---------------------------------------------------------------- the Arbiter
def boss_step(run=False):
    return fade(mix(0.8, (nrm(take('mech-stomp-step-sound__stomp')), 0, 0), (nrm(pitch(take(pick(STONE)), R(-6, -4))), 0, -3), (nrm(pitch(take(pick(ARMOR)), -3)), 0.01, -6 if run else -9),
                    (sub(0.4, 70, 35, 0.08), 0, -8)), 0.001, 0.15)


def wing_flap():
    x = pitch(take('large-wings-flap__wings_flap_large'), R(-3, 0)) if R() < 0.7 else take('dragon-flap-0__dragonflap')[:N(0.9)]
    return fade(nrm(x), 0.005, 0.1)


def boss_swing():
    a = align(pitch(take(M + 'Axe_Swing', pre=0.03, post=0.1), R(-6, -4)), 0.3)
    return mix(0.8, (nrm(a), 0, 0), (align(nrm(swing_fast(R(-4, -2))), 0.3), 0, -7), (nrm(take('electricity-sound-effects-0__spark')), 0.25, -14), (align(sub(0.5, 70, 35, 0.12), 0.3), 0, -12))


def boss_thrust():
    a = align(pitch(take(M + 'Dagger_Swing', pre=0.02, post=0.05), R(-5, -3)), 0.25)
    return mix(0.6, (nrm(a), 0, 0), (nrm(take('electricity-sound-effects-0__spark')), 0.2, -14), (align(sub(0.4, 80, 40, 0.1), 0.25), 0, -12))


def boss_slam():
    return fade(mix(3.0, (nrm(take('cannon-hit__cannon_hit_0')[:N(2.8)]), 0, 0), (nrm(take('explosions-4__explosion3')), 0, -3), (nrm(take(E + 'hit')), 0, -6),
                    (nrm(pitch(take('bell-dingschimes__bell_ding3'), -5)), 0.02, -12), (sub(1.0, 70, 28, 0.25), 0, -5)), 0.001, 0.5)


def boss_dive(): return fade(mix(1.2, (nrm(pitch(take('air-woosh-move__air_move'), -4)), 0, 0), (nrm(pitch(take(M + 'Axe_Swing'), -6)), 0.2, -4), (nrm(seg(E + 'snaploop', 0, 0.9)), 0.1, -12)), 0.01, 0.2)
def spear_throw(): return fade(mix(1.0, (nrm(align(pitch(take(M + 'Axe_Swing'), -3), 0.25)), 0, 0), (nrm(take('spell-sounds__electricspell2')[:N(0.8)]), 0.05, -5)), 0.002, 0.2)


def holy_strike(big=False):
    L = [(nrm(take(E + 'hit')), 0, 0), (nrm(take(pick(EXPL_S))), 0, -4), (nrm(THUNDER()), 0, -2 if big else -6)]
    if big: L += [(nrm(take('chunky-explosion__Chunky_Explosion')), 0, -2), (nrm(pitch(take('bell-dingschimes__bell_ding1'), -7)), 0.02, -10), (sub(1.2, 70, 25, 0.3), 0, -6)]
    return fade(mix(3.4 if big else 2.6, *L), 0.001, 0.6)


def sigil(): return fade(nrm(take(pick(CURE))), 0.005, 0.2)
def boss_cast(): return fade(mix(1.8, (nrm(take(pick(CURE))), 0, 0), (nrm(take('spell-sounds__electricspell')[:N(1.6)]), 0.1, -6)), 0.01, 0.3)
def ire_gather(): return fade(mix(2.2, (nrm(seg(E + 'charge', 0, 2.2)), 0, 0), (nrm(take(pick(CURE))), 0.6, -6)), 0.05, 0.02)
def ire_fire(): return fade(mix(2.2, (nrm(take('explosions-4__explosion1_0')), 0, 0), (nrm(take(E + 'hit')), 0, -3), (nrm(pitch(take('bell-dingschimes__bell_ding2'), -5)), 0, -10), (sub(1.0, 80, 30, 0.25), 0, -6)), 0.001, 0.4)
def ire_loop(): return loopify(nrm(seg(E + 'snaploop', 0, 4.9)) + 0.6 * nrm(seg(E + 'turbo', 1.0, 5.9)) + 0.5 * nrm(np.resize(seg(FIRE2, 0, 3.59), N(4.9))), 0.6)
def ire_end(): return fade(nrm(seg(E + 'powerdown', 0, 1.8)), 0.005, 0.4)
def rf_ignite(): return fade(mix(2.4, (nrm(take(FB)), 0, 0), (nrm(take('catching-fire__flame_0')), 0.05, -3), (nrm(pitch(take('bell-dingschimes__bell_ding4'), -3)), 0.25, -9), (nrm(seg(FIRE1, 0, 2)), 0.3, -8)), 0.002, 0.4)
def rf_loop(): f = FIRELOOP(); return loopify(nrm(f) + 0.25 * nrm(np.resize(seg(E + 'snaploop', 0, 4.9), len(f))), 0.5)
def blink_out(): return fade(mix(1.3, (nrm(take('teleport-spell__teleport')), 0, 0), (nrm(take(E + 'teleport_1')), 0.9, -4)), 0.005, 0.15)
def phase_rise(): return fade(mix(1.8, (nrm(seg(E + 'recharge', 0, 1.8)), 0, 0), (nrm(take('earth-element-magic-spell__Earth_Element_Magic_Spell_3')), 0, -4)), 0.05, 0.02)


def phase_ascend():
    return fade(mix(5.0, (nrm(take(E + 'deathboom')), 0, 0), (nrm(THUNDER()), 0, -2), (nrm(take('chunky-explosion__Chunky_Explosion')), 0, -2),
                    (nrm(pitch(take('bell-dingschimes__bell_ding1'), -7)), 0.02, -8), (nrm(pitch(take('4-metal-dingsrings__ding.1'), -12)), 0.02, -8)), 0.001, 0.8)


def boss_flinch(): return fade(mix(0.9, (nrm(cut(take(pick(METALHIT)), 0.45)), 0, 0), (nrm(take(pick(BUCKLE))), 0, -6), (nrm(take(pick(ARMOR))), 0.02, -5), (nrm(take('large-wings-flap__wings_flap_large')), 0.03, -9)), 0.001, 0.2)
def boss_knockdown(): return fade(mix(2.4, (boss_flinch(), 0, -2), (nrm(cut(take('hit-sounds__Hard_Metal_Hits'), 0.6)), 0.5, 0), (nrm(take('mech-stomp-step-sound__stomp')), 0.55, -2), (sub(1.0, 70, 28, 0.25), 0.55, -5)), 0.001, 0.5)


def boss_death():
    return fade(mix(7.0, (boss_knockdown(), 0, -2), (nrm(take(E + 'deathboom')), 0.3, -2), (nrm(take('3-dark-magic-spells__fout-01')), 0.2, -8),
                    (nrm(pitch(take('bell-dingschimes__bell_ding4'), -5)), 1.0, -8), (nrm(pitch(take('bell-dingschimes__bell_ding3'), -7)), 2.0, -10)), 0.001, 1.0)


def boss_dissolve(): return fade(mix(4.5, (nrm(take('fantasy-magic-spell__fantasy_magic_button_1')), 0, -2), (nrm(take(pick(CURE))), 0.8, -4), (nrm(take(pick(CURE))), 2.0, -6)), 0.05, 0.8)
def boss_intro(): return fade(mix(2.1, (nrm(seg(E + 'charge', 0, 2.1)), 0, 0), (nrm(take(pick(CURE))), 0.3, -4)), 0.1, 0.01)


def boss_land():
    return fade(mix(4.5, (nrm(take('chunky-explosion__Chunky_Explosion')), 0, 0), (nrm(take('cannon-hit__cannon_hit_0')), 0, -3), (nrm(THUNDER()), 0, -3),
                    (nrm(pitch(take('bell-dingschimes__bell_ding1'), -7)), 0.02, -9), (sub(1.5, 70, 22, 0.4), 0, -5)), 0.001, 0.8)


# ---------------------------------------------------------------- UI / ambience
def ui_died():
    x = fade(mix(5.0, (nrm(take(E + 'deathboom')), 0.8, 0), (nrm(pitch(take('bell-dingschimes__bell_ding4'), -12)), 0.85, -6), (nrm(take('dark-ambiences__ambience-1')), 0, -10)), 0.01, 0.8)
    return np.stack([x, x], 1)


def ui_felled():
    x = fade(mix(6.0, (nrm(pitch(take('4-metal-dingsrings__ding.1'), -5)), 0, 0), (nrm(pitch(take('bell-dingschimes__bell_ding1'), -5)), 0.02, -4), (nrm(take(E + 'deathboom')), 0, -8)), 0.001, 1.0)
    return np.stack([x, np.roll(x, N(0.011))], 1)


def amb_temple():
    d = F('loopable-dungeon-ambience__dungeon_ambient_1_0'); w = lp(F('wind__Wind'), 3000)
    L = nrm(d[N(10):N(40)]) + 0.25 * nrm(np.resize(w, N(30))); Rr = nrm(d[N(50):N(80)]) + 0.25 * nrm(np.resize(np.roll(w, N(1.3)), N(30)))
    return loopify(np.stack([L, Rr], 1), 2.0)


def drip():
    x = F('dripping-water-loop__atmosbasement.mp3_'); e = np.abs(hp(x, 1500))
    i = int(R(1, 18) * SR); j = i + int(np.argmax(e[i:i + SR])); return fade(x[max(0, j - N(0.01)):j + N(0.35)], 0.002, 0.1)


def brazier(): return loopify(nrm(FIRELOOP()), 0.5)


def amb_sanctum():
    s = old('amb_sanctum'); f = nrm(lp(np.resize(FIRELOOP(), len(s)), 2500)); fs = np.stack([f, np.roll(f, N(2.0))], 1)
    return s + 0.35 * fs * rms(s) / (rms(fs) + 1e-9)


SOUNDS = {
    'sw_dual': (sw_dual, 6, -2), 'sw_dual_heavy': (sw_dual_heavy, 4, -1.5), 'sw_gs': (sw_gs, 5, -1.5), 'sw_gs_heavy': (sw_gs_heavy, 4, -1), 'sw_fire': (sw_fire, 4, -4),
    'hit_flesh': (hit_flesh, 6, -1), 'hit_armor': (hit_armor, 6, -1), 'hit_heavy': (hit_heavy, 4, -0.5),
    'wave_launch': (wave_launch, 4, -2), 'wave_hit': (wave_hit, 3, -2), 'cx_explode': (cx_explode, 3, -0.5), 'scorch': (scorch, 2, -8), 'frost': (frost, 2, -8), 'blood': (blood, 6, -8),
    'foot_walk': (foot_walk, 8, -6), 'foot_run': (foot_run, 8, -4), 'foot_scuff': (foot_scuff, 3, -8), 'land': (land, 3, -3), 'roll': (roll, 3, -3), 'backstep': (backstep, 3, -4), 'sidestep': (sidestep, 3, -4),
    'bz_dash': (bz_dash, 3, -1.5), 'r_dash': (r_dash, 2, -1.5), 'swap_rip': (swap_rip, 2, -2), 'swap_snap': (swap_snap, 2, -2), 'stance': (stance, 3, -5),
    'hurt': (lambda: hurt(False), 4, -1.5), 'hurt_heavy': (lambda: hurt(True), 3, -0.5), 'burn_tick': (burn_tick, 3, -6), 'player_death': (player_death, 1, -0.5),
    'charge_start': (charge_start, 1, -3), 'charge_loop': (charge_loop, 1, -5), 'tier1': (lambda: tier(1), 1, -1), 'tier2': (lambda: tier(2), 1, -0.5),
    'splitter_impact0': (lambda: splitter_impact(0), 1, -0.3), 'splitter_impact1': (lambda: splitter_impact(1), 1, -0.3), 'splitter_impact2': (lambda: splitter_impact(2), 1, -0.3),
    'ice_lance': (ice_lance, 2, -1), 'ice_impact': (ice_impact, 2, -2),
    'bz_gather': (bz_gather, 1, -2), 'bz_enter': (lambda: bz_nova(True), 1, -0.3), 'bz_exit': (lambda: bz_nova(False), 1, -1), 'bz_heart': (heart, 1, -3),
    'bz_burn': (bz_burn, 1, -6), 'bz_ready': (bz_ready, 1, -2), 'ghost_loop': (ghost_loop, 1, -8), 'flame_wall': (flame_wall, 1, -4),
    'boss_step': (lambda: boss_step(False), 6, -3), 'boss_step_run': (lambda: boss_step(True), 4, -2), 'wing_flap': (wing_flap, 5, -3),
    'boss_swing': (boss_swing, 5, -1.5), 'boss_thrust': (boss_thrust, 4, -1.5), 'boss_slam': (boss_slam, 2, -0.5), 'boss_dive': (boss_dive, 2, -1),
    'spear_throw': (spear_throw, 2, -1.5), 'holy_strike': (lambda: holy_strike(False), 5, -0.8), 'holy_detonate': (lambda: holy_strike(True), 2, -0.3),
    'sigil': (sigil, 4, -6), 'boss_cast': (boss_cast, 2, -3), 'ire_gather': (ire_gather, 1, -2), 'ire_fire': (ire_fire, 1, -0.5), 'ire_loop': (ire_loop, 1, -3), 'ire_end': (ire_end, 1, -3),
    'rf_ignite': (rf_ignite, 1, -1), 'rf_loop': (rf_loop, 1, -5), 'blink_out': (blink_out, 1, -2), 'phase_rise': (phase_rise, 1, -2), 'phase_ascend': (phase_ascend, 1, -0.3),
    'boss_flinch': (boss_flinch, 3, -2), 'boss_knockdown': (boss_knockdown, 1, -0.5), 'boss_death': (boss_death, 1, -0.5), 'boss_dissolve': (boss_dissolve, 1, -4),
    'boss_intro': (boss_intro, 1, -2), 'boss_land': (boss_land, 1, -0.3),
    'ui_died': (ui_died, 1, -1), 'ui_felled': (ui_felled, 1, -1),
    'amb_sanctum': (amb_sanctum, 1, -8), 'brazier': (brazier, 1, -6),
}
LOOPS = {'charge_loop', 'bz_burn', 'ghost_loop', 'flame_wall', 'ire_loop', 'rf_loop', 'amb_sanctum', 'brazier'}
KEEP = ['ui_lock', 'ui_unlock', 'ui_click', 'amb_wrath']   # kept from v1 (Kenney UI ticks with tones; phase-two drone)

# ================================================================== v3 additions (current build: jump, blade buff, rift, beam, debris, ragdoll, UI, terrace, transformation)
WOOD = ['hit-sounds__Wood_Hits', 'hit-sounds__Wood_Hits_1', 'hit-sounds__Wood_Hits_2']
CRUNCH = ['5-break-crunch-impacts__impactcrunch0%d.mp3' % i for i in range(1, 6)]
MAGIC = ['magic-spell-sfx__magical_%s' % k for k in ['1_0', '2', '3', '4', '5', '6_0', '7_0']]


def am(x, rate=18.0, depth=0.7):   # irregular amplitude flutter (sizzle / spit)
    n = len(x); k = max(4, int(n / SR * rate)); env = np.interp(np.arange(n), np.linspace(0, n, k), rng.uniform(1 - depth, 1, k)) ** 2
    return x * env


def sizzle_bed(dur):   # skin / fat sizzling: the fire recordings' crackle band only, fluttering, plus the flame flare's hiss
    f = np.resize(np.concatenate([seg(FIRE1, 0, 2.87), seg(FIRE2, 0, 3.59)]), N(dur)); f = np.roll(f, int(R(0, len(f))))
    h = am(hp(f, 2800), 26, 0.85); fl = np.resize(hp(take('catching-fire__flame_0'), 1800), N(dur))
    return nrm(h) + 0.25 * nrm(am(fl, 9, 0.6))


def hit_dummy():   # blade into a padded leather dummy on a wooden post: thump + edge + a little wood knock
    body = take(pick(TOWEL)); edge = hp(take(M + 'Dagger_Draw_Fast')[:N(0.09)], 2500); wood = cut(take(pick(WOOD)), 0.25)
    return fade(mix(0.7, (nrm(body), 0, 0), (nrm(fade(edge, 0.001, 0.04)), 0, -8), (nrm(lp(wood, 4000)), 0.004, -9), (nrm(cut(take(pick(PUNCH)), 0.3)), 0.002, -8)), 0.001, 0.12)


def hit_bone():   # a heavy blow that cracks bone under armour
    return fade(mix(0.9, (nrm(cut(take(pick(WETBR)), 0.35)), 0, 0), (nrm(take(pick(CRUNCH))[:N(0.5)]), 0, -5), (nrm(take(pick(TOWEL))), 0, -6), (sub(0.4, 90, 45, 0.08), 0, -10)), 0.001, 0.15)


def jump():   # take-off: boots push off stone, armour + cloth lift, a short body whoosh
    return fade(mix(0.7, (nrm(take(pick(BOOTJ))), 0, 0), (nrm(take(pick(STONE))), 0.0, -4), (nrm(take(pick(ARMOR))), 0.02, -7), (nrm(take(pick(BUCKLE))), 0.04, -11),
                    (nrm(align(pitch(take(pick(SWISH)), R(-3, -1)), 0.12)), 0.03, -9)), 0.001, 0.12)


def land_heavy():   # landing from a jump: both boots + armour settle + sub
    return fade(mix(0.8, (land(), 0, 0), (nrm(take(pick(STONE))), 0.045, -4), (nrm(take(pick(ARMOR))), 0.06, -6), (sub(0.35, 90, 40, 0.07), 0, -8)), 0.001, 0.12)


def buff(frost):   # blade imbue: a gathering then the element washing down the steel
    ring = nrm(take(M + 'Katana_Draw_Fast'))
    if frost:
        L = [(nrm(take('ice-spells__coldsnap')[:N(1.6)]), 0, 0), (nrm(seg('freeze-spell-0__freeze', 0, 1.6)), 0.05, -3), (nrm(hp(take(pick(ICE)), 2500)), 0.35, -10), (ring, 0.3, -9),
             (nrm(take(pick(MAGIC))), 0, -10)]
    else:
        L = [(nrm(take(FB)[:N(1.5)]), 0, 0), (nrm(take('catching-fire__flame_0')), 0.25, -2), (nrm(take(pick(FIRESTAFF))[:N(1.2)]), 0.05, -5), (ring, 0.3, -9), (nrm(seg(FIRE1, R(0, 1), 2.6)), 0.3, -10)]
    return fade(mix(1.8, *L), 0.01, 0.4)


def buff_loop(frost):   # the coated blade: quiet crackle of frost / flame (loop)
    if frost: x = nrm(lp(np.resize(seg('ice-spells__coldsnap', 0.6, 2.6), N(5.0)), 7000)) * 0.6 + 0.4 * nrm(am(hp(np.resize(seg(FIRE2, 0, 3.59), N(5.0)), 4000), 14, 0.8))
    else: x = nrm(FIRELOOP()[:N(5.0)]) + 0.3 * nrm(am(hp(np.resize(take('catching-fire__flame_0'), N(5.0)), 1500), 8, 0.7))
    return loopify(x, 0.6)


def rift_loop():   # World Splitter's travelling rend: stone grinding + fire roaring + low rumble (loop)
    c = F('cave-in__cave_in_-_starninjas_0'); g = np.resize(c[N(0.3):N(3.9)], N(5.0)); f = FIRELOOP()[:N(5.0)]
    cr = np.concatenate([take(pick(CRUNCH)) for _ in range(8)]); cr = np.resize(cr, N(5.0))
    return loopify(nrm(lp(g, 3500)) + 0.7 * nrm(f) + 0.35 * nrm(am(hp(cr, 600), 10, 0.8)), 0.6)


def rift_break():   # the rend biting into a wall / column / step
    return fade(mix(1.4, (nrm(take('breaking-rock__rock_break_0')), 0, 0), (nrm(take(pick(CRUNCH))), 0.02, -3), (nrm(take('catching-fire__flame_0')), 0.03, -6), (nrm(seg('cave-in__cave_in_-_starninjas_0', 0.4, 1.6)), 0.05, -8),
                    (sub(0.5, 80, 35, 0.12), 0, -8)), 0.001, 0.35)


def debris():   # stone chunks raining back down and skittering (after slams / craters)
    L = [(nrm(pitch(take(pick(CRUNCH)), R(2, 5))), R(0, 0.05) + i * R(0.07, 0.16), -3 - i * 1.5) for i in range(5)]
    L += [(nrm(take('different-steps-on-wood-stone-leaves-gravel-and-mud__gravel')), 0.1, -6), (nrm(seg('cave-in__cave_in_-_starninjas_0', 2.6, 4.1)), 0.0, -8)]
    return fade(mix(1.6, *L), 0.002, 0.4)


def crater():   # an attack mark punching into the stone: crack + crunch
    return fade(mix(0.8, (nrm(take('breaking-rock__rock_break_0')), 0, 0), (nrm(pitch(take(pick(CRUNCH)), R(-2, 1))), 0, -4), (sub(0.3, 100, 50, 0.06), 0, -10)), 0.001, 0.2)


def lance_loop():   # the frost lance sustaining: shrieking cold + crystalline crackle + energy (loop)
    a = np.resize(seg('freeze-spell-0__freeze', 0.3, 2.0), N(4.0)); b = np.resize(seg(E + 'snaploop', 0, 4.9), N(4.0))
    c = np.resize(seg('ice-spells__coldsnap', 0.5, 2.5), N(4.0))
    return loopify(nrm(a) + 0.45 * nrm(hp(pitch(np.resize(b, N(6.0)), 5)[:N(4.0)], 900)) + 0.5 * nrm(c), 0.5)


def lance_explode():   # the lance detonating on what it hits: ice burst + blast + shards
    return fade(mix(1.8, (nrm(take(pick(EXPL_S))), 0, -1), (nrm(take(pick(ICE))), 0.0, 0), (nrm(take('ice-spells__ice')), 0.04, -4), (nrm(hp(take(pick(ICE)), 3000)), 0.12, -9), (sub(0.6, 80, 32, 0.14), 0, -6)), 0.001, 0.4)


def body_fall():   # ragdoll: an armoured body hitting stone
    return fade(mix(0.7, (nrm(take(pick(TOWEL))), 0, -2), (nrm(take(pick(ARMOR))), 0.004, 0), (nrm(cut(take(pick(METALHIT)), 0.3)), 0.008, -10), (nrm(take(pick(BUCKLE))), 0.02, -9), (sub(0.3, 90, 45, 0.06), 0, -9)), 0.001, 0.15)


def holy_flash():   # the white-gold flash of the grand slam: a bright shimmer + crack
    return fade(mix(2.0, (nrm(take(E + 'hit')), 0, -2), (nrm(pitch(take('bell-dingschimes__bell_ding2'), -2)), 0, -4), (nrm(take(pick(CURE))), 0.02, -6), (nrm(take('electricity-sound-effects-0__spark')), 0, -6)), 0.001, 0.5)


def ui_warp():   # debug warp: soft dark whoosh into the veil
    return fade(mix(1.6, (nrm(lp(take('teleport-spell__teleport'), 5000)), 0, 0), (nrm(lp(pitch(take('air-woosh-move__air_move'), -3), 3000)), 0, -6)), 0.02, 0.4)


def ui_tick():   # subtle click for HUD toggles (camera / debug / volume)
    x = cut(take(M + 'Dagger_Draw_Fast'), 0.06); return fade(nrm(hp(lp(x, 7000), 900)), 0.001, 0.03)


def amb_terrace():   # open moonlit terrace: night wind gusting over the parapets, stereo (loop)
    a = F('wind__Wind'); b = F('wind__Wind2'); w = F('wind-whoosh-loop__wind_woosh_loop')
    L = lp(np.concatenate([a, b]), 2200); Rr = lp(np.concatenate([b, a]), 2200); ww = lp(np.resize(w, len(L)), 1200)
    L = nrm(L) + 0.35 * nrm(ww); Rr = nrm(Rr) + 0.35 * nrm(np.roll(ww, N(2.1)))
    return loopify(np.stack([L, Rr], 1), 2.0)


# ---- transformation (human -> bone form). Layers named so the transform module can sequence them: audio.play('transform_*')
def tf_burn():   # clothes / hair catching and flaring
    return fade(mix(2.2, (nrm(take('catching-fire__flame_0')), 0, 0), (nrm(take(FB)), 0.05, -2), (nrm(take(pick(FIRESTAFF))[:N(1.6)]), 0.1, -5), (nrm(seg(FIRE1, R(0, 0.8), 2.4)), 0.25, -6)), 0.002, 0.5)


def tf_sizzle(): return loopify(sizzle_bed(5.0), 0.5)   # skin melting (loop)
def tf_sizzle_hit(): return fade(sizzle_bed(1.4), 0.01, 0.6)   # one-shot sizzle burst


def tf_tear():   # flesh tearing / splitting: slowed wet breaks dragged across each other, slurps
    a = pitch(cut(take(pick(WETBR)), 0.5), R(-5, -3)); b = pitch(take(pick(SPLAT)), R(-4, -1)); c = pitch(cut(take(pick(WETBR)), 0.4), R(-2, 0))
    return fade(mix(1.4, (nrm(a), 0, 0), (nrm(b), 0.08, -3), (nrm(c), R(0.2, 0.35), -4), (nrm(take(pick(TOWEL))), 0.02, -9)), 0.002, 0.3)


def tf_gore():   # the skin bursting: a wet explosion and blood slapping onto stone
    L = [(nrm(take(pick(SPLAT))), 0, 0), (nrm(take(pick(SPLAT))), R(0.02, 0.06), -3), (nrm(take(pick(TOWEL))), 0, -3), (nrm(take(pick(EXPL_S))), 0, -10)]
    L += [(nrm(take(pick(SPLAT))[:N(0.4)]), 0.25 + i * R(0.08, 0.15), -6 - i * 2) for i in range(4)]
    return fade(mix(1.6, *L), 0.001, 0.3)


def tf_splash(): return fade(mix(0.6, (nrm(take(pick(SPLAT))[:N(0.45)]), 0, 0), (nrm(lp(take(pick(TOWEL)), 3000)), 0, -12)), 0.002, 0.15)   # blood landing


def tf_bone():   # bone cracking / joints popping as the skeleton bursts out
    L = [(nrm(hp(cut(take(pick(WETBR)), 0.25), 600)), 0, 0), (nrm(pitch(take(pick(CRUNCH))[:N(0.35)], R(3, 6))), 0.01, -5)]
    if R() < 0.6: L += [(nrm(hp(cut(take(pick(WETBR)), 0.2), 900)), R(0.08, 0.2), -4)]
    return fade(mix(0.7, *L), 0.001, 0.15)


def tf_whoosh():   # the final reveal: a vast fire-and-air whoosh
    return fade(mix(2.2, (nrm(pitch(take('air-woosh-move__air_move'), R(-5, -3))), 0, 0), (nrm(take(FB)), 0.1, -3), (nrm(take('3-dark-magic-spells__fout-01')), 0.05, -6), (sub(1.0, 70, 28, 0.3), 0.3, -6)), 0.01, 0.5)


def tf_eyes():   # the eyes bursting into ghost-cyan light: a cold flare + ghostly breath
    return fade(mix(2.4, (nrm(seg('ghost-breath__ghostbreath', 0, 2.2)), 0, -4), (nrm(take('ice-spells__coldsnap')[:N(1.5)]), 0, -2), (nrm(pitch(take('4-metal-dingsrings__ding.3'), -5)), 0, -6),
                    (nrm(take(E + 'shieldhit')), 0, -6), (nrm(take(pick(MAGIC))), 0.05, -8)), 0.003, 0.6)


def tf_scream():   # the agony under it all: distorted breath + dark spell (no voice recordings in the CC0 set - breath is the voice)
    g = pitch(seg('ghost-breath__ghostbreath', 0, 3.3), -4); d = take('3-dark-magic-spells__fout-03')
    return fade(mix(3.4, (nrm(sat(g * 2.5, 1.3)), 0, 0), (nrm(d), 0.2, -4), (nrm(seg('heartbeat-sounds__heartbeat_fast_0', 0, 1.6)), 0, -8)), 0.05, 0.8)


SOUNDS.update({
    'hit_dummy': (hit_dummy, 6, -1), 'hit_bone': (hit_bone, 5, -1), 'jump': (jump, 4, -3), 'land_heavy': (land_heavy, 3, -2),
    'buff_frost': (lambda: buff(True), 2, -1.5), 'buff_flame': (lambda: buff(False), 2, -1.5), 'buff_frost_loop': (lambda: buff_loop(True), 1, -10), 'buff_flame_loop': (lambda: buff_loop(False), 1, -10),
    'rift_loop': (rift_loop, 1, -4), 'rift_break': (rift_break, 3, -1), 'debris': (debris, 4, -3), 'crater': (crater, 4, -2),
    'lance_loop': (lance_loop, 1, -4), 'lance_explode': (lance_explode, 3, -0.5), 'body_fall': (body_fall, 5, -2), 'holy_flash': (holy_flash, 2, -1),
    'ui_warp': (ui_warp, 1, -4), 'ui_tick': (ui_tick, 3, -8), 'amb_terrace': (amb_terrace, 1, -7),
    'transform_burn': (tf_burn, 2, -1), 'transform_sizzle': (tf_sizzle, 1, -5), 'transform_sizzle_hit': (tf_sizzle_hit, 3, -3), 'transform_tear': (tf_tear, 4, -1),
    'transform_gore': (tf_gore, 3, -0.5), 'transform_splash': (tf_splash, 6, -4), 'transform_bone': (tf_bone, 6, -1), 'transform_whoosh': (tf_whoosh, 2, -0.5),
    'transform_eyes': (tf_eyes, 1, -1), 'transform_scream': (tf_scream, 1, -2),
})
LOOPS |= {'buff_frost_loop', 'buff_flame_loop', 'rift_loop', 'lance_loop', 'amb_terrace', 'transform_sizzle'}


if __name__ == '__main__':
    import shutil
    man = {}
    for name, (fn, nv, pk) in SOUNDS.items():
        if ONLY and not name.startswith(ONLY): man[name] = nv; continue
        for v in range(nv):
            rng = np.random.default_rng(zlib.crc32(name.encode()) * 7 + v * 7919); dsp.rng = rng
            x = np.asarray(fn(), float)
            x = hp(x, 30) if x.ndim == 1 else np.stack([hp(x[:, 0], 30), hp(x[:, 1], 30)], 1)
            if name in LOOPS: x = x * (10 ** (pk / 20) * 0.25 / (rms(x) + 1e-9)); x *= min(1.0, 0.95 / (np.max(np.abs(x)) + 1e-9))
            else: x = norm(trimtail(x) if x.ndim == 1 else x, 10 ** (pk / 20))
            write(os.path.join(OUT, f'{name}_{v}.wav'), x)
        man[name] = nv; print(name, nv, flush=True)
    for k in KEEP:
        n = 0
        while os.path.exists(os.path.join(OLD, f'{k}_{n}.wav')): shutil.copy(os.path.join(OLD, f'{k}_{n}.wav'), os.path.join(OUT, f'{k}_{n}.wav')); n += 1
        man[k] = n
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'))
    if not ONLY: open(os.path.join(OUT, 'used_sources.txt'), 'w').write('\n'.join(sorted(USED)))
