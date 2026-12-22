# Basic weapon swing whooshes + the human-form weapon-swap gear sounds, from real CC0 / CC BY recordings (CREDITS.md).
# Self-contained: renders only these sets into their own atlas (assets/audio/sfx_sw.ogg) and points manifest.json at it,
# so no other sound is touched. Run from the repo root (encode.sh runs it after a full rebuild):
#   python3 tools/audio/gen_swings.py [catalogue_dir] [oga_wav_dir]
import sys, os, glob, json, subprocess
import numpy as np
from scipy.signal import butter, sosfilt

CAT = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else '/home/claude/sfx_candidates'
OGA = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[1].startswith('-') else '/tmp/oga/w'
SR = 48000
rng = np.random.default_rng(1033); _c = {}


def R(a, b): return float(rng.uniform(a, b))
def N(t): return int(round(t * SR))
def db(x): return 10 ** (x / 20)


# REFUSED SOURCES. The user marked H04 and H09 TERRIBLE ("never put a sound like this in again"). Both were built on the
# same lead pair (air layer AIR[3] + edge layer EDGE[3] of the first human set's recipe, commit 9087523): the high, thin
# woosh and the long sword-unsheath scrape. The other takes that led with that pair (H14, H17) were rejected too.
#   H04: woosh_high_short_01 + fs107589 unsheath (lead), woosh_medium_short_01; flick: SWSH 06 / 01 + drawKnife1; Kick 01
#   H09: woosh_high_short_01 + fs107589 unsheath (lead), woosh_medium_short_01; flick: woosh_medium_short_01 / SWSH 05 + drawKnife2; Kick 05
# Never use either again, and avoid anything of that character (a thin high whoosh, a drawn-out unsheathing scrape as the
# body of a swing). The kept takes are frozen renders and are not rebuilt.
REFUSE = ('woosh_high_short_01', 'fs107589_unsheath')


def load(pat):
    if any(r in pat for r in REFUSE): raise SystemExit('refused source (user rejected its sound): ' + pat)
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
FW = '*apparel-sfx-library__'; SW = '20-sword-sound-effects-attacks-and-clashes__sword.%d.wav'
AIR = [MO + 'woosh_medium_short_01.wav', O + 'SWSH_Swoosh_OS_01.ogg', O + 'SWSH_Swoosh_OS_05.ogg', O + 'SWSH_Swoosh_OS_06.ogg']
THUMP = [O + 'FGHTImpt_Kick_OS_%02d.ogg' % i for i in (1, 3, 5)]
# the lead layer: a short bright steel transient (blade edge / draw), its ring cut off
SLICE = [SW % 5, SW % 7, SW % 8, SW % 9, SW % 2, K + 'knifeSlice.ogg', K + 'knifeSlice2.ogg', K + 'drawKnife1.ogg', K + 'drawKnife2.ogg',
         FW + 'knife-unsheathe-02.wav', FW + 'knife-unsheathe-04.wav']


def st_rms(x, w=0.02): return float(np.sqrt(np.convolve(x ** 2, np.ones(N(w)) / N(w), 'same').max()) + 1e-12)
def lvl(x, ref, rel_db): return x * (ref / st_rms(x)) * db(rel_db)      # x sits rel_db under / over ref (20 ms peak RMS)


def slice_(src, at, n, length, semis, glide=0.12):
    x = load(src); k = envpk(hp(x, 2000)); x = x[max(0, k - N(0.035)):k + N(length * 1.5)]
    r = 2 ** (semis / 12) * np.linspace(1 - glide / 2, 1 + glide, int(len(x) * 1.6)); pos = np.cumsum(r); pos = pos[pos < len(x) - 1]
    y = hp(np.interp(pos, np.arange(len(x)), x), 2200, 3)
    y = y + 0.6 * filt(y, [3500, 9000], 'bandpass', 2)                       # the edge
    p = envpk(y); y = y[max(0, p - N(0.022)):p + N(length)]; p = min(p, N(0.022))
    t = (np.arange(len(y)) - p) / SR
    env = np.where(t < 0, np.clip(1 + t / 0.022, 0, 1) ** 2, np.exp(-np.maximum(t - 0.018, 0) / (length * 0.32)))   # quick but not a click; cut ring
    out = np.zeros(n); i = N(at) - p; y = fade(y * env, 0.002, 0.02); m = min(len(y), n - i); out[i:i + m] = y[:m]
    return out


