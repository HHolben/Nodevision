#!/usr/bin/python3
# Verify a fresh protected-owned report from the installed socket integrity probe.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

CHECKS = ['runtime directory permissions rejected and restored', 'incorrect permissions rejected', 'regular file rejected', 'symlink substitution rejected',
          'stale socket rejected', 'production native connection', 'production server stop and restart']


def validate(value, uid):
    return (isinstance(value, dict) and value.get('campaign') == 'protected-socket-integrity'
            and value.get('passed') is True and value.get('protectedUid') == uid and value.get('checks') == CHECKS)


def main():
    if len(sys.argv) != 2 or os.geteuid() != 0:
        raise SystemExit('Usage: sudo verify-socket-integrity-report.py START_UNIX_TIME')
    started = float(sys.argv[1])
    uid = pwd.getpwnam('nv-protected').pw_uid
    path = Path(f'/run/user/{uid}/nv-p2-socket-integrity.json')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != uid or info.st_mode & 0o077
                or info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
            raise SystemExit('Protected report is stale or improperly owned.')
        result = json.load(stream)
    if not validate(result, uid):
        raise SystemExit('Protected socket integrity report is incomplete or invalid.')
    print(json.dumps({'passed': True, 'protectedUid': uid, 'checks': CHECKS,
                      'scope': 'local protected-owned report; ownership substitution remains separate'}))


if __name__ == '__main__':
    main()
