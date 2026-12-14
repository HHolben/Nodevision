#!/usr/bin/python3
# Verify a current protected-owned report and its live installed probe process.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

def valid_report(value, protected, ordinary, now):
    if not isinstance(value, dict): return False
    pid, expires = value.get('protectedPid'), value.get('expiresAt')
    return (value.get('campaign') == 'protected-session-review' and value.get('passed') is True and
            value.get('protectedUid') == protected and value.get('ordinaryUid') == ordinary and value.get('qualificationAudio') is True and
            isinstance(expires, int) and not isinstance(expires, bool) and expires > now * 1000 and
            isinstance(pid, int) and not isinstance(pid, bool) and pid > 0)


def main():
    if len(sys.argv) != 2 or os.geteuid() != 0:
        raise SystemExit('Usage: sudo verify-session-report.py START_UNIX_TIME')
    started = float(sys.argv[1]); protected = pwd.getpwnam('nv-protected').pw_uid; ordinary = pwd.getpwnam('nv-workspace').pw_uid
    path = Path(f'/run/user/{protected}/nv-p2-session-review.json')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != protected or info.st_mode & 0o077
                or info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
            raise SystemExit('Session probe report is stale or improperly owned.')
        value = json.load(stream)
    if not valid_report(value, protected, ordinary, time.time()):
        raise SystemExit('Session probe report is invalid or expired.')
    pid = value['protectedPid']; process = Path(f'/proc/{pid}')
    expected = b'/opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalSessionQualification.mjs'
    if process.stat().st_uid != protected or process.joinpath('cmdline').read_bytes().split(b'\0') != [b'/usr/bin/node', expected, b'']:
        raise SystemExit('The live session probe is not the installed protected process.')
    print(json.dumps({'passed': True, 'protectedUid': protected, 'ordinaryUid': ordinary, 'protectedPid': pid,
                      'expiresAt': value['expiresAt'], 'scope': 'live protected process ran the installed signed-review and desktop gate'}))


if __name__ == '__main__':
    main()