def air(v, at, rise, fall, n, semis):
    src = AIR[v % len(AIR)]; x = pitch(load(src), semis + (2.0 if 'SWSH' in src else 0.0))
    p = envpk(x); y = np.zeros(n); i0 = N(at) - p; a, b = max(0, -i0), min(len(x), n - i0); y[i0 + a:i0 + b] = x[a:b]
    t = np.arange(n) / SR - at
    return lp(hp(y * np.exp(-np.where(t < 0, t / rise, t / fall) ** 2), 450, 2), 11000, 2)


def thump(v, at, n, tau):
    t = lp(load(THUMP[v % 3]), 130); return hp(burst(t, at + 0.012, 0.014, tau, n), 45, 2)


# HUMAN form only (the bone / Berserk forms keep the heavy sw_* sets of gen_rec.py). Per set: peak time the engine aligns to,
# length, slice length, slice semitones, air rise / fall, air & thump level under the slice, second blade (delay, level)
SW_CFG = {'swh_dual': (0.16, 0.34, 0.11, 0.0, 0.040, 0.050, -8, -8, (0.050, -5)),
          'swh_dual_heavy': (0.22, 0.45, 0.14, -1.0, 0.055, 0.062, -7, -6, (0.062, -4)),
          'swh_gs': (0.27, 0.52, 0.16, -2.5, 0.070, 0.075, -6, -5, None),
          'swh_gs_heavy': (0.36, 0.66, 0.20, -3.5, 0.095, 0.095, -6, -4, (-0.045, -9))}


def candidate(name, c):
    """candidate c = slice source c with its own air pass"""
    pk, L, sl, semis, rise, fall, air_db, th_db, second = SW_CFG[name]; n = N(L)
    s = slice_(SLICE[c], pk, n, sl, semis); ref = st_rms(s)
    if second: s = s + db(second[1]) * slice_(SLICE[(c + 5) % len(SLICE)], pk + second[0], n, sl * 0.8, semis + 1.5)
    y = s + lvl(air(c, pk - 0.008, rise, fall, n, R(-0.5, 0.5) + semis * 0.4), ref, air_db)
    return y + lvl(thump(c, pk, n, 0.03 + rise * 0.3), ref, th_db)


def measure(x):
    """numbers used to rank takes (they can't say what sounds good)"""
    S = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); E = lambda a, b: S[(f >= a) & (f < b)].sum()
    h = hp(x, 2000); e = np.sqrt(np.convolve(h ** 2, np.ones(N(0.004)) / N(0.004), 'same')); k = int(e.argmax())
    rise = 1000 * (k - np.nonzero(e > e[k] * 0.1)[0][0]) / SR
    edge = st_rms(h) / st_rms(x)                                              # how much of the loudest moment is the edge
    hb = np.sort(S[f > 2000])[::-1]; ring = hb[:12].sum() / hb.sum()         # narrow peaks = ringing / whistling
    air_ratio = E(200, 2000) / (E(2000, 8000) + 1e-12)
    bright = E(5000, 16000) / S.sum()
    score = 3.0 * edge + 2.0 * min(bright / 0.3, 1) - 2.5 * ring - abs(np.log(air_ratio + 1e-9) - np.log(0.5)) * 0.6 - (1.0 if rise < 8 else 0) - (0.3 if rise > 60 else 0)
    return dict(score=score, edge=edge, bright=bright, air=air_ratio, ring=ring, rise=rise)


# hand picks override the ranking (candidate numbers, e.g. {'swh_dual': [2, 5, 7]}) - for when takes are chosen by ear
PICK = {}


