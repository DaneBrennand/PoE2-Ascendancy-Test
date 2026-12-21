"""Build the human base character (Gladiator_armour.mb, visible set) + the human weapons into assets/human/human.glb.
Input: tools/human_maya.py export (gladiator/falchion/commander/montante/worldcutter .json) - run on the PC via mayapy.
The human meshes keep their authored Maya skin weights; their geometry is re-posed from the Maya bind pose into the
BeastShell runtime bind (assets/skeleton.json A-pose) with linear blend skinning, so they bind straight onto the existing
skeleton (same joint indices) and play every animation. Weapons are in weapon-attachment space (cm -> m) like BeastEdge.
usage: python3 tools/build_human.py <export dir> <out assets dir>"""
import json, struct, sys, os, numpy as np
EXP = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/uploads/Demo/_captures/human_maya1/'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'assets')
sk = json.load(open(os.path.join(OUT, 'skeleton.json')))
NAMES = sk['joints']; JI = {n: i for i, n in enumerate(NAMES)}
A_ROW = [np.array(w, np.float64).reshape(4, 4) for w in sk['bindWorld']]   # row-vector form, metres

# ------------------------------------------------------------------ helpers
def triangulate(ids, nids, uvids, uvc, counts):
    key = {}; verts = []; tris = []
    o = 0; ou = 0
    for f, c in enumerate(counts):
        has_uv = uvc[f] == c
        loc = []
        for k in range(c):
            t = (ids[o + k], nids[o + k], uvids[ou + k] if has_uv else -1, o + k)
            kk = t[:3]
            if kk not in key: key[kk] = len(verts); verts.append(t)
            loc.append(key[kk])
        for k in range(1, c - 1): tris.append((loc[0], loc[k], loc[k + 1]))
        o += c; ou += uvc[f]
    return np.array(verts), np.array(tris, np.int64)

def fix_winding(pos, nrm, tris):
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    gn = np.cross(b - a, c - a); vn = nrm[tris[:, 0]] + nrm[tris[:, 1]] + nrm[tris[:, 2]]
    flip = (gn * vn).sum(1) < 0; t = tris.copy(); t[flip] = t[flip][:, [0, 2, 1]]; return t, int(flip.sum())

def limit4(W):
    order = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, order, 1)
    w[w < 0.01] = 0; w /= w.sum(1, keepdims=True) + 1e-9
    return order.astype(np.uint16), w.astype(np.float32)

