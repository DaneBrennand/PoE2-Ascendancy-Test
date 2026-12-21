"""Scabbards / sheaths of the human weapons -> assets/human/scabbards_00.glb + their textures (assets/tex/human/).
Source: the same mayapy export as build_human.py (tools/human_maya.py: falchion / commander / montante .json). Each weapon
scene carries its sheath authored in the weapon's own attachment space, co-registered with the sword (the blade sits
exactly inside it), so the sheath gets the sword's transform: the stowed sword slots into it by construction.
  Falchion_model.mb      |fixed_Falchion_Sheathe|Sheathe        material Falchion           (the sword's own texture set)
  CommanderSword_model.mb|fixed_CommanderSword_Sheathe|Sheathe material CommanderSword_mat (the sword's own texture set)
  Montante_model.mb      |fixed_Montante_Scabbard|{Scabbard,Platform,Ring,Belt}_lp  material ScabbardD0
     (ScabbardD0c.mat.texprops: PBRMetallicOpaqueBN, AlbedoMetallic + NormalOcclusionGloss, roughness toggle - the swords' convention)
The Falchion is held in the LEFT hand (rotY180 like build_human.py H_Falchion_L), so its sheath gets the same flip.
Gladiator_armour.mb's hidden sword_holster_mesh belongs to the Knight faulds outfit (not the visible StrDex set) - not used.
usage: python3 tools/build_scabbards.py <export dir> <art root mirror> <assets dir>"""
import json, struct, sys, os, numpy as np
EXP = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/uploads/Demo/_captures/human_maya1/'
ART = sys.argv[2] if len(sys.argv) > 2 else '/mnt/user-data/uploads/art/'
OUT = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), '..', 'assets')

def triangulate(ids, nids, uvids, uvc, counts):
    key = {}; verts = []; tris = []; o = 0; ou = 0
    for f, c in enumerate(counts):
        has_uv = uvc[f] == c; loc = []
        for k in range(c):
            t = (ids[o + k], nids[o + k], uvids[ou + k] if has_uv else -1)
            if t not in key: key[t] = len(verts); verts.append(t)
            loc.append(key[t])
        for k in range(1, c - 1): tris.append((loc[0], loc[k], loc[k + 1]))
        o += c; ou += uvc[f]
    return np.array(verts), np.array(tris, np.int64)
def fix_winding(pos, nrm, tris):
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    gn = np.cross(b - a, c - a); vn = nrm[tris[:, 0]] + nrm[tris[:, 1]] + nrm[tris[:, 2]]
    flip = (gn * vn).sum(1) < 0; t = tris.copy(); t[flip] = t[flip][:, [0, 2, 1]]; return t
def static_mesh(file, match, xf=None):
    wj = json.load(open(os.path.join(EXP, file + '.json'))); acc = dict(pos=[], nrm=[], uv=[], idx=[], off=0)
    for m in wj['meshes']:
        if not match(m['name']): continue
        w = m['world']; us = w['uvsets'][w['uvset0']]
        verts, tris = triangulate(w['ids'], w['nids'], us['uvids'], us['uvcounts'], w['counts'])
        P = np.array(w['points'], np.float64) * 0.01; N = np.array(w['normals'], np.float64); UV = np.array(us['uvs'], np.float64)
        pos = P[verts[:, 0]]; nrm = N[verts[:, 1]]; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
        if xf: pos, nrm = xf(pos, nrm)
        uv = UV[np.maximum(verts[:, 2], 0)].copy(); uv[:, 1] = 1 - uv[:, 1]
        tris = fix_winding(pos, nrm, tris)
        acc['idx'].append(tris + acc['off']); acc['off'] += len(verts); acc['pos'].append(pos); acc['nrm'].append(nrm); acc['uv'].append(uv)
        print('%-10s %-48s v %4d  y %.3f..%.3f' % (file, m['name'][-48:], len(verts), pos[:, 1].min(), pos[:, 1].max()))
    return {k: np.concatenate(v) for k, v in acc.items() if k != 'off'}
