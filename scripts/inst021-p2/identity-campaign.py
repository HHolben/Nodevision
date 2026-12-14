#!/usr/bin/python3
# Nodevision/scripts/inst021-p2/identity-campaign.py
# Run real-identity socket denial probes inside a disposable Fedora VM.
import json
import os
import pwd
import signal
import stat
import subprocess
import sys
import time
from pathlib import Path

result = {'campaign': 'inst-021-p2-identity-socket-subset', 'passed': False, 'p2Complete': False,
          'notCovered': ['protected desktop activation transitions', 'device acquisition and release approvals', 'browser workflow', 'SELinux acceptance', 'third-identity server impersonation', 'process-interruption cleanup']}
try:
    if os.geteuid() != 0:
        raise RuntimeError('Run as root inside the disposable Fedora guest.')
    os_release = Path('/etc/os-release').read_text()
    if not any(line == 'ID=fedora' for line in os_release.splitlines()):
        raise RuntimeError('Fedora guest required.')
    virt = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, check=True, timeout=5).stdout.strip()
    if virt not in ('qemu', 'kvm'):
        raise RuntimeError('A disposable QEMU/KVM guest is required.')
    marker = Path('/etc/nodevision-instrumentation/p2-disposable-guest')
    directory_stat, marker_stat = marker.parent.lstat(), marker.lstat()
    if (not stat.S_ISDIR(directory_stat.st_mode) or directory_stat.st_uid != 0 or stat.S_IMODE(directory_stat.st_mode) & 0o022 or
            not stat.S_ISREG(marker_stat.st_mode) or marker_stat.st_uid != 0 or stat.S_IMODE(marker_stat.st_mode) & 0o022 or marker_stat.st_size > 128 or
            marker.read_text() != 'inst021-p2-disposable-guest-v1\n' or any(os.path.lexists(path) for path in ('/dev/snd', '/dev/dsp'))):
        raise RuntimeError('The root-controlled disposable guest marker is missing or invalid.')
    ordinary = pwd.getpwnam('nv-workspace').pw_uid
    protected = pwd.getpwnam('nv-protected').pw_uid
    third = pwd.getpwnam('nv-third').pw_uid
    if min(ordinary, protected, third) < 1 or len({ordinary, protected, third}) != 3:
        raise RuntimeError('The three configured non-root UIDs must be distinct.')
    runtime = Path(f'/run/user/{protected}')
    runtime_stat = runtime.stat()
    if runtime_stat.st_uid != protected or stat.S_IMODE(runtime_stat.st_mode) & 0o077:
        raise RuntimeError('Protected runtime is not private.')
    report_path = runtime / 'nv-p2-protected.json'
    report_stat = report_path.lstat()
    if not stat.S_ISREG(report_stat.st_mode) or report_stat.st_nlink != 1 or report_stat.st_size > 8192 or report_stat.st_uid != protected or stat.S_IMODE(report_stat.st_mode) & 0o077 or not 0 <= time.time() - report_stat.st_mtime <= 85:
        raise RuntimeError('Protected probe report is not private, protected-owned and current.')
    report = json.loads(report_path.read_text())
    if report.get('nativeClientAndHostConnected') is not True or report.get('protectedToWorkspaceConnected') is not True or report.get('protectedUid') != protected or report.get('ordinaryUid') != ordinary:
        raise RuntimeError('The protected production-gate probe did not establish both connections.')
    pid = report.get('protectedPid')
    if not isinstance(pid, int) or isinstance(pid, bool) or pid < 1 or Path(f'/proc/{pid}').stat().st_uid != protected:
        raise RuntimeError('Protected probe process is not running as the expected UID.')
    command = Path(f'/proc/{pid}/cmdline').read_bytes().split(b'\0')
    expected = b'/opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs'
    if len(command) != 3 or command[0] != b'/usr/bin/node' or command[1] != expected:
        raise RuntimeError('Protected probe is not the expected installed entry point.')
    path = runtime / 'nodevision-instrumentation/native-acquisition.sock'
    info = path.lstat()
    if not stat.S_ISSOCK(info.st_mode) or info.st_uid != protected or stat.S_IMODE(info.st_mode) != 0o600:
        raise RuntimeError('Protected native socket has incorrect ownership or mode.')
    probe = Path(__file__).with_name('untrusted-peer.py').read_text()
    outcomes = []
    for name, uid in [('nv-workspace', ordinary), ('nv-third', third)]:
        run = subprocess.run(['/usr/sbin/runuser', '-u', name, '--', '/usr/bin/python3', '-I', '-c', probe, str(ordinary), str(protected)], capture_output=True, text=True, timeout=45)
        if run.returncode:
            raise RuntimeError(f'{name} denial probe failed or was inconclusive: {run.stderr.strip()}')
        data = json.loads(run.stdout)
        if data.get('callerUid') != uid or data.get('nativeSocketDenied') is not True or data.get('handoffCommandDenied') is not True or data.get('handoffOperationsDenied') != ['ping', 'poll', 'check', 'begin', 'chunk', 'finish'] or data.get('protectedDirectoryWriteDenied') is not True or data.get('socketSubstitutionDenied') is not True or data.get('liveSocketUnlinkDenied') is not True:
            raise RuntimeError(f'{name} denial report is invalid.')
        outcomes.append(data)
    # The protected probe uses its already authenticated production connection
    # to ping again after both denied peers have disconnected.
    os.kill(pid, signal.SIGUSR1)
    deadline = time.monotonic() + 10
    cleanup = None
    while time.monotonic() < deadline:
        current = report_path.lstat()
        if (not stat.S_ISREG(current.st_mode) or current.st_uid != protected or current.st_nlink != 1 or
                stat.S_IMODE(current.st_mode) & 0o077 or current.st_size > 8192 or
                (current.st_dev, current.st_ino) != (report_stat.st_dev, report_stat.st_ino)):
            raise RuntimeError('Protected probe report changed identity during the campaign.')
        lines = report_path.read_text().splitlines()
        if len(lines) > 1:
            try: cleanup = json.loads(lines[-1]); break
            except json.JSONDecodeError: pass
        time.sleep(.1)
    if not cleanup or cleanup.get('campaign') != 'identity-denial-cleanup' or cleanup.get('passed') is not True or cleanup.get('protectedPid') != pid:
        raise RuntimeError('The protected handoff did not recover after authentication failures.')
    result.update({'passed': True, 'ordinaryUid': ordinary, 'protectedUid': protected, 'thirdUid': third,
                   'protectedProbe': report, 'denialProbes': outcomes, 'handoffAfterDenials': cleanup})
except Exception as error:
    result['error'] = str(error)
print(json.dumps(result, sort_keys=True))
print('Identity socket subset: ' + ('PASS' if result['passed'] else 'FAIL / INCONCLUSIVE') + '; P2 remains incomplete.', file=sys.stderr)
sys.exit(0 if result['passed'] else 1)
