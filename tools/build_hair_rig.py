"""Hair physics rig for the human base form -> assets/human/hair_rig.json (read by src/hair.js).
The Gladiator's long hair (StrDex_A duelist_hair_mesh) is the Duelist 'HairDefault' attachment, whose own rig
(attachments/Duelist/Hairstyles/HairDefault/rig.mb, audited headless by tools/hair_maya1.py) carries the authored PoE
physics chains phys_tri_{L,R}_hair_1..4, phys_tri_{L,R}_B_hair_1..3, phys_tri_L_fringe, phys_tri_R_fringe_1..3 with
skin weights (root_jntBnd = the head attachment + the phys joints). Gladiator_armour.mb had those joints stripped (its
copy is weighted to head / neck / chest / clavicles only). This transfers the authored phys weights onto the runtime
hair vertices (nearest point after aligning the attachment space to the Maya bind), carries the joints into the runtime
bind (head-rigid, same LBS re-pose as build_human.py), and writes per-joint 'anim targets' (the authored body weights
averaged over the vertices each phys joint drives) so the chains rest exactly where the authored skin puts the hair.
usage: python3 tools/build_hair_rig.py <human_maya1 export dir> <hair_maya1 audit dir> <assets dir>"""
import json, struct, sys, os, base64, numpy as np
from scipy.spatial import cKDTree
EXP, AUD, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
sk = json.load(open(os.path.join(OUT, 'skeleton.json'))); NAMES = sk['joints']; JI = {n: i for i, n in enumerate(NAMES)}
A_ROW = [np.array(w, np.float64).reshape(4, 4) for w in sk['bindWorld']]
g = json.load(open(os.path.join(EXP, 'gladiator.json')))
m = next(x for x in g['meshes'] if x['name'].endswith('|duelist_hair_meshShape'))
s = m['skin']; o = s['orig']; infl = s['influences']
P = np.array(o['points'], np.float64); G = np.array(s['geomMatrix'], np.float64).reshape(4, 4)
Ph = np.c_[P, np.ones(len(P))] @ G
Wd = np.zeros((len(P), len(NAMES)))
for v, row in enumerate(s['weights']):
    for i, wt in row: Wd[v, JI[infl[i]]] += wt
Wd /= Wd.sum(1, keepdims=True) + 1e-12
def repose(ph, W):   # Maya bind (cm, row vectors) -> runtime bind (m), exactly as build_human.py
    out = np.zeros((len(ph), 3))
    for jn in infl:
        j = JI[jn]; w = W[:, j]
        if w.max() <= 0: continue
        B = np.array(s['bindPreMatrix'][jn], np.float64).reshape(4, 4)
        loc = ph @ B; loc[:, :3] *= 0.01; loc[:, 3] = 1
        out += w[:, None] * (loc @ A_ROW[j])[:, :3]
    return out
RT = repose(Ph, Wd)
# ---- the authored rig (attachment space, cm)
aud = json.load(open(os.path.join(AUD, 'hair_audit.json')))
rig = next(v for k, v in aud.items() if k.endswith('HairDefault\\rig.mb'))
src_p, src_w = [], []
for name, mi in rig['meshes'].items():
    if 'fur' in name.lower() or 'phys_' in name or not mi.get('skin'): continue
    pts = np.array(mi['points']).reshape(-1, 3); inf2 = mi['influences']
    for v in range(len(pts)):
        src_p.append(pts[v]); src_w.append({inf2[k]: w for k, w in mi['weights'][v]})
src_p = np.array(src_p)
# align: translation only (both are in the bind orientation); centroid start, then ICP on translation
off = Ph[:, :3].mean(0) - src_p.mean(0)
for it in range(30):
    t = cKDTree(src_p + off); d, idx = t.query(Ph[:, :3]); good = d < np.percentile(d, 80)
    off += (Ph[good, :3] - (src_p[idx[good]] + off)).mean(0)
d, idx = cKDTree(src_p + off).query(Ph[:, :3])
print('align offset (cm)', off.round(2), 'nn dist median %.3f p95 %.3f max %.3f' % (np.median(d), np.percentile(d, 95), d.max()))
PHYS = sorted({n for w in src_w for n in w if n.startswith('phys_')})
PI = {n: i for i, n in enumerate(PHYS)}
Wp = np.zeros((len(P), len(PHYS))); Wr = np.ones(len(P))
for v in range(len(P)):
    if d[v] > 1.0: continue   # not part of the authored attachment: stays on the authored body weights
    w = src_w[idx[v]]; tot = sum(w.values()) or 1
    for n, x in w.items():
        if n in PI: Wp[v, PI[n]] = x / tot
    Wr[v] = max(0.0, 1 - Wp[v].sum())
