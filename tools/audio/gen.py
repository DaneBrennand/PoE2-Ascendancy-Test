# Renders every game sound (procedural sound design + processed CC0 Kenney recordings, see assets/audio/CREDITS.md)
# to WAV; tools/audio/encode.sh then packs them into the Opus atlases in assets/audio/.  Usage:
#   python3 tools/audio/gen.py <kenney_wav_dir> <out_wav_dir> [only_prefix]
#   (kenney_wav_dir: the Kenney Impact / RPG / Interface .ogg files decoded to 48 kHz mono as k_<name>.wav:
#    for f in *.ogg; do ffmpeg -i $f -ac 1 -ar 48000 k_${f%.ogg}.wav; done)
#   python3 tools/audio/reel.py <out_wav_dir> reel.mp3     # listening reel
# Every sound is a function returning a mono (or (n,2) stereo) float array; VARIANTS renders several seeds per event.
import sys, os, json, zlib
import numpy as np
from dsp import *
import dsp

SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/out/audio/src'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/out/audio/wav'
ONLY = sys.argv[3] if len(sys.argv) > 3 else ''
os.makedirs(OUT, exist_ok=True)
_kc = {}


def K(name, gain=1.0):
    """a Kenney CC0 recording (pre-decoded to 48 kHz mono wav)"""
    if name not in _kc:
        from scipy.io import wavfile
        sr, x = wavfile.read(os.path.join(SRC, 'k_' + name + '.wav'))
        x = x.astype(np.float64) / (32768.0 if x.dtype == np.int16 else 1.0)
        _kc[name] = x
    return _kc[name] * gain


def KR(prefix, n, gain=1.0):   # random take out of a numbered set
    return K(f'{prefix}{int(R(0, n)):03d}', gain)


def loopify(x, xf):
    """seamless loop: the tail crossfades (equal power) into the head"""
    nx = N(xf); L = len(x) - nx
    out = x[:L].copy() if x.ndim == 1 else x[:L].copy()
    u = np.linspace(0, 1, nx)
    a = np.sqrt(u); b = np.sqrt(1 - u)
    if x.ndim == 2: a = a[:, None]; b = b[:, None]
    out[:nx] = x[:nx] * a + x[L:L + nx] * b
    return out


def st(l, r): return np.stack([l, r], 1)


# ================================================================== building blocks
def whoosh(dur=0.32, f0=350, f1=2600, peak=0.55, q=2.2, air=0.35, edge=0.35, ring=0.12, ringq=28, shimmer=0.0, post=0.75, sub=0.0, flutter=0.0):
    """blade swing: band-passed noise whose centre sweeps up as the edge approaches then falls past (doppler-ish),
    a low air push, a narrow whistle riding the sweep (blade sing) and a bright edge hiss around the peak"""
    n = N(dur); u = np.linspace(0, 1, n)
    rise = np.clip(u / peak, 0, 1); fall = np.clip((u - peak) / (1 - peak), 0, 1)
    fc = np.where(u < peak, f0 * (f1 / f0) ** (rise ** 1.6), f1 * ((f0 * post) / f1) ** (fall ** 0.8))
    env = bell_env(n, peak, 2.6, 1.5)
    x = bpf(pink(n), fc, q, 2) * env
    if air: x += air * lp(brown(n), np.clip(fc * 0.35, 80, 600), 0.7, 2) * bell_env(n, peak * 0.95, 2.0, 1.2)
    if edge: x += edge * hp(white(n), np.clip(fc * 1.6, 1500, 12000), 0.7, 2) * bell_env(n, peak, 6, 5)
    if ring: x += ring * bpf(white(n), fc * 1.15, ringq, 2) * bell_env(n, peak, 3, 2.2) * 6
    if shimmer:
        sh = modal(n, [R(3200, 3600), R(5100, 5600), R(7000, 7800), R(8900, 9600)], [0.09, 0.07, 0.05, 0.04], [1, 0.7, 0.5, 0.3])
        sh *= np.clip((u - peak * 0.9) * 20, 0, 1)
        x += shimmer * sh * 0.25
    if sub: x += sub * sine(glide(n, 70, 42), n) * bell_env(n, peak, 2, 1.8)
    if flutter:   # a broad blade turning through the air: 'whum-whum' amplitude flutter that speeds up with the swing
        fr = 12 + 26 * env
        x *= 1 - flutter * (0.5 + 0.5 * np.sin(np.cumsum(2 * np.pi * fr / SR)))
    return fade(x, 0.002, 0.03)


def thump(dur=0.25, f0=120, f1=45, tau=0.07, drive=1.5):
    n = N(dur)
    return sat(sine(glide(n, f0, f1, 0.5), n) * expdec(n, tau, 0.001), drive)


def boom(dur=2.0, f0=85, f1=26, tau=0.6, drive=2.0, rumble=0.5):
    n = N(dur); tau = tau * 0.65; drive = min(drive, 1.7)   # a punch that decays (heavy saturation turned the tail into a drone)
    x = sine(glide(n, f0, f1, 0.35), n) * expdec(n, tau, 0.003)
    x += rumble * lp(brown(n), 160, 0.7, 2) * expdec(n, tau * 1.6, 0.01)
    return sat(x, drive)


def crack(dur=0.12, f=900, bursts=6):
    """sharp multi-burst crack (thunder head, stone fracture)"""
    n = N(dur); x = np.zeros(n)
    for i in range(bursts):
        at = R(0, dur * 0.6) * (i / bursts) ** 0.5; L = N(R(0.004, 0.02))
        b = white(L) * expdec(L, L / SR / 3, 0) * R(0.4, 1)
        place(x, b, at)
    return hp(x, f, 0.7, 2)


def rumble(dur=2.5, f=180, tau=0.8, am=4.0):
    n = N(dur); t = np.arange(n) / SR
    x = lp(brown(n), f, 0.7, 2)
    mod = 0.5 + 0.5 * lp(np.abs(white(n)), am) * 6
    return x * np.clip(mod, 0, 2) * expdec(n, tau, 0.02)


def thunder(dur=2.6, big=1.0):
    n = N(dur); x = np.zeros(n)
    place(x, crack(0.16, 700, 9), 0.0, 1.0)
    place(x, crack(0.25, 300, 6), R(0.02, 0.06), 0.6)
    x += rumble(dur, 220, 0.5 + 0.4 * big, 5) * 0.9 * big
    x += crackle(n, 120, 2500, 9000, (0.0004, 0.002)) * expdec(n, 0.25) * 1.2
    return sat(x, 1.6)


def zap(dur=0.4, f=90):
    """electric buzz: saw with jittery FM through a band"""
    n = N(dur)
    fm = f * (1 + 0.4 * lp(white(n), 60) * 10)
    x = saw_bl(fm, n, 40)
    x = bpf(x, 1800, 0.8) + 0.4 * hp(x, 3000)
    return sat(x * expdec(n, dur * 0.35, 0.002), 3)


def bells(dur, f0, amp=1.0, tau=1.2, n_=None):
    """church-bell-like inharmonic modal partials"""
    n = N(dur)
    r = [0.5, 1.0, 1.183, 1.506, 2.0, 2.514, 2.662, 3.011, 4.166]
    dec = [tau * 1.6, tau, tau * 0.8, tau * 0.6, tau * 0.55, tau * 0.4, tau * 0.35, tau * 0.3, tau * 0.2]
    a = [0.5, 1, 0.6, 0.5, 0.45, 0.3, 0.25, 0.2, 0.12]
    return modal(n, [f0 * k for k in r], dec, a, 0.004) * amp


def metal(dur, f0, tau=0.35, bright=1.0):
    """struck armour plate / blade: inharmonic plate modes"""
    n = N(dur)
    r = [1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.50, 4.1, 5.3]
    return modal(n, [f0 * k for k in r], [tau * (1.1 - 0.08 * i) for i in range(10)], [1, .8, .6, .55, .5, .4, .35 * bright, .3 * bright, .25 * bright, .2 * bright], 0.01)