# ------------------------------------------------------------------ the visible human set (Maya viewport: armour_Gladiator body + StrDex_A outfit)
g = json.load(open(os.path.join(EXP, 'gladiator.json')))
def short(n): return n.split('|')[-1].split(':')[-1]
GROUPS = [   # (runtime material, predicate on the full DAG path, vertex-colour tint influence or None)
    ('HumanSkin',   lambda p: '|armour_Gladiator|default_body_mesh_GRP|' in p, None),
    ('HumanSkin',   lambda p: short(p) in ('teeth_meshShape', 'tongue_meshShape'), None),
    ('HumanEyes',   lambda p: short(p) == 'eyes_meshShape', None),
    ('HumanBrows',  lambda p: short(p) in ('eyebrows_meshShape', 'eyelashes_meshShape'), None),
    ('HumanScalp',  lambda p: '|scalp_mesh_GRP|' in p, None),
    ('HumanHair',   lambda p: short(p) == 'duelist_hair_meshShape', 0.5),
    ('HumanTunic',  lambda p: short(p) == 'duelist_body_armour_meshShape', None),
    ('HumanBoots',  lambda p: short(p) == 'duelist_boots_meshShape', 0.6),
    ('HumanGloves', lambda p: short(p) == 'duelist_gloves_meshShape', 0.4),
]
parts = {}
used = set()
for m in g['meshes']:
    p = m['name']
    if 'collision' in p or 'skin' not in m: continue
    if 'fur' in short(p).lower(): continue   # user: no 'Fur' shell meshes in the hair (cards / strands only)
    grp = next((G for G in GROUPS if G[1](p)), None)
    if not grp: continue
    used.add(p)
    s = m['skin']; w = m['world']; o = s['orig']
    P = np.array(o['points'], np.float64)                       # object space, cm (skin input)
    Nn = np.array(o['normals'], np.float64); nids = o['nids']
    G = np.array(s['geomMatrix'], np.float64).reshape(4, 4)
    Ph = np.c_[P, np.ones(len(P))] @ G
    Nw = Nn @ G[:3, :3]
    infl = s['influences']; n = len(P)
    Wd = np.zeros((n, len(NAMES)), np.float64)
    for v, row in enumerate(s['weights']):
        for i, wt in row: Wd[v, JI[infl[i]]] += wt
    Wd /= Wd.sum(1, keepdims=True) + 1e-12
    # re-pose: Maya bind -> runtime bind (per influence: bindPreMatrix (cm) then runtime joint world (m))
    out = np.zeros((n, 3)); M3 = {}
    for i, jn in enumerate(infl):
        j = JI[jn]; wcol = Wd[:, j]
        if wcol.max() <= 0: continue
        B = np.array(s['bindPreMatrix'][jn], np.float64).reshape(4, 4)
        Mx = B.copy(); Mx[3, :3] *= 0.01; Mx[:3, :3] = B[:3, :3]   # (scale handled below)
        loc = Ph @ B; loc[:, :3] *= 0.01; loc[:, 3] = 1
        out += wcol[:, None] * (loc @ A_ROW[j])[:, :3]
        M3[j] = B[:3, :3] @ A_ROW[j][:3, :3]
    # normals: blended rotation per face-vertex normal (uses the weights of its vertex)
    verts, tris = triangulate(w['ids'], nids, w['uvsets'][w['uvset0']]['uvids'], w['uvsets'][w['uvset0']]['uvcounts'], w['counts'])
    vi = verts[:, 0]; ni = verts[:, 1]; ui = verts[:, 2]; fv = verts[:, 3]
    nrm = np.zeros((len(verts), 3))
    for j, R in M3.items(): nrm += Wd[vi, j][:, None] * (Nw[ni] @ R)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
    UV = np.array(w['uvsets'][w['uvset0']]['uvs'], np.float64)
    uv = np.where(ui[:, None] >= 0, UV[np.maximum(ui, 0)], 0.0); uv[:, 1] = 1 - uv[:, 1]
    pos = out[vi]
    tint = np.ones((len(verts), 3), np.float32)
    if grp[2] is not None and w['fvColors']:
        c = np.array(w['fvColors'], np.float32)[fv, :3]; c = np.where(c < 0, 1.0, c)
        tint = 1 - grp[2] + grp[2] * c
    J4, W4 = limit4(Wd)
    tris, nf = fix_winding(pos, nrm, tris)
    d = parts.setdefault(grp[0], dict(pos=[], nrm=[], uv=[], tint=[], j=[], w=[], idx=[], src=[], off=0))
    d['idx'].append(tris + d['off']); d['off'] += len(verts)
    d['pos'].append(pos); d['nrm'].append(nrm); d['uv'].append(uv); d['tint'].append(tint); d['j'].append(J4[vi]); d['w'].append(W4[vi])
    d['src'].append([short(p), len(verts), int(len(tris)), nf])
    print('%-12s %-36s v %5d tris %5d flipped %d' % (grp[0], short(p), len(verts), len(tris), nf))
skipped = [short(m['name']) for m in g['meshes'] if m['name'] not in used]
print('not used:', len(skipped))

# ------------------------------------------------------------------ weapons (attachment space, cm -> m)
def static_mesh(file, match, xf=None):
    wj = json.load(open(os.path.join(EXP, file + '.json')))
    acc = dict(pos=[], nrm=[], uv=[], idx=[], off=0)
    for m in wj['meshes']:
        if not match(m['name']): continue
        w = m['world']; us = w['uvsets'][w['uvset0']]
        verts, tris = triangulate(w['ids'], w['nids'], us['uvids'], us['uvcounts'], w['counts'])
        P = np.array(w['points'], np.float64) * 0.01; N = np.array(w['normals'], np.float64); UV = np.array(us['uvs'], np.float64)
        pos = P[verts[:, 0]]; nrm = N[verts[:, 1]]; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
        if xf: pos, nrm = xf(pos, nrm)
        uv = UV[np.maximum(verts[:, 2], 0)].copy(); uv[:, 1] = 1 - uv[:, 1]
        tris, nf = fix_winding(pos, nrm, tris)
        acc['idx'].append(tris + acc['off']); acc['off'] += len(verts); acc['pos'].append(pos); acc['nrm'].append(nrm); acc['uv'].append(uv)
        print('weapon %-10s %-40s v %5d y %.2f..%.2f' % (file, short(m['name']), len(verts), pos[:, 1].min(), pos[:, 1].max()))
    return acc
rotY180 = lambda p, n: (p * [-1, 1, -1], n * [-1, 1, -1])   # left-hand blades: same placement rule as BeastEdge Sword1H_L
WC_S = 0.78   # Worldcutter scale (authored 3.96 m tall around a 2H sword -> 3.09 m: full-charge reach, see weapons.js)
wcxf = lambda p, n: ((p - [3.0, 0, 0]) * WC_S, n)
weapons = {
    'H_Commander_R': ('commander', lambda n: '|fixed_CommanderSword|' in n, None, 'HumanCommander'),   # user: Commander Sword in the right hand
    'H_Falchion_L': ('falchion', lambda n: '|fixed_Falchion|' in n, rotY180, 'HumanFalchion'),        # Falchion in the left
    'H_Montante': ('montante', lambda n: '|fixed_Montante|' in n, None, 'HumanMontante'),
    'H_WorldcutterA': ('worldcutter', lambda n: 'Worldcutter_Primary' in n, wcxf, 'WorldcutterPrimary'),
    'H_WorldcutterB': ('worldcutter', lambda n: 'Worldcutter_Secondary' in n, wcxf, 'WorldcutterSecondary'),
    'H_WorldcutterC': ('worldcutter', lambda n: 'Worldcutter_Tertiary' in n, wcxf, 'WorldcutterTertiary'),
}

