#!/usr/bin/python3
# Bind the ordinary handoff name as a real third UID for an isolated guest test.
import json
import os
import socket
import stat
import struct
import subprocess
import sys
from pathlib import Path

if len(sys.argv) != 3:
    raise SystemExit('Usage: impersonating-handoff.py ORDINARY_UID PROTECTED_UID')
ordinary, protected = map(int, sys.argv[1:])
third = os.getuid()
if min(ordinary, protected, third) < 1 or len({ordinary, protected, third}) != 3:
    raise SystemExit('Run as a third unprivileged identity distinct from both configured identities.')
if not any(line == 'ID=fedora' for line in Path('/etc/os-release').read_text().splitlines()):
    raise SystemExit('The disposable Fedora guest is required.')
vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
if vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm'):
    raise SystemExit('The disposable QEMU/KVM guest is required.')
directory = Path('/etc/nodevision-instrumentation')
directory_info = directory.lstat()
marker = directory / 'p2-disposable-guest'
info = marker.lstat()
if (not stat.S_ISDIR(directory_info.st_mode) or directory_info.st_uid != 0 or directory_info.st_mode & 0o022 or
        not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or
        marker.read_text() != 'inst021-p2-disposable-guest-v1\n'):
    raise SystemExit('The root-controlled disposable guest marker is missing or invalid.')
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.settimeout(90)
try:
    server.bind(f'\0nodevision-instrumentation-handoff-v1-{ordinary}')
    server.listen(1)
    print('Impersonator ready; run the installed protected probe from its graphical session.', file=sys.stderr, flush=True)
    connection, _ = server.accept()
    with connection:
        connection.settimeout(10)
        pid, uid, gid = struct.unpack('3i', connection.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
        if uid != protected or pid < 1 or gid < 0:
            raise RuntimeError('The connecting process was not the protected identity.')
        if connection.recv(1) != b'':
            raise RuntimeError('The protected client sent data to the impersonating server.')
    print(json.dumps({'passed': True, 'thirdUid': third, 'protectedUid': uid, 'peerPid': pid,
                      'scope': 'actual wrong-UID handoff server; client-side probe is also required'}))
except (OSError, RuntimeError, TimeoutError) as error:
    print(json.dumps({'passed': False, 'error': str(error)}))
    sys.exit(1)
finally:
    server.close()
