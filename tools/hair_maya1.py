# mayapy (hair agent): read-only audit of the Duelist / Gladiator hair attachment files for physics joint chains.
# Writes <OUT>/hair_audit.json + log.txt. Never saves any source file.
import os, sys, time, json, traceback
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
LOG = os.path.join(OUT, 'log.txt')
def log(*a):
    with open(LOG, 'a', encoding='utf-8') as f: f.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n')
import maya.standalone; maya.standalone.initialize(name='python')
import maya.cmds as cmds
A = r'D:\4.0\art\Models\CharactersFour'
FILES = [A + r'\attachments\Duelist\Hairstyles\HairDefault\DuelistHairDefault_armour.mb',
         A + r'\attachments\Duelist\Hairstyles\HairDefault\rig.mb',
         A + r'\attachments\Duelist\Hairstyles\HairDefault\attachments\DuelistHairPonytail_armour.mb',
         A + r'\attachments\Duelist\Hairstyles\HairDefault\attachments\rig.mb',
         A + r'\attachments\Duelist\Hairstyles\HairTight\DuelistHairTight_armour.mb',
         A + r'\attachments\Gladiator\Hairstyles\GladiatorHairDefault.mb']
res = {}
for fp in FILES:
    r = res[fp] = {}
    try:
        cmds.file(new=True, force=True)
        cmds.file(fp, open=True, force=True, prompt=False, loadReferenceDepth='none')
        r['refs'] = [[n, cmds.referenceQuery(n, filename=True, unresolvedName=True) if True else ''] for n in (cmds.ls(type='reference') or []) if 'shared' not in n.lower()]
        js = cmds.ls(type='joint', long=True) or []
        r['joints'] = {}
        for j in js:
            p = cmds.listRelatives(j, parent=True, fullPath=True)
            r['joints'][j] = {'parent': p[0] if p else None, 't': cmds.xform(j, q=True, ws=True, t=True),
                              'm': cmds.xform(j, q=True, ws=True, m=True)}
        r['meshes'] = {}
        for m in cmds.ls(type='mesh', long=True, noIntermediate=True) or []:
            sc = cmds.ls(cmds.listHistory(m) or [], type='skinCluster')
            info = {'verts': cmds.polyEvaluate(m, vertex=True), 'skin': None}
            if sc:
                inf = cmds.skinCluster(sc[0], q=True, inf=True) or []
                info['skin'] = sc[0]; info['influences'] = inf
                # weights per vertex for non-trivial (sparse) export
                W = []
                n = info['verts']
                for v in range(n):
                    w = cmds.skinPercent(sc[0], '%s.vtx[%d]' % (m, v), q=True, v=True)
                    W.append([[i, round(x, 4)] for i, x in enumerate(w) if x > 0.001])
                info['weights'] = W
                info['points'] = [round(c, 4) for c in cmds.xform(m + '.vtx[*]', q=True, ws=True, t=True)]
            r['meshes'][m] = info
        log(os.path.basename(fp), 'joints', len(js), 'meshes', len(r['meshes']))
    except Exception:
        r['error'] = traceback.format_exc(); log('FAIL', fp, r['error'])
json.dump(res, open(os.path.join(OUT, 'hair_audit.json'), 'w'))
open(os.path.join(OUT, 'DONE'), 'w').write('ok')