def fire_bed(n, roar=1.0, crack_rate=40, bright=1.0, flutter=7.0):
    """sustained fire: low roar with flutter, mid hiss, crackles"""
    t = np.arange(n) / SR
    fl = 0.6 + 0.4 * np.clip(0.5 + lp(white(n), flutter) * 9, 0, 1.4)
    x = roar * lp(brown(n), 380, 0.7, 2) * fl
    x += 0.25 * bright * bpf(pink(n), 2400, 0.6) * (0.5 + 0.5 * fl)
    x += 0.9 * crackle(n, crack_rate, 1200, 6500 * bright, (0.0006, 0.003))
    return x


def sizzle(dur, rate=900, bright=1.0):
    n = N(dur)
    x = hp(white(n), 3500, 0.7, 2) * 0.35 * (0.6 + 0.4 * np.abs(lp(white(n), 30)) * 8)
    x += crackle(n, rate, 3000, 11000 * bright, (0.0002, 0.0012)) * 0.8
    return x


def scrape(dur, f=2600, grain=60):
    n = N(dur)
    am = np.clip(lp(np.abs(white(n)), grain) * 9, 0, 2)
    return bpf(white(n), f, 1.2, 2) * am


def jingle(dur=0.25, k=4, lo=2500, hi=7000, tau=0.05):
    """armour / buckle rattle: a few tiny high metallic pings"""
    n = N(dur); x = np.zeros(n)
    for _ in range(k):
        p = modal(N(0.15), [R(lo, hi), R(lo, hi) * 1.43], [tau, tau * 0.7], [1, 0.5])
        place(x, p * R(0.3, 1), R(0, dur * 0.5))
    return x


def reverse_swell(dur=1.0, f0=300, f1=4000):
    n = N(dur); u = np.linspace(0, 1, n)
    x = bpf(pink(n), f0 * (f1 / f0) ** u, 1.5, 2) * u ** 3
    return x


def dark_chord(dur, root=55, vowel='o', per=3):
    return choir(N(dur), [root, root * 1.5, root * 2 * 1.0595, root * 2], vowel, per, 0.01, vib=4.5, vibd=0.01, breath=0.15)


def holy_chord(dur, root=220, vowel='a', per=3, notes=(1, 1.25, 1.5, 2)):
    return choir(N(dur), [root * k for k in notes], vowel, per, 0.008, vib=5.2, vibd=0.014, breath=0.06)


def swell_env(n, a, r):
    t = np.arange(n) / SR; d = n / SR
    return np.clip(t / a, 0, 1) ** 1.5 * np.clip((d - t) / r, 0, 1) ** 1.2


# ================================================================== PLAYER: locomotion
def foot_stone(run=False):
    take = K(f'footstep_concrete_{int(R(0,5)):03d}') if R() < 0.6 else K(f'footstep_{int(R(0,10))}')
    take = resample(take, R(0.88, 1.05))
    n = N(0.35); x = np.zeros(n)
    place(x, norm(take, 0.7), 0.0)
    place(x, thump(0.12, R(95, 120), 50, 0.025, 1.2) * (0.5 if run else 0.35), 0.002)
    g = crackle(N(0.09), 600, 2500, 8000, (0.0002, 0.0008)) * expdec(N(0.09), 0.03)
    place(x, g * (0.5 if run else 0.25), R(0.005, 0.02))
    if run: place(x, jingle(0.2, 3, 3000, 7500, 0.018) * 0.2, R(0.01, 0.04))
    x = hp(x, 45)
    return fade(x, 0.001, 0.05)


def foot_scuff():
    n = N(0.4); x = scrape(0.4, R(1800, 3000), 80) * bell_env(n, 0.2, 1.5, 2) * 0.5
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.5), 0.02)
    return fade(x)


def land():
    n = N(0.6); x = np.zeros(n)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.7), 0.0)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.6), R(0.03, 0.06))
    place(x, thump(0.3, 110, 40, 0.07, 1.8) * 0.8, 0)
    place(x, jingle(0.3, 5) * 0.3, 0.01)
    place(x, scrape(0.2, 2200, 90) * expdec(N(0.2), 0.06) * 0.3, 0.02)
    return fade(x)


def cloth_swish(dur=0.3, f0=250, f1=1200):
    return whoosh(dur, f0, f1, 0.45, 1.0, 0.6, 0.05, 0, 28, 0, 0.8)


def roll():
    n = N(0.95); x = np.zeros(n)
    place(x, cloth_swish(0.4, 200, 1100) * 0.6, 0.0)
    place(x, norm(K(f'impactSoft_heavy_{int(R(0,5)):03d}'), 0.6) + 0, 0.16)
    place(x, thump(0.25, 100, 45, 0.06, 1.6) * 0.7, 0.16)
    place(x, jingle(0.4, 6, 2200, 6500, 0.05) * 0.35, 0.17)
    place(x, norm(K(f'impactPlate_light_{int(R(0,5)):03d}'), 0.25), R(0.2, 0.3))
    place(x, scrape(0.35, 2000, 70) * bell_env(N(0.35), 0.3) * 0.25, 0.3)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.5), 0.62)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.45), 0.74)
    return fade(hp(x, 40))


def backstep():
    n = N(0.6); x = np.zeros(n)
    place(x, cloth_swish(0.3, 300, 1500) * 0.6, 0)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.55), 0.2)
    place(x, scrape(0.18, 2500, 90) * expdec(N(0.18), 0.05) * 0.3, 0.2)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.5), 0.33)
    place(x, jingle(0.2, 3) * 0.2, 0.2)
    return fade(x)


def sidestep():
    n = N(0.55); x = np.zeros(n)
    place(x, cloth_swish(0.28, 350, 1700) * 0.6, 0)
    place(x, scrape(0.25, 2300, 80) * bell_env(N(0.25), 0.2) * 0.35, 0.1)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.5), 0.3)
    place(x, jingle(0.2, 3) * 0.18, 0.1)
    return fade(x)


# ================================================================== PLAYER: blades
def sw_dual():
    """twin blades: two thin, fast, sharp sweeps a few ms apart"""
    d = R(0.26, 0.32); x = buf(d + 0.06)
    place(x, whoosh(d, R(450, 600), R(2600, 3400), R(0.5, 0.6), 2.6, 0.2, 0.5, 0.18, 30, 0.6), 0)
    place(x, whoosh(d * 0.9, R(500, 700), R(3000, 3800), R(0.5, 0.6), 2.8, 0.1, 0.4, 0.14, 34, 0.4) * 0.7, R(0.025, 0.05))
    return fade(x)


def sw_dual_heavy():
    d = R(0.36, 0.42); x = buf(d + 0.08)
    place(x, whoosh(d, R(300, 400), R(2000, 2600), 0.55, 2.0, 0.45, 0.5, 0.2, 26, 0.8, sub=0.25), 0)
    place(x, whoosh(d * 0.9, R(380, 480), R(2400, 3000), 0.55, 2.2, 0.2, 0.4, 0.15, 30, 0.5) * 0.75, R(0.04, 0.07))
    return fade(x)


def sw_gs():
    """greatsword: long, low, heavy air with a deep blade hum"""
    d = R(0.42, 0.5); n = N(d + 0.1); x = np.zeros(n)
    place(x, whoosh(d, R(160, 220), R(1100, 1500), R(0.55, 0.62), 1.4, 0.9, 0.35, 0.22, 22, 0.35, 0.7, sub=0.5, flutter=0.3), 0)
    hum = metal(d, R(240, 300), 0.15, 0.4) * bell_env(N(d), 0.55, 2, 1.5) * 0.12
    place(x, hum, 0)
    return fade(x)


def sw_gs_heavy():
    d = R(0.55, 0.65); n = N(d + 0.15); x = np.zeros(n)
    place(x, whoosh(d, R(120, 160), R(800, 1100), 0.6, 1.2, 1.2, 0.3, 0.25, 18, 0.5, 0.65, sub=0.9, flutter=0.4), 0)
    place(x, metal(d, R(180, 220), 0.2, 0.3) * bell_env(N(d), 0.6, 2, 1.5) * 0.15, 0)
    return fade(x)


