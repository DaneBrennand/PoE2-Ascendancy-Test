# mayapy: inspect + export the human (Gladiator_armour.mb) and the weapon models for the BeastShell demo.
# Read-only on D:\4.0\art. Output -> <Demo>\_captures\<run>\ (log.txt, *.json, DONE)
import os, sys, json, time, traceback
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
LOG = os.path.join(OUT, 'log.txt')
def log(*a):
    s = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    with open(LOG, 'a', encoding='utf-8') as f: f.write(s + '\n')
    print(s); sys.stdout.flush()
log('mayapy start', sys.version)
import maya.standalone
maya.standalone.initialize(name='python')
import maya.cmds as cmds
import maya.api.OpenMaya as om
import maya.api.OpenMayaAnim as oma
for p in ('matrixNodes', 'quatNodes', 'fbxmaya'):
    try: cmds.loadPlugin(p, quiet=True)
    except Exception as e: log('plugin', p, e)
R = lambda v, n=5: round(float(v), n)
def short(n): return n.split('|')[-1].split(':')[-1]
def dagpath(name):
    sl = om.MSelectionList(); sl.add(name); return sl.getDagPath(0)
def mobj(name):
    sl = om.MSelectionList(); sl.add(name); return sl.getDependNode(0)

def shader_info(sh):
    d = dict(name=sh, type=cmds.nodeType(sh), conns=[], strings={}, values={}, files={})
    for a in cmds.listAttr(sh, scalar=True, readOnly=False) or []:
        try:
            t = cmds.getAttr(sh + '.' + a, type=True)
            if t == 'string':
                v = cmds.getAttr(sh + '.' + a)
                if v: d['strings'][a] = v
            elif t in ('float', 'double', 'bool', 'long', 'short', 'enum', 'float3', 'double3'):
                v = cmds.getAttr(sh + '.' + a)
                d['values'][a] = v if not isinstance(v, list) else list(v[0])
        except Exception: pass
    seen = set()
    def walk(node, depth):
        if depth > 6 or node in seen: return
        seen.add(node)
        pairs = cmds.listConnections(node, s=True, d=False, c=True, p=True) or []
        for i in range(0, len(pairs), 2):
            dst, src = pairs[i], pairs[i + 1]
            sn = src.split('.')[0]; st = cmds.nodeType(sn)
            if st in ('shadingEngine', 'defaultShaderList', 'materialInfo', 'nodeGraphEditorInfo', 'hyperLayout', 'time'): continue
            d['conns'].append([dst, src, st])
            if st == 'file':
                d['files'][sn] = dict(path=cmds.getAttr(sn + '.fileTextureName'), cs=cmds.getAttr(sn + '.colorSpace') if cmds.attributeQuery('colorSpace', n=sn, ex=True) else None)
            walk(sn, depth + 1)
    walk(sh, 0)
    return d

def mesh_topo(fn, dp=None, space=om.MSpace.kObject):
    pts = fn.getPoints(space)
    counts, ids = fn.getVertices()
    nrm = fn.getNormals(space)
    ncounts, nids = fn.getNormalIds()
    sets = fn.getUVSetNames()
    uvsets = {}
    for s in sets:
        try:
            us, vs = fn.getUVs(s); uvc, uvids = fn.getAssignedUVs(s)
            uvsets[s] = dict(uvs=[[R(u, 5), R(v, 5)] for u, v in zip(us, vs)], uvids=list(uvids), uvcounts=list(uvc))
        except Exception as e: log('uvset fail', s, e)
    cols = None
    if fn.numColorSets:
        try:
            c = fn.getFaceVertexColors(); cols = [[R(x.r, 3), R(x.g, 3), R(x.b, 3), R(x.a, 3)] for x in c]
        except Exception: cols = None
    return dict(points=[[R(p.x, 4), R(p.y, 4), R(p.z, 4)] for p in pts], counts=list(counts), ids=list(ids),
                normals=[[R(n.x, 4), R(n.y, 4), R(n.z, 4)] for n in nrm], nids=list(nids), uvsets=uvsets, uvset0=sets[0] if sets else None, fvColors=cols)

def shaders_of(shape):
    dp = dagpath(shape); fn = om.MFnMesh(dp)
    try: sgs, faceSG = fn.getConnectedShaders(dp.instanceNumber())
    except Exception: sgs, faceSG = [], []
    mats = []
    for sg in sgs:
        sgn = om.MFnDependencyNode(sg).name()
        ss = cmds.listConnections(sgn + '.surfaceShader') or [sgn]
        mats.append(ss[0])
    return mats, list(faceSG)

def joints_dump():
    out = []
    for j in cmds.ls(type='joint', long=True) or []:
        par = cmds.listRelatives(j, parent=True, fullPath=True)
        out.append(dict(name=short(j), path=j, parent=short(par[0]) if par else None, world=[R(x, 6) for x in dagpath(j).inclusiveMatrix()]))
    return out

