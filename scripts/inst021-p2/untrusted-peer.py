#!/usr/bin/python3
# Nodevision/scripts/inst021-p2/untrusted-peer.py
# Check production socket denial as an ordinary or third Linux identity.
import errno
import json
import os
import secrets
import socket
import stat
import struct
import subprocess
import sys
from pathlib import Path

if len(sys.argv) != 3:
    raise SystemExit('Usage: untrusted-peer.py ORDINARY_UID PROTECTED_UID')
ordinary, protected = (int(value) for value in sys.argv[1:])
uid = os.getuid()
if min(uid, ordinary, protected) < 1 or ordinary == protected or uid == protected:
    raise SystemExit('Run as an actual non-protected identity with distinct configured UIDs.')
if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines():
    raise SystemExit('The disposable Fedora guest is required.')
vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
directory = Path('/etc/nodevision-instrumentation'); marker = directory / 'p2-disposable-guest'
parent, marker_info = directory.lstat(), marker.lstat()
if (vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm') or not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
        not stat.S_ISREG(marker_info.st_mode) or marker_info.st_uid != 0 or marker_info.st_mode & 0o022 or marker_info.st_size > 128 or
        marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n' or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp'))):
    raise SystemExit('A marked hardware-free disposable QEMU guest is required.')
runtime = f'/run/user/{protected}'
info = os.stat(runtime)
if info.st_uid != protected or info.st_mode & 0o077:
    raise SystemExit('Protected runtime directory is not private and owned by the protected UID.')
private = f'{runtime}/nodevision-instrumentation'
probe_path = f'{private}/p2-untrusted-{os.getpid()}-{secrets.token_hex(8)}'
try:
    os.unlink(f'{private}/native-acquisition.sock')
except OSError as error:
    if error.errno not in (errno.EACCES, errno.EPERM):
        raise SystemExit(f'Protected socket replacement test inconclusive: {error}')
else:
    raise SystemExit('FAIL: untrusted identity removed the live protected native socket; restart the protected probe.')
try:
    descriptor = os.open(probe_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
except OSError as error:
    if error.errno not in (errno.EACCES, errno.EPERM):
        raise SystemExit(f'Protected directory write test inconclusive: {error}')
else:
    os.close(descriptor)
    try: os.unlink(probe_path)
    finally: raise SystemExit('FAIL: untrusted identity could create an entry in the protected socket directory.')
try:
    os.symlink('/dev/null', probe_path)
except OSError as error:
    if error.errno not in (errno.EACCES, errno.EPERM):
        raise SystemExit(f'Protected socket substitution test inconclusive: {error}')
else:
    try: os.unlink(probe_path)
    finally: raise SystemExit('FAIL: untrusted identity could place a symlink in the protected socket directory.')
native = socket.socket(socket.AF_UNIX)
native.settimeout(5)
try:
    native.connect(f'{runtime}/nodevision-instrumentation/native-acquisition.sock')
except OSError as error:
    if error.errno not in (errno.EACCES, errno.EPERM):
        raise SystemExit(f'Native access test inconclusive: {error}')
else:
    raise SystemExit('FAIL: untrusted identity connected to the protected native socket.')
finally:
    native.close()
def rejected_handoff(operation, args):
    handoff = socket.socket(socket.AF_UNIX)
    handoff.settimeout(5)
    try:
        handoff.connect(f'\0nodevision-instrumentation-handoff-v1-{ordinary}')
        message = json.dumps({'sequence': 1, 'operation': operation, 'args': args}, separators=(',', ':')).encode()
        try:
            handoff.sendall(struct.pack('>I', len(message)) + message)
            data = handoff.recv(1024)
        except (ConnectionResetError, BrokenPipeError):
            data = b''
        if data:
            raise SystemExit(f'FAIL: untrusted identity received a {operation} handoff response.')
    except (TimeoutError, OSError) as error:
        raise SystemExit(f'Handoff {operation} denial test inconclusive: {error}')
    finally:
        handoff.close()

for operation, args in [('ping', {}), ('poll', {}), ('check', {'id': '0' * 48}),
                        ('begin', {'id': '0' * 48, 'header': {}}),
                        ('chunk', {'id': '0' * 48, 'offset': 0, 'channels': []}),
                        ('finish', {'id': '0' * 48, 'sha256': '0' * 64})]:
    rejected_handoff(operation, args)
print(json.dumps({'callerUid': uid, 'protectedRuntimePrivate': True, 'protectedDirectoryWriteDenied': True, 'socketSubstitutionDenied': True, 'liveSocketUnlinkDenied': True,
                  'nativeSocketDenied': True, 'handoffCommandDenied': True, 'handoffOperationsDenied': ['ping', 'poll', 'check', 'begin', 'chunk', 'finish'],
                  'limitation': 'Native endpoint existence must also be verified from the protected identity; no authorized acquisition or release was attempted.'}))
