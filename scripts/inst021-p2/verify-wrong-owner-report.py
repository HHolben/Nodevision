#!/usr/bin/python3
# Verify the protected-owned wrong-owner socket rejection report.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path

if len(sys.argv) != 2 or os.geteuid() != 0:
    raise SystemExit('Usage: sudo verify-wrong-owner-report.py START_UNIX_TIME')
started = float(sys.argv[1]); protected = pwd.getpwnam('nv-protected').pw_uid; third = pwd.getpwnam('nv-third').pw_uid
path = Path(f'/run/user/{protected}/nv-p2-wrong-owner.json')
descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
with os.fdopen(descriptor, 'rb') as stream:
    info = os.fstat(stream.fileno())
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != protected or info.st_mode & 0o077
            or info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
        raise SystemExit('Wrong-owner report is stale or improperly owned.')
    value = json.load(stream)
if value.get('campaign') != 'protected-socket-wrong-owner' or value.get('passed') is not True or value.get('protectedUid') != protected or value.get('ownerUid') != third:
    raise SystemExit('Wrong-owner report is invalid.')
print(json.dumps({'passed': True, 'protectedUid': protected, 'ownerUid': third,
                  'scope': 'production client rejected the real third-UID-owned socket inode'}))
