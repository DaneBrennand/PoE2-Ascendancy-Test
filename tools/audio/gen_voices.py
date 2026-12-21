# Character voices per form (human / bone / Berserk) + voiceless hurt / death bodies for the bone forms, from real CC0 / CC BY
# recordings (CREDITS.md). Own atlas (assets/audio/sfx_vo.ogg). Run from the repo root:  python3 tools/audio/gen_voices.py [catalogue_dir]
import sys, json, subprocess
import numpy as np
from scipy.signal import stft, istft
import gen_swings as S
from gen_swings import SR, N, R, db, load, hp, lp, filt, nrm, pitch, fade, trim, rng

O = S.O; V = O + 'VOXMale_Male02'; C = O + 'CREAHmn_'
# one speaker for the whole human voice (Male02): his effort take + the onsets of his short hurt takes
GRUNT = [O + 'VOXEfrt_Male02Effort_OS_01.ogg', V + 'Hurt_OS_01.ogg', V + 'Hurt_OS_02.ogg', V + 'Hurt_OS_03.ogg']
LONG = [V + 'Death_OS_01.ogg', V + 'Death_OS_02.ogg', V + 'Death_OS_03.ogg']
BEAST = [C + 'OgreEffort_OS_01.ogg', C + 'TrollEffort_OS_01.ogg', C + 'OgreHurt_OS_02.ogg', C + 'OgreHurt_OS_03.ogg', C + 'TrollHurt_OS_02.ogg']
SNORT = 'kneel_freesound_cc0/TellBrute/fs135752_Monster_Snort_Breath.ogg'


def voice(src, semis, dur, at=0.0, a=0.008, b=0.07):
    x = trim(load(src), 0.1); x = pitch(x, semis); i = N(at); x = x[i:i + N(dur)]
    return nrm(fade(x, a, min(b, len(x) / SR * 0.6)))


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


# ---- human: clean combat efforts
def hu_atk(v):
    src = GRUNT[v % 4]
    return lp(hp(voice(src, [-0.3, -1.2, -1.6, -0.8, 0.6][v], [0.22, 0.2, 0.22, 0.19, 0.17][v], b=0.09), 90, 2), 7500)


def hu_heavy(v):
    return lp(hp(add((voice(LONG[v], -0.8, 0.34, b=0.16), 0.0, 0), (voice(GRUNT[0], -2, 0.2), 0.0, -7)), 80, 2), 7000)


# ---- bone form: a low, guttural, half-human "hurh"
def bone(src, dur, semis, beast, long=False):
    a = voice(src, semis, dur, b=dur * 0.5)
    low = voice(src, semis - 1.6 + R(-0.2, 0.2), dur, b=dur * 0.5)          # a second, lower throat a few ms behind
    br = whisper(voice(src, semis + 1, dur * 1.35, b=dur * 0.7))
    y = add((growl(a, 31, 0.45), 0.0, 0), (low, 0.019, -7), (br, 0.012, -10), (voice(BEAST[beast], -4, dur, b=dur * 0.6), 0.008, -11))
    return lp(hp(grit(formant(y), 2.2), 70, 2), 4200, 3)


def bone_atk(v): return bone(GRUNT[v % 4], 0.34, [-4, -4.6, -5, -4.2, -3.4][v], v % 5)
def bone_heavy(v): return bone(LONG[v], 0.62, -4.5 - 0.3 * v, (v + 2) % 5)
def bone_hurt(v): return bone(GRUNT[(v + 1) % 4] if v < 3 else LONG[1], 0.42, -3.2 - 0.3 * v, (v + 2) % 5)


def breath(semis, dur, rising, src):
    """one rasping breath from a real voice's air: rising = the dragged-in gasp"""
    x = trim(load(src), 0.1); x = pitch(x, semis); x = whisper(x)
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
    gasp = growl(breath(-2 - v * 0.4, d, True, LONG[v % 3]), 38, 0.6)
    snarl = add((voice(GRUNT[v % 4], -5.5, 0.45, b=0.25), 0.0, 0), (voice(BEAST[v % 5], -3, 0.55, b=0.25), 0.0, -2), (voice(BEAST[(v + 2) % 5], -7, 0.6, b=0.3), 0.025, -7),
                (breath(-5, 0.55, False, LONG[(v + 1) % 3]), 0.05, -6))
    y = add((gasp, 0.0, -5), (growl(grit(snarl, 3.2), 42, 0.6), d * 0.75, 0))
    return lp(hp(formant(y, 340, 0.9), 60, 2), 5200, 3)


