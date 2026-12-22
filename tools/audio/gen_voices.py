# Character voices per form (human / bone / Berserk) + voiceless hurt / death bodies for the bone forms, from real CC0 / CC BY
# recordings (CREDITS.md). Own atlas (assets/audio/sfx_vo.ogg). Run from the repo root:  python3 tools/audio/gen_voices.py [catalogue_dir]
import os, sys, glob, json, subprocess
import numpy as np
from scipy.signal import stft, istft
import gen_swings as S
from gen_swings import SR, N, R, db, load, hp, lp, filt, nrm, pitch, fade, trim, rng, loud

O = S.O; V = O + 'VOXMale_Male02'; C = O + 'CREAHmn_'
# one speaker for the whole human voice (Male02): his effort take + the onsets of his short hurt takes
# Attack lines use only EFFORT recordings (no hurt / death takes: those read as pain). The catalogue has one per speaker.
EFF = [O + 'VOXEfrt_Male01Effort_OS_01.ogg', O + 'VOXEfrt_Male02Effort_OS_01.ogg']
# drop-in: proper attack shouts (wav / ogg / flac / mp3, one or many grunts per file) put here replace the human attack lines
USER_DIR = 'voice_attack_cc'
GRUNT = [V + 'Hurt_OS_01.ogg', V + 'Hurt_OS_02.ogg', V + 'Hurt_OS_03.ogg']      # pain: hurt lines only
LONG = [V + 'Death_OS_01.ogg', V + 'Death_OS_02.ogg', V + 'Death_OS_03.ogg']
BEAST = [C + 'OgreEffort_OS_01.ogg', C + 'TrollEffort_OS_01.ogg', C + 'OgreHurt_OS_02.ogg', C + 'OgreHurt_OS_03.ogg', C + 'TrollHurt_OS_02.ogg']
BEFF = [C + 'OgreEffort_OS_01.ogg', C + 'TrollEffort_OS_01.ogg', C + 'GiantEffort_OS_01.ogg']      # creature efforts (attack lines)
SNORT = 'kneel_freesound_cc0/TellBrute/fs135752_Monster_Snort_Breath.ogg'


def shift(x, semis):
    """pitch without changing the take's speed (rubberband; the throat's formants move with the pitch)"""
    if abs(semis) < 0.05: return x
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'rubberband=pitch=%.5f:transients=smooth' % 2 ** (semis / 12), '-f', 'f32le', '-'],
                         input=np.pad(x, (0, N(0.15))).astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    y = np.frombuffer(raw, np.float32).astype(np.float64)
    return np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]


def take(src):
    """the whole take, down to -40 dB (its own onset and decay)"""
    return trim(load(src), 0.01)


def voice(src, semis, dur=9.0, at=0.0, a=0.004, b=0.05):
    """natural speed always. dur only limits the long takes; a cut one gets a longer fade"""
    x = shift(take(src), semis); i = N(at); y = x[i:i + N(dur)]
    return nrm(fade(y, a, min(b if len(y) < len(x) - i else 0.02, len(y) / SR * 0.5)))


def add(*layers):
    y = np.zeros(max(N(at) + len(x) for x, at, g in layers))
    for x, at, g in layers: y[N(at):N(at) + len(x)] += db(g) * x
    return y


def whisper(x):
    """the breath of a real voice: same spectrum over time, phases randomised (no pitch left, only rasping air)"""
    _, _, Z = stft(x, SR, nperseg=1024, noverlap=768)
    _, y = istft(np.abs(Z) * np.exp(1j * rng.uniform(0, 2 * np.pi, Z.shape)), SR, nperseg=1024, noverlap=768)
    return nrm(y[:len(x)])


def growl(x, rate=34.0, depth=0.6):
    """throat rattle: irregular amplitude roughness"""
    n = len(x); k = max(4, int(n / SR * rate * 2))
    pts = np.where(np.arange(k) % 2 == 0, 1.0, 1.0 - depth) * rng.uniform(0.75, 1.0, k)
    return x * np.interp(np.arange(n), np.linspace(0, n, k), pts)


def grit(x, drive): return np.tanh(nrm(x) * drive) / np.tanh(drive)
def formant(x, lo=380, g=0.7): return x + g * filt(x, [lo * 0.6, lo * 1.7], 'bandpass', 2)   # a bigger chest / throat


# ---- human: attack efforts, pushed forward (a little saturation + presence); never the pain takes
def clean(x): return hp(x, 80, 2)
def shout(x, drive=1.7): x = grit(x, drive); return nrm(x + 0.5 * filt(x, [1800, 4500], 'bandpass', 2))


