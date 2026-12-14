#!/usr/bin/python3 -I
# Run only fixed reviewed guest qualification helpers after administrator authentication.
import os
import pwd
import re
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path('/usr/local/libexec/nodevision-p2')
RELEASE = Path('/opt/nodevision-instrumentation/physical/releases/0.15.0')


def resolve_action(action, args, ordinary_uid, protected_uid):
    timestamp = lambda value: bool(re.fullmatch(r'[0-9]{1,12}(?:\.[0-9]{1,9})?', value))
    number = lambda value: bool(re.fullmatch(r'[1-9][0-9]{0,9}', value))
    fixed = {
        'identity': ('identity-campaign.py', 0), 'wrong-owner': ('wrong-owner-socket.py', 0),
        'verify-session': ('verify-session-report.py', 1), 'verify-socket': ('verify-socket-integrity-report.py', 1),
        'verify-replay': ('verify-handoff-replay-report.py', 1), 'verify-wrong-owner': ('verify-wrong-owner-report.py', 1),
        'wrong-directory-owner': ('wrong-owner-directory.py', 0), 'verify-directory-owner': ('verify-directory-owner-report.py', 1),
    }
    if action == 'install' and len(args) == 2 and os.path.isabs(args[0]) and os.path.normpath(args[0]) == args[0] and re.fullmatch(r'[a-f0-9]{64}', args[1]):
        return ['/bin/sh', str(ROOT / 'install-local-dev.sh'), '--apply', '--disposable-qemu-guest', *args]
    if action == 'clocked-install' and not args:
        return ['/bin/sh', str(RELEASE / 'scripts/inst021-p2/install-clocked-audio.sh'), '--apply', '--disposable-qemu-guest']
    if action in fixed:
        name, count = fixed[action]
        if len(args) == count and (not args or timestamp(args[0])):
            return ['/usr/bin/python3', '-I', str(ROOT / name), *args]
    if action == 'verify-impersonation' and len(args) == 2 and number(args[0]) and timestamp(args[1]):
        return ['/usr/bin/python3', '-I', str(ROOT / 'verify-impersonation-report.py'), *args]
    if action == 'audio-fault' and len(args) == 1 and args[0] in ('incorrect-config', 'missing-plugin'):
        return ['/usr/bin/python3', '-I', str(ROOT / 'qualification-audio-fault.py'), *args]
    if action == 'verify-audio-fault' and len(args) == 2 and timestamp(args[0]) and args[1] in ('incorrect-config', 'missing-plugin'):
        return ['/usr/bin/python3', '-I', str(ROOT / 'verify-audio-fault-report.py'), *args]
    if action == 'third-http' and len(args) == 1 and number(args[0]) and int(args[0]) <= 65535:
        return ['/usr/sbin/runuser', '-u', 'nv-third', '--', '/usr/bin/python3', '-I', str(ROOT / 'untrusted-http.py'), *args]
    if action == 'impersonate' and len(args) == 2 and all(number(value) for value in args):
        if int(args[0]) != ordinary_uid or int(args[1]) != protected_uid:
            raise SystemExit('The configured guest identities do not match.')
        return ['/usr/sbin/runuser', '-u', 'nv-third', '--', '/usr/bin/python3', '-I', str(ROOT / 'impersonating-handoff.py'), *args]
    raise SystemExit('Unknown or invalid guest qualification action.')


def main():
    ordinary = pwd.getpwnam('nv-workspace').pw_uid
    if os.geteuid() != 0 or os.environ.get('PKEXEC_UID') != str(ordinary) or len(sys.argv) < 2:
        raise SystemExit('This dispatcher requires guest-administrator authentication from nv-workspace.')
    action, args = sys.argv[1], sys.argv[2:]
    if 'ID=fedora' not in Path('/etc/os-release').read_text().splitlines(): raise SystemExit('Fedora is required.')
    vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    if vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm') or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp')):
        raise SystemExit('A hardware-free disposable QEMU guest is required.')
    if action != 'install':
        directory = Path('/etc/nodevision-instrumentation'); marker = directory / 'p2-disposable-guest'
        parent, info = directory.lstat(), marker.lstat()
        if (not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
                not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > 128 or
                marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n'):
            raise SystemExit('The disposable guest marker is invalid.')
    command = resolve_action(action, args, ordinary, pwd.getpwnam('nv-protected').pw_uid)
    os.execv(command[0], command)


if __name__ == '__main__':
    main()
