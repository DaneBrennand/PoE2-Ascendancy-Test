# Lunging Strike beam (dual L2 > R2): ONE cohesive energy-beam sound per form, from real CC0 recordings (CREDITS.md
# "Lunging Strike beam"); a pure sine sub drop is the only synthetic sweetener. Rendered to its own atlas
# (assets/audio/sfx_lance.ogg) + manifest entries, no other sound touched. Run from the repo root:
#   python3 tools/audio/gen_lance.py [catalogue_dir] [oga_wav_dir]  (defaults as gen_swings.py)
# Structure (both): charge-in whump (whooshes' rises, cut at their peak on the ignition) -> ignition at IG s (bright crisp
# transient + body + deep sub thump) -> a short roaring sustain that tails out with the beam (~0.3 s at full, then the
# lance fades over ~0.12 s: the roar is gone ~0.55 s after ignition, a soft air tail after that). No late events.
#   lance_fire     bone form, frost energy: cold crisp crack (thunder-crack top + ice cracking), blast body, sub, a
#                  bright roaring rush (flare ignition + fire whoosh, high-shelved, low-passed at the top)
#   lance_fire_bz  Berserk, demonic energy: heavier and darker - a beast roar pitched down under a fire blast,
#                  crackling fire top, a bigger sub boom, low growling sustain
import os, sys, json, subprocess
import numpy as np
from scipy.io import wavfile
sys.argv = sys.argv[:1] + [a for a in sys.argv[1:]]
import gen_swings as S
from gen_swings import SR, N, load, hp, lp, filt, nrm, pitch

IG = 0.24          # s from the sound's start to the ignition (audiohooks starts it IG before the lance ignites)
K = 'kneel_freesound_cc0/'; RPG = 'oga_cc0/80-cc0-rpg-sfx/80-CC0-RPG-SFX_0/'


def env_seg(x, a, b): return x[N(a):N(b)].copy()
def fade(x, a=0.002, b=0.05):
    x = x.copy(); na, nb = min(len(x) // 2, N(a)), min(len(x) // 2, N(b))
    if na: x[:na] *= np.linspace(0, 1, na) ** 2
    if nb: x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def onset(x, thr=0.25):   # first sample above thr of the peak envelope
    e = np.convolve(np.abs(x), np.ones(96) / 96, 'same'); return int(np.argmax(e > e.max() * thr))


def at_onset(x, t, n, g=0.0):   # the recording's onset placed at t s in an n-sample buffer
    y = np.zeros(n); o = onset(x); i0 = N(t) - o; a, b = max(0, -i0), min(len(x), n - i0)
    if b > a: y[i0 + a:i0 + b] = x[a:b] * 10 ** (g / 20)
    return y


def at(x, t, n, g=0.0):
    y = np.zeros(n); i = N(t)
    if i < 0: x = x[-i:]; i = 0
    m = min(len(x), n - i)
    if m > 0: y[i:i + m] = x[:m] * 10 ** (g / 20)
    return y


def from_on(x, thr=0.25, pre=0.004): o = onset(x, thr); return fade(x[max(0, o - N(pre)):], 0.004, 0.0)


def fit(x, d): n = N(d); return np.concatenate([x, np.zeros(n - len(x))]) if len(x) < n else x[:n]


def shape(n, pts):   # piecewise-linear gain envelope over (t, gain) points
    t = np.arange(n) / SR; ts, gs = zip(*pts); return np.interp(t, ts, gs)


def suck(src, dur, lo=None, hi=None, semis=0.0):   # a whoosh's rise only, so it swells INTO the ignition (ends exactly at IG)
    x = load(src); x = pitch(x, semis) if semis else x
    p = int(np.argmax(np.convolve(x ** 2, np.ones(480) / 480, 'same'))); x = x[max(0, p - N(dur)):p]   # its own swell, cut at its loudest point
    if lo: x = hp(x, lo, 2)
    if hi: x = lp(x, hi, 3)
    x = nrm(x); r = np.linspace(0, 1, len(x)) ** 2.2; return fade(x * r, 0.01, 0.02)   # (released into the hit: no click)


def sub_drop(dur, f0, f1, tau):
    t = np.arange(N(dur)) / SR; f = f1 + (f0 - f1) * np.exp(-t / tau)
    return fade(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dur * 0.3)), 0.002, 0.1)


def finish(y, pre, drive=2.2, pre_db=-9.0):
    y = hp(y, 30, 2); y = np.tanh(nrm(y) * drive) / np.tanh(drive)   # dense: it lands with weight
    y = nrm(y) + nrm(pre) * 10 ** (pre_db / 20)                        # the charge-in under it, never louder than the hit
    return fade(nrm(y) * 0.95, 0.003, 0.2)


