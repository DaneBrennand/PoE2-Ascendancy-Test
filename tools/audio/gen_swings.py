# Basic weapon swing whooshes + the human-form weapon-swap gear sounds, from real CC0 / CC BY recordings (CREDITS.md).
# Self-contained: renders only these sets into their own atlas (assets/audio/sfx_sw.ogg) and points manifest.json at it,
# so no other sound is touched. Run from the repo root (encode.sh runs it after a full rebuild):
#   python3 tools/audio/gen_swings.py [catalogue_dir] [oga_wav_dir]
import sys, os, glob, json, subprocess
import numpy as np
from scipy.signal import butter, sosfilt

CAT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/sfx_candidates'
OGA = sys.argv[2] if len(sys.argv) > 2 else '/tmp/oga/w'
SR = 48000
rng = np.random.default_rng(1033); _c = {}


def R(a, b): return float(rng.uniform(a, b))
def N(t): return int(round(t * SR))
def db(x): return 10 ** (x / 20)


def load(pat):
    if pat not in _c:
        f = sorted(glob.glob(os.path.join(CAT, pat))) or sorted(glob.glob(os.path.join(OGA, pat)))
        if not f: raise SystemExit('missing source ' + pat)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f[0], '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        _c[pat] = np.frombuffer(raw, np.float32).astype(np.float64)
    return _c[pat].copy()


def filt(x, f, kind, order=4): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)
def hp(x, f, o=4): return filt(x, f, 'highpass', o)
def lp(x, f, o=4): return filt(x, f, 'lowpass', o)
def nrm(x): return x / (np.max(np.abs(x)) + 1e-9)


def pitch(x, semis):
    r = 2 ** (semis / 12)
    return np.interp(np.arange(int(len(x) / r)) * r, np.arange(len(x)), x)


def envpk(x): return int(np.argmax(np.convolve(x ** 2, np.ones(N(0.008)) / N(0.008), 'same')))


def burst(x, at, rise, fall, n):
    """the recording's loudest moment placed at `at` s, shaped to one clean pass: gaussian rise, exponential fall"""
    p = envpk(x); y = np.zeros(n); i0 = N(at) - p
    a, b = max(0, -i0), min(len(x), n - i0); y[i0 + a:i0 + b] = x[a:b]
    t = np.arange(n) / SR - at
    return nrm(y * np.where(t < 0, np.exp(-(t / rise) ** 2), np.exp(-np.maximum(t, 0) / fall)))


def fade(x, a=0.003, b=0.03):
    x = x.copy(); na, nb = min(N(a), len(x)), min(N(b), len(x))
    x[:na] *= np.linspace(0, 1, na); x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


O = 'oculus_audio_pack_ccby4/'; K = 'kenney_cc0/rpg-audio/Audio/'; MO = 'freesound_misc_cc0/moogy73_woosh_pack/*'
FW = '*apparel-sfx-library__'
AIR = [MO + 'woosh_medium_short_01.wav', O + 'SWSH_Swoosh_OS_01.ogg', O + 'SWSH_Swoosh_OS_05.ogg', MO + 'woosh_high_short_01.wav', O + 'SWSH_Swoosh_OS_06.ogg']
# the "shwing": steel drawn across steel / leather edge (blade draws), only a short moving slice of each
EDGE = [K + 'drawKnife1.ogg', K + 'drawKnife2.ogg', FW + 'knife-unsheathe-02.wav', 'kneel_freesound_cc0/SwordDraw/fs107589_unsheath_sword_wav.ogg']
THUMP = [O + 'FGHTImpt_Kick_OS_%02d.ogg' % i for i in (1, 3, 5)]


def swell(x, at, rise, fall, n):
    """a smooth pass with its middle at `at`: nothing impulsive (a sharp onset reads as a whip crack)"""
    y = np.zeros(n); i0 = N(at) - envpk(x)
    a, b = max(0, -i0), min(len(x), n - i0); y[i0 + a:i0 + b] = x[a:b]
    e = np.sqrt(np.convolve(y ** 2, np.ones(N(0.025)) / N(0.025), 'same'))
    y = y / (e + 0.25 * e.max() + 1e-9)                    # level out the recording's own spikes
    t = np.arange(n) / SR - at
    return nrm(y * np.exp(-np.where(t < 0, t / rise, t / fall) ** 2))


def air(v, at, rise, fall, n, semis):
    src = AIR[v % len(AIR)]; x = pitch(load(src), semis + (2.0 if 'SWSH' in src else 0.0))
    return swell(lp(hp(x, 420, 2), 6500, 3), at, rise, fall, n)