def export_scene(tag, path, skinned=True):
    log('== open', path)
    t0 = time.time()
    cmds.file(path, open=True, force=True, prompt=False)
    log('opened in %.1fs' % (time.time() - t0))
    refs = []
    for rn in cmds.ls(type='reference') or []:
        if 'sharedReferenceNode' in rn: continue
        try: refs.append([rn, cmds.referenceQuery(rn, filename=True, unresolvedName=True), cmds.referenceQuery(rn, isLoaded=True)])
        except Exception as e: refs.append([rn, str(e)])
    log('refs', refs)
    log('units', cmds.currentUnit(q=True, linear=True), 'up', cmds.upAxis(q=True, axis=True))
    tr = []
    for t in cmds.ls(type='transform', long=True) or []:
        if cmds.nodeType(t) == 'joint': continue
        tr.append(dict(path=t, world=[R(x, 6) for x in dagpath(t).inclusiveMatrix()], vis=cmds.getAttr(t + '.visibility'),
                       shapes=[cmds.nodeType(s) for s in (cmds.listRelatives(t, shapes=True, fullPath=True) or [])]))
    J = joints_dump(); log('joints', len(J))
    meshes = []; shaders = {}
    for s in cmds.ls(type='mesh', long=True, noIntermediate=True) or []:
        try:
            tpath = cmds.listRelatives(s, parent=True, fullPath=True)[0]
            vis = all(cmds.getAttr(p + '.visibility') for p in [tpath] + [x for x in (cmds.listRelatives(tpath, allParents=True, fullPath=True) or [])] if cmds.attributeQuery('visibility', n=p, ex=True))
            mats, faceSG = shaders_of(s)
            for m in mats:
                if m not in shaders: shaders[m] = shader_info(m)
            dp = dagpath(s); fn = om.MFnMesh(dp)
            md = dict(name=s, transform=tpath, visible=bool(vis), materials=mats, faceMat=faceSG, world=mesh_topo(fn, dp, om.MSpace.kWorld))
            hist = cmds.listHistory(s, pruneDagObjects=True) or []
            scs = cmds.ls(hist, type='skinCluster') or []
            md['deformers'] = [[h, cmds.nodeType(h)] for h in hist if cmds.nodeType(h) in ('skinCluster', 'blendShape', 'cluster', 'wrap', 'ffd', 'tweak', 'deltaMush', 'proximityWrap')]
            if scs and skinned:
                sc = scs[0]
                skn = oma.MFnSkinCluster(mobj(sc))
                infl = [short(p.fullPathName()) for p in skn.influenceObjects()]
                comp = om.MFnSingleIndexedComponent().create(om.MFn.kMeshVertComponent)
                om.MFnSingleIndexedComponent(comp).setCompleteData(fn.numVertices)
                w, n = skn.getWeights(dp, comp)
                sparse = [[(i, R(w[v * n + i], 4)) for i in range(n) if w[v * n + i] > 0.0005] for v in range(fn.numVertices)]
                bpm = {}
                for i, p in enumerate(skn.influenceObjects()):
                    idx = skn.indexForInfluenceObject(p)
                    bpm[infl[i]] = [R(x, 6) for x in cmds.getAttr('%s.bindPreMatrix[%d]' % (sc, idx))]
                inp = skn.inputShapeAtIndex(0)
                ifn = om.MFnMesh(inp)
                orig = dict(points=[[R(p.x, 4), R(p.y, 4), R(p.z, 4)] for p in ifn.getPoints()], normals=None)
                try:
                    nrm = ifn.getNormals(); orig['normals'] = [[R(q.x, 4), R(q.y, 4), R(q.z, 4)] for q in nrm]; orig['nids'] = list(ifn.getNormalIds()[1])
                except Exception as e: log('orig normals fail', e)
                md['skin'] = dict(cluster=sc, influences=infl, weights=sparse, bindPreMatrix=bpm, geomMatrix=[R(x, 6) for x in cmds.getAttr(sc + '.geomMatrix')],
                                  maxInfl=cmds.getAttr(sc + '.maxInfluences'), method=cmds.getAttr(sc + '.skinningMethod'), orig=orig,
                                  sameTopo=ifn.numVertices == fn.numVertices)
                log('mesh', s, fn.numVertices, 'v', fn.numPolygons, 'f', 'skin', sc, len(infl), 'infl, method', md['skin']['method'], 'mats', mats, 'vis', vis)
            else:
                log('mesh', s, fn.numVertices, 'v', fn.numPolygons, 'f', 'NOSKIN', 'mats', mats, 'vis', vis, 'deformers', md['deformers'])
            meshes.append(md)
        except Exception:
            log('mesh FAIL', s, traceback.format_exc())
    for k, v in shaders.items(): log('shader', k, v['type'], json.dumps(v['files']), 'strings', json.dumps(v['strings'])[:600])
    files = {}
    for f in cmds.ls(type='file') or []:
        p = cmds.getAttr(f + '.fileTextureName'); files[f] = [p, os.path.exists(p)]
    log('file nodes', json.dumps(files))
    bp = cmds.ls(type='dagPose') or []; log('dagPoses', bp)
    with open(os.path.join(OUT, tag + '.json'), 'w') as fo:
        json.dump(dict(path=path, refs=refs, transforms=tr, joints=J, meshes=meshes, shaders=shaders, files=files), fo)
    log('wrote', tag, len(meshes), 'meshes')

JOBS = [
    ('gladiator', r'D:\4.0\art\Models\CharactersFour\Gladiator_armour.mb'),
    ('falchion', r'D:\4.0\art\Models\Items\Weapons\OneHandWeapons\OneHandSwords\Basetypes\Falchion\Falchion_model.mb'),
    ('commander', r'D:\4.0\art\Models\Items\Weapons\OneHandWeapons\OneHandSwords\Basetypes\CommanderSword\CommanderSword_model.mb'),
    ('montante', r'D:\4.0\art\Models\Items\Weapons\TwoHandWeapons\TwoHandSwords\Basetypes\Montante\Montante_model.mb'),
    ('worldcutter', r'D:\4.0\art\Models\Effects\Worldcutter\Worldcutter_Model.mb'),
]
only = os.environ.get('HM_ONLY')
for tag, p in JOBS:
    if only and tag not in only.split(','): continue
    try: export_scene(tag, p)
    except Exception: log('SCENE FAIL', tag, traceback.format_exc())
log('ALL DONE')
open(os.path.join(OUT, 'DONE'), 'w').write('ok')
