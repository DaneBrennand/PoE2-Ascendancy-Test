# mayapy script (transform agent, copy of moves bake_moves.py): reuse tools/maya_export.py bake() with outputs redirected to R\maya_export\ (never the retired D:\ copy).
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
g = {'__name__': 'bake_lib', '__file__': 'bake_moves'}
exec(compile(src, 'maya_export.py', 'exec'), g)
g['log']('==== moves bake start', g['OUT'], g['PROXY'])
assert os.path.exists(g['PROXY'])
for folder, clip in json.load(open(sys.argv[1])):
    try: g['bake'](folder, clip)
    except Exception: g['log']('BAKE FAILED', folder, clip, traceback.format_exc())
g['log']('==== moves bake done')
