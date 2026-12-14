#!/usr/bin/python3
# Temporarily alter only the marked guest's synthetic ALSA configuration.
import contextlib
import json
import os
import select
import signal
import stat
import subprocess
import sys
from pathlib import Path

EXPECTED = b'pcm.nv_p2_clocked { type nvclock hint { show on description "Nodevision P2 clocked synthetic input" } }\n'
FAULT = EXPECTED + b'# deliberate guest qualification fault\n'


def write_exact(fd, data):
    os.lseek(fd, 0, os.SEEK_SET); os.ftruncate(fd, 0)
    view = memoryview(data)
    while view:
        count = os.write(fd, view)
        if count < 1: raise OSError('Configuration write failed.')
        view = view[count:]
    os.fsync(fd)


@contextlib.contextmanager
def altered_config(path, owner):
    fd = os.open(path, os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK)
    changed = False; complete = False
    try:
        before = os.fstat(fd)
        if (not stat.S_ISREG(before.st_mode) or before.st_uid != owner or before.st_nlink != 1 or
                before.st_mode & 0o022 or before.st_size != len(EXPECTED) or os.read(fd, len(EXPECTED) + 1) != EXPECTED):
            raise ValueError('The qualification ALSA configuration is not the expected owned file.')
        changed = True; write_exact(fd, FAULT); complete = True
        yield
    finally:
        try:
            if changed:
                current = os.lstat(path); opened = os.fstat(fd)
                if (not stat.S_ISREG(current.st_mode) or (current.st_dev, current.st_ino) != (before.st_dev, before.st_ino) or
                        (opened.st_dev, opened.st_ino) != (before.st_dev, before.st_ino)):
                    raise RuntimeError('Qualification config was replaced; manual guest recovery is required.')
                os.lseek(fd, 0, os.SEEK_SET); contents = os.read(fd, 4097)
                if complete and contents != FAULT:
                    raise RuntimeError('Qualification config was changed by another process; manual guest recovery is required.')
                write_exact(fd, EXPECTED)
                os.lseek(fd, 0, os.SEEK_SET)
                if os.read(fd, len(EXPECTED) + 1) != EXPECTED:
                    raise RuntimeError('Qualification config restoration could not be verified.')
        finally: os.close(fd)


@contextlib.contextmanager
def missing_plugin(path, owner):
    before = os.lstat(path)
    if not stat.S_ISREG(before.st_mode) or before.st_uid != owner or before.st_nlink != 1 or before.st_mode & 0o022:
        raise ValueError('The qualification plugin is not an owned regular file.')
    backup = path.with_name(path.name + f'.nv-p2-held-{os.getpid()}')
    if os.path.lexists(backup): raise RuntimeError('A qualification plugin backup already exists.')
    os.rename(path, backup)
    try:
        yield
    finally:
        saved = os.lstat(backup)
        if os.path.lexists(path) or not stat.S_ISREG(saved.st_mode) or (saved.st_dev, saved.st_ino) != (before.st_dev, before.st_ino):
            raise RuntimeError('Qualification plugin changed during the test; manual guest recovery is required.')
        os.rename(backup, path)
        restored = os.lstat(path)
        if (restored.st_dev, restored.st_ino) != (before.st_dev, before.st_ino):
            raise RuntimeError('Qualification plugin restoration could not be verified.')


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ('incorrect-config', 'missing-plugin') or os.geteuid() != 0:
        raise SystemExit('Run as guest root with incorrect-config or missing-plugin.')
    if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines(): raise SystemExit('Fedora is required.')
    vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    directory = Path('/etc/nodevision-instrumentation'); marker = directory / 'p2-disposable-guest'
    parent, info = directory.lstat(), marker.lstat()
    if (vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm') or not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
            not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > 128 or
            marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n' or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp'))):
        raise SystemExit('A marked hardware-free disposable QEMU guest is required.')
    def interrupted(_signum, _frame): raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, interrupted); signal.signal(signal.SIGHUP, interrupted)
    plugin = Path('/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so')
    if sys.argv[1] == 'missing-plugin':
        for ancestor in (plugin.parent, plugin.parent.parent, plugin.parent.parent.parent):
            entry = ancestor.lstat()
            if not stat.S_ISDIR(entry.st_mode) or entry.st_uid != 0 or entry.st_mode & 0o022:
                raise SystemExit('The qualification plugin directory is not root-controlled.')
    fault = altered_config(directory / 'p2-clocked-alsa.conf', 0) if sys.argv[1] == 'incorrect-config' else missing_plugin(plugin, 0)
    with fault:
        print(json.dumps({'ready': True, 'fault': sys.argv[1]}), flush=True)
        select.select([sys.stdin], [], [], 1500)


if __name__ == '__main__':
    main()
