# Nodevision/scripts/test-panel-zoom-browser.py
# This runner serves isolated zoom fixtures and local dependencies to Chromium without reading or writing a user's Notebook.
import http.server
import pathlib
import subprocess
import threading
import mimetypes
import json
import sys
import urllib.parse
import uuid
root = pathlib.Path(__file__).resolve().parents[1]
public = root / 'ApplicationSystem/public'
stubs = {
    '/panels/createToolbar.mjs': 'export function updateToolbarState(p={}) {window.toolbarUpdates=(window.toolbarUpdates||0)+1; Object.assign(window.NodevisionState ||= {},p);}',
    '/panels/panelFactory.mjs': 'export function createPanelDOM() {return document.createElement("div")}',
    '/panels/workspace.mjs': 'export function rebuildLayoutDividersForContainer() {} export async function ensureSvgEditorModeLayout() {} export function ensureSvgEditingSplit() {return {}} export async function loadPanelIntoCell() {}',
    '/TemplateSystem/NodevisionOverlayPanel.mjs': 'export function openNodevisionOverlayPanel() {}',
    '/ToolbarJSONfiles/insertMediaPanel.mjs': 'export function registerSvgEditorContextForInsertMedia() {return {dispose(){}}}',
}
previews = {}
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def do_HEAD(self):
        self.send_response(200 if self.path.startswith('/Notebook/') else 404)
        self.end_headers()
    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        resource = parsed.path
        preview_id = urllib.parse.parse_qs(parsed.query).get('__nv_html_preview', [None])[0]
        mime = 'text/javascript'
        if preview_id in previews and resource.startswith('/Notebook/'):
            content, mime = previews[preview_id], 'text/html'
        elif resource == '/':
            content = '<!doctype html><pre id="result">RUNNING</pre><script src="/vendor/cytoscape/cytoscape.min.js"></script><script type="module" src="/scripts/panel-zoom-browser.mjs"></script>'
            if '--application-zoom' in sys.argv:
                content = content.replace('/scripts/panel-zoom-browser.mjs', '/scripts/application-zoom-browser.mjs')
            if '--html-viewer-camera' in sys.argv:
                content = content.replace('/scripts/panel-zoom-browser.mjs', '/scripts/html-viewer-camera-browser.mjs')
            mime = 'text/html'
        elif resource in stubs:
            content = stubs[resource]
        elif resource == '/api/fileCodeContent':
            content = '{"content":"const answer = 42;","encoding":"utf8"}'
            mime = 'application/json'
        elif resource.endswith('.csv') and resource.startswith('/Notebook/'):
            content, mime = 'Name,Value\nFirst,42', 'text/csv'
        elif resource.endswith('.php') and resource.startswith('/Notebook/'):
            content, mime = '<main id="php-content">PHP output</main>', 'text/html'
        elif resource.startswith('/Notebook/'):
            content = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="800"><rect id="shape" width="200" height="100"/></svg>' if resource.endswith('.svg') else '<p>Frame content</p>'
            mime = 'image/svg+xml' if resource.endswith('.svg') else 'text/html'
        else:
            file = root / resource.lstrip('/') if resource.startswith('/scripts/') else public / resource.lstrip('/')
            if not file.is_file():
                self.send_error(404)
                return
            content = file.read_bytes()
            mime = 'text/javascript' if file.suffix in ['.js', '.mjs'] else mimetypes.guess_type(str(file))[0] or 'application/octet-stream'
        self.send_response(200)
        self.send_header('Content-Type', mime)
        if preview_id in previews:
            self.send_header('Content-Security-Policy', "sandbox allow-same-origin; default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:")
        self.end_headers()
        self.wfile.write(content.encode() if isinstance(content, str) else content)
    def do_POST(self):
        if self.path == '/api/notebook-navigation/authorize':
            self.rfile.read(int(self.headers['Content-Length']))
            self.send_response(200)
            self.end_headers()
            return
        if self.path != '/api/html-image-previews':
            self.send_error(404)
            return
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        preview_id = uuid.uuid4().hex
        previews[preview_id] = body['html']
        response = json.dumps({'id': preview_id}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(response)
    def do_DELETE(self):
        previews.pop(self.path.rsplit('/', 1)[-1], None)
        self.send_response(204)
        self.end_headers()
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    query = '?editor-scroll-only=1' if '--editor-scroll-only' in sys.argv else '?html-native=1' if '--html-native' in sys.argv else ''
    result = subprocess.run(['node', str(root / 'scripts/run-browser-regression.mjs'), f'http://127.0.0.1:{server.server_port}/' + query, 'chromium', '180000', '/tmp/nodevision-panel-zoom-results.txt'], timeout=200)
    sys.exit(result.returncode)
finally:
    server.shutdown()