def sw_fire():
    """Berserk layer on every swing: the blade drags a tongue of fire"""
    d = R(0.38, 0.48); n = N(d + 0.2); u = np.linspace(0, 1, n)
    x = bpf(sat(brown(n) * 1.5, 2), glide(n, 300, 1400, 0.7), 0.9, 2) * bell_env(n, 0.4, 2, 1.4)
    x += crackle(n, 260, 1500, 6000, (0.0005, 0.002)) * bell_env(n, 0.45, 1.5, 1) * 1.4
    x += 0.5 * lp(brown(n), 250, 0.7, 2) * bell_env(n, 0.35, 2, 1.5)
    return fade(x, 0.002, 0.05)


def bz_dash():
    n = N(1.0); x = np.zeros(n)
    place(x, thump(0.4, 90, 30, 0.12, 2.5) * 0.8, 0)
    place(x, whoosh(0.55, 150, 1800, 0.35, 1.0, 1.2, 0.6, 0.2, 18, 0.5, 0.5) * 0.9, 0.0)
    f = bpf(sat(brown(N(0.8)) * 2, 3), glide(N(0.8), 900, 200), 0.8, 2) * expdec(N(0.8), 0.25, 0.01)
    place(x, f * 0.8, 0.02)
    place(x, crackle(N(0.7), 300, 1500, 7000) * expdec(N(0.7), 0.2) * 1.2, 0.03)
    place(x, norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.4), 0.55)
    return fade(sat(x, 1.3))


def r_dash():
    """Readied Dash: a blink-fast streak - air torn open, then the cut"""
    n = N(0.75); x = np.zeros(n)
    place(x, whoosh(0.22, 600, 5000, 0.7, 1.5, 0.6, 0.8, 0.1, 30, 0.9), 0)
    place(x, crack(0.05, 2000, 3) * 0.4, 0.15)
    place(x, lp(brown(N(0.5)), 200, 0.7, 2) * expdec(N(0.5), 0.15) * 0.6, 0.14)
    return fade(x)


def swap_rip():
    """greatsword torn into twin blades: metal shriek + two draws + an energy snap"""
    n = N(0.9); x = np.zeros(n)
    sc = scrape(0.25, R(3000, 3600), 150) * bell_env(N(0.25), 0.8, 2, 0.6)
    place(x, sc * 0.6, 0)
    place(x, norm(K(f'draw_knife_{int(R(1,4))}'), 0.6), 0.02)
    place(x, norm(K(f'draw_knife_{int(R(1,4))}'), 0.5), 0.07)
    place(x, metal(0.8, R(620, 700), 0.25) * 0.25, 0.06)
    place(x, metal(0.8, R(830, 900), 0.22) * 0.2, 0.09)
    place(x, zap(0.2, 140) * 0.18, 0.05)
    place(x, thump(0.15, 140, 70, 0.03) * 0.4, 0.06)
    return fade(x)


def swap_snap():
    """twin blades snapped together into the greatsword: heavy clank, lock, a ringing low blade"""
    n = N(1.2); x = np.zeros(n)
    place(x, whoosh(0.18, 400, 1600, 0.8, 1.5, 0.3, 0.3, 0.05) * 0.5, 0)
    place(x, norm(K(f'impactMetal_heavy_{int(R(0,5)):03d}'), 0.7), 0.14)
    place(x, norm(K('metal_latch'), 0.45), 0.17)
    place(x, metal(1.0, R(260, 300), 0.45, 0.6) * 0.35, 0.14)
    place(x, thump(0.25, 120, 50, 0.06) * 0.6, 0.14)
    place(x, zap(0.25, 70) * 0.12, 0.14)
    return fade(x)


def stance():
    n = N(0.8); x = np.zeros(n)
    place(x, norm(K(f'draw_knife_{int(R(1,4))}'), 0.45), 0)
    place(x, cloth_swish(0.25, 300, 900) * 0.35, 0)
    place(x, metal(0.7, R(900, 1000), 0.3, 1.2) * 0.08, 0.08)
    return fade(x)


# ================================================================== PLAYER: impacts
def hit_flesh():
    """blade into flesh / dummy: snap of the edge, a wet chop, the body thump"""
    n = N(0.45); x = np.zeros(n)
    place(x, hp(white(N(0.006)), 3000) * 0.8, 0)
    ch = bpf(white(N(0.09)), R(500, 900), 1.3, 2) * expdec(N(0.09), 0.025, 0.0005)
    place(x, ch * 1.4, 0.001)
    place(x, norm(K(f'impactPunch_medium_{int(R(0,5)):03d}'), 0.6), 0.0)
    wet = bpf(white(N(0.18)), R(1200, 1900), 2.5) * np.clip(lp(white(N(0.18)), 90) * 10, 0, 1) * expdec(N(0.18), 0.05)
    place(x, wet * 0.8, 0.01)
    place(x, thump(0.15, 130, 60, 0.035, 1.6) * 0.6, 0)
    place(x, hp(white(N(0.05)), 5000) * expdec(N(0.05), 0.012) * 0.5, 0.002)   # the slice
    return fade(x)


def hit_armor():
    """blade on holy armour: hard clank, plate ring, the slice and a holy shimmer of struck light"""
    n = N(1.0); x = np.zeros(n)
    place(x, norm(K(f'impactPlate_heavy_{int(R(0,5)):03d}'), 0.6), 0)
    place(x, norm(K(f'impactMetal_medium_{int(R(0,5)):03d}'), 0.45), 0.003)
    place(x, metal(0.9, R(380, 470), 0.16, 1.0) * 0.35, 0)
    place(x, hp(white(N(0.06)), 4500) * expdec(N(0.06), 0.015) * 0.6, 0)
    place(x, thump(0.18, 140, 60, 0.04, 1.6) * 0.5, 0)
    place(x, bells(0.9, R(880, 1050), 1, 0.35) * 0.06, 0.01)
    place(x, sizzle(0.35, 600) * expdec(N(0.35), 0.1) * 0.4, 0.01)
    return fade(x)


def hit_heavy():
    """greatsword / big art landing: the flesh hit with a sub drop and crunch"""
    x = pad(hit_flesh(), 0.6)
    place(x, boom(0.9, 90, 35, 0.22, 2.2, 0.4) * 0.8, 0)
    place(x, crack(0.08, 800, 4) * 0.35, 0.003)
    return fade(x)


def wave_launch():
    """energy wave slice leaving the blade: a tearing rip of power"""
    n = N(0.8); x = np.zeros(n)
    rip = sat(saw_bl(glide(N(0.35), 70, 260, 0.6), N(0.35), 30), 3) * bell_env(N(0.35), 0.3, 1.5, 2)
    place(x, bpf(rip, 900, 0.7) * 0.4, 0)
    place(x, whoosh(0.5, 300, 3500, 0.25, 1.4, 0.6, 0.6, 0.15, 20, 0.4, 0.6) * 0.9, 0)
    place(x, crackle(N(0.5), 350, 2000, 9000, (0.0003, 0.0015)) * expdec(N(0.5), 0.15) * 1.0, 0.03)
    place(x, zap(0.3, 110) * 0.15, 0.02)
    return fade(x)


def wave_hit():
    n = N(0.8); x = np.zeros(n)
    place(x, hit_flesh() * 0.7, 0)
    place(x, sizzle(0.6, 900) * expdec(N(0.6), 0.18) * 0.6, 0.01)
    place(x, thump(0.3, 110, 40, 0.08, 2) * 0.6, 0)
    place(x, zap(0.25, 80) * 0.2, 0)
    return fade(x)


def cx_explode():
    """abyssal detonation: crackling mass + boom"""
    n = N(1.8); x = np.zeros(n)
    place(x, boom(1.6, 95, 30, 0.35, 2.5, 0.6), 0)
    place(x, crack(0.15, 600, 7) * 0.7, 0)
    place(x, crackle(N(1.2), 900, 1200, 8000, (0.0004, 0.002)) * expdec(N(1.2), 0.35) * 1.4, 0.01)
    place(x, sat(bpf(brown(N(1.0)), glide(N(1.0), 1800, 250), 0.8, 2) * 3, 2) * expdec(N(1.0), 0.3) * 0.5, 0)
    return fade(x)


