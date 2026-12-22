# Human-form World Splitter impact: the BIG MEGA SLICE (user 12:18: "the sounds for that are a bit weird, need a big
# mega slice sound there"). Per charge tier: a huge, sharp steel cleave (blade slice + edge) layered with a deep heavy
# whoosh and an air rip, into a massive ground impact (stone crack + low boom + debris), with the wind blast's rush
# following. Real CC0 / CC BY recordings only (assets/audio/CREDITS.md); nothing synthesised, nothing magic / sci-fi,
# no random or upward pitch (every pitch shift is fixed and downward). The bone / Berserk splitter_impact* are untouched.
# Self-contained like gen_swings.py: writes its own lossless atlas assets/audio/sfx_hs.flac and points manifest.json's
# hsplit_impact0/1/2 at it. Run from the repo root:   python3 tools/audio/gen_hsplit.py [catalogue_dir] [--wav out_dir]
import sys, os, glob, json, subprocess
import numpy as np
from scipy.signal import butter, sosfilt

CAT = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else '/home/claude/sfx_candidates'
SR = 48000; _c = {}
REFUSE = ('woosh_high_short_01', 'fs107589')   # the user's rejected swings H04 / H09 were built on these: never again
def N(t): return int(round(t * SR))
def db(x): return 10 ** (x / 20)


def load(pat):
    if any(r in pat for r in REFUSE): raise SystemExit('refused source (user rejected its sound): ' + pat)
    if pat not in _c:
        f = sorted(glob.glob(os.path.join(CAT, pat)))
        if not f: raise SystemExit('missing source ' + pat)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f[0], '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        _c[pat] = np.frombuffer(raw, np.float32).astype(np.float64)
    return _c[pat].copy()


def filt(x, f, kind, order=4): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)
def hp(x, f, o=4): return filt(x, f, 'highpass', o)
def lp(x, f, o=4): return filt(x, f, 'lowpass', o)
def bp(x, a, b, o=2): return filt(x, [a, b], 'bandpass', o)
def nrm(x): return x / (np.max(np.abs(x)) + 1e-9)
def pitch(x, semis):   # fixed resample (semis <= 0 here: heavier, never pitched up)
    assert semis <= 0; r = 2 ** (semis / 12)
    return np.interp(np.arange(int(len(x) / r)) * r, np.arange(len(x)), x)
def envpk(x, w=0.008): return int(np.argmax(np.convolve(x ** 2, np.ones(N(w)) / N(w), 'same')))
def st_rms(x, w=0.02): return float(np.sqrt(np.convolve(x ** 2, np.ones(N(w)) / N(w), 'same').max()) + 1e-12)


def place(x, at, n, rise=None, fall=None, src_pk=None):
    """the recording's loudest moment at `at` s in an n-sample buffer; optional gaussian rise before / exponential fall after"""
    p = envpk(x) if src_pk is None else src_pk; y = np.zeros(n); i0 = N(at) - p
    a, b = max(0, -i0), min(len(x), n - i0)
    if b > a: y[i0 + a:i0 + b] = x[a:b]
    t = np.arange(n) / SR - at; g = np.ones(n)
    if rise: g = np.where(t < 0, np.exp(-(t / rise) ** 2), g)
    if fall: g = np.where(t >= 0, np.exp(-np.maximum(t, 0) / fall), g)
    return y * g


def fade(x, a=0.002, b=0.05):
    x = x.copy(); na, nb = min(N(a), len(x)), min(N(b), len(x))
    x[:na] *= np.linspace(0, 1, na); x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def peq(x, f0, gain_db, q):   # RBJ peaking biquad
    A = 10 ** (gain_db / 40); w = 2 * np.pi * f0 / SR; al = np.sin(w) / (2 * q)
    b = np.array([1 + al * A, -2 * np.cos(w), 1 - al * A]); a = np.array([1 + al / A, -2 * np.cos(w), 1 - al / A])
    return sosfilt(np.concatenate([b / a[0], a / a[0]])[None, :], x)


