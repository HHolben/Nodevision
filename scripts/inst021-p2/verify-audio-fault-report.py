#!/usr/bin/python3
# Verify the protected-owned installed-gate audio fault report.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

CHECKS = {'incorrect-config': 'installed deployment gate rejected changed ALSA configuration',
          'missing-plugin': 'installed deployment gate rejected missing synthetic plugin'}


def validate(value, uid, mode):
    return (mode in CHECKS and isinstance(value, dict) and value.get('campaign') == 'qualification-audio-fault' and
            value.get('passed') is True and value.get('protectedUid') == uid and value.get('mode') == mode and value.get('checks') == [CHECKS[mode]])


def main():
    if len(sys.argv) != 3 or sys.argv[2] not in CHECKS or os.geteuid() != 0: raise SystemExit('Usage: sudo verify-audio-fault-report.py START_UNIX_TIME MODE')
    started = float(sys.argv[1]); uid = pwd.getpwnam('nv-protected').pw_uid
    path = Path(f'/run/user/{uid}/nv-p2-audio-fault.json')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_nlink != 1 or info.st_mode & 0o077 or
                info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
            raise SystemExit('Audio fault report is stale or improperly owned.')
        value = json.load(stream)
    if not validate(value, uid, sys.argv[2]): raise SystemExit('Audio fault report is incomplete or invalid.')
    print(json.dumps({'passed': True, 'protectedUid': uid, 'mode': sys.argv[2], 'checks': [CHECKS[sys.argv[2]]]}))


if __name__ == '__main__':
    main()