def scorch():
    n = N(1.8); x = sizzle(1.8, 700) * expdec(n, 0.6, 0.02)
    x += fire_bed(n, 0.4, 25) * expdec(n, 0.5, 0.05) * 0.5
    return fade(x, 0.01, 0.2)


def frost():
    n = N(1.5); x = np.zeros(n)
    for _ in range(40):
        p = modal(N(0.12), [R(3000, 9000), R(4000, 11000)], [0.03, 0.02], [1, 0.6]); place(x, p * R(0.1, 0.5), R(0, 1.1) ** 1.5)
    x += hp(white(n), 5000, 0.7, 2) * expdec(n, 0.4, 0.05) * 0.15
    return fade(x)


def blood():
    n = N(0.35); x = np.zeros(n)
    for i in range(int(R(2, 5))):
        L = N(R(0.03, 0.08)); s = lp(white(L), R(800, 1800), 1.5) * expdec(L, R(0.008, 0.02), 0.001)
        place(x, s * R(0.4, 1), R(0, 0.15))
    x += modal(n, [R(300, 600)], [0.02], [0.3]) * 0.4
    return fade(x)


# ================================================================== PLAYER: big arts
def charge_start():
    n = N(1.4); u = np.linspace(0, 1, n); x = np.zeros(n)
    x += reverse_swell(1.4, 200, 3000) * 0.7
    x += sat(saw_bl(glide(n, 45, 90), n, 30), 2) * u ** 2 * 0.25
    x += crackle(n, 120, 1500, 6000) * u ** 2 * 0.6
    return fade(x, 0.05, 0.05)


def charge_loop():
    d = 4.0 + 0.6; n = N(d); t = np.arange(n) / SR
    x = sat(saw_bl(55 * (1 + 0.003 * np.sin(2 * np.pi * 0.25 * t)), n, 40) + saw_bl(55.6, n, 40) + 0.6 * saw_bl(110.3, n, 30), 1.8)
    x = lp(x, 700, 1.2) * 0.35
    x += lp(brown(n), 120, 0.7, 2) * 0.4
    x += crackle(n, 160, 1500, 7000) * 0.8
    x += bpf(pink(n), 1800 + 400 * np.sin(2 * np.pi * 0.5 * t), 3) * 0.15
    return loopify(x, 0.6)


def tier_up(k):
    n = N(2.2); x = np.zeros(n)
    place(x, reverse_swell(0.25, 500, 6000) * 0.6, 0)
    place(x, metal(2.0, 150 if k == 1 else 120, 0.7, 0.7) * 0.45, 0.25)
    place(x, boom(1.8, 75, 32, 0.4 + 0.2 * k, 2.2, 0.4) * (0.8 + 0.2 * k), 0.25)
    place(x, norm(K(f'impactMetal_heavy_{int(R(0,5)):03d}'), 0.5), 0.25)
    place(x, crackle(N(1.0), 500, 1500, 8000) * expdec(N(1.0), 0.3) * 1.2, 0.25)
    if k == 2: place(x, dark_chord(1.8, 55, 'o', 2) * swell_env(N(1.8), 0.05, 1.4) * 0.45, 0.25)
    return fade(x)


def splitter_release():
    return sw_gs_heavy() * 1.0


def splitter_impact(tier):
    d = [2.2, 3.0, 4.5][tier]; n = N(d); x = np.zeros(n)
    place(x, boom(d, 80 - 8 * tier, 24, 0.5 + 0.35 * tier, 2.5, 0.8), 0)
    place(x, crack(0.2, 500, 9) * (0.8 + 0.2 * tier), 0)
    place(x, norm(K(f'impactMining_{int(R(0,5)):03d}'), 0.6), 0)
    place(x, metal(1.5, 210, 0.5) * 0.35, 0)
    deb = np.zeros(N(d))   # debris: stone chunks pattering down
    for _ in range(20 + 25 * tier):
        p = norm(K(f'impactMining_{int(R(0,5)):03d}'), R(0.05, 0.3)); p = resample(p, R(1.0, 1.8))
        place(deb, p, R(0.15, d * 0.6) ** 1.0)
    x += lp(deb, 5000) * 0.8
    x += rumble(d, 160, 0.6 + 0.5 * tier, 3) * 0.9
    x += crackle(n, 300 + 300 * tier, 1500, 7000) * expdec(n, 0.4 + 0.3 * tier) * 1.2
    if tier >= 1: place(x, dark_chord(d * 0.8, 49, 'o', 2) * swell_env(N(d * 0.8), 0.02, d * 0.6) * 0.35 * tier, 0)
    if tier == 2:   # the rend grinding away toward the horizon
        g = scrape(3.5, 900, 25) * bell_env(N(3.5), 0.12, 1, 1.3) * 0.5 + lp(brown(N(3.5)), 200) * bell_env(N(3.5), 0.1, 1, 1.5) * 0.6
        place(x, sat(g, 2), 0.2)
    return fade(sat(x, 1.4), 0.001, 0.2)


def ice_lance():
    """Lunging Strike frost lance: glass crack, a shimmering beam burst, glittering tail"""
    n = N(1.6); x = np.zeros(n)
    place(x, norm(K(f'impactGlass_heavy_{int(R(0,5)):03d}'), 0.5), 0)
    place(x, crack(0.08, 3000, 5) * 0.6, 0)
    beam = bpf(white(N(0.6)), glide(N(0.6), 6000, 2500), 4, 2) * bell_env(N(0.6), 0.15, 1, 1.5)
    place(x, beam * 0.7, 0.01)
    place(x, whoosh(0.4, 800, 6000, 0.3, 1.5, 0.3, 0.6, 0.15, 30, 0.6) * 0.7, 0)
    place(x, modal(N(1.2), [1760, 2637, 3520, 5274], [0.5, 0.4, 0.3, 0.2], [1, .7, .5, .3]) * 0.15, 0.02)
    place(x, frost()[:N(1.4)] * 0.8, 0.1)
    place(x, thump(0.3, 120, 50, 0.07) * 0.6, 0)
    return fade(x)


def ice_impact():
    n = N(1.0); x = np.zeros(n)
    place(x, norm(K(f'impactGlass_medium_{int(R(0,5)):03d}'), 0.6), 0)
    place(x, norm(K(f'impactGlass_light_{int(R(0,5)):03d}'), 0.4), R(0.02, 0.05))
    place(x, crack(0.1, 2500, 6) * 0.5, 0)
    place(x, frost()[:N(0.9)] * 0.6, 0.02)
    place(x, thump(0.2, 130, 55, 0.05) * 0.5, 0)
    return fade(x)


# ================================================================== PLAYER: hurt / death
def hurt(heavy=False):
    n = N(0.9); x = np.zeros(n)
    place(x, norm(K(f'impactPunch_heavy_{int(R(0,5)):03d}'), 0.7), 0)
    place(x, norm(K(f'impactPlate_light_{int(R(0,5)):03d}'), 0.4), 0.005)
    place(x, jingle(0.4, 6, 2000, 6000, 0.06) * 0.35, 0.01)
    place(x, thump(0.3, 120, 45, 0.08 if heavy else 0.05, 2) * (0.9 if heavy else 0.6), 0)
    place(x, cloth_swish(0.2, 300, 1000) * 0.25, 0.02)
    if heavy:
        place(x, norm(K(f'impactPlate_heavy_{int(R(0,5)):03d}'), 0.5), 0.02)
        place(x, boom(0.8, 80, 32, 0.18, 2, 0.3) * 0.6, 0)
    return fade(x)


def burn_tick():
    n = N(0.45); x = sizzle(0.45, 1500, 1.1) * expdec(n, 0.12, 0.003)
    place(x, thump(0.1, 140, 80, 0.02) * 0.2, 0)
    return fade(x)


