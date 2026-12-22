# Remove swing takes the user rejected, by their preview numbers:  python3 tools/audio/drop_takes.py H03 B07 N02 ...
#   H01-H19 = swk_* (the first human set), B01-B23 = sw_* (bone / Berserk), N01.. = swh_* (the current human slice set).
# Numbers always mean the takes as previewed (tools/audio/swing_takes.json), however many have been dropped since.
import sys, json
T = json.load(open('tools/audio/swing_takes.json')); M = json.load(open('assets/audio/manifest.json'))
drop = T.setdefault('dropped', []); drop += [a.upper() for a in sys.argv[1:] if a.upper() not in drop]
bad = {(n, o) for k in drop for n, f, o in [T['ids'][k]]}
for n, o_all in T['all'].items():
    keep = [[M['files'].index(f), o, d] for f, o, d in o_all if (n, o) not in bad]
    if not keep: raise SystemExit('that would leave %s with no take' % n)
    M['sounds'][n] = keep
json.dump(M, open('assets/audio/manifest.json', 'w'), separators=(',', ':')); json.dump(T, open('tools/audio/swing_takes.json', 'w'), separators=(',', ':'))
print('dropped', drop)