def bz_heavy(v):
    d = 0.42
    gasp = growl(breath(-3 - v, d, True, LONG[v]), 33, 0.65)
    snarl = add((voice(LONG[v], -6, 0.9, b=0.45), 0.0, 0), (voice(BEAST[v], -5, 0.9, b=0.45), 0.0, -2), (voice(SNORT, -2, 0.8, a=0.02, b=0.4), 0.02, -6),
                (breath(-5, 1.0, False, LONG[(v + 2) % 3]), 0.1, -5))
    y = add((gasp, 0.0, -4), (growl(grit(snarl, 3.6), 36, 0.65), d * 0.8, 0))
    return lp(hp(formant(y, 300, 1.0), 55, 2), 5000, 3)


def bz_hurt(v): return lp(grit(add((bone(GRUNT[(v + 2) % 4], 0.4, -5.2, v % 5), 0.0, 0), (voice(BEAST[(v + 1) % 5], -6, 0.55, b=0.3), 0.0, -4)), 2.6), 5000)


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
    'vo_human_atk': (hu_atk, 5, -18), 'vo_human_heavy': (hu_heavy, 3, -16.5),
    'vo_bone_atk': (bone_atk, 5, -18), 'vo_bone_heavy': (bone_heavy, 3, -16.5), 'vo_bone_breath': (bone_breath, 3, -25), 'vo_bone_hurt': (bone_hurt, 4, -16), 'vo_bone_death': (bone_death, 1, -15),
    'vo_bz_atk': (bz_atk, 5, -16.5), 'vo_bz_heavy': (bz_heavy, 3, -15), 'vo_bz_breath': (bz_breath, 3, -22), 'vo_bz_hurt': (bz_hurt, 4, -15), 'vo_bz_death': (bz_death, 1, -14),
    'hurt_body': (hurt_body, 4, -14), 'hurt_heavy_body': (hurt_heavy_body, 3, -12.5), 'death_body': (death_body, 1, -12.5),
}


def aweighted(x):
    f = np.fft.rfftfreq(len(x), 1 / SR) ** 2
    A = (12194 ** 2 * f ** 2) / ((f + 20.6 ** 2) * np.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2)) * 1.2589
    return np.fft.irfft(np.fft.rfft(x) * A, len(x))


def loud(x):
    y = np.pad(aweighted(x), (0, N(0.1))) ** 2; return 10 * np.log10(np.convolve(y, np.ones(N(0.1)) / N(0.1), 'valid').max() + 1e-12)


if __name__ == '__main__':
    OUT = 'assets/audio'; man = json.load(open(OUT + '/manifest.json'))
    if 'sfx_vo.ogg' not in man['files']: man['files'].append('sfx_vo.ogg')
    fi = man['files'].index('sfx_vo.ogg'); parts, pos = [], 0; gap = np.zeros(N(0.12), np.float32)
    for name, (fn, n, target) in SETS.items():
        man['sounds'][name] = []
        for v in range(n):
            x = fade(hp(fn(v), 40, 2), 0.004, 0.05)
            x = x * db(target - loud(x))
            pk = np.abs(x).max()
            if pk > 0.84: x = np.tanh(x / 0.84 * min(1.0, 1.15)) * 0.84 if pk < 1.3 else nrm(x) * 0.84
            x = x.astype(np.float32)
            man['sounds'][name].append([fi, round(pos / SR, 5), round(len(x) / SR, 5)]); parts += [x, gap]; pos += len(x) + len(gap)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '80k', '-compression_level', '10', '-application', 'audio', OUT + '/sfx_vo.ogg'],
                   input=np.concatenate(parts).tobytes(), check=True)
    json.dump(man, open(OUT + '/manifest.json', 'w'), separators=(',', ':'))
    print('sfx_vo.ogg', round(pos / SR, 2), 's')