def player_death():
    n = N(2.2); x = np.zeros(n)
    place(x, hurt(True), 0)
    place(x, norm(K(f'impactSoft_heavy_{int(R(0,5)):03d}'), 0.7), 0.55)
    place(x, jingle(0.6, 10, 1800, 6000, 0.08) * 0.4, 0.56)
    place(x, norm(K(f'impactPlate_medium_{int(R(0,5)):03d}'), 0.45), 0.6)
    place(x, thump(0.4, 90, 35, 0.12, 2) * 0.8, 0.55)
    place(x, norm(K(f'impactMetal_light_{int(R(0,5)):03d}'), 0.35), 0.9)   # the blades clatter down
    place(x, norm(K(f'impactMetal_light_{int(R(0,5)):03d}'), 0.25), 1.02)
    return fade(x)


# ================================================================== BERSERK / BONE FORM
def bz_gather():
    """the cast rising into the transform: suction, a growing dissonant growl, heart thuds closing in"""
    d = 0.75; n = N(d); u = np.linspace(0, 1, n); x = np.zeros(n)
    x += reverse_swell(d, 150, 2500) * 0.8
    g = sat(saw_bl(glide(n, 40, 75), n, 40) + saw_bl(glide(n, 42.4, 79.5), n, 40), 2.5)
    x += lp(g, glide(n, 200, 1500), 1.5) * u ** 2 * 0.35
    for at in (0.12, 0.38, 0.58): place(x, thump(0.18, 70, 40, 0.05, 2) * (0.35 + at), at)
    x += crackle(n, 200, 1200, 6000) * u ** 3 * 0.8
    return fade(x, 0.02, 0.005)


def bz_nova(enter=True):
    d = 3.2 if enter else 2.2; n = N(d); x = np.zeros(n)
    place(x, boom(d, 95 if enter else 75, 22, 0.8 if enter else 0.5, 2.8, 0.9), 0)
    roar = sat(brown(n) * 3, 3)
    roar = lp(roar, glide(n, 4000, 250, 0.5), 0.9) * expdec(n, 0.6 if enter else 0.4, 0.004)
    x += roar * (0.7 if enter else 0.5)
    place(x, crack(0.2, 400, 10) * 0.8, 0)
    x += crackle(n, 900, 1000, 7000) * expdec(n, 0.6, 0.005) * 1.3
    place(x, whoosh(1.0, 120, 1500, 0.1, 0.9, 1.0, 0.3, 0.1, 18, 0, 0.6) * 0.6, 0)
    if enter:
        place(x, dark_chord(2.4, 41.2, 'o', 3) * swell_env(N(2.4), 0.01, 2.0) * 0.55, 0)
        place(x, metal(2.5, 97, 0.9, 0.5) * 0.25, 0)
    else:
        x += sizzle(d, 500) * expdec(n, 0.9, 0.2) * 0.35
    return fade(sat(x, 1.3), 0.001, 0.3)


def heart():
    """one lub-dub (looped by the engine; its rate follows the remaining Berserk time)"""
    d = 0.86; n = N(d); x = np.zeros(n)
    place(x, sat(sine(glide(N(0.2), 62, 38), N(0.2)) * expdec(N(0.2), 0.06, 0.004), 1.8), 0.0)
    place(x, sat(sine(glide(N(0.2), 58, 36), N(0.2)) * expdec(N(0.2), 0.05, 0.004), 1.6) * 0.7, 0.24)
    x = lp(x, 160) + 0.02 * lp(brown(n), 90)
    return x


def bz_burn():
    d = 6.6; n = N(d)
    x = fire_bed(n, 1.0, 55, 0.9, 6)
    x = sat(x * 0.9, 1.3)
    return loopify(x, 0.6)


def bz_ready():
    n = N(2.0); x = np.zeros(n)
    place(x, reverse_swell(0.5, 300, 5000) * 0.5, 0)
    place(x, metal(1.5, 82, 0.8, 0.4) * 0.4, 0.5)
    place(x, thump(0.4, 70, 35, 0.12, 2.5) * 0.7, 0.5)
    place(x, sizzle(1.3, 600) * expdec(N(1.3), 0.4) * 0.35, 0.5)
    place(x, dark_chord(1.4, 55, 'u', 2) * swell_env(N(1.4), 0.01, 1.2) * 0.3, 0.5)
    return fade(x)


def ghost_loop():
    """bone form: soft spectral ghostfire around the body"""
    d = 8.6; n = N(d); t = np.arange(n) / SR
    fl = np.clip(0.55 + lp(white(n), 2.5) * 14, 0.1, 1.3)
    x = lp(pink(n), 700, 0.7) * 0.25 * fl
    x += bpf(white(n), 3200 + 900 * np.sin(2 * np.pi * 0.13 * t), 4) * 0.25 * np.clip(0.5 + lp(white(n), 1.5) * 18, 0, 1.4)
    tone = sum(np.sin(2 * np.pi * f * t + R(0, 6)) * (0.5 + 0.5 * np.sin(2 * np.pi * R(0.05, 0.15) * t + R(0, 6))) for f in (659.3, 987.8, 1318.5, 1975.5))
    x += tone * 0.02
    x += lp(crackle(n, 6, 2000, 5000, (0.001, 0.004)), 3000) * 0.12
    return loopify(x, 0.6)


def flame_wall():
    d = 6.6; n = N(d)
    x = fire_bed(n, 1.3, 90, 1.0, 5)
    x += lp(brown(n), 90, 0.7, 2) * 0.6
    return loopify(sat(x, 1.4), 0.6)


# ================================================================== BOSS
def boss_step(run=False):
    n = N(0.7); x = np.zeros(n)
    place(x, thump(0.35, R(70, 85), 32, 0.09 if run else 0.07, 2.2) * 0.9, 0)
    take = resample(norm(K(f'footstep_concrete_{int(R(0,5)):03d}'), 0.8), R(0.62, 0.75))
    place(x, take, 0)
    place(x, resample(norm(K(f'impactPlate_heavy_{int(R(0,5)):03d}'), 0.3), R(0.7, 0.85)), 0.005)
    place(x, jingle(0.4, 6, 1800, 5000, 0.07) * 0.3, 0.02)
    return fade(lp(x, 9000))


def wing_flap():
    """great feathered wing beat: a huge whomp of air + feather flutter"""
    d = R(0.6, 0.75); n = N(d); u = np.linspace(0, 1, n)
    x = lp(brown(n), glide(n, 120, 600, 0.6) * (1 + 0 * u), 0.8, 2) * bell_env(n, 0.35, 2, 1.4) * 1.5
    fl = 0.5 + 0.5 * np.sign(np.sin(2 * np.pi * R(28, 40) * np.arange(n) / SR))
    x += hp(white(n), 1400, 0.7, 2) * lp(fl, 300) * bell_env(n, 0.4, 2, 2) * 0.25
    x += bpf(pink(n), glide(n, 300, 1100), 1.0) * bell_env(n, 0.38, 2, 1.6) * 0.5
    x += thump(d, 70, 40, 0.12, 1.4) * np.clip((u - 0.3) * 8, 0, 1) * 0.35
    return fade(x, 0.01, 0.05)


def boss_swing():
    """spear sweep wreathed in holy light: heavy pole air + bright sizzling edge"""
    d = R(0.5, 0.6); n = N(d + 0.3); x = np.zeros(n)
    place(x, whoosh(d, R(180, 240), R(1300, 1700), 0.55, 1.3, 1.0, 0.5, 0.15, 20, 0.6, 0.7, sub=0.5, flutter=0.3), 0)
    place(x, sizzle(d, 500, 1.2) * bell_env(N(d), 0.6, 2, 1.2) * 0.3, 0)
    place(x, bells(0.5, R(1300, 1500), 1, 0.2) * 0.04, d * 0.5)
    return fade(x)


def boss_thrust():
    d = R(0.32, 0.4); n = N(d + 0.3); x = np.zeros(n)
    place(x, whoosh(d, R(400, 500), R(2400, 3000), 0.7, 1.6, 0.6, 0.7, 0.1, 25, 0.6, 0.6, sub=0.4), 0)
    place(x, sizzle(d, 700) * bell_env(N(d), 0.7, 2, 1) * 0.3, 0)
    return fade(x)


