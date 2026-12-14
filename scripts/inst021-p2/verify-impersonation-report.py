#!/usr/bin/python3
# Verify a protected-owned probe report against the kernel-observed peer PID.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

if len(sys.argv) != 3 or os.geteuid() != 0:
    raise SystemExit('Usage: sudo verify-impersonation-report.py PEER_PID START_UNIX_TIME')
pid, started = int(sys.argv[1]), float(sys.argv[2])
protected = pwd.getpwnam('nv-protected').pw_uid
ordinary = pwd.getpwnam('nv-workspace').pw_uid
path = Path(f'/run/user/{protected}/nv-p2-impersonation.json')
deadline = time.monotonic() + 10
while True:
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != protected or info.st_nlink != 1 or
                    info.st_mode & 0o077 or info.st_size > 8192 or info.st_mtime < started - 1 or info.st_mtime > time.time() + 1):
                raise ValueError('Protected impersonation report is stale or improperly owned.')
            result = json.load(stream)
        if (result.get('campaign') != 'handoff-impersonation' or result.get('passed') is not True or
                result.get('protectedUid') != protected or result.get('ordinaryUid') != ordinary or result.get('protectedPid') != pid):
            raise ValueError('Protected impersonation report does not match the real connecting process.')
        break
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as error:
        if time.monotonic() >= deadline: raise SystemExit(str(error))
        time.sleep(.1)
print(json.dumps({'passed': True, 'protectedUid': protected, 'ordinaryUid': ordinary, 'protectedPid': pid,
                  'scope': 'protected-owned report matched the actual third-UID listener peer'}))
