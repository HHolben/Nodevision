#!/usr/bin/python3
# Temporarily substitute an empty wrong-UID directory in the marked guest.
import contextlib
import json
import os
import pwd
import select
import signal
import stat
import subprocess
import sys
from pathlib import Path


@contextlib.contextmanager
def substituted_directory(path, protected_uid, third_uid):
    before = path.lstat()
    if not stat.S_ISDIR(before.st_mode) or before.st_uid != protected_uid or before.st_mode & 0o077:
        raise ValueError('The original protected directory is not private.')
    if os.path.lexists(path / 'native-acquisition.sock'):
        raise ValueError('Stop the protected native listener before testing the directory.')
    backup = path.with_name(path.name + f'.nv-p2-held-{os.getpid()}')
    if os.path.lexists(backup): raise ValueError('The protected directory backup already exists.')
    os.rename(path, backup)
    replacement = None
    try:
        os.mkdir(path, 0o700)
        replacement = path.lstat()
        os.chown(path, third_uid, -1, follow_symlinks=False)
        current = path.lstat()
        if (current.st_dev, current.st_ino) != (replacement.st_dev, replacement.st_ino) or current.st_uid != third_uid or current.st_mode & 0o077:
            raise RuntimeError('Wrong-owner directory creation was not verified.')
        yield
    finally:
        saved = backup.lstat()
        if not stat.S_ISDIR(saved.st_mode) or (saved.st_dev, saved.st_ino, saved.st_uid) != (before.st_dev, before.st_ino, protected_uid):
            raise RuntimeError('Protected directory backup changed; manual guest recovery is required.')
        if replacement is not None:
            current = path.lstat()
            if not stat.S_ISDIR(current.st_mode) or (current.st_dev, current.st_ino) != (replacement.st_dev, replacement.st_ino):
                raise RuntimeError('Substitute directory changed; manual guest recovery is required.')
            os.rmdir(path)  # Refuse to delete a nonempty directory.
        elif os.path.lexists(path):
            raise RuntimeError('Directory appeared during substitution; manual guest recovery is required.')
        os.rename(backup, path)
        restored = path.lstat()
        if (restored.st_dev, restored.st_ino, restored.st_uid) != (before.st_dev, before.st_ino, protected_uid):
            raise RuntimeError('Protected directory restoration could not be verified.')


def main():
    if len(sys.argv) != 1 or os.geteuid() != 0: raise SystemExit('Guest root and no arguments are required.')
    if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines(): raise SystemExit('Fedora is required.')
    vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    marker = Path('/etc/nodevision-instrumentation/p2-disposable-guest'); parent = marker.parent.lstat(); info = marker.lstat()
    if (vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm') or not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
            not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > 128 or
            marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n' or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp'))):
        raise SystemExit('A marked hardware-free disposable QEMU guest is required.')
    protected = pwd.getpwnam('nv-protected').pw_uid; third = pwd.getpwnam('nv-third').pw_uid
    if min(protected, third) < 1 or protected == third: raise SystemExit('Distinct guest identities are required.')
    runtime = Path(f'/run/user/{protected}'); entry = runtime.lstat()
    if not stat.S_ISDIR(entry.st_mode) or entry.st_uid != protected or entry.st_mode & 0o077: raise SystemExit('Protected runtime is not private.')
    def interrupted(_signum, _frame): raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, interrupted); signal.signal(signal.SIGHUP, interrupted)
    with substituted_directory(runtime / 'nodevision-instrumentation', protected, third):
        print(json.dumps({'ready': True, 'protectedUid': protected, 'ownerUid': third}), flush=True)
        select.select([sys.stdin], [], [], 1500)


if __name__ == '__main__':
    main()
