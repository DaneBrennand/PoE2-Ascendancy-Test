# The Berserk ignition beat: a subtle wind-up that builds into the apex of the cast (bz_gather), then on the flash a short
# concussive blast (bz_enter: boom, fire catching, sub, debris), hell opening under it (bz_hell: whump, tearing rift, sulphur
# hiss and fire breath; bz_choir: a howling mass of souls) and a demonic scream on the voice bus (vo_bz_scream).
# Real CC0 / CC BY recordings (assets/audio/CREDITS.md), rendered to their own lossless atlas (sfx_bz.flac); no other sound is
# touched. Run from the repo root, after gen_voices.py:  python3 tools/audio/gen_bz.py
import subprocess
import numpy as np
from scipy.signal import fftconvolve
import gen_swings as S
import gen_voices as V
from gen_swings import SR, N, db, load, hp, lp, filt, nrm, fade, trim

O = 'oculus_audio_pack_ccby4/'; K = 'kneel_freesound_cc0/'; R = 'oga_cc0/80-cc0-rpg-sfx/*/creature_roar_%02d.ogg'
PEAK_AT = 0.62   # s from the start of the cast to the eruption (moves.js: transformAt 0.82 of the warped clip)


def cut(src, dur, at=0.0, a=0.002, b=None):
    x = trim(load(src), 0.04)[N(at):N(at + dur)]
    return nrm(fade(x, a, b if b is not None else len(x) / SR * 0.5))


def add(n, *layers):
    y = np.zeros(n)
    for x, at, g in layers: S.place(y, x, at, g)
    return y


def sub_drop(dur, f0=78.0, f1=32.0):
    t = np.arange(N(dur)) / SR; f = f1 + (f0 - f1) * np.exp(-t / 0.12)
    return fade(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dur * 0.33)), 0.003, 0.1)


def bz_gather():
    n = N(PEAK_AT + 0.05); t = np.arange(n) / SR; up = np.clip(t / PEAK_AT, 0, 1)
    suck = nrm(lp(cut(K + 'MasterBurst/fs750251*', PEAK_AT, b=0.02)[::-1], 2500))          # air and fire pulled in
    rum = nrm(lp(load(K + 'MasterSlam/fs856174*')[N(1.0):N(1.0) + n], 220))
    heart = cut('heartbeat-sounds__heartbeat_slow_0*', 0.45)
    souls = nrm(choir()[:N(PEAK_AT)][::-1])                                                # the host of them, dragged in backwards
    y = add(n, (suck * up[:len(suck)] ** 1.5, PEAK_AT - len(suck) / SR, -3), (rum * up ** 2, 0, -2), (heart, 0.06, -7), (souls * up[:len(souls)] ** 2, 0.0, -6))
    return fade(y, 0.03, 0.035)


def bz_enter():
    n = N(2.6)
    hit = cut(K + 'MasterBurst/fs750251*', 1.2)
    fire = cut(K + 'MasterBoltSmall/fs855898*', 1.2)
    body = nrm(lp(cut('chunky-explosion__*', 2.2, b=1.4), 3200))
    sub = nrm(lp(cut('issen_freesound/sub_boom__freesound_212768*', 1.5, b=0.9), 130))
    roar = nrm(lp(cut(K + 'ColossusSwing/fs260555*', 1.8, a=0.03, b=1.2), 3500))           # the fire catching
    flare = cut('flare-ignition__ignition*', 0.9, a=0.01, b=0.4)
    debris = nrm(hp(cut('issen_freesound/debris__freesound_567249*', 2.2, a=0.05, b=1.4), 350))
    y = add(n, (hit, 0, 0), (fire, 0.004, -1), (body, 0, -2), (sub_drop(1.3), 0, -6), (sub, 0.01, -9), (roar, 0.03, -1), (flare, 0.0, -5), (debris, 0.16, -9))
    y = y + 0.7 * filt(y, [180, 2200], 'bandpass', 2)                                     # the blast itself, not only its sub
    y = np.tanh(nrm(hp(y, 36, 2)) * 3.2) / np.tanh(3.2)                                   # dense, so it lands harder
    return fade(y, 0.001, 0.7)