def shwing(v, at, dur, n, semis):
    """steel edge: a slice of a blade draw, gliding up in pitch (the "-wing"), swelled in and out - no ring-out"""
    x = trim(load(EDGE[v % len(EDGE)]), 0.2); p = envpk(x); x = x[max(0, p - N(0.07)):p + N(0.14)]
    x = lp(hp(x, 2300, 4), 8500, 3)
    r = 2 ** (semis / 12) * np.linspace(0.85, 1.2, int(len(x) * 1.3)); pos = np.cumsum(r); pos = pos[pos < len(x) - 1]
    y = np.interp(pos, np.arange(len(x)), x)
    y = y[:N(dur)]; w = np.ones(len(y)); a = int(len(y) * 0.35); w[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2; w[a:] = np.cos(np.linspace(0, np.pi / 2, len(y) - a)) ** 1.5
    e = np.sqrt(np.convolve(y ** 2, np.ones(N(0.012)) / N(0.012), 'same'))
    y = y / (e + 0.3 * e.max() + 1e-9) * w
    out = np.zeros(n); i = N(at - dur * 0.4); m = min(len(y), n - i); out[i:i + m] = y[:m]
    return nrm(out)


def thump(v, at, n, tau):
    t = lp(load(THUMP[v % 3]), 130); return hp(burst(t, at + 0.012, 0.014, tau, n), 45, 2)


def cut(v, at, length, rise, fall, air_semis, edge_dur, edge_db, edge_semis):
    n = N(length); at += R(-0.004, 0.004)
    y = air(v, at, rise, fall, n, air_semis + R(-0.8, 0.8)) + db(-5) * air(v + 2, at + 0.012, rise * 1.2, fall * 1.2, n, air_semis - 2 + R(-1, 1))
    return y + db(edge_db) * shwing(v, at + 0.004, edge_dur, n, edge_semis + R(-1, 1))


def sw_dual(v):
    pk = 0.16; L = 0.40
    y = cut(v, pk, L, 0.078, 0.082, R(0, 1.5), 0.095, -3.5, 0) + db(-9) * cut(v + 1, pk + R(0.045, 0.065), L, 0.05, 0.055, R(1, 3), 0.07, -5, 2)
    return y + db(-7.5) * thump(v, pk, N(L), 0.03)


def sw_dual_heavy(v):
    pk = 0.22; L = 0.52
    y = cut(v + 1, pk, L, 0.105, 0.10, R(-1, 0.5), 0.12, -3, -1) + db(-6) * cut(v + 3, pk + R(0.055, 0.075), L, 0.06, 0.065, R(0, 2), 0.085, -4, 1)
    return y + db(-5.5) * thump(v, pk, N(L), 0.04)


def sw_gs(v):
    pk = 0.27; L = 0.62
    y = cut(v, pk, L, 0.13, 0.125, R(-1.5, 0), 0.14, -3, -1)
    return y + db(-5) * thump(v, pk, N(L), 0.045)


def sw_gs_heavy(v):
    pk = 0.36; L = 0.80
    y = cut(v + 2, pk, L, 0.17, 0.15, R(-2.5, -1), 0.17, -2.5, -2) + db(-10) * cut(v + 4, pk - 0.07, L, 0.09, 0.08, R(-4, -2), 0.10, -5, 0)
    return y + db(-3.5) * thump(v, pk, N(L), 0.055)


# ---------------------------------------------------------------- human-form weapon swap: gear, leather, belt, scabbard
CL = [O + 'CLOTHMvmt_ClothingMovement_OS_%02d.ogg' % i for i in (1, 2, 3, 4)]
CREAK = 'kneel_freesound_cc0/TellBrute/fs501015_Leather_Stress_1_Short.ogg'
BELT = [K + 'clothBelt.ogg', K + 'clothBelt2.ogg', K + 'handleSmallLeather.ogg', K + 'handleSmallLeather2.ogg']
JINGLE = [K + 'metalClick.ogg', '*belt-buckle-03.wav', '*belt-buckle-05.wav', K + 'metalClick.ogg']


def trim(x, thr=0.08):
    e = np.convolve(np.abs(x), np.ones(240) / 240, 'same'); a = np.nonzero(e > e.max() * thr)[0]
    return x[max(0, a[0] - N(0.004)):a[-1]]


def place(y, x, at, g):
    i = N(at); m = min(len(x), len(y) - i)
    if m > 0: y[i:i + m] += db(g) * x[:m]


def part(src, dur, semis=0.0, lo=80, hi=7500):
    x = trim(lp(hp(pitch(load(src), semis), lo, 2), hi, 3))[:N(dur)]
    return nrm(fade(x, 0.004, min(0.06, len(x) / SR * 0.4)))


def gear_shuffle(v):
    y = np.zeros(N(0.72))
    place(y, part(CL[v], 0.5, R(-1, 1)), 0.0, 0)
    c = load(CREAK); i = N([0.45, 0.6, 0.3, 0.75][v]); c = fade(lp(hp(c[i:i + N(0.26)], 150), 4500), 0.04, 0.12)
    place(y, nrm(c), 0.1 + R(0, 0.05), -9)
    place(y, part(BELT[v], 0.3, R(-1.5, 0.5), 150, 6000), 0.14 + R(0, 0.05), -5)
    place(y, part(JINGLE[v], 0.16, R(-3, -1), 300, 6500), 0.2 + R(0, 0.08), -13)
    place(y, part(CL[(v + 2) % 4], 0.3, R(-1, 1)), 0.34, -6)
    return fade(y, 0.004, 0.1)


def gear_sheathe(v):   # played when the blade is let go: 0.22 s of steel sliding into leather, then it seats
    y = np.zeros(N(0.46))
    s = load(FW + 'sheath-squeeze-%02d.wav' % (1 + v)); s = trim(s, 0.15); i = N(0.12); s = lp(hp(pitch(s[i:i + N(0.3)], R(-2, -0.5)), 350), 6500)
    place(y, nrm(fade(s[:N(0.23)], 0.06, 0.05)), 0.0, -5)
    k = load(K + 'drawKnife%d.ogg' % (1 + v % 3)); k = lp(hp(pitch(trim(k)[::-1], -3), 700), 5500)
    place(y, nrm(fade(k[-N(0.2):], 0.05, 0.02)), 0.02, -10)
    place(y, part(FW + 'seax-sheathe-%02d.wav' % (1, 3, 5)[v], 0.16, R(-1, 0.5), 60, 4000), 0.205, -2)   # the throat / leather stop
    place(y, part(JINGLE[0], 0.07, -4, 400, 5500), 0.225, -15)
    return fade(y, 0.004, 0.06)


def gear_draw(v):   # short: the hilt creaks in the hand, the steel slides out of the leather
    y = np.zeros(N(0.42))
    place(y, part(BELT[2 + v % 2], 0.1, -1, 150, 5000), 0.0, -8)
    place(y, part(FW + 'knife-unsheathe-%02d.wav' % (2, 4, 3)[v], 0.26, R(-3, -1.5), 500, 7500), 0.035, 0)
    s = trim(load(FW + 'sheath-squeeze-%02d.wav' % (5 - v)), 0.15); s = lp(hp(s[N(0.1):N(0.3)], 300), 5000)
    place(y, nrm(fade(s, 0.03, 0.09)), 0.02, -8)
    return fade(y, 0.004, 0.08)


# name -> (recipe, variants, peak dBFS)
SETS = {'sw_dual': (sw_dual, 6, -5.5), 'sw_dual_heavy': (sw_dual_heavy, 4, -4.8), 'sw_gs': (sw_gs, 5, -6.0), 'sw_gs_heavy': (sw_gs_heavy, 4, -5.5),
        'weapon_swap_gear': (gear_shuffle, 4, -5.0), 'weapon_swap_sheathe': (gear_sheathe, 3, -4.0), 'weapon_swap_draw': (gear_draw, 3, -4.0)}

if __name__ == '__main__':
    OUT = 'assets/audio'; man = json.load(open(OUT + '/manifest.json'))
    if 'sfx_sw.ogg' not in man['files']: man['files'].append('sfx_sw.ogg')
    fi = man['files'].index('sfx_sw.ogg'); parts, pos = [], 0; gap = np.zeros(N(0.12))
    for name, (fn, n, peak) in SETS.items():
        man['sounds'][name] = []
        for v in range(n):
            x = fade(hp(fn(v), 40, 2), 0.004, 0.05)
            x = (nrm(x) * db(peak)).astype(np.float32)
            man['sounds'][name].append([fi, round(pos / SR, 5), round(len(x) / SR, 5)]); parts += [x, gap.astype(np.float32)]; pos += len(x) + len(gap)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '96k', '-compression_level', '10', '-application', 'audio', OUT + '/sfx_sw.ogg'],
                   input=np.concatenate(parts).tobytes(), check=True)
    json.dump(man, open(OUT + '/manifest.json', 'w'), separators=(',', ':'))
    print('sfx_sw.ogg', round(pos / SR, 2), 's')