def curated(name, most=4, least=3):
    global rng
    cands = []
    for c in range(len(SLICE)):
        rng = np.random.default_rng(1000 * list(SW_CFG).index(name) + c); x = candidate(name, c); cands.append((c, x, measure(x)))
    ranked = sorted(cands, key=lambda t: -t[2]['score'])
    if name in PICK: keep = [t for t in cands if t[0] in PICK[name]]
    else: keep = [t for i, t in enumerate(ranked[:most]) if i < least or t[2]['score'] > ranked[0][2]['score'] - 0.35]
    return keep, cands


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


def aweighted(x):
    f = np.fft.rfftfreq(len(x), 1 / SR) ** 2
    A = (12194 ** 2 * f ** 2) / ((f + 20.6 ** 2) * np.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2)) * 1.2589
    return np.fft.irfft(np.fft.rfft(x) * A, len(x))


def loud(x):
    y = np.pad(aweighted(x), (0, N(0.1))) ** 2; return 10 * np.log10(np.convolve(y, np.ones(N(0.1)) / N(0.1), 'valid').max() + 1e-12)


def level(x, target, ceil=0.89):
    """to the loudness target by gain alone (no limiter / clipper): a peaky take just ends a little quieter"""
    x = x * db(target - loud(x)); pk = np.abs(x).max()
    return x * min(1.0, ceil / pk)


def write_atlas(fname, sounds):
    """lossless atlas (FLAC 24 bit, 48 kHz): no second lossy generation on top of the sources"""
    OUT = 'assets/audio'; man = json.load(open(OUT + '/manifest.json'))
    old = fname.replace('.flac', '.ogg')
    if old in man['files']: man['files'][man['files'].index(old)] = fname
    if fname not in man['files']: man['files'].append(fname)
    if os.path.exists(OUT + '/' + old): os.remove(OUT + '/' + old)
    fi = man['files'].index(fname); parts, pos = [], 0; gap = np.zeros(N(0.12), np.float32)
    for name, takes in sounds.items():
        man['sounds'][name] = []
        for x in takes:
            x = x.astype(np.float32)
            man['sounds'][name].append([fi, round(pos / SR, 5), round(len(x) / SR, 5)]); parts += [x, gap]; pos += len(x) + len(gap)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', OUT + '/' + fname],
                   input=np.concatenate(parts).tobytes(), check=True)
    json.dump(man, open(OUT + '/manifest.json', 'w'), separators=(',', ':'))
    print(fname, round(pos / SR, 2), 's', os.path.getsize(OUT + '/' + fname) // 1024, 'KB')


SW_LOUD = {'swh_dual': -17, 'swh_dual_heavy': -16, 'swh_gs': -16.5, 'swh_gs_heavy': -16}
# FROZEN takes (tools/audio/swing_takes.json): the swings the user picked from H01-H19 (swk_*) and the swap gear, both in
# the committed sfx_sw.ogg, which is never re-rendered; a normal run only points the manifest at the ones not dropped.
TABLE = 'tools/audio/swing_takes.json'

if __name__ == '__main__':
    if '--candidates' in sys.argv:   # new takes for the user to audition, as separate wavs: never put into the game from here
        d = sys.argv[sys.argv.index('--candidates') + 1]; os.makedirs(d, exist_ok=True)
        for name in SW_CFG:
            for c, x, m in curated(name)[0]:
                y = level(fade(hp(x, 40, 2), 0.004, 0.04), SW_LOUD[name]).astype(np.float32)
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '%s/%s_%02d.wav' % (d, name, c)], input=y.tobytes(), check=True)
        sys.exit(0)
    man = json.load(open('assets/audio/manifest.json')); T = json.load(open(TABLE))
    rejected = {(T['ids'][k][0], T['ids'][k][2]) for k in T.get('dropped', [])}      # takes the user threw out stay out
    if 'sfx_sw.ogg' not in man['files']: man['files'].append('sfx_sw.ogg')
    fi = man['files'].index('sfx_sw.ogg')
    for name, ents in T['frozen'].items(): man['sounds'][name] = [[fi, o, d] for o, d in ents if (name, o) not in rejected]
    json.dump(man, open('assets/audio/manifest.json', 'w'), separators=(',', ':'))