def vo_scream():
    def v(src, semis, dur, a=0.008, b=0.45): return V.voice(src, semis, dur, a=a, b=b)
    a = v(O + 'VOXMale_Male02DeathScream_OS_01.ogg', -4.0, 1.7)          # the man's scream, dragged down
    low = v(O + 'VOXMale_Male01DeathScream_OS_01.ogg', -7.5, 1.6)        # a second throat under it
    troll = v(O + 'CREAHmn_TrollDeathScream_OS_01.ogg', -5.0, 1.6)       # creature rasp
    ogre = v(O + 'CREAHmn_OgreDeathScream_OS_01.ogg', -4.0, 1.5)
    giant = v(O + 'CREAHmn_GiantDeath_OS_01.ogg', -2.0, 1.8, a=0.03, b=0.7)
    roar = v(R % 3, -4.0, 1.2, b=0.4)
    y = V.add((V.growl(a, 37, 0.45), 0.0, 0), (low, 0.022, -3), (troll, 0.01, -4), (ogre, 0.018, -6), (giant, 0.0, -5), (roar, 0.0, -5))
    y = V.grit(V.formant(y, 330, 0.9), 2.8)
    return fade(lp(hp(y, 65, 2), 5200, 3), 0.008, 0.4)


# ---------------------------------------------------------------- hell opening (the same instant as the blast)
def warp(x, semis, tempo):
    """pitch and length set separately (rubberband), formants left to move with the pitch: bigger / smaller throats"""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'rubberband=pitch=%.5f:tempo=%.4f' % (2 ** (semis / 12), tempo),
                          '-f', 'f32le', '-'], input=np.asarray(x, np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def drift(x, depth, hz, phase):
    """a slow uneven waver of the pitch (depth in semitones): a wail, not a held note"""
    t = np.arange(len(x)) / SR
    r = 2 ** (depth * (np.sin(2 * np.pi * hz * t + phase) + 0.5 * np.sin(2 * np.pi * hz * 2.37 * t + phase * 1.7)) / 12)
    pos = np.cumsum(r); pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x)


def room(x, dur, seed, lo=200, hi=4200):
    """a long diffuse tail (decaying noise impulse)"""
    g = np.random.default_rng(seed); t = np.arange(N(dur)) / SR
    ir = lp(hp(g.standard_normal(len(t)) * np.exp(-t / (dur * 0.28)) * np.minimum(1, t / 0.03), lo, 2), hi, 2)
    return fftconvolve(x, ir / np.sqrt((ir ** 2).sum()))[:len(x)]


_choir = None


def choir():
    """a crowd of the damned: two dozen recorded screams and cries, each stretched, wavering and pitched to an unrelated
    interval so no chord forms; some reversed; far ones dulled; all washed in one long room"""
    global _choir
    if _choir is not None: return _choir
    g = np.random.default_rng(6661); n = N(3.0); y = np.zeros(n)
    src = [O + f + '.ogg' for f in ('VOXMale_Male01DeathScream_OS_01', 'VOXMale_Male02DeathScream_OS_01', 'VOXMale_Male02Hurt_OS_01',
                                    'VOXMale_Male02Hurt_OS_02', 'VOXMale_Male02Hurt_OS_03', 'CREAHmn_TrollDeathScream_OS_01', 'CREAHmn_OgreDeathScream_OS_01',
                                    'CREAHmn_GiantDeathScream_OS_01')] + ['ghost-breath__ghostbreath*']
    for i in range(30):
        x = trim(load(src[i % len(src)]), 0.05)[:N(1.6)]
        far = i >= 18
        x = warp(x, float(g.uniform(-9.5, 5.5)) + (3.0 if far else 0.0), float(g.uniform(0.45, 0.8)))       # drawn out
        x = drift(x, float(g.uniform(0.3, 1.1)), float(g.uniform(1.1, 3.3)), float(g.uniform(0, 6.28)))
        if i % 5 == 3: x = x[::-1]
        x = nrm(x)[:N(2.6)]
        x = fade(x, float(g.uniform(0.12, 0.45)), len(x) / SR * 0.45)
        if far: x = lp(hp(x, 350, 2), 2600, 2)
        S.place(y, x, float(g.uniform(0.0, 1.0 if far else 0.45)), float(g.uniform(-15, -8) if far else g.uniform(-7, 0)))
    y = 0.55 * nrm(y) + 0.9 * nrm(room(y, 2.2, 31))
    t = np.arange(n) / SR
    env = np.minimum(1, (t / 0.3) ** 0.7 + 0.45) * np.clip((3.0 - t) / 1.7, 0, 1) ** 1.4                  # swells, gone by 3 s
    _choir = fade(lp(hp(y * env, 130, 2), 5600, 2), 0.01, 0.2)
    return _choir


