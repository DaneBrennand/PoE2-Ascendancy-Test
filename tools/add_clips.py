"""Append newly baked Maya clips to the runtime animation pack (assets/anims.bin + anims.json) WITHOUT re-packing the
existing clips (their offsets and data stay byte-identical). Same per-clip processing as process_anims.py:
local translations (float32 m) + int16 quats for the 87 bind joints, foot contacts, weapon tip speed, hip height.
usage: python3 add_clips.py <clips_dir> <assets_dir>     (clips_dir = staged R\\maya_export\\clips)
Clips baked with tools/bake_moves.py (mayapy job, outputs in R\\maya_export\\clips)."""
import sys, json, numpy as np
sys.path.insert(0, '/home/claude/tools')
CL, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
import fk as FK, clipload
def _load(n):
    d = json.load(open(CL + n + '.json')); return d, np.array(d['frames'])
FK.load = _load; clipload.load = _load
from clipload import load_clean, RN
from fk import fk
STANCES = {'dual': 'sword_sword', 'gs': '2hsword'}
# game clip -> (source, loop, frame range [f0, f1) or None)
NEW = {
    'jump': ('leap_{S}_01_near', False, None),        # AscendancyKnight/SquireLeap: standing leap (in place), weapons in hand
    'jump_run': ('leap_{S}_01_moving', False, None),  # running take-off (one-foot plant), in place
    'buff': ('spell_buff_{S}_01', False, None),       # SpellBuff: blade coat cast
}
CM = 0.01
feet = {'L': [RN.index('L_ankle_jntBnd'), RN.index('L_toe_jntBnd')], 'R': [RN.index('R_ankle_jntBnd'), RN.index('R_toe_jntBnd')]}
wR = RN.index('aux_R_Weapon_attachment_jntBnd'); wL = RN.index('aux_L_Weapon_attachment_jntBnd')
meta = json.load(open(OUT + 'anims.json')); blob = bytearray(open(OUT + 'anims.bin', 'rb').read())
assert meta['joints'] == RN
for stance, S in STANCES.items():
    for gname, (pat, loop, rng) in NEW.items():
        if len(sys.argv) > 3 and gname not in sys.argv[3].split(','): continue   # optional: only these game clips
        key = stance + '/' + gname
        if key in meta['clips']: print('exists, replacing entry (data appended)', key)
        src = pat.replace('{S}', S); d, F = load_clean(src)
        if rng: F = F[rng[0]:rng[1]]
        T = len(F); W = fk(d, F); P = W[:, :, :3, 3]
        contact = {}
        for side, ids in feet.items():
            h = np.minimum(P[:, ids[0], 1] - 7.0, P[:, ids[1], 1] - 1.8)
            vel = np.zeros(T); vel[1:] = np.linalg.norm(np.diff(P[:, ids[1], :], axis=0), axis=1) * 30 * CM
            contact[side] = np.round(((h < 4.0) & (vel < 2.5)).astype(float), 2).tolist()
        tips = []
        for wj in (wR, wL):
            tip = W[:, wj, :3, 3] + W[:, wj, :3, 1] * 100
            sp = np.zeros(T); sp[1:] = np.linalg.norm(np.diff(tip, axis=0), axis=1) * 30 * CM; tips.append(sp)
        tipspeed = np.maximum(tips[0], tips[1])
        # sole height above the authored floor per frame (lowest of toes / ankles-6cm): the in-place leap's flight arc
        sole = np.minimum(np.minimum(P[:, feet['L'][1], 1], P[:, feet['R'][1], 1]) - 1.8, np.minimum(P[:, feet['L'][0], 1], P[:, feet['R'][0], 1]) - 7.0) * CM
        t = (F[:, :, :3] * CM).astype(np.float32); q = F[:, :, 3:7].copy()
        for k in range(1, T):
            flip = (q[k] * q[k - 1]).sum(1) < 0; q[k][flip] *= -1
        qi = np.round(q * 32767).astype(np.int16)
        while len(blob) % 4: blob += b'\0'
        ot = len(blob); blob += t.tobytes(); oq = len(blob); blob += qi.tobytes()
        hipY = P[:, RN.index('hip_jntBnd'), 1] * CM
        meta['clips'][key] = dict(src=src, frames=T, loop=loop, dur=round((T - 1) / 30, 4), offT=ot, offQ=oq, contact=contact, hits=[], loco=None,
                                  tip=np.round(tipspeed, 1).tolist(), hipY=np.round(hipY, 3).tolist(), sole=np.round(np.maximum(sole, 0), 3).tolist())
        print(f'{key:16s} {src:32s} {T:4d}f  sole max {sole.max():.2f}  tip max {tipspeed.max():.1f}')
open(OUT + 'anims.bin', 'wb').write(blob); json.dump(meta, open(OUT + 'anims.json', 'w'))
print('pack', len(blob) / 1e6, 'MB')
