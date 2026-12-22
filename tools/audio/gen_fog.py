# Fog wall sounds (all REAL recordings, CC0 - see assets/audio/CREDITS.md "Fog wall"):
#   fog_rise     the wall rising: a deep heavy whoosh (Qvantor, fs 877977) pitched down a little, over a sub-bass rumble
#                drop (brktkrgll, fs 856174) and the body of an earthquake rumble (zatar, fs 514381), low-passed; stereo
#   fog_hum      the wall standing (loop, positional): airy band-passed wind (OpenGameArt "mild wind background noise")
#                with a faint low rumble under it, seamless (crossfaded) 8 s loop
#   fog_dissolve the wall thinning away: a long low woosh (moogy73, fs 425702) + a wind exhale
#   python3 tools/audio/gen_fog.py <recordings_wav_dir> <assets/audio>   -> sfx_fog.ogg + entries in manifest.json
import sys, os, json, subprocess, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, resample_poly
SRC, OUT = sys.argv[1], sys.argv[2]; SR = 48000
def F(k):
    sr, x = wavfile.read(os.path.join(SRC, k + '.wav')); x = x.astype(np.float64); x = x if x.ndim == 1 else x.mean(1)
    assert sr == SR; return x / (np.abs(x).max() + 1e-9)
def filt(x, kind, f, o=4): return sosfiltfilt(butter(o, f, kind, fs=SR, output='sos'), x)
def pitch(x, semis): up, dn = {-3: (6, 5), -2: (9, 8), -4: (5, 4)}[semis] if semis in (-2, -3, -4) else (1, 1); return resample_poly(x, up, dn)   # slower = lower
def env(n, a, r): e = np.ones(n); ia, ir = int(a * SR), int(r * SR); e[:ia] = np.linspace(0, 1, ia) ** 2; e[n - ir:] *= np.linspace(1, 0, ir) ** 1.5; return e
def fit(x, n): y = np.zeros(n); m = min(n, len(x)); y[:m] = x[:m]; return y
def st(l, r): return np.stack([l, r], 1)
def norm(x, peak): return x * (peak / (np.abs(x).max() + 1e-9))
def rise():
    n = int(3.6 * SR)
    wh = pitch(filt(F('kneel-MasterSwing__fs877977_Whoosh_Deep_Heavy'), 'low', 2600), -3)   # peak ~0.75 s in -> ~0.9 s after pitching
    wh = fit(np.r_[np.zeros(int(0.75 * SR)), wh], n)                                      # swell peaks ~1.6 s: the wall reaching full height
    sub = fit(filt(F('kneel-MasterSlam__fs856174_Subterranean_Deep_Sub_Bass_Rumble_Drop'), 'low', 220), n) * env(n, 0.25, 1.2)
    q = F('issen__rumble__freesound_514381'); rl = filt(q[int(12 * SR):int(12 * SR) + n], 'low', 380); rr = filt(q[int(31 * SR):int(31 * SR) + n], 'low', 380)
    e = env(n, 0.5, 1.6)
    L = norm(wh, 1) * 0.9 + norm(sub, 1) * 0.45 + norm(rl * e, 1) * 0.45; R = np.r_[np.zeros(int(0.012 * SR)), norm(wh, 1)[:-int(0.012 * SR)]] * 0.9 + norm(sub, 1) * 0.45 + norm(rr * e, 1) * 0.45
    return norm(st(L, R) * env(n, 0.03, 0.8)[:, None], 0.9)
def hum():
    n, xf = int(8 * SR), int(1.5 * SR)
    w = F('mild-wind-background-noise__wind_background_noise_2'); q = F('issen__rumble__freesound_514381')
    def side(o1, o2):
        a = filt(filt(w[o1:o1 + n + xf], 'high', 220), 'low', 1700); b = filt(q[o2:o2 + n + xf], 'low', 110)
        y = norm(a, 1) * 0.8 + norm(b, 1) * 0.35
        out = y[:n].copy(); t = np.linspace(0, 1, xf); out[:xf] = y[:xf] * np.sin(t * np.pi / 2) + y[n:n + xf] * np.cos(t * np.pi / 2)   # tail folded onto the head: seamless loop
        return out
    return norm(st(side(int(3 * SR), int(20 * SR)), side(int(19 * SR), int(40 * SR))), 0.7)
def dissolve():
    n = int(3.4 * SR)
    wo = fit(filt(F('moogy73__425702__moogy73__woosh_low_long01'), 'low', 3000), n) * env(n, 0.05, 1.6)
    w = F('mild-wind-background-noise__wind_background_noise_2'); wl = filt(filt(w[int(8 * SR):int(8 * SR) + n], 'high', 250), 'low', 2000) * env(n, 0.3, 2.4)
    return norm(st(norm(wo, 1) + norm(wl, 1) * 0.4, np.r_[np.zeros(int(0.015 * SR)), norm(wo, 1)[:-int(0.015 * SR)]] + norm(np.roll(wl, int(0.4 * SR)), 1) * 0.4), 0.8)
SND = {'fog_rise': rise(), 'fog_hum': hum(), 'fog_dissolve': dissolve()}
GAP = int(0.12 * SR); parts = []; pos = 0; ent = {}
for k, x in SND.items():
    ent[k] = [[None, round(pos / SR, 5), round(len(x) / SR, 5)]]; parts += [x, np.zeros((GAP, 2))]; pos += len(x) + GAP
wavfile.write('/tmp/_fog.wav', SR, np.concatenate(parts).astype(np.float32))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/_fog.wav', '-c:a', 'libopus', '-b:a', '192k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', os.path.join(OUT, 'sfx_fog.ogg')], check=True)
man = json.load(open(os.path.join(OUT, 'manifest.json')))
if 'sfx_fog.ogg' not in man['files']: man['files'].append('sfx_fog.ogg')
fi = man['files'].index('sfx_fog.ogg')
for k, v in ent.items(): v[0][0] = fi; man['sounds'][k] = v
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
for k, x in SND.items(): wavfile.write(f'/tmp/bi/{k}.wav', SR, x.astype(np.float32))
print({k: round(len(x) / SR, 2) for k, x in SND.items()})