def user_takes():
    """the separate grunts in the drop-in shout files, if any"""
    out = []
    for f in sorted(glob.glob(os.path.join(S.CAT, USER_DIR, '*'))):
        x = load(os.path.join(USER_DIR, os.path.basename(f)))
        e = np.convolve(np.abs(x), np.ones(N(0.02)) / N(0.02), 'same'); on = np.r_[False, e > e.max() * 0.06, False]
        d = np.diff(on.astype(int)); segs = []
        for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]):
            if segs and a - segs[-1][1] < N(0.1): segs[-1][1] = b
            else: segs.append([a, b])
        out += [nrm(fade(x[max(0, a - N(0.01)):b + N(0.05)], 0.004, 0.05)) for a, b in segs if N(0.12) < b - a < N(1.2)]
    return out


USER = user_takes()
HU_ATK = [(0, 0.0), (1, 0.0), (0, -0.9)]
def hu_atk(v): return clean(USER[v]) if USER else clean(shout(voice(EFF[HU_ATK[v][0]], HU_ATK[v][1])))
def hu_heavy(v):
    if USER: return clean(sorted(USER, key=len, reverse=True)[v])
    return clean(shout(voice(EFF[v], [-1.0, -1.0][v]), 2.2))
def hu_hurt(v): return clean(voice([V + 'Hurt_OS_01.ogg', V + 'Hurt_OS_02.ogg', V + 'Hurt_OS_03.ogg'][v], 0))
def hu_death(v): return clean(voice(LONG[v], 0))
def hu_scream(v): return lp(voice(O + 'VOXMale_Male02DeathScream_OS_01.ogg', 0, b=0.3), 7000)


# ---- bone form: a low, guttural, half-human "hurh"
def bone(src, dur, semis, beast):
    a = voice(src, semis, dur, b=dur * 0.3)
    low = voice(src, semis - 1.6 + R(-0.2, 0.2), dur, b=dur * 0.3)          # a second, lower throat a few ms behind
    br = whisper(voice(src, semis + 1, dur * 1.2, b=dur * 0.5))
    y = add((growl(a, 31, 0.45), 0.0, 0), (low, 0.019, -7), (br, 0.012, -10), (voice(BEAST[beast], -4, dur, b=dur * 0.4), 0.008, -11))
    return lp(hp(grit(formant(y), 2.2), 70, 2), 4200, 3)


def bone_atk(v): return bone(EFF[v % 2], 0.5, [-4, -4.6, -5, -4.2, -3.4][v], v % 5)
def bone_heavy(v): return add((bone(EFF[v % 2], 0.6, -5.2 - 0.4 * v, v % 2), 0.0, 0), (voice(BEFF[v], -3, 0.8, b=0.3), 0.01, -5))
def bone_hurt(v): return bone(GRUNT[v] if v < 3 else LONG[1], 0.55, -3.2 - 0.3 * v, (v + 2) % 5)


def breath(semis, dur, rising, src):
    """one rasping breath from a real voice's air: rising = the dragged-in gasp"""
    x = shift(take(src), semis); x = whisper(x)
    x = np.resize(x, N(dur)) if len(x) < N(dur) else x[:N(dur)]
    t = np.linspace(0, 1, len(x)); env = np.sin(np.pi * t ** (1.7 if rising else 0.6)) ** 1.6
    x = x / (np.sqrt(np.convolve(x ** 2, np.ones(N(0.03)) / N(0.03), 'same')) + 0.05)
    return nrm(lp(hp(x * env, 220, 2), 3800 if rising else 3000, 3))


def bone_breath(v):
    y = add((growl(breath(-3 - v * 0.5, 0.6, True, LONG[v]), 22, 0.35), 0.0, -4), (growl(breath(-6, 0.85, False, LONG[(v + 1) % 3]), 27, 0.6), 0.68, 0),
            (voice(SNORT, -3, 0.7, at=0.1 * v, a=0.1, b=0.3), 0.72, -13))
    return formant(y, 320, 0.8)


# ---- Berserk: a demonic dragged-in gasp and a ragged snarl
def bz_atk(v):
    d = [0.3, 0.26, 0.32, 0.28, 0.24][v]
    gasp = growl(breath(1 - v * 0.4, d, True, BEFF[2]), 38, 0.6)
    snarl = add((voice(EFF[v % 2], -5.5, 0.45, b=0.25), 0.0, 0), (voice(BEFF[v % 3], -3 - (v > 2), 0.55, b=0.25), 0.0, -2), (voice(BEFF[(v + 1) % 3], -7, 0.6, b=0.3), 0.025, -7),
                (breath(-3, 0.55, False, BEFF[2]), 0.05, -6))
    y = add((gasp, 0.0, -5), (growl(grit(snarl, 3.2), 42, 0.6), d * 0.75, 0))
    return lp(hp(formant(y, 340, 0.9), 60, 2), 5200, 3)


