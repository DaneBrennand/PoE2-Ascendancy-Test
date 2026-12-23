#!/bin/sh
# Pack the rendered WAVs (gen.py output) into two Opus/Ogg atlases (mono + stereo) for the game, plus a manifest of
# slices. One request + one decode per atlas keeps the load fast.  usage: tools/audio/encode.sh <wav_dir> <assets/audio>
set -e
IN=$1; OUT=$2; mkdir -p "$OUT"
python3 - "$IN" "$OUT" <<'PY'
import json, sys, subprocess, numpy as np
from scipy.io import wavfile
IN, OUT = sys.argv[1], sys.argv[2]; SR = 48000; GAP = int(0.12 * SR); CHUNK = 36 * SR   # ~36 s per atlas file: small decode spikes
man = json.load(open(IN + '/manifest.json'))
cur = {'m': None, 's': None}; files = []; out = {}
def flush(k):
    c = cur[k]
    if not c or not c['parts']: return
    i = len(files); tag = f'{k}{i}'; wavfile.write(f'/tmp/atlas_{tag}.wav', SR, np.concatenate(c['parts']))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'/tmp/atlas_{tag}.wav', '-c:a', 'libopus', '-b:a', '256k' if k == 's' else '192k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', f'{OUT}/sfx_{tag}.ogg'], check=True)
    for ref in c['refs']: ref[0] = i
    files.append(f'sfx_{tag}.ogg'); cur[k] = None
for name, n in man.items():
    out[name] = []
    for j in range(n):
        sr, x = wavfile.read(f'{IN}/{name}_{j}.wav'); x = x.astype(np.float32)
        k = 's' if x.ndim == 2 else 'm'
        if cur[k] and cur[k]['pos'] + len(x) > CHUNK: flush(k)
        c = cur[k] = cur[k] or {'parts': [], 'pos': 0, 'refs': []}
        ref = [None, round(c['pos'] / SR, 5), round(len(x) / SR, 5)]; c['refs'].append(ref); out[name].append(ref)
        c['parts'] += [x, np.zeros((GAP, 2) if k == 's' else GAP, np.float32)]; c['pos'] += len(x) + GAP
flush('m'); flush('s')
json.dump({'files': files, 'sounds': out}, open(OUT + '/manifest.json', 'w'), separators=(',', ':'))
print(len(files), 'atlas files')
PY
# swings + swap gear live in their own atlas (needs the catalogue dir): re-point the manifest at them
python3 "$(dirname "$0")/gen_swings.py"
python3 "$(dirname "$0")/gen_swings_deep.py"   # (00:37) the human swings the user picked: version A (deeper)
python3 "$(dirname "$0")/gen_voices.py"
python3 "$(dirname "$0")/gen_bz.py"
