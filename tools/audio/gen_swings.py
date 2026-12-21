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
    x = x.copy(); na, nb = N(a), N(b)
    x[:na] *= np.linspace(0, 1, na); x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


O = 'oculus_audio_pack_ccby4/'; K = 'kenney_cc0/rpg-audio/Audio/'; MO = 'freesound_misc_cc0/moogy73_woosh_pack/*'
AIR = [MO + 'woosh_high_short_01.wav', MO + 'woosh_medium_short_01.wav', O + 'SWSH_Swoosh_OS_01.ogg', O + 'SWSH_Swoosh_OS_05.ogg', O + 'SWSH_Swoosh_OS_06.ogg']
EDGE = [K + 'knifeSlice.ogg', K + 'knifeSlice2.ogg', O + 'WEAPSwrd_Sword_OS_01.ogg', 'issen_freesound/sword_slash__freesound_370204.mp3']
BODY = [O + 'SWSH_Swoosh_OS_%02d.ogg' % i for i in (3, 4, 6)]
THUMP = [O + 'FGHTImpt_Kick_OS_%02d.ogg' % i for i in (1, 3, 5)]


def slash(v, at, rise, fall, up, length, edge_db=-6.0):
    """one crisp cut: bright air pass + steel slice on its leading edge. `up` = semitones for the air."""
    n = N(length)
    main = AIR[v % len(AIR)]; sec = AIR[(v + 2) % len(AIR)]
    def air(src, semis):
        x = pitch(load(src), semis)
        if 'Oculus' in src or 'SWSH' in src: x = pitch(x, 4)          # these are dark recordings: lifted into the slice band
        return burst(lp(hp(x, 900, 3), 7500), at + R(-0.004, 0.004), rise, fall, n)
    y = air(main, up + R(-0.8, 0.8)) + db(-4) * air(sec, up + 2 + R(-1, 1))
    e = hp(load(EDGE[v % len(EDGE)]), 2200); e = lp(pitch(e, R(-1, 1.5)), 8500)
    y += db(edge_db) * burst(e, at - 0.012 + R(-0.004, 0.004), 0.018, 0.035, n)
    return y


def weight(v, at, n, tau, body_db, thump_db):
    b = burst(lp(hp(load(BODY[v % 3]), 180, 2), 800, 3), at, 0.05, 0.05, n)
    t = lp(load(THUMP[v % 3]), 120); t = burst(t, at + 0.012, 0.012, tau, n)
    return db(body_db) * b + db(thump_db) * hp(t, 45, 2)


def sw_dual(v):
    pk = 0.16; L = 0.36
    y = slash(v, pk, 0.055, 0.042, R(0, 2), L) + db(-7) * slash(v + 1, pk + R(0.038, 0.055), 0.03, 0.03, R(2, 4), L)
    return y + weight(v, pk, N(L), 0.028, -11, -9)


def sw_dual_heavy(v):
    pk = 0.22; L = 0.45
    y = slash(v + 1, pk, 0.075, 0.055, R(-1, 0.5), L) + db(-3) * slash(v + 3, pk + R(0.045, 0.065), 0.035, 0.04, R(1, 3), L)
    return y + weight(v, pk, N(L), 0.038, -8, -7)


def sw_gs(v):
    pk = 0.27; L = 0.52
    y = slash(v, pk, 0.095, 0.07, R(-2.5, -1), L, -6.5)
    return y + weight(v, pk, N(L), 0.042, -7, -6.5)


def sw_gs_heavy(v):
    pk = 0.36; L = 0.66
    y = slash(v + 2, pk, 0.125, 0.085, R(-3.5, -2), L, -5.5) + db(-9) * slash(v + 4, pk - 0.06, 0.06, 0.05, R(-3, -1), L)
    return y + weight(v, pk, N(L), 0.055, -6, -5)


# ---------------------------------------------------------------- human-form weapon swap: gear, leather, belt, scabbard
CL = [O + 'CLOTHMvmt_ClothingMovement_OS_%02d.ogg' % i for i in (1, 2, 3, 4)]
CREAK = 'kneel_freesound_cc0/TellBrute/fs501015_Leather_Stress_1_Short.ogg'
BELT = [K + 'clothBelt.ogg', K + 'clothBelt2.ogg', K + 'handleSmallLeather.ogg', K + 'handleSmallLeather2.ogg']
JINGLE = [K + 'metalClick.ogg', '*belt-buckle-03.wav', '*belt-buckle-05.wav', K + 'metalClick.ogg']
FW = '*apparel-sfx-library__'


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
SETS = {'sw_dual': (sw_dual, 6, -4.5), 'sw_dual_heavy': (sw_dual_heavy, 4, -3.0), 'sw_gs': (sw_gs, 5, -3.5), 'sw_gs_heavy': (sw_gs_heavy, 4, -3.5),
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
