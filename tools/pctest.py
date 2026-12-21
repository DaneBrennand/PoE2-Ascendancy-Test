# Runs one autotest in a separate Chrome window (own temp profile, user's Chrome untouched), waits for it to finish,
# then closes that window. Used by job files in tools/pcjobs/.
import os, sys, time, socket, subprocess, shutil, tempfile
TOOLS = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(TOOLS)
def _port_open(p):
    s = socket.socket(); s.settimeout(0.3)
    try: s.connect(('127.0.0.1', p)); return True
    except Exception: return False
    finally: s.close()
def ensure_server(port=8766):
    if _port_open(port): return
    subprocess.Popen([sys.executable, os.path.join(TOOLS, 'testsrv.py'), str(port)], creationflags=0x08000000 | 0x00000200,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        if _port_open(port): return
        time.sleep(0.1)
def chrome_path():
    for p in (os.path.expandvars(r'%ProgramFiles%\Google\Chrome\Application\chrome.exe'), os.path.expandvars(r'%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe'),
              os.path.expandvars(r'%LocalAppData%\Google\Chrome\Application\chrome.exe'), os.path.expandvars(r'%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe')):
        if os.path.exists(p): return p
    raise RuntimeError('chrome not found')
def run(test, run_id=None, timeout=300, w=1600, h=900, extra='', wt=None):
    run_id = run_id or test + time.strftime('_%H%M%S')
    ensure_server()
    d = os.path.join(ROOT, '_captures', run_id); shutil.rmtree(d, ignore_errors=True); os.makedirs(d, exist_ok=True)
    prof = os.path.join(tempfile.gettempdir(), 'beastshell_autotest_profile')
    url = 'http://127.0.0.1:8766/%sindex.html?autotest=%s&run=%s%s' % (('wt/%s/' % wt) if wt else '', test, run_id, extra)
    p = subprocess.Popen([chrome_path(), '--user-data-dir=' + prof, '--app=' + url, '--window-size=%d,%d' % (w, h), '--window-position=40,40',
                          '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                          '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'])
    t0 = time.time()
    while time.time() - t0 < timeout and not os.path.exists(os.path.join(d, 'DONE')): time.sleep(0.5)
    ok = os.path.exists(os.path.join(d, 'DONE'))
    if not ok: open(os.path.join(d, 'log.txt'), 'a').write('TIMEOUT after %ds\n' % timeout)
    # close only our test instance (its own profile)
    subprocess.call(['powershell', '-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*beastshell_autotest_profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=0x08000000)
    try: p.kill()
    except Exception: pass
    return ok
