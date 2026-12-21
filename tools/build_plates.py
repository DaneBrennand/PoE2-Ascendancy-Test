#!/usr/bin/env python3
"""Builds assets/plates.json: the hip/pelvis plate rig for the player's skirt layering (legs < skirt cloth < plates).

From the authored A-pose mesh (assets/beastshell.glb) + skeleton (assets/skeleton.json):
  * plate bodies: the side tassets (per side an upper body = the two upper scales, a lower body = the big lower scale,
    each lower scale sits OUTSIDE the one above it) get their own joints, hinged at their top edge; the centre-front
    stack keeps its skirt_11 chain joints. The thigh weights are taken off every plate (a plate is rigid armour: it is
    pushed by the thigh at runtime, never bent by it) and off the skirt cloth's waist band (rigid under the belt).
  * collision samples per plate body (inner-surface points, bind space).
  * cloth coverage: for every skirt joint, which plate body lies over it (ray from the body axis outward), how deep
    under the plate it is (-> pin weight) and the plate's inner surface there (-> barrier for the free cloth below).
  * leg armour volumes: per leg segment (thigh / shin / foot) a radius profile r(s, theta) around a fitted axis in the
    bone's bind frame, from the real Pants + Boots vertices (knee spikes included), conservative (bin max + dilation).
Run:  python3 tools/build_plates.py
"""
import json, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from glbio import load
ROOT = os.path.join(os.path.dirname(__file__), '..')
js, acc = load(os.path.join(ROOT, 'assets/beastshell.glb'))
meta = json.load(open(os.path.join(ROOT, 'assets/skeleton.json')))
names = meta['joints']; JI = {n: i for i, n in enumerate(names)}
BW = np.array(meta['bindWorld']).reshape(-1, 4, 4).transpose(0, 2, 1)   # column-major -> row-major 4x4
def mesh(name):
    mi = next(n['mesh'] for n in js['nodes'] if n.get('name') == name)
    p = js['meshes'][mi]['primitives'][0]; a = p['attributes']
    return dict(P=acc(a['POSITION']).astype(np.float64), N=acc(a['NORMAL']).astype(np.float64), T=acc(p['indices']).reshape(-1, 3).astype(np.int64),
                J=acc(a['JOINTS_0']).astype(int), W=acc(a['WEIGHTS_0']).astype(np.float64))
OP, DB, PA, BO = mesh('BodyOpaque'), mesh('BodyDouble'), mesh('Pants'), mesh('Boots')

def components(P, T):
    n = len(P); par = np.arange(n)
    def f(x):
        r = x
        while par[r] != r: r = par[r]
        while par[x] != r: par[x], x = r, par[x]
        return r
    for t in T:
        a, b, c = f(t[0]), f(t[1]), f(t[2]); par[b] = a; par[f(c)] = a
    seen = {}
    for i, p in enumerate(np.round(P, 5)):   # weld UV seams
        k = tuple(p)
        if k in seen: par[f(i)] = f(seen[k])
        else: seen[k] = i
    lab = np.array([f(i) for i in range(n)])
    return [np.where(lab == c)[0] for c in np.unique(lab)]
comps = components(OP['P'], OP['T'])
def find(cond):
    out = [c for c in comps if cond(OP['P'][c].min(0), OP['P'][c].max(0))]
    assert len(out) == 1, (len(out), [(OP['P'][c].min(0), OP['P'][c].max(0)) for c in out]); return out[0]
def side_comp(sg, ylo, yhi):   # side plate by its vertical extent (+/- 5 mm)
    return find(lambda lo, hi: np.sign(lo[0] + hi[0]) == sg and abs(lo[1] - ylo) < 0.005 and abs(hi[1] - yhi) < 0.005 and min(abs(lo[0]), abs(hi[0])) > 0.09)
PLATE = {}
for s, sg in (('L', 1), ('R', -1)):
    PLATE['wing_' + s] = side_comp(sg, 1.020, 1.208)
    PLATE['B_' + s] = side_comp(sg, 0.986, 1.079); PLATE['C_' + s] = side_comp(sg, 0.949, 1.029); PLATE['D_' + s] = side_comp(sg, 0.775, 0.985)