def bz_heavy(v):
    d = 0.42
    gasp = growl(breath(0 - v, d, True, BEFF[2]), 33, 0.65)
    snarl = add((voice(BEFF[2], -3 - v, 0.9, b=0.45), 0.0, 0), (voice(BEFF[v % 2], -5, 0.9, b=0.45), 0.0, -1), (voice(EFF[v % 2], -7, b=0.1), 0.0, -3), (voice(SNORT, -2, 0.8, a=0.02, b=0.4), 0.02, -6),
                (breath(-4, 1.0, False, BEFF[2]), 0.1, -5))
    y = add((gasp, 0.0, -4), (growl(grit(snarl, 3.6), 36, 0.65), d * 0.8, 0))
    return lp(hp(formant(y, 300, 1.0), 55, 2), 5000, 3)


def bz_hurt(v): return lp(grit(add((bone(GRUNT[(v + 2) % 3], 0.4, -5.2, v % 5), 0.0, 0), (voice(BEAST[(v + 1) % 5], -6, 0.55, b=0.3), 0.0, -4)), 2.6), 5000)


def bz_breath(v):
    y = add((growl(breath(-4 - v * 0.6, 0.55, True, LONG[v]), 36, 0.6), 0.0, -2), (growl(breath(-7, 0.8, False, LONG[(v + 1) % 3]), 40, 0.7), 0.56, 0),
            (voice(BEAST[v], -8, 0.6, a=0.08, b=0.35), 0.6, -10), (voice(SNORT, -4, 0.6, a=0.08, b=0.3), 0.62, -11))
    return grit(formant(y, 300, 0.9), 1.6)


def bone_death(v): return add((bone(V and LONG[2], 1.5, -4.5, 2), 0.0, 0), (voice(BEAST[2], -6, 1.0, b=0.6), 0.25, -7), (breath(-6, 1.3, False, LONG[0]), 1.0, -5))
def bz_death(v): return add((bz_heavy(2), 0.0, 0), (voice(O + 'CREAHmn_GiantDeath_OS_02.ogg', -1, 2.2, b=1.0), 0.45, -4), (breath(-8, 1.4, False, LONG[1]), 1.5, -6))


# ---- the bodies of hurt / death without a voice in them (the existing hurt / player_death carry the human voice)
def thud(v, n=5): return nrm(fade(trim(load(O + 'FGHTImpt_Kick_OS_%02d.ogg' % (1 + v % n)))[:N(0.3)], 0.001, 0.12))
def gear(v, d=0.4): return nrm(fade(trim(load(S.CL[v % 4]))[:N(d)], 0.003, d * 0.5))
def clank(v): return nrm(fade(trim(load(S.JINGLE[v % 4]))[:N(0.18)], 0.001, 0.1))


def hurt_body(v): return add((thud(v), 0, 0), (thud(v + 2), 0.008, -5), (gear(v), 0.01, -7), (lp(clank(v), 5000), 0.02, -12))
def hurt_heavy_body(v): return add((thud(v + 1), 0, 0), (nrm(lp(thud(v + 3), 250)), 0, -2), (nrm(lp(voice(O + 'GOREBone_BonesBreaking_OS_%02d.ogg' % (1 + v), 0, 0.3), 6000)), 0.006, -8), (gear(v + 1, 0.5), 0.01, -6), (clank(v + 1), 0.02, -12))
def death_body(v):
    fall = nrm(trim(load(O + 'FEETHmn_ShoeMetalLand_OS_01.ogg'))[:N(0.5)])
    return add((hurt_heavy_body(1), 0, 0), (fall, 0.55, -2), (thud(2), 0.58, -3), (gear(2, 0.6), 0.57, -4), (lp(clank(2), 5000), 0.9, -9), (lp(clank(1), 5000), 1.05, -12))


# name -> (recipe, variants, loudness dB (loudest 100 ms, A-weighted), tail fade)
SETS = {
    'vo_human_atk': (hu_atk, min(len(USER), 6) or 3, -17), 'vo_human_heavy': (hu_heavy, min(len(USER), 3) or 2, -15.5), 'vo_human_hurt': (hu_hurt, 3, -16), 'vo_human_death': (hu_death, 3, -15), 'vo_human_scream': (hu_scream, 1, -14),
    'vo_bone_atk': (bone_atk, 5, -18), 'vo_bone_heavy': (bone_heavy, 3, -16.5), 'vo_bone_breath': (bone_breath, 3, -25), 'vo_bone_hurt': (bone_hurt, 4, -16), 'vo_bone_death': (bone_death, 1, -15),
    'vo_bz_atk': (bz_atk, 5, -16.5), 'vo_bz_heavy': (bz_heavy, 3, -15), 'vo_bz_breath': (bz_breath, 3, -22), 'vo_bz_hurt': (bz_hurt, 4, -15), 'vo_bz_death': (bz_death, 1, -14),
    'hurt_body': (hurt_body, 4, -14), 'hurt_heavy_body': (hurt_heavy_body, 3, -12.5), 'death_body': (death_body, 1, -12.5),
}


if __name__ == '__main__':
    out = {}
    for name, (fn, n, target) in SETS.items():
        out[name] = [S.level(fade(hp(fn(v), 40, 2), 0.004, 0.05), target) for v in range(n)]
    S.write_atlas('sfx_vo.flac', out)