def boss_slam():
    n = N(2.8); x = np.zeros(n)
    place(x, boom(2.6, 85, 25, 0.6, 2.6, 0.8), 0)
    place(x, thunder(2.4, 0.7) * 0.7, 0)
    place(x, norm(K(f'impactMining_{int(R(0,5)):03d}'), 0.5), 0)
    place(x, holy_chord(1.6, 196, 'a', 2) * swell_env(N(1.6), 0.005, 1.4) * 0.25, 0)
    place(x, bells(2.0, 392, 1, 0.7) * 0.08, 0)
    return fade(x)


def boss_dive():
    n = N(1.2); x = np.zeros(n)
    place(x, whoosh(0.9, 120, 1200, 0.55, 0.9, 1.4, 0.4, 0.1, 15, 0, 0.6, sub=0.6), 0)
    place(x, zap(0.6, 70) * 0.15, 0.2)
    place(x, crackle(N(0.8), 300, 2000, 9000) * bell_env(N(0.8), 0.6) * 0.8, 0.1)
    return fade(x)


def spear_throw():
    n = N(1.0); x = np.zeros(n)
    place(x, whoosh(0.4, 300, 4000, 0.4, 1.4, 0.8, 0.6, 0.1, 25, 0.6, 0.6, sub=0.4), 0)
    place(x, zap(0.5, 120) * 0.25, 0.08)
    place(x, crack(0.08, 1500, 4) * 0.4, 0.12)
    place(x, bells(0.8, 784, 1, 0.3) * 0.05, 0.1)
    return fade(x)


def spear_flight():
    d = 1.6; n = N(d)
    x = sizzle(d, 1400) * 0.6 + zap(d, 95) * 0.25 / 0.4
    x += bpf(pink(n), 1600, 2) * 0.3
    return loopify(x, 0.4)


def holy_strike(big=False):
    d = 3.2 if big else 2.4; n = N(d); x = np.zeros(n)
    place(x, thunder(d, 1.0 if big else 0.7), 0)
    place(x, boom(d * 0.8, 90, 28, 0.45 if big else 0.3, 2.5, 0.6) * (1.0 if big else 0.7), 0)
    place(x, sizzle(1.0, 1200) * expdec(N(1.0), 0.25) * 0.4, 0)
    if big:
        place(x, holy_chord(2.2, 220, 'a', 2) * swell_env(N(2.2), 0.005, 1.8) * 0.28, 0)
        place(x, bells(2.5, 440, 1, 0.8) * 0.1, 0)
    else:
        place(x, bells(1.4, R(500, 700), 1, 0.4) * 0.05, 0)
    return fade(x, 0.001, 0.3)


def sigil():
    """holy sigil telegraph: bright bells climbing as the strike charges, an electric hum crescendo"""
    d = 1.0; n = N(d); u = np.linspace(0, 1, n); x = np.zeros(n)
    base = R(520, 600)
    for i, k in enumerate([1, 1.25, 1.5, 2, 2.5]): place(x, bells(0.9, base * k, 1, 0.25) * 0.05, i * 0.16)
    x += sat(saw_bl(glide(n, 100, 140), n, 30), 2) * u ** 2.5 * 0.06
    x += bpf(white(n), glide(n, 1500, 5000), 6) * u ** 3 * 0.35
    x += crackle(n, 80, 3000, 9000, (0.0003, 0.001)) * u ** 2 * 0.5
    return fade(x, 0.005, 0.01)


def boss_cast():
    n = N(1.8); x = np.zeros(n)
    x += holy_chord(1.8, 262, 'a', 2) * swell_env(n, 0.8, 0.8) * 0.35
    place(x, reverse_swell(1.2, 500, 6000) * 0.4, 0)
    place(x, zap(0.6, 140) * 0.2, 1.1)
    place(x, crack(0.06, 2000, 3) * 0.3, 1.2)
    return fade(x)


def ire_gather():
    d = 2.2; n = N(d); u = np.linspace(0, 1, n); x = np.zeros(n)
    x += holy_chord(d, 330, 'a', 3, (1, 1.5, 2, 2.5)) * u ** 1.5 * 0.45
    x += reverse_swell(d, 200, 7000) * 0.5
    x += sat(saw_bl(glide(n, 60, 110), n, 30), 1.6) * u ** 2 * 0.1
    x += lp(brown(n), 150) * u ** 2 * 0.4
    return fade(x, 0.05, 0.02)


def ire_fire():
    n = N(2.2); x = np.zeros(n)
    place(x, boom(2.0, 95, 30, 0.45, 2.5, 0.6), 0)
    place(x, crack(0.15, 900, 7) * 0.6, 0)
    place(x, sizzle(1.5, 2000, 1.2) * expdec(N(1.5), 0.4) * 0.6, 0)
    place(x, holy_chord(1.8, 330, 'a', 2, (1, 1.5, 2, 3)) * swell_env(N(1.8), 0.003, 1.6) * 0.3, 0)
    place(x, bells(2, 660, 1, 0.6) * 0.07, 0)
    return fade(x)


def ire_loop():
    d = 4.6; n = N(d); t = np.arange(n) / SR
    fl = 0.7 + 0.3 * np.clip(lp(white(n), 14) * 10, -1, 1)
    x = bpf(pink(n), 2200, 0.7, 2) * fl * 0.6
    x += hp(white(n), 5000, 0.7, 2) * fl * 0.2
    x += sat(saw_bl(73.4 * (1 + 0.002 * np.sin(2 * np.pi * 0.3 * t)), n, 30) + saw_bl(73.9, n, 30), 2) * 0.12
    x += lp(brown(n), 140, 0.7, 2) * 0.5
    x += holy_chord(d, 440, 'a', 2, (1, 1.5, 2)) * 0.18
    x += crackle(n, 400, 2000, 9000) * 0.8
    return loopify(x, 0.6)


def ire_end():
    n = N(1.8); u = np.linspace(0, 1, n)
    x = bpf(pink(n), glide(n, 3000, 300), 0.9, 2) * (1 - u) ** 2 * 0.8
    x += sizzle(1.8, 700) * (1 - u) ** 3 * 0.4
    x += holy_chord(1.8, 330, 'a', 2, (1, 1.5)) * (1 - u) ** 2 * 0.15
    return fade(x, 0.01, 0.05)


def rf_ignite():
    n = N(2.4); x = np.zeros(n)
    wh = lp(sat(brown(N(1.2)) * 2, 2), glide(N(1.2), 300, 3000, 0.4), 0.8, 2) * bell_env(N(1.2), 0.3, 1.5, 1.4)
    place(x, wh * 1.0, 0)
    place(x, thump(0.5, 80, 35, 0.12, 2) * 0.7, 0.25)
    place(x, crackle(N(1.6), 700, 1500, 8000) * expdec(N(1.6), 0.5) * 1.2, 0.2)
    place(x, bells(2.0, 330, 1, 0.8) * 0.12, 0.25)
    place(x, holy_chord(2.0, 165, 'o', 2, (1, 1.5, 2, 2.5)) * swell_env(N(2.0), 0.02, 1.6) * 0.3, 0.25)
    return fade(x)


def rf_loop():
    d = 6.6; n = N(d)
    x = fire_bed(n, 1.2, 120, 1.2, 8)
    x += holy_chord(d, 220, 'a', 1, (1, 1.5, 2)) * 0.12
    x += sizzle(d, 300) * 0.2
    return loopify(sat(x, 1.3), 0.6)


def blink_out():
    n = N(1.3); u = np.linspace(0, 1, n); x = np.zeros(n)
    x += sat(saw_bl(glide(n, 80, 400, 2), n, 30), 3) * u ** 2 * 0.12
    x += reverse_swell(1.3, 600, 8000) * 0.5
    x += crackle(n, 600, 2500, 10000) * u ** 2 * 0.8
    place(x, crack(0.1, 1500, 5) * 0.6, 1.2)
    return fade(x, 0.01, 0.01)


