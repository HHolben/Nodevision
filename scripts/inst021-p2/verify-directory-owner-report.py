#!/usr/bin/python3
# Verify the protected-owned result from the wrong-owner directory probe.
import json
import os
import pwd
import stat
import sys
import time
from pathlib import Path


def validate(value, protected, third):
    return (isinstance(value, dict) and value == {'campaign': 'protected-directory-wrong-owner', 'passed': True,
                                                  'protectedUid': protected, 'ownerUid': third})


def main():
    if len(sys.argv) != 2 or os.geteuid() != 0: raise SystemExit('Guest root and a start time are required.')
    started = float(sys.argv[1]); protected = pwd.getpwnam('nv-protected').pw_uid; third = pwd.getpwnam('nv-third').pw_uid
    path = Path(f'/run/user/{protected}/nv-p2-wrong-directory-owner.json')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != protected or info.st_mode & 0o077 or
                info.st_size > 8192 or not started - 1 <= info.st_mtime <= time.time() + 1):
            raise SystemExit('Protected report is stale or improperly owned.')
        value = json.load(stream)
    if not validate(value, protected, third): raise SystemExit('Wrong-owner directory report is invalid.')
    print(json.dumps({'passed': True, 'protectedUid': protected, 'ownerUid': third}))


if __name__ == '__main__':
    main()
