"""Ascension clips (transform.js) packed exactly like tools/process_anims.py packs anims.bin, but into their own small
assets/anims_tr.{bin,json} so the main pack (rebuilt by other work) never conflicts. Source: the baked PoE2 war cry
(WarCry/warcry_{S}_01: hunched gathering -> explosive roar, arms flung wide, feet planted), baked by mayapy on the PC
(tools/bake via _wt/transform/tools/bake_tr.py -> maya_export/clips_tr/). Needs /home/claude/tools/clipload.py."""
import sys, json, numpy as np
sys.path.insert(0, '/home/claude/tools')
from clipload import load_clean, fk, RN
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/'
CLIPS = {'dual/ascend': 'warcry_sword_sword_01', 'gs/ascend': 'warcry_2hsword_01'}
CM = 0.01
feet = {'L': [RN.index('L_ankle_jntBnd'), RN.index('L_toe_jntBnd')], 'R': [RN.index('R_ankle_jntBnd'), RN.index('R_toe_jntBnd')]}
wR = RN.index('aux_R_Weapon_attachment_jntBnd'); wL = RN.index('aux_L_Weapon_attachment_jntBnd')
blob = bytearray(); meta = dict(joints=RN, fps=30, clips={})
for key, src in CLIPS.items():
    d, F = load_clean(src); T = len(F)
    W = fk(d, F); P = W[:, :, :3, 3]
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
    t = (F[:, :, :3] * CM).astype(np.float32); q = F[:, :, 3:7].copy()
    for k in range(1, T):
        flip = (q[k] * q[k - 1]).sum(1) < 0; q[k][flip] *= -1
    qi = np.round(q * 32767).astype(np.int16)
    while len(blob) % 4: blob += b'\0'
    ot = len(blob); blob += t.tobytes(); oq = len(blob); blob += qi.tobytes()
    hipY = P[:, RN.index('hip_jntBnd'), 1] * CM
    meta['clips'][key] = dict(src=src, frames=T, loop=False, dur=round((T - 1) / 30, 4), offT=ot, offQ=oq, contact=contact, hits=[], loco=None,
                              tip=np.round(tipspeed, 1).tolist(), hipY=np.round(hipY, 3).tolist())
    print(key, src, T, 'frames', 'contact L', sum(contact['L']), 'R', sum(contact['R']))
open(OUT + 'anims_tr.bin', 'wb').write(blob); json.dump(meta, open(OUT + 'anims_tr.json', 'w'))
print('pack', len(blob) / 1e6, 'MB')