front = lambda ylo, yhi: find(lambda lo, hi: lo[2] > 0.1 and abs(lo[0] + hi[0]) < 0.01 and abs(lo[1] - ylo) < 0.005 and abs(hi[1] - yhi) < 0.005)
PLATE['F0'] = front(1.004, 1.074); PLATE['F1'] = front(0.957, 1.032); PLATE['F2'] = front(0.913, 0.991); PLATE['F3'] = front(0.728, 0.947)

THIGH = {JI['L_thigh_jntBnd'], JI['R_thigh_jntBnd']}
HIP = JI['hip_jntBnd']
def strip_thigh(m, verts, to=None):
    """move the thigh share of these vertices' skin onto `to` (a joint index) or spread it over the remaining joints"""
    out = []
    for v in verts:
        J, W = m['J'][v], m['W'][v].copy(); th = sum(W[k] for k in range(4) if J[k] in THIGH)
        if th <= 1e-6: continue
        d = {}
        for k in range(4):
            if W[k] > 0 and J[k] not in THIGH: d[names[J[k]]] = d.get(names[J[k]], 0) + W[k]
        if to is not None: d[to] = d.get(to, 0) + th
        tot = sum(d.values()); out.append([int(v), [[n, round(w / tot, 5)] for n, w in d.items()]])
    return out

# ---------------------------------------------------------------- plate bodies
bodies = []; skin = {'BodyOpaque': [], 'BodyDouble': []}
def inner_samples(verts, n, outward):
    P, N = OP['P'][verts], OP['N'][verts]
    inner = [i for i in range(len(verts)) if np.dot(N[i], outward(P[i])) < 0.0]
    pts = P[inner] if len(inner) >= n else P
    sel = [int(np.argmin(pts[:, 1]))]; d = np.linalg.norm(pts - pts[sel[0]], axis=1)   # farthest point sampling
    while len(sel) < min(n, len(pts)):
        i = int(np.argmax(d)); sel.append(i); d = np.minimum(d, np.linalg.norm(pts - pts[i], axis=1))
    return pts[sel]
radial = lambda p: np.array([p[0], 0, p[2]]) / (np.hypot(p[0], p[2]) + 1e-9)
from scipy.spatial import cKDTree
PT = cKDTree(PA['P'])
def under_weights(q, k=8):
    """skin weights of the body (Pants) surface under a bind point: inverse-distance blend of the nearest vertices"""
    d, ii = PT.query(q, k); w = 1 / (d + 0.005) ** 2; acc = {}
    for wi, i in zip(w, ii):
        for c in range(4):
            if PA['W'][i][c] > 0: n = names[PA['J'][i][c]]; acc[n] = acc.get(n, 0) + wi * PA['W'][i][c]
    tot = sum(acc.values()); l = sorted(((n, v / tot) for n, v in acc.items()), key=lambda e: -e[1])[:4]; t2 = sum(v for _, v in l)
    return [[n, round(v / t2, 5)] for n, v in l]
def sandwich(m, verts, lo=1.10, hi=1.16):
    """outer-layer vertices near the hip joint take the skinning of the body under them (blended out above `lo..hi`),
    so legs, cloth and armour deform in parallel there and keep their authored clearances"""
    out = []
    for v in verts:
        q = m['P'][v]; b = float(np.clip((hi - q[1]) / (hi - lo), 0, 1)); b = b * b * (3 - 2 * b)
        own = {}
        for c in range(4):
            if m['W'][v][c] > 0: own[names[m['J'][v][c]]] = own.get(names[m['J'][v][c]], 0) + m['W'][v][c]
        sk = {n: w for n, w in own.items() if n.startswith('skirt_')}; rest = 1 - sum(sk.values())
        d = dict(sk)
        for n, w in own.items():
            if not n.startswith('skirt_'): d[n] = d.get(n, 0) + w * rest * (1 - b) / max(1e-9, rest)
        for n, w in under_weights(q): d[n] = d.get(n, 0) + w * rest * b
        l = sorted(d.items(), key=lambda e: -e[1])[:4]; t = sum(w for _, w in l)
        out.append([int(v), [[n, round(w / t, 5)] for n, w in l]])
    return out
