# Lean distribution build:  python tools/dist/build_dist.py   ->   Build/SlayerAscendancyDemo/
#   Play SLAYER.bat            double-click to play (Chrome / Edge app window; a PowerShell local server - no installs)
#   README.txt                 controls, requirements, credits
#   game/index.html            the page (dev import map removed, no test hooks)
#   game/game.js               src/ + the three.js modules it uses, bundled and minified (tools/dist/bundle.mjs, esbuild)
#   game/assets/...            ONLY the files the game fetches (tools/dist/assets.txt: recorded from a full play-through,
#                              plus the licence texts); large models / animation data / code stored gzip-compressed
#                              (served with Content-Encoding: gzip by launch.ps1, inflated by the browser)
#   game/launch.ps1            the launcher / local server
# Needs: Python 3, Node + esbuild (npm i esbuild) for the bundle.
import os, sys, shutil, gzip, subprocess, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, 'tools', 'dist')
OUT = os.path.join(ROOT, 'Build', os.environ.get('SLAYER_BUILD_NAME', 'SlayerAscendancyDemo'))
GAME = os.path.join(OUT, 'game')
GZIP_EXT = {'.bin', '.glb', '.json', '.js'}   # compressible formats (webp / ogg / flac / woff2 are already compressed)
GZIP_MIN = 32 * 1024

def main():
    if os.path.exists(OUT): shutil.rmtree(OUT)
    os.makedirs(GAME)
    # 1. code
    js = os.path.join(GAME, 'game.js')
    subprocess.check_call(['node', os.path.join(DIST, 'bundle.mjs'), ROOT, js])
    # 2. page: no import map, the bundle instead of src/main.js, no dev metadata
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    n = len(html)
    html = re.sub(r'<script type="importmap">.*?</script>\n?', '', html, flags=re.S)
    html = html.replace('<script type="module" src="./src/main.js"></script>', '<script type="module" src="./game.js"></script>')
    html = re.sub(r'<meta name="claude:search"[^>]*>\n?', '', html)
    assert 'src/main.js' not in html and 'importmap' not in html, 'index.html: unexpected script tags (update build_dist.py)'
    open(os.path.join(GAME, 'index.html'), 'w', encoding='utf-8', newline='\n').write(html)
    # 3. assets
    lst = [l.strip() for l in open(os.path.join(DIST, 'assets.txt'), encoding='utf-8') if l.strip() and not l.startswith('#')]
    raw = packed = 0
    for rel in lst:
        src = os.path.join(ROOT, rel)
        if not os.path.exists(src): sys.exit('missing asset: ' + rel)
        dst = os.path.join(GAME, rel); os.makedirs(os.path.dirname(dst), exist_ok=True)
        data = open(src, 'rb').read(); raw += len(data)
        if os.path.splitext(rel)[1].lower() in GZIP_EXT and len(data) >= GZIP_MIN:
            z = gzip.compress(data, 9, mtime=0)
            if len(z) < len(data) * 0.9: data = z
        open(dst, 'wb').write(data); packed += len(data)
    # the bundle too
    d = open(js, 'rb').read(); open(js, 'wb').write(gzip.compress(d, 9, mtime=0))
    # 4. launcher + readme
    for src, dst in (('launch.ps1', os.path.join(GAME, 'launch.ps1')), ('../centerwin.ps1', os.path.join(GAME, 'centerwin.ps1')), ('Play SLAYER.bat', os.path.join(OUT, 'Play SLAYER.bat')), ('README.txt', os.path.join(OUT, 'README.txt'))):
        t = open(os.path.join(DIST, src), encoding='utf-8').read().replace('\r\n', '\n')
        assert t.isascii(), src + ': keep it ASCII (Windows PowerShell 5.1 reads BOM-less files as ANSI)'
        open(dst, 'w', encoding='ascii', newline='\r\n').write(t)   # Windows line endings
    tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    nf = sum(len(fs) for _, _, fs in os.walk(OUT))
    print(f'assets: {len(lst)} files, {raw / 1e6:.1f} MB -> {packed / 1e6:.1f} MB stored; build: {nf} files, {tot / 1e6:.1f} MB -> {OUT}')

if __name__ == '__main__':
    main()