def lance_fire():
    n = N(IG + 0.95)
    # charge-in: deep heavy whoosh + fire whoosh, their rises swelling into the ignition
    ch = suck(K + 'MasterSwing/fs877977*', IG + 0.05, 60, 4000, -2); ch2 = suck(K + 'ColossusSwing/fs260555*', IG, 200, 5000)
    pre = at(ch, IG - len(ch) / SR, n, -2) + at(ch2, IG - len(ch2) / SR, n, -8)
    # ignition: thunder-crack top (the crisp bright edge), ice cracking (frost glitter), a blast body, sub
    crack = hp(load('*thunder_crack__freesound_616992*'), 1800, 2); crack = fade(crack[onset(crack) - N(0.004):][:N(0.35)], 0.004, 0.25)
    ice = hp(load('freesound_misc_cc0/ice/fs342546*'), 2500, 2); o = onset(ice); ice = fade(ice[max(0, o - N(0.004)):o + N(0.4)], 0.004, 0.3)
    body = lp(load(K + 'MasterBurst/fs750251*'), 3500); body = fade(from_on(body)[:N(0.7)], 0.001, 0.5)
    sub = lp(load('issen_freesound/sub_boom__freesound_212768*'), 140); sub = fade(from_on(sub, 0.1)[:N(0.7)], 0.002, 0.5)
    # the beam roaring: flare ignition rush + fire whoosh, bright but not glassy, held ~0.3 s then tailing with the lance
    fl = load('*flare-ignition__ignition*'); fl = hp(from_on(fl)[:N(1.0)], 250, 2); fl = filt(fl, 7500, 'lowpass', 2)
    fw = load(K + 'ColossusSwing/fs244926*'); fw = hp(from_on(fw)[:N(1.0)], 150, 2)
    roar = fit(nrm(fl), 1.0) + 0.6 * fit(nrm(fw), 1.0); roar = nrm(roar) * shape(len(roar), [(0, 0), (0.03, 1), (0.2, 0.85), (0.32, 0.3), (0.5, 0.05), (0.75, 0)])
    y = at_onset(crack, IG, n, -4) + at_onset(ice, IG + 0.004, n, -12) + at_onset(body, IG, n, -2) + at(sub_drop(0.65, 90, 34, 0.09), IG, n, -3) \
        + at_onset(sub, IG, n, -7) + at(roar, IG + 0.015, n, -3)
    return finish(y, pre, 2.0, -8)


def lance_fire_bz():
    n = N(IG + 1.1)
    ch = suck(K + 'MasterSwing/fs877977*', IG + 0.05, 50, 2500, -4); ch2 = suck(K + 'MasterBurst/fs186932*', IG, 80, 3000, -3)
    pre = at(ch, IG - len(ch) / SR, n, -1) + at(ch2, IG - len(ch2) / SR, n, -7)
    blast = lp(load(K + 'MasterBoltSmall/fs855898*'), 4000); blast = fade(from_on(blast)[:N(0.9)], 0.001, 0.6)
    boom = lp(load(K + 'MasterBurst/fs750251*'), 2200); boom = fade(from_on(boom)[:N(0.8)], 0.001, 0.5)
    sub = lp(load('issen_freesound/sub_boom__freesound_212768*'), 130); sub = fade(from_on(sub, 0.1)[:N(0.9)], 0.002, 0.6)
    # the demonic growl: a beast roar dragged down, low-passed - the beam's voice, held through the sustain
    gr = load(RPG + 'creature_roar_03.ogg'); gr = pitch(from_on(gr), -6); gr = fit(lp(hp(gr, 70, 2), 2600), 0.95)
    gr = nrm(gr) * shape(len(gr), [(0, 0), (0.04, 1), (0.22, 0.85), (0.38, 0.3), (0.6, 0.05), (0.85, 0)])
    # crackling dark energy: the fire's crackle band (real fire), gated with the sustain
    cr = load('*fire-crackling__fire-1.wav'); cr = hp(cr[N(1.0):N(2.0)], 2200, 2); cr = fit(lp(cr, 7000), 1.0)
    cr = nrm(cr) * shape(len(cr), [(0, 0), (0.02, 1), (0.25, 0.7), (0.42, 0.2), (0.7, 0)])
    fw = load(K + 'ColossusSwing/fs244926*'); fw = fit(lp(hp(from_on(fw), 90, 2), 3000), 1.0)
    fw = nrm(fw) * shape(len(fw), [(0, 0), (0.03, 1), (0.22, 0.85), (0.38, 0.3), (0.65, 0)])
    y = at_onset(blast, IG, n, -2) + at_onset(boom, IG, n, -3) + at(sub_drop(0.85, 75, 28, 0.12), IG, n, -1) + at_onset(sub, IG, n, -5) \
        + at(gr, IG + 0.02, n, -3) + at(cr, IG + 0.01, n, -8) + at(fw, IG + 0.01, n, -5)
    return finish(y, pre, 2.6, -7)


if __name__ == '__main__':
    OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "audio")
    SND = {'lance_fire': lance_fire(), 'lance_fire_bz': lance_fire_bz()}
    GAP = N(0.12); parts = []; pos = 0; ent = {}
    for k, x in SND.items(): ent[k] = [[None, round(pos / SR, 5), round(len(x) / SR, 5)]]; parts += [x, np.zeros(GAP)]; pos += len(x) + GAP
    wavfile.write('/tmp/_lance.wav', SR, np.concatenate(parts).astype(np.float32))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/_lance.wav', '-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', os.path.join(OUT, 'sfx_lance.ogg')], check=True)
    man = json.load(open(os.path.join(OUT, 'manifest.json')))
    if 'sfx_lance.ogg' not in man['files']: man['files'].append('sfx_lance.ogg')
    fi = man['files'].index('sfx_lance.ogg')
    for k, v in ent.items(): v[0][0] = fi; man['sounds'][k] = v
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
    os.makedirs('/tmp/out/lance', exist_ok=True)
    for k, x in SND.items(): wavfile.write(f'/tmp/out/lance/{k}.wav', SR, x.astype(np.float32))
    print({k: round(len(x) / SR, 2) for k, x in SND.items()})
