# mayapy script (jumpflip agent): maya_export.bake() with the clip json + log written under R\_wt\jumpflip\maya_export (the shared
# R\maya_export is only read: AnimationRigProxy.ma). usage: mayapy bake_jf.py <list.json>   list = [[folder, "clip once"], ...]
import os, sys, json, traceback
R = r'E:\Work\GGG\____ToCommit\BeastShell\Demo'; MY = os.path.join(R, '_wt', 'jumpflip', 'maya_export'); os.makedirs(os.path.join(MY, 'clips'), exist_ok=True)
src = open(os.path.join(R, 'tools', 'maya_export.py')).read()
src = src.replace("OUT = os.path.join(ROOT, 'BeastShellDemo', 'maya_export')", "OUT = r'%s'" % os.path.join(R, 'maya_export'))
for a, b in (("LOG = os.path.join(OUT, 'export_log.txt')", "LOG = r'%s'" % os.path.join(MY, 'export_log.txt')),
             ("outp = os.path.join(OUT, 'clips', name + '.json')", "outp = os.path.join(r'%s', 'clips', name + '.json')" % MY),
             ("os.makedirs(os.path.join(OUT, 'clips'), exist_ok=True)", "pass")):
    assert a in src, a; src = src.replace(a, b)
g = {'__name__': 'bake_lib', '__file__': 'bake_jf'}
exec(compile(src, 'maya_export.py', 'exec'), g)
g['log']('==== jumpfix bake start', g['PROXY'])
assert os.path.exists(g['PROXY'])
for folder, clip in json.load(open(sys.argv[1])):
    try: g['bake'](folder, clip)
    except Exception: g['log']('BAKE FAILED', folder, clip, traceback.format_exc())
g['log']('==== jumpfix bake done')
