# (00:37) human swings, version A (picked by the user): each kept frozen take of sfx_sw.ogg (its sharp slice untouched,
# its edge lifted a touch) over a deep air body (CC0 moogy73 low wooshes / kneel fs475135 low swoosh, CC BY 4.0 Oculus
# WHSH_WhooshMedium_OS_01; pitched down a fixed amount per set, no random pitch) and a soft 55-220 Hz push for weight.
# Renders assets/audio/sfx_swd.ogg and points the swk_* sets at it. Run from the repo root:
#   python3 tools/audio/gen_swings_deep.py [catalogue_dir]
# deeper human swings: the kept frozen takes (sharp slice untouched) + a deep air body + a soft low push
import json, subprocess, numpy as np
from scipy.signal import butter, sosfilt
SR = 48000; import sys
C = (sys.argv[1] if len(sys.argv) > 1 else '/home/claude/sfx_candidates') + '/'
def N(t): return int(round(t * SR))
def load(f):
    raw = subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)
def F(x, f, k, o=4): return sosfilt(butter(o, f, k, fs=SR, output='sos'), x)
def pitch(x, s): r = 2 ** (s / 12); return np.interp(np.arange(int(len(x) / r)) * r, np.arange(len(x)), x)
def rms(x, w=0.02): return float(np.sqrt(np.convolve(x**2, np.ones(N(w))/N(w), 'same').max()) + 1e-12)
def pk(x, w=0.02): return int(np.argmax(np.convolve(x**2, np.ones(N(w))/N(w), 'same')))
atlas = load('assets/audio/sfx_sw.ogg')
J = json.load(open('tools/audio/swing_takes.json'))
drop = set(J['dropped']); takes = {}
for hid, (name, f, off) in J['ids'].items():
    if hid[0] == 'H' and hid not in drop:
        L = dict((round(a, 3), b) for a, b in J['frozen'][name])[round(off, 3)]
        takes.setdefault(name, []).append((hid, atlas[N(off):N(off + L)].copy()))
MO = C + 'freesound_misc_cc0/moogy73_woosh_pack/'
BODY = [MO + '425693__moogy73__woosh_low_01.wav', MO + '425700__moogy73__woosh_low_02.wav', MO + '425699__moogy73__woosh_low_03.wav',
        MO + '425704__moogy73__woosh_low_short_01.wav', C + 'kneel_freesound_cc0/FoolSwing/fs475135_FX_Swoosh_Low_Pitch_gain.wav',
        C + 'oculus_audio_pack_ccby4/WHSH_WhooshMedium_OS_01.ogg']
BODY = [load(b) for b in BODY]
PEAK = {'swk_dual': 0.16, 'swk_dual_heavy': 0.22, 'swk_gs': 0.27, 'swk_gs_heavy': 0.36}
# per set: body semitones, body length scale (rise, fall), body level vs take (dB), low push level (dB), tail extension (s)
CFG = {'swk_dual': (-2, 0.05, 0.08, -3, -9, 0.08), 'swk_dual_heavy': (-3, 0.07, 0.10, -2, -7, 0.10),
       'swk_gs': (-4, 0.09, 0.12, -1, -6, 0.12), 'swk_gs_heavy': (-5, 0.12, 0.15, 0, -5, 0.15)}
def deepen(name, x, i, deep):
    semis, rise, fall, bdb, ldb, ext = CFG[name]; P = PEAK[name]
    if deep: semis -= 2; bdb += 2.5; ldb += 2; rise *= 1.2; fall *= 1.25
    n = len(x) + N(ext); y = np.zeros(n); y[:len(x)] = x; ref = rms(x)
    b = pitch(BODY[i % len(BODY)], semis); b = F(F(b, 90, 'highpass', 2), 1800 if not deep else 1300, 'lowpass', 4)
    k = pk(b); body = np.zeros(n); at = N(P - 0.012) - k; a0, a1 = max(0, -at), min(len(b), n - at); body[at + a0:at + a1] = b[a0:a1]
    t = np.arange(n) / SR - (P - 0.012); body *= np.where(t < 0, np.exp(-(t / rise) ** 2), np.exp(-np.maximum(t, 0) / fall))
    body *= ref / rms(body) * 10 ** (bdb / 20)
    # low push: the same body band-passed to 60-220 Hz, a short swell under the peak (weight, not a boom)
    low = F(F(body, 220, 'lowpass', 4), 55, 'highpass', 2); low *= ref / rms(low) * 10 ** (ldb / 20)
    # the take's own low mids lifted a touch (the slice stays as it is above 2 kHz)
    y = y + 0.35 * F(F(y, 160, 'highpass', 2), 900, 'lowpass', 2)
    # keep the sharp slice on top of the added weight: the take's own edge (above 2.5 kHz) lifted to match
    y = y + 0.6 * F(y, 2500, 'highpass', 3)
    out = y + body + low; out[-N(0.03):] *= np.linspace(1, 0, N(0.03)) ** 2
    return out / max(1e-9, np.abs(out).max()) * min(0.98, np.abs(x).max() * 1.15)

if __name__ == '__main__':
    gap = N(0.12); parts = []; ents = {}; t = 0.0
    for name in PEAK:
        for i, (hid, x) in enumerate(takes[name]):
            y = deepen(name, x, i, False); ents.setdefault(name, []).append([round(t, 5), round(len(y) / SR, 5)])
            parts += [y, np.zeros(gap)]; t += (len(y) + gap) / SR
    a = np.concatenate(parts).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '7', 'assets/audio/sfx_swd.ogg'], input=a.tobytes(), check=True)
    man = json.load(open('assets/audio/manifest.json'))
    if 'sfx_swd.ogg' not in man['files']: man['files'].append('sfx_swd.ogg')
    fi = man['files'].index('sfx_swd.ogg')
    for name, e in ents.items(): man['sounds'][name] = [[fi, o, d] for o, d in e]
    json.dump(man, open('assets/audio/manifest.json', 'w'), separators=(',', ':'))
    print({k: len(v) for k, v in ents.items()}, round(t, 2), 's')
