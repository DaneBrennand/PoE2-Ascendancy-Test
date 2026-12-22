# The Berserk ignition beat: a subtle wind-up that builds into the apex of the cast (bz_gather), then on the flash a short
# concussive blast (bz_enter: boom, fire catching, sub, debris) and a demonic scream on the voice bus (vo_bz_scream).
# Real CC0 / CC BY recordings (assets/audio/CREDITS.md), rendered to their own lossless atlas (sfx_bz.flac); no other sound is
# touched. Run from the repo root, after gen_voices.py:  python3 tools/audio/gen_bz.py
import numpy as np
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
    y = add(n, (suck * up[:len(suck)] ** 1.5, PEAK_AT - len(suck) / SR, -3), (rum * up ** 2, 0, -2), (heart, 0.06, -7))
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


# name -> (recipe, loudness dB: loudest 100 ms, A-weighted)
SETS = {'bz_gather': (bz_gather, -20), 'bz_enter': (bz_enter, -10.5), 'vo_bz_scream': (vo_scream, -11)}

if __name__ == '__main__':
    out = {}
    for name, (fn, target) in SETS.items(): out[name] = [S.level(hp(fn(), 30, 2), target)]
    S.write_atlas('sfx_bz.flac', out)
