# Exercise HTTP denial checking against a disposable local fixture, not real-UID qualification.
import importlib.util
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

spec = importlib.util.spec_from_file_location('untrusted_http', Path(__file__).with_name('untrusted-http.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Handler(BaseHTTPRequestHandler):
    status = 403
    calls = []
    def log_message(self, *_args): pass
    def do_GET(self): self.respond()
    def do_POST(self): self.respond()
    def respond(self):
        self.calls.append((self.command, self.path, self.headers.get('Cookie')))
        self.send_response(self.status); self.send_header('Content-Type', 'application/json'); self.end_headers()
        self.wfile.write(json.dumps({'error': 'Local workspace access required.'}).encode())


class UntrustedHttpTest(unittest.TestCase):
    def test_all_operations_require_explicit_guard_denial(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        try:
            Handler.calls.clear(); Handler.status = 403
            self.assertTrue(module.probe(server.server_port, os.getuid())['passed'])
            self.assertEqual(len(Handler.calls), 4)
            self.assertTrue(all(cookie is None for _, _, cookie in Handler.calls))
            Handler.status = 200
            with self.assertRaisesRegex(RuntimeError, 'not rejected'):
                module.probe(server.server_port, os.getuid())
            with self.assertRaisesRegex(RuntimeError, 'real unauthorized'):
                module.probe(server.server_port, os.getuid() + 1)
        finally:
            server.shutdown(); server.server_close(); thread.join(); Handler.status = 403


if __name__ == '__main__':
    unittest.main()
