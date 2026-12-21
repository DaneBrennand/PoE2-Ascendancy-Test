# mayapy (transform agent, copy of the moves inspect): inspect references / key ranges of animation files (read-only), write a report
import os, sys, json
import maya.standalone; maya.standalone.initialize(name='python')
import maya.cmds as cmds
for p in ('matrixNodes', 'quatNodes', 'mayaHIK', 'retargeterNodes', 'fbxmaya'):
    try: cmds.loadPlugin(p, quiet=True)
    except Exception: pass
out = open(sys.argv[2], 'w')
for path in json.load(open(sys.argv[1])):
    out.write('==== %s\n' % path)
    try:
        cmds.file(path, open=True, force=True, prompt=False, loadReferenceDepth='none')
        for rn in cmds.ls(type='reference'):
            if 'sharedReferenceNode' in rn: continue
            try: fn = cmds.referenceQuery(rn, filename=True, unresolvedName=True)
            except Exception as e: fn = 'ERR %s' % e
            try: ns = cmds.referenceQuery(rn, namespace=True)
            except Exception as e: ns = '?'
            out.write('  ref %s ns=%s file=%s\n' % (rn, ns, fn))
        out.write('  playback %s %s  anim %s %s\n' % (cmds.playbackOptions(q=True, min=True), cmds.playbackOptions(q=True, max=True),
                  cmds.playbackOptions(q=True, ast=True), cmds.playbackOptions(q=True, aet=True)))
        curves = cmds.ls(type='animCurve') or []
        ks = [k for c in curves for k in (cmds.keyframe(c, q=True, tc=True) or [])]
        out.write('  curves %d keys %d range %s %s\n' % (len(curves), len(ks), min(ks) if ks else None, max(ks) if ks else None))
        from collections import Counter
        cnt = Counter(len(cmds.keyframe(c, q=True, tc=True) or []) for c in curves); out.write('  keycount hist %s\n' % sorted(cnt.items())[:20])
        for c in curves[:12]:
            dst = cmds.listConnections(c + '.output', plugs=True, source=False, destination=True) or []
            kk = cmds.keyframe(c, q=True, tc=True) or []
            out.write('   %s -> %s keys %d [%s..%s]\n' % (c, dst[:2], len(kk), kk[0] if kk else '', kk[-1] if kk else ''))
        js = cmds.ls(type='joint') or []
        out.write('  joints %d sample %s\n' % (len(js), js[:6]))
    except Exception as e:
        import traceback; out.write('  FAIL %s\n' % traceback.format_exc())
    out.flush()
out.close()