def phase_rise():
    d = 1.8; n = N(d); u = np.linspace(0, 1, n)
    x = holy_chord(d, 247, 'a', 3, (1, 1.2, 1.5, 2)) * u ** 1.4 * 0.45
    x += reverse_swell(d, 100, 6000) * 0.5 + rumble(d, 120, 9, 3) * u * 0.6
    return fade(x, 0.05, 0.02)


def phase_ascend():
    d = 5.0; n = N(d); x = np.zeros(n)
    place(x, thunder(4.5, 1.2), 0)
    place(x, boom(4.5, 100, 22, 1.0, 3, 1.0), 0)
    place(x, holy_chord(4.2, 294, 'a', 3, (1, 1.19, 1.5, 2, 2.38)) * swell_env(N(4.2), 0.01, 3.4) * 0.45, 0)
    place(x, bells(4.5, 294, 1, 1.4) * 0.15, 0)
    place(x, bells(4.0, 440, 1, 1.0) * 0.1, 0.05)
    x += crackle(n, 600, 2000, 9000) * expdec(n, 1.0, 0.01) * 0.8
    return fade(sat(x, 1.2), 0.001, 0.4)


def boss_flinch():
    n = N(0.8); x = np.zeros(n)
    place(x, norm(K(f'impactPlate_medium_{int(R(0,5)):03d}'), 0.5), 0)
    place(x, jingle(0.5, 8, 1800, 5000, 0.08) * 0.45, 0)
    place(x, thump(0.25, 90, 40, 0.06, 2) * 0.5, 0)
    place(x, wing_flap()[:N(0.5)] * 0.35, 0.03)
    return fade(x)


def boss_knockdown():
    n = N(2.4); x = np.zeros(n)
    place(x, boss_flinch() * 0.8, 0)
    place(x, norm(K(f'impactMetal_heavy_{int(R(0,5)):03d}'), 0.6), 0.55)
    place(x, norm(K(f'impactPlate_heavy_{int(R(0,5)):03d}'), 0.6), 0.6)
    place(x, boom(1.4, 75, 30, 0.3, 2.4, 0.6) * 0.9, 0.55)
    place(x, jingle(0.9, 14, 1500, 5000, 0.1) * 0.5, 0.57)
    place(x, scrape(0.6, 1500, 40) * bell_env(N(0.6), 0.2) * 0.3, 0.65)
    return fade(x)


def boss_death():
    d = 7.0; n = N(d); x = np.zeros(n); u = np.linspace(0, 1, n)
    place(x, boss_knockdown() * 0.7, 0)
    # a lament: the chord slides down as he falls
    ch = choir(n, [294, 349, 440, 587], 'a', 3, 0.01, vib=4.8, vibd=0.012, breath=0.08)
    ch = resample(np.concatenate([ch, ch[:N(2)]]), 1.0)[:n]
    x += ch * swell_env(n, 0.8, 3.5) * 0.35
    for i, f in enumerate([587, 440, 349, 294, 220]): place(x, bells(3, f, 1, 1.0) * 0.06, 0.6 + i * 0.55)
    x += rumble(d, 120, 3, 2) * 0.4
    return fade(x, 0.001, 0.8)


def boss_dissolve():
    d = 4.5; n = N(d); u = np.linspace(0, 1, n); x = np.zeros(n)
    for _ in range(140):
        at = R(0, d - 0.5); f = 1500 * 2 ** (R(0, 2.5) + at / d)
        p = modal(N(0.5), [f, f * 2.01], [0.15, 0.08], [1, 0.3]); place(x, p * R(0.05, 0.25) * (0.3 + at / d), at)
    x += hp(pink(n), 4000) * bell_env(n, 0.6) * 0.08
    x += holy_chord(d, 587, 'a', 1, (1, 1.5, 2)) * bell_env(n, 0.5, 1.5, 1.5) * 0.15
    return fade(x, 0.1, 0.4)


def boss_intro():
    d = 2.1; n = N(d); u = np.linspace(0, 1, n)
    x = holy_chord(d, 220, 'a', 3, (1, 1.5, 2, 3)) * u ** 1.3 * 0.5
    x += reverse_swell(d, 200, 7000) * 0.5
    x += bpf(white(n), glide(n, 800, 4000), 8) * u ** 2 * 0.3
    return fade(x, 0.1, 0.01)


def boss_land():
    d = 4.5; n = N(d); x = np.zeros(n)
    place(x, holy_strike(True), 0)
    place(x, boom(4.0, 70, 20, 0.9, 3, 1.0) * 0.9, 0)
    place(x, holy_chord(3.5, 220, 'a', 3, (1, 1.25, 1.5, 2, 3)) * swell_env(N(3.5), 0.005, 3.0) * 0.4, 0)
    deb = np.zeros(N(2.0))
    for _ in range(30): place(deb, resample(norm(K(f'impactMining_{int(R(0,5)):03d}'), R(0.05, 0.25)), R(1, 1.8)), R(0.1, 1.5))
    place(x, lp(deb, 5000) * 0.6, 0)
    return fade(sat(x, 1.2), 0.001, 0.4)


# ================================================================== UI
def ui_lock(on=True):
    n = N(0.5); x = np.zeros(n)
    place(x, norm(K(f'tick_00{1 if on else 2}'), 0.35), 0)
    place(x, bells(0.45, 1320 if on else 990, 1, 0.12) * 0.12, 0.003)
    if on: place(x, bells(0.4, 1980, 1, 0.1) * 0.06, 0.035)
    return fade(x)


def ui_click():
    return fade(norm(K('click_002'), 0.4))


def ui_died():
    d = 5.0; n = N(d); x = np.zeros(n)
    place(x, reverse_swell(0.9, 100, 2500) * 0.4, 0)
    place(x, boom(4.0, 60, 24, 1.2, 2.2, 0.6), 0.9)
    place(x, metal(4.0, 65, 1.4, 0.4) * 0.3, 0.9)
    place(x, dark_chord(3.8, 41.2, 'u', 3) * swell_env(N(3.8), 0.02, 3.0) * 0.5, 0.9)
    place(x, bells(4, 110, 1, 1.6) * 0.15, 0.9)
    return st(*[fade(x, 0.01, 0.5)] * 2)


def ui_felled():
    d = 6.0; n = N(d); x = np.zeros(n)
    place(x, boom(3.0, 70, 30, 0.6, 2, 0.5) * 0.6, 0)
    place(x, bells(5.5, 196, 1, 1.8) * 0.3, 0)
    place(x, bells(5.0, 294, 1, 1.4) * 0.15, 0.02)
    place(x, holy_chord(5.5, 196, 'a', 3, (1, 1.5, 2, 2.5, 3)) * swell_env(N(5.5), 0.25, 3.5) * 0.45, 0)
    l = fade(x, 0.001, 0.6)
    return st(l, np.roll(l, N(0.011)))


# ================================================================== AMBIENCE
def amb_temple():
    """dark temple: wind moaning through stone halls, low room drone (stereo)"""
    d = 30.0; n = N(d); t = np.arange(n) / SR; ch = []
    for c in range(2):
        g = np.clip(0.55 + lp(white(n), 0.25) * 40, 0.15, 1.4)   # gusts
        f1 = 380 + 160 * np.sin(2 * np.pi * 0.031 * t + c * 1.3) + 80 * lp(white(n), 0.5) * 30
        f2 = 900 + 300 * np.sin(2 * np.pi * 0.023 * t + 2 + c)
        x = bpf(pink(n), f1, 6, 2) * g * 0.6 + bpf(pink(n), f2, 9, 2) * g ** 1.5 * 0.3
        x += lp(brown(n), 110, 0.7, 2) * 0.35 + hp(pink(n), 3000) * 0.015 * g
        ch.append(x)
    return loopify(st(*ch), 2.0)


def drip():
    n = N(0.4); x = np.zeros(n)
    f0 = R(900, 1600)
    L = N(0.05); blip = sine(glide(L, f0, f0 * R(1.8, 2.6), 0.6), L) * expdec(L, 0.012, 0.0005)
    place(x, blip, 0)
    if R() < 0.6: place(x, blip * 0.3, R(0.06, 0.12))
    return fade(x)


