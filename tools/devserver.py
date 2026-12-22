# Local dev server for the BeastShell demo: serves the folder with caching disabled so a refresh always
# picks up the newest files. Usage: mayapy devserver.py  (port 8765)
import http.server, functools, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate'); self.send_header('Expires', '0')
        super().end_headers()
    def log_message(self, *a): pass
H.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webp': 'image/webp', '.glb': 'model/gltf-binary'})
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8765), functools.partial(H, directory=ROOT)).serve_forever()