def shelf(x, f0, gain_db, low=True):   # RBJ shelf, S = 1
    A = 10 ** (gain_db / 40); w = 2 * np.pi * f0 / SR; al = np.sin(w) / 2 * np.sqrt(2); c = np.cos(w); s = 2 * np.sqrt(A) * al
    if low: b = [A * ((A + 1) - (A - 1) * c + s), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - s)]; a = [(A + 1) + (A - 1) * c + s, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - s]
    else: b = [A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s)]; a = [(A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s]
    b, a = np.array(b), np.array(a); return sosfilt(np.concatenate([b / a[0], a / a[0]])[None, :], x)


I = 'issen_freesound/'; K = 'kneel_freesound_cc0/'; O = 'oculus_audio_pack_ccby4/'; U = 'unsungvale_eminyildirim_ccby4/'
SLASH = I + 'sword_slash__freesound_370204.mp3'          # "samurai slash" (nekoninja, CC0): the steel cleave body
EDGE = I + 'sword_slash__freesound_441666.mp3'           # "sword slash.wav" (ethanchase7744, CC0): the sharp top edge
BIGSW = K + 'MasterSwing/fs234547_Big_Swoosh.ogg'        # "Big Swoosh" (Electroviolence, CC0): the deep heavy whoosh
RIP = O + 'SWSH_Swoosh_OS_02.ogg'                        # Oculus Audio Pack 01 (CC BY 4.0): the air rip
BASSW = U + 'enemy_swing_1.ogg'                          # "Swooshes (Bass)" (EminYILDIRIM, CC BY 4.0): low air mass
CRACK = K + 'MasterSlam/fs513694_impact_stone_heavy.ogg' # "impact-stone-heavy.wav" (kasparsj, CC0): stone crack
COLL = K + 'MasterSlam/fs812593_Collision.ogg'           # "Collision" (qubodup, CC0): heavy body of the hit
DRAMA = I + 'impact_big__freesound_222517.mp3'           # "Dramatic Hit" (qubodup, CC0): the low boom
SMASH = 'cdda_ccsounds/smash_success__concrete__smash_success_concrete.ogg'   # concrete smash (magnuswaker, CC0)
DEB1 = K + 'MasterCracks/fs703248_Fall_debris_crash.ogg'  # "Fall debris (crash)" (xkeril, CC0)
DEB2 = I + 'debris__freesound_829103.mp3'                # brick wall crumbling (Squirrel_404, CC0)
DEB3 = I + 'debris__freesound_389303.mp3'                # "rockfall2a.wav" (AlanCat, CC0)
RUSH = 'freesound_misc_cc0/moogy73_woosh_pack/425702__moogy73__woosh_low_long01.wav'   # moogy73 (CC0): the low wind rush
RUSH2 = K + 'ColossusSwing/fs178886_red_whoosh_gladiator_04.ogg'   # "red whoosh gladiator 04" (martian, CC0): rush body

IT = 0.05   # impact moment in the file (the engine fires it on the blade's ground contact; 50 ms of cleave lead-in)


def lvl(x, ref, rel): return x * (ref / st_rms(x)) * db(rel)


def mega(t):
    """t = charge tier 0 / 1 / 2"""
    n = N([2.4, 3.4, 4.6][t])
    # 1) steel cleave: the slash body (pitched down for size), its edge, each a single clean pass with the ring cut
    sl = pitch(load(SLASH), [-2.0, -3.0, -4.0][t]); sl = hp(sl, 700, 2)
    s = place(sl, IT - 0.004, n, rise=0.03, fall=[0.10, 0.13, 0.16][t]); ref = st_rms(s)
    e = hp(pitch(load(EDGE), -2.0), 2500, 3); e = place(e, IT - 0.002, n, rise=0.015, fall=[0.05, 0.06, 0.07][t])
    L = [s, lvl(e, ref, [-7, -6, -5][t])]
    # 2) deep heavy whoosh + air rip, peaking into the strike and tearing on past it
    w = place(pitch(load(BIGSW), -2.0), IT + 0.01, n, rise=0.04, fall=[0.18, 0.24, 0.32][t])
    L.append(lvl(lp(w, 2500, 2), ref, [-3, -2, -1][t]))
    r = place(pitch(load(RIP), [-2.0, -3.0, -4.0][t]), IT + 0.03, n, rise=0.02, fall=[0.12, 0.16, 0.2][t])
    L.append(lvl(bp(r, 180, 6000), ref, [-6, -5, -4][t]))
    if t >= 1: L.append(lvl(place(pitch(load(BASSW), -2.0), IT + 0.02, n, rise=0.03, fall=0.2), ref, -4))
    # 3) the ground: a stone crack, the body of the hit, a low boom; bigger tiers add the concrete smash and more boom
    L.append(lvl(place(load(CRACK), IT, n, fall=[0.25, 0.3, 0.38][t]), ref, [-2, -1, 0][t]))
    L.append(lvl(place(load(COLL), IT + 0.003, n, fall=[0.3, 0.45, 0.6][t]), ref, [-5, -3, -2][t]))
    L.append(lvl(lp(place(load(DRAMA), IT + 0.005, n, fall=[0.35, 0.6, 0.9][t]), 900, 2), ref, [-4, -2, 0][t]))
    if t >= 1: L.append(lvl(place(load(SMASH), IT + 0.006, n, fall=0.4), ref, [-6, -3][t - 1]))
    # 4) debris raining down / crumbling after the strike
    L.append(lvl(place(load(DEB1), IT + 0.22, n, rise=0.06, fall=[0.5, 0.7, 0.9][t]), ref, [-10, -8, -6][t]))
    if t >= 1: L.append(lvl(place(load(DEB2), IT + 0.3, n, rise=0.08, fall=[0.8, 1.1][t - 1]), ref, [-10, -7][t - 1]))
    if t == 2: L.append(lvl(place(load(DEB3)[N(0.2):N(6.0)], IT + 0.7, n, rise=0.25, fall=1.4), ref, -10))
    # 5) the wind blast's rush following the strike out along the cut
    ru = place(load(RUSH), IT + [0.18, 0.24, 0.3][t], n, rise=[0.08, 0.1, 0.12][t], fall=[0.35, 0.55, 0.8][t])
    L.append(lvl(hp(ru, 35, 2), ref, [-4, -2, -1][t]))
    ru2 = place(pitch(load(RUSH2), -2.0), IT + [0.15, 0.2, 0.26][t], n, rise=0.07, fall=[0.3, 0.45, 0.6][t])
    L.append(lvl(bp(ru2, 90, 4000), ref, [-7, -5, -3][t]))
    y = sum(L)
    # tone: heavy low end and low-mid body, the honky high-mids scooped, the steel's top kept sharp
    y = hp(y, 32, 2); y = shelf(y, 120, 3.0); y = peq(y, 280, 1.0, 0.9); y = peq(y, 1900, -4.0, 0.7); y = shelf(y, 7000, 1.5, low=False)
    return fade(y, 0.001, [0.5, 0.7, 0.9][t])


def aweighted(x):
    f = np.fft.rfftfreq(len(x), 1 / SR) ** 2
    A = (12194 ** 2 * f ** 2) / ((f + 20.6 ** 2) * np.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2)) * 1.2589
    return np.fft.irfft(np.fft.rfft(x) * A, len(x))