# ------------------------------------------------------------------ GLB
class GLB:
    def __init__(s): s.bin = bytearray(); s.bv = []; s.acc = []
    def add(s, arr, target, comp, typ, minmax=False):
        arr = np.ascontiguousarray(arr)
        while len(s.bin) % 4: s.bin += b'\0'
        off = len(s.bin); s.bin += arr.tobytes()
        s.bv.append(dict(buffer=0, byteOffset=off, byteLength=arr.nbytes, target=target))
        a = dict(bufferView=len(s.bv) - 1, componentType=comp, count=int(arr.shape[0]), type=typ)
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        s.acc.append(a); return len(s.acc) - 1
gb = GLB(); nodes = []; meshes = []; info = dict(parts={}, weapons={})
def emit(name, mat, pos, nrm, uv, idx, j=None, w=None, tint=None):
    at = dict(POSITION=gb.add(pos.astype(np.float32), 34962, 5126, 'VEC3', True), NORMAL=gb.add(nrm.astype(np.float32), 34962, 5126, 'VEC3'),
              TEXCOORD_0=gb.add(uv.astype(np.float32), 34962, 5126, 'VEC2'))
    if j is not None: at['JOINTS_0'] = gb.add(j.astype(np.uint16), 34962, 5123, 'VEC4'); at['WEIGHTS_0'] = gb.add(w.astype(np.float32), 34962, 5126, 'VEC4')
    if tint is not None and np.abs(tint - 1).max() > 1e-3: at['COLOR_0'] = gb.add(tint.astype(np.float32), 34962, 5126, 'VEC3')
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=gb.add(idx.reshape(-1).astype(np.uint32), 34963, 5125, 'SCALAR'))], extras=dict(material=mat)))
    nodes.append(dict(name=name, mesh=len(meshes) - 1, extras=dict(material=mat, skinned=j is not None)))
def weld_normals(pos, nrm, tol=0.0006):
    # the PoE body is split into many pieces (nose, cheeks, jaw, neck rings ...): coincident seam vertices get one
    # averaged normal, so the pieces shade as one continuous surface (no dark seam lines across the face / neck)
    key = np.round(pos / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    acc = np.zeros((inv.max() + 1, 3)); np.add.at(acc, inv, nrm)
    out = acc[inv]; out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-12
    moved = int((np.abs(out - nrm).max(1) > 1e-3).sum()); return out, moved
for mat, d in parts.items():
    cat = lambda k: np.concatenate(d[k])
    pos = cat('pos')
    if mat == 'HumanSkin':
        n2, moved = weld_normals(pos, cat('nrm')); d['nrm'] = [n2]; print('HumanSkin seam normals welded:', moved, 'vertices')
    emit(mat, mat, pos, cat('nrm'), cat('uv'), np.concatenate(d['idx']), cat('j'), cat('w'), cat('tint'))
    info['parts'][mat] = dict(verts=int(len(pos)), sources=d['src'], bbox=[pos.min(0).round(3).tolist(), pos.max(0).round(3).tolist()])
for name, (f, match, xf, mat) in weapons.items():
    a = static_mesh(f, match, xf); pos = np.concatenate(a['pos'])
    emit(name, mat, pos, np.concatenate(a['nrm']), np.concatenate(a['uv']), np.concatenate(a['idx']))
    info['weapons'][name] = dict(material=mat, verts=int(len(pos)), bbox=[pos.min(0).round(3).tolist(), pos.max(0).round(3).tolist()])
gl = dict(asset=dict(version='2.0', generator='BeastShellDemo build_human.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
          accessors=gb.acc, bufferViews=gb.bv, buffers=[dict(byteLength=len(gb.bin))])
js = json.dumps(gl).encode()
while len(js) % 4: js += b' '
while len(gb.bin) % 4: gb.bin += b'\0'
os.makedirs(os.path.join(OUT, 'human'), exist_ok=True)
with open(os.path.join(OUT, 'human', 'human.glb'), 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(gb.bin)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(gb.bin), 0x004E4942)); f.write(gb.bin)
json.dump(info, open(os.path.join(OUT, 'human', 'human_info.json'), 'w'), indent=1)
print('human.glb %.2f MB' % (len(gb.bin) / 1e6))