print('points driven by phys joints: %d / %d' % ((Wp.sum(1) > 0.05).sum(), len(P)))
# ---- joints: attachment space -> Maya bind (+off) -> runtime bind, rigid with the head
J = rig['joints']; jn_full = {k.split('|')[-1]: k for k in J}
hW = np.zeros((1, len(NAMES))); hW[0, JI['head_jntBnd']] = 1
joints = []
for n in PHYS:
    t = np.array(J[jn_full[n]]['t']) + off
    par = J[jn_full[n]]['parent'].split('|')[-1]
    joints.append(dict(name=n, parent=par if par in PI else None, bind=repose(np.r_[t, 1][None], hW)[0].round(5).tolist()))
# children / chains / tips
kids = {n: [x['name'] for x in joints if x['parent'] == n] for n in PHYS}
for jd in joints:
    n = jd['name']; i = PI[n]
    if kids[n]: continue
    # chain end: virtual tip along the segment direction (or straight down for a single joint), as far as its vertices reach
    b = np.array(jd['bind']); dom = Wp[:, i] > 0.3
    par = jd['parent']; dirv = b - np.array(joints[PI[par]]['bind']) if par else np.array([0, -1.0, 0])
    dirv /= np.linalg.norm(dirv)
    reach = max(0.03, float(((RT[dom] - b) @ dirv).max()) if dom.any() else 0.05)
    jd['tip'] = (b + dirv * reach * 0.9).round(5).tolist()
# per-joint anim target: authored body weights averaged over the vertices it drives (top 4)
for jd in joints:
    i = PI[jd['name']]; w = Wp[:, i]
    bw = (Wd * w[:, None]).sum(0) / max(w.sum(), 1e-9)
    top = np.argsort(-bw)[:4]; tw = bw[top]; tw[tw < 0.02] = 0; tw /= tw.sum()
    jd['target'] = [[NAMES[k], round(float(x), 4)] for k, x in zip(top, tw) if x > 0]
# ---- per runtime vertex (glb order): match glb positions to the re-posed points
d0 = open(os.path.join(OUT, 'human', 'human.glb'), 'rb').read()
jl = struct.unpack('<I', d0[12:16])[0]; gl = json.loads(d0[20:20 + jl]); BIN = d0[20 + jl + 8:]
def acc(i):
    a = gl['accessors'][i]; bv = gl['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    return np.frombuffer(BIN, dt, a['count'] * n, bv['byteOffset']).reshape(a['count'], n)
hm = next(x for x in gl['meshes'] if x['name'] == 'HumanHair'); at = hm['primitives'][0]['attributes']
GP = acc(at['POSITION']).astype(np.float64); GJ = acc(at['JOINTS_0']); GW = acc(at['WEIGHTS_0'])
dd, pi = cKDTree(RT).query(GP); print('glb match max err %.2e m' % dd.max())
NB = len(NAMES); outJ = np.zeros((len(GP), 4), np.uint16); outW = np.zeros((len(GP), 4), np.float32); nphys = 0
for v in range(len(GP)):
    p = pi[v]; acc_ = {}
    for k in range(4):
        if GW[v, k] > 0: acc_[int(GJ[v, k])] = acc_.get(int(GJ[v, k]), 0) + float(GW[v, k]) * Wr[p]
    for k in np.nonzero(Wp[p] > 0)[0]: acc_[NB + int(k)] = acc_.get(NB + int(k), 0) + float(Wp[p, k])
    items = sorted(acc_.items(), key=lambda x: -x[1])[:4]; tot = sum(x for _, x in items)
    for k, (j, x) in enumerate(items): outJ[v, k] = j; outW[v, k] = x / tot
    if any(j >= NB for j, _ in items): nphys += 1
print('runtime verts on phys joints', nphys, '/', len(GP))
q = np.round(GP * 1e4).astype(np.int32)   # vertex key (0.1 mm) for a robust runtime match
res = dict(version=1, source='attachments/Duelist/Hairstyles/HairDefault/rig.mb (authored PoE phys_tri chains)', boneBase=NB,
           joints=joints, count=int(len(GP)),
           key=base64.b64encode(q.tobytes()).decode(), skinIndex=base64.b64encode(outJ.tobytes()).decode(), skinWeight=base64.b64encode(outW.tobytes()).decode())
json.dump(res, open(os.path.join(OUT, 'human', 'hair_rig.json'), 'w'))
for jd in joints: print('%-28s parent %-26s tip %s target %s' % (jd['name'], jd['parent'], 'Y' if 'tip' in jd else '-', jd['target']))