def loud(x): y = np.pad(aweighted(x), (0, N(0.1))) ** 2; return 10 * np.log10(np.convolve(y, np.ones(N(0.1)) / N(0.1), 'valid').max() + 1e-12)
def level(x, target, ceil=0.89): x = x * db(target - loud(x)); return x * min(1.0, ceil / np.abs(x).max())


LOUD = [-16.0, -15.0, -14.0]   # A-weighted 100 ms peak loudness per tier (the old splitter_impact0/1/2 measured -16.5 / -18.3 / -18.1, peaking at 0 dBFS)

if __name__ == '__main__':
    out = {('hsplit_impact%d' % t): level(mega(t), LOUD[t]).astype(np.float32) for t in range(3)}
    if '--wav' in sys.argv:
        d = sys.argv[sys.argv.index('--wav') + 1]; os.makedirs(d, exist_ok=True)
        for k, x in out.items(): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', d + '/' + k + '.wav'], input=x.tobytes(), check=True)
        sys.exit(0)
    OUT = 'assets/audio'; man = json.load(open(OUT + '/manifest.json')); fname = 'sfx_hs.flac'
    if fname not in man['files']: man['files'].append(fname)
    fi = man['files'].index(fname); parts, pos = [], 0; gap = np.zeros(N(0.12), np.float32)
    for name, x in out.items():
        man['sounds'][name] = [[fi, round(pos / SR, 5), round(len(x) / SR, 5)]]; parts += [x, gap]; pos += len(x) + len(gap)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', OUT + '/' + fname],
                   input=np.concatenate(parts).tobytes(), check=True)
    json.dump(man, open(OUT + '/manifest.json', 'w'), separators=(',', ':'))
    print(fname, round(pos / SR, 2), 's', os.path.getsize(OUT + '/' + fname) // 1024, 'KB')