def amb_sanctum():
    """sanctum: a faint holy hum (distant choir sustain) over a cold room tone (stereo)"""
    d = 24.0; n = N(d); t = np.arange(n) / SR; ch = []
    for c in range(2):
        x = choir(n, [220, 330, 440, 554.4], 'a', 2, 0.01, vib=4.0, vibd=0.006, breath=0.12) * 0.25
        x *= 0.6 + 0.4 * np.sin(2 * np.pi * 0.04 * t + c * 2.1) ** 2
        x = lp(x, 2500)
        x += lp(brown(n), 90, 0.7, 2) * 0.5 + bpf(pink(n), 500, 3) * 0.08
        ch.append(x)
    return loopify(st(*ch), 2.0)


def brazier():
    d = 6.6; n = N(d)
    x = fire_bed(n, 0.7, 45, 1.0, 5)
    return loopify(x, 0.6)


def amb_wrath():
    """phase two: the sanctum corrupted - a dark dissonant drone, distant rumbling"""
    d = 20.0; n = N(d); t = np.arange(n) / SR; ch = []
    for c in range(2):
        x = sat(saw_bl(36.7 * (1 + 0.003 * np.sin(2 * np.pi * 0.07 * t + c)), n, 30) + saw_bl(38.9, n, 30), 1.5)
        x = lp(x, 260 + 120 * np.sin(2 * np.pi * 0.05 * t + c), 1.5) * 0.4
        x += rumble(d, 140, 1e9, 1.5) * 0.4
        x += bpf(pink(n), 1200, 4) * 0.05
        ch.append(x)
    return loopify(st(*ch), 2.0)


# ================================================================== table: name -> (fn, variants, target peak dBFS)
SOUNDS = {
    'foot_walk': (lambda: foot_stone(False), 8, -6), 'foot_run': (lambda: foot_stone(True), 8, -4), 'foot_scuff': (foot_scuff, 3, -8),
    'land': (land, 2, -3), 'roll': (roll, 3, -3), 'backstep': (backstep, 3, -4), 'sidestep': (sidestep, 3, -4),
    'sw_dual': (sw_dual, 6, -2), 'sw_dual_heavy': (sw_dual_heavy, 4, -1.5), 'sw_gs': (sw_gs, 5, -1.5), 'sw_gs_heavy': (sw_gs_heavy, 4, -1),
    'sw_fire': (sw_fire, 4, -3), 'bz_dash': (bz_dash, 3, -1.5), 'r_dash': (r_dash, 2, -1.5),
    'swap_rip': (swap_rip, 2, -2), 'swap_snap': (swap_snap, 2, -2), 'stance': (stance, 2, -5),
    'hit_flesh': (hit_flesh, 6, -1), 'hit_armor': (hit_armor, 5, -1), 'hit_heavy': (hit_heavy, 3, -0.5),
    'wave_launch': (wave_launch, 4, -2), 'wave_hit': (wave_hit, 3, -2), 'cx_explode': (cx_explode, 2, -0.5),
    'scorch': (scorch, 2, -8), 'frost': (frost, 1, -8), 'blood': (blood, 6, -8),
    'charge_start': (charge_start, 1, -3), 'charge_loop': (charge_loop, 1, -5), 'tier1': (lambda: tier_up(1), 1, -1), 'tier2': (lambda: tier_up(2), 1, -0.5),
    'splitter_impact0': (lambda: splitter_impact(0), 1, -0.3), 'splitter_impact1': (lambda: splitter_impact(1), 1, -0.3), 'splitter_impact2': (lambda: splitter_impact(2), 1, -0.3),
    'ice_lance': (ice_lance, 2, -1), 'ice_impact': (ice_impact, 2, -2),
    'hurt': (lambda: hurt(False), 4, -1.5), 'hurt_heavy': (lambda: hurt(True), 3, -0.5), 'burn_tick': (burn_tick, 3, -6), 'player_death': (player_death, 1, -0.5),
    'bz_gather': (bz_gather, 1, -2), 'bz_enter': (lambda: bz_nova(True), 1, -0.3), 'bz_exit': (lambda: bz_nova(False), 1, -1), 'bz_heart': (heart, 1, -3),
    'bz_burn': (bz_burn, 1, -6), 'bz_ready': (bz_ready, 1, -2), 'ghost_loop': (ghost_loop, 1, -8), 'flame_wall': (flame_wall, 1, -4),
    'boss_step': (lambda: boss_step(False), 6, -3), 'boss_step_run': (lambda: boss_step(True), 4, -2), 'wing_flap': (wing_flap, 5, -3),
    'boss_swing': (boss_swing, 5, -1.5), 'boss_thrust': (boss_thrust, 4, -1.5), 'boss_slam': (boss_slam, 2, -0.5), 'boss_dive': (boss_dive, 2, -1),
    'spear_throw': (spear_throw, 2, -1.5), 'spear_flight': (spear_flight, 1, -5), 'holy_strike': (lambda: holy_strike(False), 5, -0.8), 'holy_detonate': (lambda: holy_strike(True), 2, -0.3),
    'sigil': (sigil, 3, -6), 'boss_cast': (boss_cast, 2, -3), 'ire_gather': (ire_gather, 1, -2), 'ire_fire': (ire_fire, 1, -0.5), 'ire_loop': (ire_loop, 1, -3), 'ire_end': (ire_end, 1, -3),
    'rf_ignite': (rf_ignite, 1, -1), 'rf_loop': (rf_loop, 1, -5), 'blink_out': (blink_out, 1, -2), 'phase_rise': (phase_rise, 1, -2), 'phase_ascend': (phase_ascend, 1, -0.3),
    'boss_flinch': (boss_flinch, 3, -2), 'boss_knockdown': (boss_knockdown, 1, -0.5), 'boss_death': (boss_death, 1, -0.5), 'boss_dissolve': (boss_dissolve, 1, -4),
    'boss_intro': (boss_intro, 1, -2), 'boss_land': (boss_land, 1, -0.3),
    'ui_lock': (lambda: ui_lock(True), 1, -10), 'ui_unlock': (lambda: ui_lock(False), 1, -12), 'ui_click': (ui_click, 1, -12), 'ui_died': (ui_died, 1, -1), 'ui_felled': (ui_felled, 1, -1),
    'amb_temple': (amb_temple, 1, -6), 'drip': (drip, 6, -10), 'amb_sanctum': (amb_sanctum, 1, -8), 'brazier': (brazier, 1, -6), 'amb_wrath': (amb_wrath, 1, -6),
}

LOOPS = {'charge_loop', 'bz_burn', 'ghost_loop', 'flame_wall', 'spear_flight', 'ire_loop', 'rf_loop', 'amb_temple', 'amb_sanctum', 'brazier', 'amb_wrath'}

if __name__ == '__main__':
    man = {}
    for i, (name, (fn, nv, pk)) in enumerate(SOUNDS.items()):
        if ONLY and not name.startswith(ONLY): man[name] = nv; continue
        for v in range(nv):
            dsp.seed(zlib.crc32(name.encode()) % 100000 * 31 + v * 7919)
            x = np.asarray(fn(), float)
            x = hp(x, 32) if x.ndim == 1 else np.stack([hp(x[:, 0], 32), hp(x[:, 1], 32)], 1)   # DC / sub-sonic clean-up
            loop = name in LOOPS
            if loop: x = x * (10 ** (pk / 20) * 0.25 / (rms(x) + 1e-9))   # loops / beds: level by RMS (pk = peak dBFS ~ RMS + 12)
            else:   # one-shots: a gentle tail fade so long rings never end in a cut
                nt = min(N(0.35), len(x) // 4); w = np.ones(len(x)); w[-nt:] = np.cos(np.linspace(0, np.pi / 2, nt)) ** 2
                x = x * (w if x.ndim == 1 else w[:, None])
            x = norm(x, 10 ** (pk / 20)) if not loop else x * min(1.0, 0.95 / (np.max(np.abs(x)) + 1e-9))
            write(os.path.join(OUT, f'{name}_{v}.wav'), x)
        man[name] = nv
        print(name, nv, flush=True)
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'))
