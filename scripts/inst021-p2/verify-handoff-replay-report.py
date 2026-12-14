#!/usr/bin/python3
# Verify a fresh protected-owned production handoff replay report.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

CHECKS = ['kernel server UID verified', 'original request processed', 'replayed sequence rejected', 'production connection recovered']


def validate(value, protected, ordinary):
    return (isinstance(value, dict) and value.get('campaign') == 'handoff-sequence-replay' and value.get('passed') is True and
            value.get('protectedUid') == protected and value.get('ordinaryUid') == ordinary and value.get('checks') == CHECKS)


def main():
    if len(sys.argv) != 2 or os.geteuid() != 0:
        raise SystemExit('Usage: sudo verify-handoff-replay-report.py START_UNIX_TIME')
    started = float(sys.argv[1]); protected = pwd.getpwnam('nv-protected').pw_uid; ordinary = pwd.getpwnam('nv-workspace').pw_uid
    path = Path(f'/run/user/{protected}/nv-p2-handoff-replay.json')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != protected or info.st_mode & 0o077
                or info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
            raise SystemExit('Handoff replay report is stale or improperly owned.')
        value = json.load(stream)
    if not validate(value, protected, ordinary): raise SystemExit('Handoff replay report is incomplete or invalid.')
    print(json.dumps({'passed': True, 'protectedUid': protected, 'ordinaryUid': ordinary, 'checks': CHECKS,
                      'scope': 'protected-owned local report using real production socket and gate'}))


if __name__ == '__main__':
    main()
