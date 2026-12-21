"""Jump clips (user pick: Uniques/Shankgonne dodge_sword_sword_01 / dodge_2hsword_01 = full-body front flip; was JumpShot/jump_shot_bow_01, baked by mayapy on the PC with tools/bake_jf.py) packed like
tools/build_ascend_anim.py into its own small assets/anims_jump.{bin,json} (keys dual/jump, gs/jump replace the main pack's
jump clip at load - the main anims.bin is never touched). Only the legs/pelvis are used in game (player.js: upper body =
stance idle). Extra curves: sole (lowest foot above the authored floor, m), hipYaw (pelvis yaw vs facing, rad: the bow
stance turns the hips ~45 deg; the spine is counter-twisted so the torso faces forward). usage: python3 build_jump_anim.py <clips_dir> <assets_dir>"""
import sys, json, numpy as np
sys.path.insert(0, '/home/claude/tools')
CL = sys.argv[1].rstrip('/') + '/'; OUT = sys.argv[2].rstrip('/') + '/'
import fk as FK, clipload
def _load(n):
    d = json.load(open(CL + n + '.json')); return d, np.array(d['frames'])
FK.load = _load; clipload.load = _load
from clipload import load_clean, RN
from fk import fk
CM = 0.01
SRCS = {'dual': 'dodge_sword_sword_01', 'gs': 'dodge_2hsword_01'}   # Uniques/Shankgonne forward dodge = a full-body front flip (user pick)
feet = {'L': [RN.index('L_ankle_jntBnd'), RN.index('L_toe_jntBnd')], 'R': [RN.index('R_ankle_jntBnd'), RN.index('R_toe_jntBnd')]}
blob = bytearray(); meta = dict(joints=RN, fps=30, clips={})
for S, SRC in SRCS.items():
    d, F = load_clean(SRC); T = len(F); W = fk(d, F); P = W[:, :, :3, 3]
    contact = {}
    for side, ids in feet.items():
        h = np.minimum(P[:, ids[0], 1] - 7.0, P[:, ids[1], 1] - 1.8)
        contact[side] = np.round((h < 3.0).astype(float), 2).tolist()
    # 'sole' = the clip's own lift of the whole body: lowest body joint above the authored floor (in the flip the head / arms
    # are the lowest part upside down, so feet alone would bury the head). Fixed joints (root, aux) and weapons excluded.
    Y = P[:, :, 1]; var = Y.std(0)
    body = [j for j in range(len(RN)) if var[j] > 1 and 'Weapon' not in RN[j] and not RN[j].startswith('aux')]
    low = Y[:, body].min(1)
    ft = np.minimum(np.minimum(P[:, feet['L'][1], 1] - 1.8, P[:, feet['R'][1], 1] - 1.8), np.minimum(P[:, feet['L'][0], 1], P[:, feet['R'][0], 1]) - 7.0)
    sole = np.minimum(low - 2.0, ft) * CM
    t = (F[:, :, :3] * CM).astype(np.float32); q = F[:, :, 3:7].copy()
    for k in range(1, T):
        flip = (q[k] * q[k - 1]).sum(1) < 0; q[k][flip] *= -1
    qi = np.round(q * 32767).astype(np.int16)
    while len(blob) % 4: blob += b'\0'
    ot = len(blob); blob += t.tobytes(); oq = len(blob); blob += qi.tobytes()
    hipY = P[:, RN.index('hip_jntBnd'), 1] * CM
    meta['clips'][S + '/jump'] = dict(src=SRC, frames=T, loop=False, dur=round((T - 1) / 30, 4), offT=ot, offQ=oq, contact=contact, hits=[], loco=None,
                                      tip=[0] * T, hipY=np.round(hipY, 3).tolist(), sole=np.round(np.maximum(sole, 0), 3).tolist())
    air = np.where(sole > 0.03)[0]
    print(S, SRC, T, 'frames; lift apex %.2f m at f%d; airborne f%d-f%d' % (sole.max(), sole.argmax(), air[0], air[-1]))
    print('  sole', np.round(sole[:34], 2).tolist())
open(OUT + 'anims_jump.bin', 'wb').write(blob); json.dump(meta, open(OUT + 'anims_jump.json', 'w'))
