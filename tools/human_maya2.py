# mayapy: Gladiator_armour.mb visibility audit (display layers, overrides, render layers) - read-only
import os, sys, json, time, traceback
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
LOG = os.path.join(OUT, 'log.txt')
def log(*a):
    s = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    with open(LOG, 'a', encoding='utf-8') as f: f.write(s + '\n')
import maya.standalone; maya.standalone.initialize(name='python')
import maya.cmds as cmds
cmds.file(r'D:\4.0\art\Models\CharactersFour\Gladiator_armour.mb', open=True, force=True, prompt=False)
res = dict(layers=[], meshes=[], renderLayers=[], sets=[])
for L in cmds.ls(type='displayLayer') or []:
    try:
        res['layers'].append(dict(name=L, vis=cmds.getAttr(L + '.visibility'), dt=cmds.getAttr(L + '.displayType'), enabled=cmds.getAttr(L + '.enabled') if cmds.attributeQuery('enabled', n=L, ex=True) else None,
                                  members=cmds.editDisplayLayerMembers(L, q=True, fullNames=True) or []))
    except Exception as e: log('layer fail', L, e)
def chain(p):
    out = []; cur = p
    while cur:
        d = dict(n=cur.split('|')[-1], v=cmds.getAttr(cur + '.visibility'), lod=cmds.getAttr(cur + '.lodVisibility'),
                 oe=cmds.getAttr(cur + '.overrideEnabled'), ov=cmds.getAttr(cur + '.overrideVisibility'), tmpl=cmds.getAttr(cur + '.template'),
                 dl=cmds.listConnections(cur + '.drawOverride', s=True, d=False) or [])
        out.append(d)
        par = cmds.listRelatives(cur, parent=True, fullPath=True); cur = par[0] if par else None
    return out
for s in cmds.ls(type='mesh', long=True, noIntermediate=True) or []:
    try:
        sh = dict(v=cmds.getAttr(s + '.visibility'), oe=cmds.getAttr(s + '.overrideEnabled'), ov=cmds.getAttr(s + '.overrideVisibility'),
                  dl=cmds.listConnections(s + '.drawOverride', s=True, d=False) or [], prim=cmds.getAttr(s + '.primaryVisibility'))
        t = cmds.listRelatives(s, parent=True, fullPath=True)[0]
        res['meshes'].append(dict(shape=s, shapeAttrs=sh, chain=chain(t), bbox=cmds.exactWorldBoundingBox(s)))
    except Exception: log('mesh fail', s, traceback.format_exc())
for r in cmds.ls(type='renderLayer') or []: res['renderLayers'].append([r, cmds.getAttr(r + '.renderable')])
# joint bind check: current world vs bindPose stored
try:
    bp = 'rig:bindPose1'
    mem = cmds.dagPose(bp, q=True, members=True) or []
    res['bindPoseMembers'] = len(mem)
    res['bindPoseWorld'] = {}
    for m in mem:
        if cmds.nodeType(m) != 'joint': continue
        try: res['bindPoseWorld'][m.split('|')[-1].split(':')[-1]] = cmds.dagPose(m, bp, q=True, worldMatrix=True)
        except Exception: pass
except Exception: log('bp fail', traceback.format_exc())
res['time'] = [cmds.currentTime(q=True), cmds.playbackOptions(q=True, min=True), cmds.playbackOptions(q=True, max=True)]
res['animCurves'] = len(cmds.ls(type='animCurve') or [])
json.dump(res, open(os.path.join(OUT, 'vis.json'), 'w'))
log('done', len(res['layers']), 'layers', len(res['meshes']), 'meshes')
open(os.path.join(OUT, 'DONE'), 'w').write('ok')
