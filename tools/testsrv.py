# Test server: serves BeastShellDemo (no caching) on 127.0.0.1:8766 and accepts captures from the game's autotest
# mode: POST /cap?run=R&name=N (image body) -> _captures/R/N, POST /log?run=R (text) appended to _captures/R/log.txt,
# POST /done?run=R -> _captures/R/DONE. Localhost only.
import http.server, functools, os, sys, urllib.parse, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAP = os.path.join(ROOT, '_captures')
safe = lambda s: re.sub(r'[^A-Za-z0-9_.-]', '_', s or 'x')[:80]
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate'); self.send_header('Expires', '0'); super().end_headers()
    def log_message(self, *a): pass
    def translate_path(self, path):
        # /wt/<name>/<file>: an agent's branch overlay (_wt/<name>/<file> if it exists, else the main build's file)
        u = urllib.parse.urlparse(path).path
        m = re.match(r'^/wt/([A-Za-z0-9_-]+)/(.*)$', u)
        if m:
            rel = urllib.parse.unquote(m.group(2)).replace('/', os.sep)
            ov = os.path.join(ROOT, '_wt', m.group(1), rel)
            return ov if os.path.exists(ov) else os.path.join(ROOT, rel)
        return super().translate_path(path)
    def do_POST(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        run = safe(q.get('run', ['run'])[0]); d = os.path.join(CAP, run); os.makedirs(d, exist_ok=True)
        body = self.rfile.read(int(self.headers.get('Content-Length', 0) or 0))
        if u.path == '/cap': open(os.path.join(d, safe(q.get('name', ['cap.jpg'])[0])), 'wb').write(body)
        elif u.path == '/log': open(os.path.join(d, 'log.txt'), 'ab').write(body)
        elif u.path == '/done': open(os.path.join(d, 'DONE'), 'wb').write(body)
        else: self.send_response(404); self.end_headers(); return
        self.send_response(204); self.end_headers()
H.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webp': 'image/webp', '.glb': 'model/gltf-binary'})
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8766), functools.partial(H, directory=ROOT)).serve_forever()