for s, sg in (('L', 1), ('R', -1)):
    lo = PLATE['D_' + s]
    P = OP['P'][lo]; top = P[P[:, 1] > P[:, 1].max() - 0.012].mean(0)
    piv = [round(float(top[0]), 5), round(float(P[:, 1].max()), 5), round(float(P[:, 2].mean()), 5)]
    tip = [round(float(P[:, 0].mean()), 5), round(float(P[:, 1].min()), 5), round(float(P[:, 2].mean()), 5)]
    nm = 'plate_%s' % s
    bodies.append(dict(name=nm, bone=None, parent='hip_jntBnd', pivot=piv, tip=tip, side=sg, kind='side', anchor=under_weights(np.array(piv)),
                       samples=np.round(inner_samples(lo, 32, radial), 5).tolist()))
    for v in lo: skin['BodyOpaque'].append([int(v), [[nm, 1.0]]])   # rigid armour on its own hinge
# centre-front stack: its own chain (skirt_11), thigh weights off, plate samples by dominant chain joint
ch11 = meta['skirt'][11]['joints']
fverts = np.concatenate([PLATE['F1'], PLATE['F2'], PLATE['F3']])
skin['BodyOpaque'] += strip_thigh(OP, fverts)
for k in range(len(ch11) - 1):
    j0, j1 = ch11[k], ch11[k + 1]
    dom = [v for v in fverts if OP['J'][v][np.argmax(OP['W'][v])] == j0]
    cl = [v for v in range(len(DB['P'])) if DB['J'][v][np.argmax(DB['W'][v])] == j0]
    pts = []
    if dom:
        P, N = OP['P'][dom], OP['N'][dom]; inner = [i for i in range(len(dom)) if N[i][2] < 0]
        pts += inner_samples(np.array(dom)[inner] if len(inner) > 8 else np.array(dom), 24, lambda p: np.array([0, 0, 1])).tolist()
    if cl: pts += DB['P'][cl][:: max(1, len(cl) // 10)].tolist()
    bodies.append(dict(name=names[j0], bone=names[j0], parent=None, pivot=BW[j0][:3, 3].round(5).tolist(), tip=BW[j1][:3, 3].round(5).tolist(), kind='front', anchor=under_weights(BW[j0][:3, 3]) if k == 0 else None,
                       samples=np.round(pts, 5).tolist()))
# the junction: everything layered over the hip joint (upper side scales, wings, belt, front top plate, the cloth's waist
# band) deforms with the body under it - authored clearances kept in every pose
junction = [PLATE[k] for k in ('wing_L', 'wing_R', 'B_L', 'B_R', 'C_L', 'C_R', 'F0')]
junction += [c for c in comps if 0.9 < OP['P'][c][:, 1].min() < 1.1 and OP['P'][c][:, 1].max() < 1.25 and not any(c is PLATE[k] for k in PLATE)]
skin['BodyOpaque'] += sandwich(OP, np.concatenate(junction))
skw = np.array([sum(DB['W'][v][k] for k in range(4) if names[DB['J'][v][k]].startswith('skirt_')) for v in range(len(DB['P']))])
skin['BodyDouble'] += sandwich(DB, np.where(skw < 0.999)[0])
# cloth strip roots (waist joints): anchored to the body under them the same way
anchors = {}
for ci, ch in enumerate(meta['skirt']):
    j0 = ch['joints'][0]; anchors[names[j0]] = under_weights(BW[j0][:3, 3])
# ---------------------------------------------------------------- cloth coverage (ray from the body axis outward)
def ray_hits(o, d, verts_set):
    T = OP['T'][np.isin(OP['T'], verts_set).all(1)]; A, B, C = OP['P'][T[:, 0]], OP['P'][T[:, 1]], OP['P'][T[:, 2]]
    e1, e2 = B - A, C - A; pv = np.cross(d, e2); det = (e1 * pv).sum(1); ok = np.abs(det) > 1e-12; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    tv = o - A; u = (tv * pv).sum(1) * inv; qv = np.cross(tv, e1); v = (qv * d).sum(1) * inv; t = (e2 * qv).sum(1) * inv
    h = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)
    return t[h]
cover_sets = {'plate_L': PLATE['D_L'], 'plate_R': PLATE['D_R'],
              'front': np.concatenate([PLATE['F1'], PLATE['F2'], PLATE['F3']])}
def front_body(y):   # which chain-11 segment carries the front stack at this height
    for k in range(len(ch11) - 1):
        if y >= BW[ch11[k + 1]][1, 3] - 1e-6: return names[ch11[k]]
    return names[ch11[-2]]
cover = []
for ci, ch in enumerate(meta['skirt']):
    if ci == 11: continue
    for k, j in enumerate(ch['joints']):
        if k == 0: continue
        p = BW[j][:3, 3]; d = radial(p); o = np.array([0, p[1], 0])
        best = None
        for bn, vs in cover_sets.items():
            for da in (0, -0.06, 0.06):   # a little angular margin around the strip
                dd = d + np.cross([0, 1, 0], d) * da; dd /= np.linalg.norm(dd)
                t = ray_hits(o, dd, vs); t = t[t > np.hypot(p[0], p[2]) - 0.005]
                if len(t) and (best is None or t.min() < best[1]): best = (bn, t.min(), dd)
        if not best: continue
        bn, t, dd = best
        vs = cover_sets[bn]; P = OP['P'][vs]; a = np.arctan2(dd[0], dd[2]); pa = np.arctan2(P[:, 0], P[:, 2])
        near = np.abs((pa - a + np.pi) % (2 * np.pi) - np.pi) < 0.12
        bottom = float(P[near, 1].min() if near.any() else P[:, 1].min())
        depth = p[1] - bottom
        body = front_body(p[1]) if bn == 'front' else bn
        pin = float(np.clip((depth + 0.01) / 0.06, 0, 1)); pin = pin * pin * (3 - 2 * pin)
        surf = o + dd * t
        cover.append(dict(chain=ci, k=k, body=body, pin=round(pin, 4), depth=round(float(depth), 4), surf=np.round(surf, 5).tolist(), n=np.round(dd, 5).tolist(),
                          gap=round(float(t - np.dot(p - o, dd)), 4), bottom=round(bottom, 4)))

# ---------------------------------------------------------------- leg armour volumes
def profile(side, seg, joints, ns=32, nt=32):
    sel = []
    for m in (PA, BO):
        dom = m['J'][np.arange(len(m['P'])), np.argmax(m['W'], 1)]; mask = np.isin(dom, [JI[j] for j in joints])
        sel.append(m['P'][mask])
        T = m['T'][mask[m['T']].all(1)]   # + points on the triangles (the surface between vertices)
        b = np.random.default_rng(7).dirichlet([1, 1, 1], size=(len(T), 6)); sel.append(np.einsum('tsk,tkc->tsc', b, m['P'][T]).reshape(-1, 3))
    P = np.concatenate(sel); bone = JI[joints[0]]
    L = (np.linalg.inv(BW[bone]) @ np.c_[P, np.ones(len(P))].T).T[:, :3]
    o = L.mean(0); u = np.linalg.svd(L - o)[2][0]
    e1 = np.cross(u, [0, 0, 1.0] if abs(u[2]) < 0.9 else [1.0, 0, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(u, e1)
    s = (L - o) @ u; R = L - o - np.outer(s, u); r = np.linalg.norm(R, axis=1); th = np.arctan2(R @ e2, R @ e1)
    smin, smax = s.min(), s.max(); si = np.clip(((s - smin) / (smax - smin) * ns).astype(int), 0, ns - 1); ti = ((th + np.pi) / (2 * np.pi) * nt).astype(int) % nt
    G = np.zeros((ns, nt))
    np.maximum.at(G, (si, ti), r)
    for _ in range(8):   # fill empty bins from neighbours
        E = G == 0
        if not E.any(): break
        N = np.maximum.reduce([np.roll(G, 1, 1), np.roll(G, -1, 1), np.vstack([G[1:], G[-1:]]), np.vstack([G[:1], G[:-1]])]); G[E] = N[E]
    G = np.maximum.reduce([G, np.roll(G, 1, 1), np.roll(G, -1, 1)])   # one bin around: bilinear lookups stay outside the surface
    return dict(side=side, seg=seg, bone=joints[0], o=np.round(o, 5).tolist(), u=np.round(u, 5).tolist(), e1=np.round(e1, 5).tolist(), e2=np.round(e2, 5).tolist(),
                smin=round(float(smin), 5), smax=round(float(smax), 5), ns=ns, nt=nt, r=np.round(G, 4).ravel().tolist())
legs = []
for s in ('L', 'R'):
    legs.append(profile(s, 'thigh', [s + '_thigh_jntBnd']))
    legs.append(profile(s, 'shin', [s + '_knee_jntBnd', s + '_knee_attachment_jntBnd']))
    legs.append(profile(s, 'foot', [s + '_ankle_jntBnd', s + '_foot_jntBnd', s + '_toe_jntBnd']))

# cloth vertices riding under each plate body: collision samples (what pushes the cloth pushes the plate)
rid = {}
for c in cover:
    if c['pin'] >= 0.5: rid.setdefault(c['body'], set()).add(meta['skirt'][c['chain']]['joints'][c['k']])
for b in bodies:
    js_ = rid.get(b['name'], set())
    cl = [v for v in range(len(DB['P'])) if sum(DB['W'][v][c] for c in range(4) if DB['J'][v][c] in js_) >= 0.45]
    b['clothSamples'] = np.round(DB['P'][cl][:: max(1, len(cl) // 24)], 5).tolist()
# vertex-level layering (runtime safety net, src/layering.js):
#  * every plate vertex over the pelvis is kept out of the leg armour;
#  * every cloth vertex that is UNDER a plate in the authored mesh is kept under it (its plate point + outward normal)
pl_ids = np.concatenate([PLATE[k] for k in PLATE] + [c for c in comps if 0.9 < OP['P'][c][:, 1].min() < 1.1 and OP['P'][c][:, 1].max() < 1.25])
pl_ids = np.unique(pl_ids)
PP, PN = OP['P'][pl_ids], OP['N'][pl_ids]
under = []
for v in range(len(DB['P'])):
    q = DB['P'][v]; r = radial(q); d = PP - q; along = d @ r; perp = np.linalg.norm(d - np.outer(along, r), axis=1)
    m = (along > 0) & (along < 0.07) & (perp < 0.03)
    if not m.any(): continue
    i = np.where(m)[0][np.argmin(along[m] + perp[m] * 0.5)]
    under.append([int(v), int(pl_ids[i]), round(float((q - PP[i]) @ r), 5), *np.round(r, 4).tolist()])
out = dict(bodies=bodies, skin=skin, cover=cover, legs=legs, anchors=anchors, plateVerts=pl_ids.tolist(), clothUnder=under)
json.dump(out, open(os.path.join(ROOT, 'assets/plates.json'), 'w'), separators=(',', ':'))
print('bodies', [(b['name'], len(b['samples']), len(b['clothSamples'])) for b in bodies])
print('skin edits', {k: len(v) for k, v in skin.items()}, 'cover', len(cover))
for c in cover: print('  chain %2d k%2d %-18s pin %.2f depth %+.3f gap %.3f' % (c['chain'], c['k'], c['body'], c['pin'], c['depth'], c['gap']))
print('plateVerts', len(pl_ids), 'clothUnder', len(under)); print('legs', [(l['side'], l['seg'], round(max(l['r']), 3)) for l in legs])
