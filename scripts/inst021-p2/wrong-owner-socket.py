#!/usr/bin/python3
# Create one temporary wrong-owner native socket only in a marked hardware-free guest.
import json
import os
import pwd
import select
import socket
import stat
import subprocess
import sys
from pathlib import Path

if os.geteuid() != 0 or len(sys.argv) != 1:
    raise SystemExit('Run as guest root without arguments.')
if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines():
    raise SystemExit('Fedora is required.')
vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
if vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm'):
    raise SystemExit('A disposable QEMU/KVM guest is required.')
directory = Path('/etc/nodevision-instrumentation'); marker = directory / 'p2-disposable-guest'
parent, info = directory.lstat(), marker.lstat()
if (not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
        not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or
        marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n'):
    raise SystemExit('Invalid disposable guest marker.')
if any(os.path.lexists(name) for name in ('/dev/snd', '/dev/dsp')):
    raise SystemExit('Audio device nodes are not allowed.')
protected = pwd.getpwnam('nv-protected').pw_uid
third = pwd.getpwnam('nv-third').pw_uid
if min(protected, third) < 1 or protected == third:
    raise SystemExit('Distinct protected and third identities are required.')
runtime = Path(f'/run/user/{protected}')
private = runtime / 'nodevision-instrumentation'
for directory in (runtime, private):
    entry = directory.lstat()
    if not stat.S_ISDIR(entry.st_mode) or entry.st_uid != protected or entry.st_mode & 0o077 or directory.resolve() != directory:
        raise SystemExit('Protected runtime directory is not private and owned by the protected identity.')
path = private / 'native-acquisition.sock'
if os.path.lexists(path):
    raise SystemExit('Stop the launcher and inspect the existing native socket.')
server = socket.socket(socket.AF_UNIX); created = None
try:
    os.umask(0o077); server.bind(str(path)); created = path.lstat(); server.listen(1)
    os.chown(path, third, -1); os.chmod(path, 0o600)
    created = path.lstat()
    if not stat.S_ISSOCK(created.st_mode) or created.st_uid != third:
        raise RuntimeError('Could not create the wrong-owner socket.')
    print(json.dumps({'ready': True, 'protectedUid': protected, 'ownerUid': third}), flush=True)
    select.select([sys.stdin], [], [], 120)
finally:
    server.close()
    try:
        current = path.lstat()
        if created and stat.S_ISSOCK(current.st_mode) and (current.st_dev, current.st_ino) == (created.st_dev, created.st_ino):
            path.unlink()
    except FileNotFoundError:
        pass
