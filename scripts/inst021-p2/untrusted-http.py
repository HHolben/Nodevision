#!/usr/bin/python3
# Probe unauthenticated workspace handoff operations as the real third guest UID.
import http.client
import json
import os
import pwd
import stat
import subprocess
import sys
from pathlib import Path

def probe(port, uid):
    if os.getuid() != uid or uid < 1:
        raise RuntimeError('Run as the real unauthorized third identity.')
    token = '0' * 48
    cases = [('GET', '/api/instrumentation/handoff/status', None),
             ('POST', '/api/instrumentation/handoff/requests', '{}'),
             ('POST', f'/api/instrumentation/handoff/requests/{token}/result', None),
             ('GET', f'/api/instrumentation/handoff/requests/{token}/result/0/1', None)]
    for method, path, body in cases:
        connection = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
        try:
            connection.request(method, path, body=body, headers={'Content-Type': 'application/json'} if body else {})
            response = connection.getresponse(); payload = response.read(8193)
            if len(payload) > 8192 or response.status != 403 or json.loads(payload).get('error') != 'Local workspace access required.':
                raise RuntimeError(f'Unauthenticated {method} handoff request was not rejected by the expected workspace guard.')
        finally:
            connection.close()
    return {'passed': True, 'thirdUid': uid, 'checks': ['status', 'proposal', 'result open', 'result read'],
            'scope': 'real third UID without an application session; authenticated workspace users are a separate trust boundary'}


def main():
    if len(sys.argv) != 2 or not sys.argv[1].isdigit() or not 1 <= int(sys.argv[1]) <= 65535:
        raise SystemExit('Usage: untrusted-http.py LOOPBACK_PORT')
    if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines(): raise SystemExit('The disposable Fedora guest is required.')
    vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    directory = Path('/etc/nodevision-instrumentation'); marker = directory / 'p2-disposable-guest'
    parent, info = directory.lstat(), marker.lstat()
    if (vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm') or not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
            not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > 128 or
            marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n' or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp'))):
        raise SystemExit('A marked hardware-free disposable QEMU guest is required.')
    print(json.dumps(probe(int(sys.argv[1]), pwd.getpwnam('nv-third').pw_uid)))


if __name__ == '__main__':
    main()
