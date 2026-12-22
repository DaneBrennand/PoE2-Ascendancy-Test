# Boss music (user-supplied track "The Arbiter of Divinity") -> streamed, seamlessly looping chunks for src/music.js.
#   python3 tools/audio/gen_music.py <track.mp3> <assets/audio>
# The track is 120 BPM (beat grid found at +0.03 s). Loop: the bar at 262.03 s jumps back to the bar at 22.03 s
# (240 s = 120 bars; spectral similarity of the 6 s either side of the two points 0.95 - see the analysis notes in
# REQUIREMENTS.md). The jump is baked into the audio: the last bar before the loop end is an equal-power crossfade of
# the track's own bar at b into the bar at a, so playing S[0:E] and then S[A:E] forever is sample-exact and seamless.
# S is cut into 16 s chunks (+0.5 s real-audio padding each side, so the codec's edges never reach the used part),
# each its own Opus file: the game fetches + decodes them one or two ahead of the play head (~6 MB decoded at a time
# instead of ~100 MB for the whole track) and schedules them back to back on the audio clock.
import sys, json, subprocess, os, numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
SR = 48000; A, B, XF = 22.03, 262.03, 2.0; CH, PAD = 16.0, 0.5
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', SRC, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
a, b, xf = round(A * SR), round(B * SR), round(XF * SR)
E = b + xf // 2; L0 = a + xf // 2            # S[0:E], loop restarts at S[L0]
S = x[:E].copy()
t = (np.arange(xf) + 0.5) / xf; fo, fi = np.cos(t * np.pi / 2)[:, None], np.sin(t * np.pi / 2)[:, None]
S[E - xf:E] = x[b - xf // 2:b + xf // 2] * fo + x[a - xf // 2:a + xf // 2] * fi
n, p = round(CH * SR), round(PAD * SR); files = []
for k in range(0, (E + n - 1) // n):
    s0, s1 = k * n - p, min(E, (k + 1) * n) + p
    seg = np.zeros((s1 - s0, 2)); lo, hi = max(0, s0), min(len(S), s1); seg[lo - s0:hi - s0] = S[lo:hi]
    if s1 > E: seg[E - s0:] = x[a + xf // 2:a + xf // 2 + (s1 - E)][: s1 - E]   # past the end: what plays next (the loop start)
    name = f'music_arbiter_{k:02d}.ogg'; tmp = f'/tmp/_mus_{k}.f32'; seg.astype(np.float32).tofile(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', tmp, '-c:a', 'libopus', '-b:a', '192k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', os.path.join(OUT, name)], check=True)
    os.remove(tmp); files.append(name)
man = {'sr': SR, 'chunk': n, 'pad': p, 'end': E, 'loop': L0, 'files': files, 'title': 'The Arbiter of Divinity'}
json.dump(man, open(os.path.join(OUT, 'music_arbiter.json'), 'w'), separators=(',', ':'))
print(json.dumps(man)); print('peak', np.abs(S).max())
