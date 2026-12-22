# X skill (pad X / key R) sounds, from real CC0 / CC BY recordings (CREDITS.md "X skill"); a pure sine sub drop is the
# only synthetic sweetener (as gen_lance.py). Own atlas (assets/audio/sfx_x.ogg) + manifest entries, nothing else touched.
# Run from the repo root:  python3 tools/audio/gen_xskill.py [catalogue_dir] [oga_wav_dir]  (defaults as gen_swings.py)
#   x_nova      bone form small frost nova: a cold crisp crack (thunder-crack top + ice cracking), a compact blast body,
#               short sub, an airy rush outward that is gone in ~0.5 s
#   x_nova_bz   Berserk small blood nova: darker and heavier - fire explosion + blast body, a deeper sub, fire whoosh rush
#   x_warcry    human War Cry shout: the Male02 effort take (a hard aggressive bark, not a hurt line) doubled by the
#               Male01 effort a few ms behind, an ogre effort low under it for chest (pitched up, low-passed), short room
#   x_blast     human War Cry force blast: a low air whump (heavy low woosh + kicked body + low-passed blast), sub thump
# Every take is fixed (no random pitch / gain at play: audio.js entries have rv 0, gv 0).
import os, sys, json, subprocess
import numpy as np
from scipy.io import wavfile
import gen_swings as S
from gen_swings import SR, N, load, hp, lp, filt, nrm, pitch
from gen_lance import fade, onset, at_onset, at, from_on, fit, shape, sub_drop

K = 'kneel_freesound_cc0/'; O = 'oculus_audio_pack_ccby4/'


def finish(y, drive=1.8):
    y = hp(y, 30, 2); y = np.tanh(nrm(y) * drive) / np.tanh(drive)
    return fade(nrm(y) * 0.92, 0.003, 0.15)


def x_nova():
    n = N(0.95)
    crack = hp(load('*thunder_crack__freesound_616992*'), 2000, 2); crack = fade(crack[onset(crack) - N(0.004):][:N(0.25)], 0.004, 0.18)
    ice = hp(load('freesound_misc_cc0/ice/fs342546*'), 2500, 2); o = onset(ice); ice = fade(ice[max(0, o - N(0.004)):o + N(0.3)], 0.004, 0.22)
    body = lp(load(K + 'MasterBurst/fs750251*'), 3000); body = fade(from_on(body)[:N(0.5)], 0.001, 0.35)
    fw = load(K + 'ColossusSwing/fs244926*'); fw = fit(lp(hp(from_on(fw), 250, 2), 7000), 0.6)
    fw = nrm(fw) * shape(len(fw), [(0, 0), (0.02, 1), (0.15, 0.6), (0.32, 0.15), (0.5, 0)])
    y = at_onset(crack, 0.01, n, -5) + at_onset(ice, 0.014, n, -11) + at_onset(body, 0.01, n, -3) + at(sub_drop(0.45, 85, 38, 0.07), 0.01, n, -5) + at(fw, 0.02, n, -6)
    return finish(y, 1.8)


def x_nova_bz():
    n = N(1.0)
    blast = lp(load(K + 'MasterBoltSmall/fs855898*'), 3800); blast = fade(from_on(blast)[:N(0.6)], 0.001, 0.4)
    boom = lp(load(K + 'MasterBurst/fs750251*'), 2200); boom = fade(from_on(boom)[:N(0.55)], 0.001, 0.38)
    fw = load(K + 'ColossusSwing/fs260555*'); fw = fit(lp(hp(from_on(fw), 90, 2), 3500), 0.65)
    fw = nrm(fw) * shape(len(fw), [(0, 0), (0.03, 1), (0.16, 0.7), (0.34, 0.2), (0.55, 0)])
    y = at_onset(blast, 0.01, n, -2) + at_onset(boom, 0.01, n, -4) + at(sub_drop(0.6, 70, 30, 0.09), 0.01, n, -3) + at(fw, 0.015, n, -6)
    return finish(y, 2.2)


def x_warcry():
    n = N(0.75)
    a = load(O + 'VOXEfrt_Male02Effort_OS_01.ogg'); a = fade(from_on(a, 0.1), 0.003, 0.08)
    b = load(O + 'VOXEfrt_Male01Effort_OS_01.ogg'); b = fade(pitch(from_on(b, 0.1), -1.0), 0.003, 0.08)
    c = load(O + 'CREAHmn_OgreEffort_OS_01.ogg'); c = fade(lp(pitch(from_on(c, 0.1), 3.0), 1800)[:N(0.45)], 0.004, 0.2)
    y = at(a, 0.0, n, 0) + at(b, 0.012, n, -7) + at(c, 0.005, n, -13)
    y = hp(y, 90, 2)
    # a short room (the shout carries; reverb proper comes from the voice bus send)
    tail = np.convolve(y, np.exp(-np.arange(N(0.25)) / N(0.06)) * np.random.default_rng(7).standard_normal(N(0.25)) * 0.02)[:n]
    return fade(nrm(y + lp(tail, 4000)) * 0.92, 0.002, 0.15)


def x_blast():
    n = N(0.9)
    wo = load('*425693__moogy73__woosh_low_01*'); p = int(np.argmax(np.convolve(wo ** 2, np.ones(480) / 480, 'same')))
    wo = fade(lp(pitch(wo[max(0, p - N(0.06)):], -3), 1600)[:N(0.6)], 0.01, 0.3)
    kick = lp(load(O + 'FGHTImpt_Kick_OS_03.ogg'), 1200); kick = fade(from_on(kick)[:N(0.3)], 0.001, 0.2)
    body = lp(load(K + 'MasterBurst/fs750251*'), 700); body = fade(from_on(body)[:N(0.6)], 0.001, 0.4)
    y = at(wo, 0.0, n, -2) + at_onset(kick, 0.06, n, -4) + at_onset(body, 0.06, n, -6) + at(sub_drop(0.5, 70, 32, 0.08), 0.06, n, -4)
    return finish(y, 1.6)


if __name__ == '__main__':
    OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'audio')
    SND = {'x_nova': x_nova(), 'x_nova_bz': x_nova_bz(), 'x_warcry': x_warcry(), 'x_blast': x_blast()}
    GAP = N(0.12); parts = []; pos = 0; ent = {}
    for k, x in SND.items(): ent[k] = [[None, round(pos / SR, 5), round(len(x) / SR, 5)]]; parts += [x, np.zeros(GAP)]; pos += len(x) + GAP
    wavfile.write('/tmp/_xskill.wav', SR, np.concatenate(parts).astype(np.float32))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/_xskill.wav', '-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', os.path.join(OUT, 'sfx_x.ogg')], check=True)
    man = json.load(open(os.path.join(OUT, 'manifest.json')))
    if 'sfx_x.ogg' not in man['files']: man['files'].append('sfx_x.ogg')
    fi = man['files'].index('sfx_x.ogg')
    for k, v in ent.items(): v[0][0] = fi; man['sounds'][k] = v
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
    os.makedirs('/tmp/out/xnova', exist_ok=True)
    for k, x in SND.items(): wavfile.write(f'/tmp/out/xnova/{k}.wav', SR, x.astype(np.float32))
    print({k: round(len(x) / SR, 2) for k, x in SND.items()})