rotY180 = lambda p, n: (p * [-1, 1, -1], n * [-1, 1, -1])
SHEATHS = {   # node name: (export, DAG match, transform, runtime material (texture set), weapon slot)
    'H_Commander_Sheath_00': ('commander', lambda n: '|fixed_CommanderSword_Sheathe|' in n, None, 'HumanCommander', 'R1'),
    'H_Falchion_Sheath_00': ('falchion', lambda n: '|fixed_Falchion_Sheathe|' in n, rotY180, 'HumanFalchion', 'L1'),
    'H_Montante_Scabbard_00': ('montante', lambda n: '|fixed_Montante_Scabbard|' in n, None, 'HumanScabbardD0', 'GS0'),
}
bin_ = bytearray(); bvs = []; accs = []; nodes = []; meshes = []; info = {}
def add(arr, target, comp, typ, minmax=False):
    global bin_
    arr = np.ascontiguousarray(arr)
    while len(bin_) % 4: bin_ += b'\0'
    bvs.append(dict(buffer=0, byteOffset=len(bin_), byteLength=arr.nbytes, target=target)); bin_ += arr.tobytes()
    a = dict(bufferView=len(bvs) - 1, componentType=comp, count=int(arr.shape[0]), type=typ)
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
for name, (f, match, xf, mat, slot) in SHEATHS.items():
    a = static_mesh(f, match, xf)
    at = dict(POSITION=add(a['pos'].astype(np.float32), 34962, 5126, 'VEC3', True), NORMAL=add(a['nrm'].astype(np.float32), 34962, 5126, 'VEC3'),
              TEXCOORD_0=add(a['uv'].astype(np.float32), 34962, 5126, 'VEC2'))
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=add(a['idx'].reshape(-1).astype(np.uint32), 34963, 5125, 'SCALAR'))]))
    nodes.append(dict(name=name, mesh=len(meshes) - 1, extras=dict(material=mat, slot=slot)))
    info[name] = dict(slot=slot, material=mat, verts=int(len(a['pos'])), bbox=[a['pos'].min(0).round(3).tolist(), a['pos'].max(0).round(3).tolist()])
gl = dict(asset=dict(version='2.0', generator='BeastShellDemo build_scabbards.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
          accessors=accs, bufferViews=bvs, buffers=[dict(byteLength=len(bin_))])
js = json.dumps(gl).encode()
while len(js) % 4: js += b' '
while len(bin_) % 4: bin_ += b'\0'
with open(os.path.join(OUT, 'human', 'scabbards_00.glb'), 'wb') as fo:
    fo.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
    fo.write(struct.pack('<II', len(js), 0x4E4F534A)); fo.write(js); fo.write(struct.pack('<II', len(bin_), 0x004E4942)); fo.write(bin_)
json.dump(info, open(os.path.join(OUT, 'human', 'scabbards_00.json'), 'w'), indent=1)
print('scabbards_00.glb %.1f KB' % (len(bin_) / 1e3))
# ---- ScabbardD0 textures (the swords' own sets already exist: HumanCommander_*, HumanFalchion_*), same packing as human_tex.py
from PIL import Image
T = os.path.join(OUT, 'tex', 'human')
def load(p, mode='RGBA'): return np.asarray(Image.open(p).convert(mode)).astype(np.float32) / 255
def save(a, name, q):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(T, name), quality=q, method=6, exact=True); print(name)
S = ART + 'Models/Items/Weapons/TwoHandWeapons/TwoHandSwords/Basetypes/Textures/ScabbardD0_'
c = load(S + 'Colour.png'); n = load(S + 'Normal.png')
save(c[..., :3], 'HumanScabbardD0_albedo.webp', 92)   # AlbedoMetallic: rgb albedo, a = metalness
x = n[..., 0] * 2 - 1; y = n[..., 1] * 2 - 1; z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
save(np.stack([n[..., 0], n[..., 1], z * 0.5 + 0.5], -1), 'HumanScabbardD0_normal.webp', 92)   # NormalOcclusionGloss: RG normal (DirectX), B AO, A roughness
save(np.stack([n[..., 2], n[..., 3], c[..., 3]], -1), 'HumanScabbardD0_orm.webp', 90)
