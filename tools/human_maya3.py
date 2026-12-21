# mayapy: software-render Gladiator_armour.mb (visible set, bind pose, textures remapped to D:/4.0/art) front + side, for
# comparison with the in-game A-pose. Read-only on the source file (never saved).
import os, sys, time, traceback, glob, shutil
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
LOG = os.path.join(OUT, 'log.txt')
def log(*a):
    with open(LOG, 'a', encoding='utf-8') as f: f.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n')
import maya.standalone; maya.standalone.initialize(name='python')
import maya.cmds as cmds, maya.mel as mel
try:
    cmds.file(r'D:\4.0\art\Models\CharactersFour\Gladiator_armour.mb', open=True, force=True, prompt=False)
    n = 0
    for f in cmds.ls(type='file'):
        p = cmds.getAttr(f + '.fileTextureName'); q = p
        for pre in ('G:/4.0.0/art//', 'F:/4.0.0/art//', 'E:/4.0.0/art//', 'G:/4.0.0/art/', 'F:/4.0.0/art/'):
            if q.startswith(pre): q = 'D:/4.0/art/' + q[len(pre):]; break
        if q != p: cmds.setAttr(f + '.fileTextureName', q, type='string'); n += 1
    log('remapped', n)
    try: cmds.dagPose('rig:bindPose1', restore=True, g=True); log('bind pose restored')
    except Exception as e: log('bindpose restore failed', e)
    cmds.setAttr('defaultRenderGlobals.currentRenderer', 'mayaSoftware', type='string')
    cmds.setAttr('defaultRenderGlobals.imageFormat', 8)   # jpg
    cmds.setAttr('defaultResolution.width', 600); cmds.setAttr('defaultResolution.height', 900); cmds.setAttr('defaultResolution.deviceAspectRatio', 600 / 900.0)
    cmds.setAttr('defaultRenderQuality.edgeAntiAliasing', 0)
    cmds.workspace(OUT, openWorkspace=True) if False else None
    for name, pos, rot in (('front', (0, 95, 520), (0, 0, 0)), ('side', (520, 95, 0), (0, 90, 0))):
        cam = cmds.camera(focalLength=50)[0]; cmds.xform(cam, t=pos, ro=rot, ws=True); cam = cmds.rename(cam, 'cmp_' + name)
        for c in cmds.ls(type='camera'): cmds.setAttr(c + '.renderable', 0)
        cmds.setAttr(cmds.listRelatives(cam, shapes=True)[0] + '.renderable', 1)
        try:
            r = cmds.render(cam, x=600, y=900)
            log('rendered', name, r)
            if r and os.path.exists(r): shutil.copy(r, os.path.join(OUT, 'maya_' + name + os.path.splitext(r)[1]))
        except Exception: log('render fail', traceback.format_exc())
except Exception: log('FAIL', traceback.format_exc())
open(os.path.join(OUT, 'DONE'), 'w').write('ok')
