# BeastShellDemo PC worker (plain Python, no Maya): runs the job files Claude drops into tools/pcjobs/ (oldest first),
# renames each to .done / .failed and logs to maya_export/pc_worker_log.txt. Stop: create tools/pcjobs/STOP.
# Exits after 7 days idle. Started by START_PC_WORKER.bat.
import os, sys, time, glob, traceback, runpy
TOOLS = os.path.dirname(os.path.abspath(__file__))
JOBS = os.path.join(TOOLS, 'pcjobs'); OUT = os.path.join(os.path.dirname(TOOLS), 'maya_export')
LOG = os.path.join(OUT, 'pc_worker_log.txt')
os.makedirs(JOBS, exist_ok=True); os.makedirs(OUT, exist_ok=True); sys.path.insert(0, TOOLS)
def log(*a):
    with open(LOG, 'a') as f: f.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n')
log('pc worker up, pid', os.getpid(), sys.executable)
last = time.time()
while True:
    if os.path.exists(os.path.join(JOBS, 'STOP')):
        os.remove(os.path.join(JOBS, 'STOP')); log('stop requested'); break
    jobs = sorted(glob.glob(os.path.join(JOBS, '*.py')), key=os.path.getmtime)
    if not jobs:
        if time.time() - last > 7 * 86400: log('idle timeout'); break
        time.sleep(1); continue
    j = jobs[0]; t0 = time.time(); log('job start', os.path.basename(j))
    try:
        runpy.run_path(j, run_name='__job__'); os.replace(j, j[:-3] + '.done'); log('job done', os.path.basename(j), '%.1fs' % (time.time() - t0))
    except BaseException:
        log('job FAILED', os.path.basename(j), traceback.format_exc())
        try: os.replace(j, j[:-3] + '.failed')
        except Exception: pass
    last = time.time()