def vari(x, semis):
    """pitch by plain resampling (varispeed: lower is also longer), like a tape slowed down - no phase vocoder, no grain"""
    return S.pitch(x, semis)


HELL_LAYERS = {}   # name -> the placed layer (for per-layer previews / spectrograms)


def bz_hell():
    """hell opening under the blast. bzsound4 (user 14:15: this layer was the TV static): the synthesised noise hiss, the
    flare spit, the rubberband-stretched + amplitude-rattled debris 'rift' and the tanh drive are gone. Every layer is now
    a clean real recording, full range (no darkening low-pass on the mix), pitched only by varispeed."""
    n = N(2.9)
    boom = nrm(lp(cut('150-combat-sound-effects__low_frequency_explosion_000*', 1.4, b=0.9), 260))          # the whump
    deep = nrm(cut('horror-hit-soundpack-1__Very_Bassy_2*', 2.6, b=1.4))
    rift = nrm(vari(cut('horror-hit-soundpack-1__Mid_13*', 2.0, b=1.2), -3.0))                              # the ground tearing open
    rend = nrm(cut('horror-hit-soundpack-1__Mid_15*', 2.6, b=1.5))
    vent = nrm(vari(cut(K + 'ColossusSwing/fs260555*', 1.6, a=0.02, b=0.9), -2.0))                          # the vent: a real fire whoosh
    roar = nrm(cut(K + 'ColossusSwing/fs178886*', 2.2, a=0.04, b=1.2))                                       # flame roaring up
    breath_ = nrm(vari(cut(O + 'CREAHmn_GiantDeath_OS_01.ogg', 1.6, a=0.03, b=0.9), -5.0))                  # something huge exhaling below
    L = [('boom', boom, 0, -1), ('sub', sub_drop(1.6, 62, 24), 0, -9), ('deep', deep, 0.0, -6), ('rift', rift, 0.02, -3),
         ('rend', rend, 0.0, -6), ('vent', vent, 0.03, -4), ('roar', roar, 0.05, -8), ('breath', breath_, 0.10, -7)]
    for k, x, at, g in L: HELL_LAYERS[k] = add(n, (x, at, g))
    y = add(n, *[(x, at, g) for _, x, at, g in L])
    y = y + 0.35 * filt(y, [300, 2500], 'bandpass', 2)                                                       # body / presence (linear EQ, no drive)
    return fade(hp(y, 36, 2), 0.001, 0.8)


def bz_choir(): return choir()


# name -> (recipe, loudness dB: loudest 100 ms, A-weighted)
SETS = {'bz_gather': (bz_gather, -20), 'bz_enter': (bz_enter, -10.5), 'vo_bz_scream': (vo_scream, -11),
        'bz_hell': (bz_hell, -11), 'bz_choir': (bz_choir, -14)}

if __name__ == '__main__':
    import sys
    out = {}
    if '--only' in sys.argv:   # re-render just these sounds into their own small atlas; every other sound keeps its committed audio
        names = sys.argv[sys.argv.index('--only') + 1].split(',')
        for name in names: fn, target = SETS[name]; out[name] = [S.level(hp(fn(), 30, 2), target)]
        S.write_atlas('sfx_bzh.flac', out); sys.exit(0)
    for name, (fn, target) in SETS.items(): out[name] = [S.level(hp(fn(), 30, 2), target)]
    S.write_atlas('sfx_bz.flac', out)
