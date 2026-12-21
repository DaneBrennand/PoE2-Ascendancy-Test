# mayapy script (moves agent): reuse tools/maya_export.py bake() with outputs redirected to R\maya_export\ (never the retired D:\ copy).
# usage: mayapy bake_moves.py <list.json>   list = [[folder, "clip once"], ...]
import os, sys, json, time, traceback
R = r'E:\Work\GGG\____ToCommit\BeastShell\Demo'
src = open(os.path.join(R, 'tools', 'maya_export.py')).read()
src = src.replace("OUT = os.path.join(ROOT, 'BeastShellDemo', 'maya_export')", "OUT = r'%s'" % os.path.join(R, 'maya_export'))
assert "OUT = r'" in src
if os.environ.get('BSD_ANIMRANGE'):   # clips whose playback range is shorter than their animation (e.g. SpellBuff: playback 0-6, keys 0-51)
    a = "st = cmds.playbackOptions(q=True, min=True); en = cmds.playbackOptions(q=True, max=True)"
    assert a in src
    src = src.replace(a, "st = cmds.playbackOptions(q=True, ast=True); en = cmds.playbackOptions(q=True, aet=True)")
if os.environ.get('BSD_REFFILE'):   # load the clip's rig reference with this file instead of the proxy (old files whose edits don't map onto the proxy)
    a = "cmds.file(PROXY, loadReference=rn, prompt=False)"; assert a in src
    src = src.replace(a, "cmds.file(os.environ['BSD_REFFILE'], loadReference=rn, prompt=False)")
if os.environ.get('BSD_CLIPDIR'):
    a = "outp = os.path.join(OUT, 'clips', name + '.json')"; assert a in src
    src = src.replace(a, "outp = os.path.join(OUT, os.environ['BSD_CLIPDIR'], name + '.json'); os.makedirs(os.path.dirname(outp), exist_ok=True)")
if os.environ.get('BSD_RECONNECT'):   # old files (SpellBuff): their curves feed reference placeholders that don't survive the proxy load -> reconnect by name
    a = "    js = bind_joints()\n    if not js:"; assert a in src
    src = src.replace(a, "    reconnect_curves()\n" + a)
    src = src.replace("def bake(folder, clip):", '''def reconnect_curves():
    import re
    ok = 0; miss = set()
    ctrls = {}
    for n in cmds.ls(type='transform', long=False) or []:
        if n.startswith('loc_'): continue
        sn = n.split(':')[-1]
        if sn.endswith('_ctrl') and (sn not in ctrls or len(n) < len(ctrls[sn])): ctrls[sn] = n
    for c in cmds.ls(type='animCurve') or []:
        name = c.split(':')[-1]
        m = re.match(r'(.+?_ctrl)_(.+)$', name)
        if not m: continue
        ctrl, attr = m.group(1), m.group(2)
        attr = re.sub(r'_Merged_Layer_inputB([XYZ]?)\\d*$', r'\\1', attr)
        attr = re.sub(r'(?<=[XYZ])\\d+$', '', attr); attr = re.sub(r'(?<=[a-z])\\d+$', '', attr)
        node = ctrls.get(ctrl)
        if not node or not cmds.attributeQuery(attr, node=node, exists=True): miss.add(ctrl + '.' + attr); continue
        try: cmds.connectAttr(c + '.output', node + '.' + attr, force=True); ok += 1
        except Exception: miss.add(ctrl + '.' + attr + '!')
    log('reconnected', ok, 'curves; missing', len(miss), sorted(miss)[:25])

def bake(folder, clip):''')
g = {'__name__': 'bake_lib', '__file__': 'bake_moves'}
exec(compile(src, 'maya_export.py', 'exec'), g)
g['log']('==== moves bake start', g['OUT'], g['PROXY'])
assert os.path.exists(g['PROXY'])
for folder, clip in json.load(open(sys.argv[1])):
    try: g['bake'](folder, clip)
    except Exception: g['log']('BAKE FAILED', folder, clip, traceback.format_exc())
g['log']('==== moves bake done')
