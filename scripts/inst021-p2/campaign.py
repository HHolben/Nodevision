#!/usr/bin/python3
"""Run and resume implemented P2 guest stages; incomplete coverage stays unexecuted."""
import argparse
import datetime
import hashlib
import json
import math
import os
import pwd
import select
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / 'scripts/inst021-p2'
ROOT_HELPERS = Path('/usr/local/libexec/nodevision-p2')
POLICY = Path('/usr/share/polkit-1/actions/org.nodevision.p2.policy')
ADMIN = ['/usr/bin/pkexec', '--disable-internal-agent', str(ROOT_HELPERS / 'admin-dispatch.py')]
HELPERS = ('admin-dispatch.py', 'install-local-dev.sh', 'identity-campaign.py', 'untrusted-peer.py', 'untrusted-http.py', 'impersonating-handoff.py',
           'verify-impersonation-report.py', 'verify-session-report.py', 'verify-socket-integrity-report.py',
           'verify-handoff-replay-report.py', 'verify-wrong-owner-report.py', 'verify-audio-fault-report.py',
           'wrong-owner-socket.py', 'qualification-audio-fault.py', 'wrong-owner-directory.py', 'verify-directory-owner-report.py')
BROWSER_CASES = ('instrumentation-disabled', 'incorrect-audio-configuration', 'missing-synthetic-microphone', 'cancel-before-activation', 'concurrent-acquisition', 'cancel-during-acquisition',
                 'cancel-during-transfer', 'editor-closure', 'document-switch', 'stale-disk-revision', 'enrollment-denial', 'acquisition-denial',
                 'release-denial', 'corrupted-result', 'partial-result', 'lock-during-approval', 'lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release', 'native-interruption',
                 'companion-interruption', 'companion-reconnection', 'workspace-interruption')
REQUIRED = ('environment-preflight', 'source-validation', 'package-build', 'guest-install', 'clocked-install', 'session-review', 'identity-socket-subset',
            'identity-full', 'third-http-denial', 'server-impersonation', 'handoff-sequence-replay', 'socket-integrity', 'socket-wrong-owner', 'directory-wrong-owner', 'session-transitions', 'synthetic-adapter',
            'browser-success', *(f'browser-{name}' for name in BROWSER_CASES), 'browser-negative-remaining',
            'independent-saved-pcm', 'evidence-collection', 'installation-lifecycle', 'selinux-acceptance')
IMPLEMENTED = ('environment-preflight', 'source-validation', 'package-build', 'guest-install', 'clocked-install', 'session-review', 'identity-socket-subset', 'third-http-denial', 'server-impersonation', 'handoff-sequence-replay', 'socket-integrity', 'socket-wrong-owner', 'directory-wrong-owner', 'synthetic-adapter',
               'browser-success', *(f'browser-{name}' for name in BROWSER_CASES if name != 'lock-during-approval'), 'independent-saved-pcm', 'evidence-collection')


def timestamp():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def guest_required(require_marker=True):
    if not any(line == 'ID=fedora' for line in Path('/etc/os-release').read_text().splitlines()):
        raise RuntimeError('A disposable Fedora guest is required.')
    vm = subprocess.run(['/usr/bin/systemd-detect-virt', '--vm'], capture_output=True, text=True, timeout=5)
    if vm.returncode or vm.stdout.strip() not in ('qemu', 'kvm'):
        raise RuntimeError('A disposable QEMU/KVM guest is required.')
    if require_marker:
        directory = Path('/etc/nodevision-instrumentation')
        parent = directory.lstat(); marker = directory / 'p2-disposable-guest'; info = marker.lstat()
        if (not stat.S_ISDIR(parent.st_mode) or parent.st_uid != 0 or parent.st_mode & 0o022 or
                not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or
                marker.read_bytes() != b'inst021-p2-disposable-guest-v1\n'):
            raise RuntimeError('The root-controlled disposable guest marker is missing or invalid.')
    if Path('/dev/snd').exists() or Path('/dev/snd').is_symlink() or Path('/dev/dsp').exists() or Path('/dev/dsp').is_symlink():
        raise RuntimeError('The qualification guest must not expose audio device nodes.')


def state_directory(path, create=False):
    if not path.is_absolute() or str(path) != os.path.normpath(str(path)):
        raise ValueError('Choose a normalized absolute campaign directory.')
    if create:
        path.mkdir(mode=0o700)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError('Campaign directory must be private and owned by the invoking user.')
    return path


def load_state(directory):
    path = directory / 'stages.json'
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_size > 262144:
                raise ValueError('Campaign state is not a private regular file.')
            data = json.load(stream)
    except FileNotFoundError:
        return {}
    if not isinstance(data, dict) or any(name not in REQUIRED for name in data):
        raise ValueError('Campaign state is malformed.')
    return data


def save_state(directory, data):
    fd, name = tempfile.mkstemp(prefix='.stages-', dir=directory)
    try:
        with os.fdopen(fd, 'w') as stream:
            json.dump(data, stream, indent=2, sort_keys=True); stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
        os.replace(name, directory / 'stages.json')
    finally:
        if os.path.exists(name): os.unlink(name)


def save_text(directory, filename, content):
    fd, name = tempfile.mkstemp(prefix='.report-', dir=directory)
    try:
        with os.fdopen(fd, 'w') as stream:
            stream.write(content); stream.flush(); os.fsync(stream.fileno())
        os.replace(name, directory / filename)
    finally:
        if os.path.exists(name): os.unlink(name)


def report(data):
    stages = {name: data.get(name, {'status': 'not-executed'}) for name in REQUIRED}
    for name, result in stages.items():
        if not isinstance(result, dict) or result.get('status') not in ('passed', 'failed', 'skipped', 'not-executed'):
            stages[name] = {'status': 'failed', 'diagnostic': 'Malformed stage result.'}
        elif name == 'session-review' and result['status'] == 'passed' and not current_session_review(result):
            stages[name] = {'status': 'failed', 'diagnostic': 'The reviewed session evidence is missing or expired; rerun this stage.'}
    return {'schema': 'inst021-p2-campaign-v1', 'generatedAt': timestamp(), 'qualificationComplete': False,
            'stages': stages, 'passed': [name for name, value in stages.items() if value['status'] == 'passed'],
            'failed': [name for name, value in stages.items() if value['status'] == 'failed'],
            'skipped': [name for name, value in stages.items() if value['status'] == 'skipped'],
            'notExecuted': [name for name, value in stages.items() if value['status'] == 'not-executed'],
            'limitations': ['Some required campaigns are not implemented.', 'Stage results are local reports, not signed attestations.',
                            'Fixture audio adapter tests do not establish installed production communication.']}


def current_session_review(result):
    details = result.get('result')
    expires = details.get('expiresAt') if isinstance(details, dict) else None
    return isinstance(expires, int) and not isinstance(expires, bool) and expires > time.time() * 1000


def validate_root_helpers():
    for path in (ROOT_HELPERS, *ROOT_HELPERS.parents, POLICY.parent, *POLICY.parent.parents):
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError('Guest helper directories must be root-controlled and non-writable by other users.')
    for name in HELPERS:
        installed, source = ROOT_HELPERS / name, SCRIPTS / name
        info = installed.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022 or (name == 'admin-dispatch.py' and not info.st_mode & 0o111) or
                info.st_size > 1024 * 1024 or not source.is_file() or ROOT not in source.resolve().parents or source.stat().st_size > 1024 * 1024 or
                hashlib.sha256(installed.read_bytes()).digest() != hashlib.sha256(source.read_bytes()).digest()):
            raise RuntimeError(f'Guest helper {name} is not root-controlled or differs from the reviewed source.')
    info = POLICY.lstat()
    source = SCRIPTS / POLICY.name
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022 or
            info.st_size > 65536 or not source.is_file() or ROOT not in source.resolve().parents or
            source.stat().st_size > 65536 or hashlib.sha256(POLICY.read_bytes()).digest() != hashlib.sha256(source.read_bytes()).digest()):
        raise RuntimeError('Guest Polkit action is not root-controlled or differs from the reviewed source.')


def require_admin_challenge():
    # Check the current process, including its start time, without requesting UI.
    # Reject a policy that silently grants this action or denies it outright.
    # Guest administrators must also inspect local Polkit rules for overrides.
    fields = Path('/proc/self/stat').read_text().rsplit(')', 1)[1].split()
    if len(fields) < 20 or not fields[19].isdigit(): raise RuntimeError('The process start time is unavailable.')
    subject = f'{os.getpid()},{fields[19]},{os.getuid()}'
    result = subprocess.run(['/usr/bin/pkcheck', '--action-id', 'org.nodevision.p2.dispatch', '--process', subject,
                             '--detail', 'program', str(ROOT_HELPERS / 'admin-dispatch.py'), '--detail', 'user', 'root'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=10)
    if result.returncode != 2:
        raise RuntimeError('Polkit must require an interactive authorization for the dispatcher.')


def validate_stage_result(name, value):
    if not isinstance(value, dict) or value.get('passed') is not True:
        raise ValueError('Stage did not report a pass.')
    if name == 'synthetic-adapter':
        runs = value.get('runs')
        if (value.get('stereoFrames') != 240000 or value.get('sampleRate') != 48000 or value.get('channels') != 2 or
                not isinstance(runs, list) or len(runs) != 2 or
                any(not isinstance(x, (int, float)) or isinstance(x, bool) or not math.isfinite(x) or not 4.7 <= x <= 8.5 for x in runs) or
                value.get('monoFrames') != 48000 or not isinstance(value.get('stoppedFrames'), int) or not 24000 <= value['stoppedFrames'] < 240000 or
                any(value.get(key) != expected for key, expected in [('cancellation', 'passed'), ('unsupportedFormats', 'rejected'), ('workerFailure', 'rejected')]) or
                type(value.get('peakNodeRssBytes')) is not int or not 0 < value['peakNodeRssBytes'] < 256 * 1024 * 1024 or
                type(value.get('peakWorkerRssBytes')) is not int or not 0 < value['peakWorkerRssBytes'] < 128 * 1024 * 1024):
            raise ValueError('Synthetic adapter result is incomplete or outside its bounds.')
    elif name == 'independent-saved-pcm':
        if value.get('inspectedFrames') != 240000 or value.get('sampleRate') != 48000 or value.get('channels') != 2:
            raise ValueError('Independent PCM result is incomplete.')
    elif name == 'browser-success':
        pcm, checks = value.get('independentPcm'), value.get('checks')
        if (not isinstance(pcm, dict) or pcm.get('passed') is not True or pcm.get('inspectedFrames') != 240000 or
                not isinstance(checks, list) or any(not isinstance(check, str) for check in checks) or not {'protected proposal', 'passive protected-session wait', 'released preview and digest validation', 'Apply', 'undo', 'redo', 'save', 'reopen', 'duplicate result and replay rejected'}.issubset(checks)):
            raise ValueError('Installed browser success result is incomplete.')
    elif name.startswith('browser-'):
        checks = value.get('checks')
        if value.get('scenario') != name[len('browser-'):] or not isinstance(checks, list) or any(not isinstance(check, str) for check in checks) or 'stored WAV preserved' not in checks:
            raise ValueError('Installed browser negative result is incomplete.')
        if name == 'browser-incorrect-audio-configuration' and not {'installed gate rejected changed configuration', 'guest audio configuration restored'}.issubset(checks):
            raise ValueError('Incorrect audio configuration lacks gate and restoration evidence.')
        if name == 'browser-missing-synthetic-microphone' and not {'installed gate rejected missing plugin', 'guest synthetic plugin restored'}.issubset(checks):
            raise ValueError('Missing synthetic microphone lacks gate and restoration evidence.')
        if name == 'browser-workspace-interruption' and 'workspace listener unavailable' not in checks:
            raise ValueError('Workspace interruption lacks listener shutdown evidence.')
        if name not in ('browser-instrumentation-disabled', 'browser-incorrect-audio-configuration', 'browser-missing-synthetic-microphone', 'browser-workspace-interruption') and 'terminal request and unavailable result' not in checks:
            raise ValueError('Negative case lacks terminal request cleanup evidence.')
    elif name == 'third-http-denial':
        if value.get('thirdUid') != pwd.getpwnam('nv-third').pw_uid or value.get('checks') != ['status', 'proposal', 'result open', 'result read']:
            raise ValueError('Third-identity HTTP denial result is incomplete.')
    return value


def run_stage(name, directory, previous):
    guest_required(require_marker=name not in ('environment-preflight', 'source-validation', 'package-build', 'guest-install'))
    if name not in IMPLEMENTED:
        raise RuntimeError('This stage is not implemented; it remains not-executed.')
    if name in ('environment-preflight', 'source-validation', 'guest-install', 'clocked-install', 'session-review',
                'identity-socket-subset', 'third-http-denial', 'server-impersonation', 'handoff-sequence-replay',
                'socket-integrity', 'socket-wrong-owner', 'directory-wrong-owner', 'browser-incorrect-audio-configuration', 'browser-missing-synthetic-microphone'):
        validate_root_helpers()
        require_admin_challenge()
    if name == 'environment-preflight':
        executables = ['/usr/bin/node', '/usr/bin/python3', '/usr/bin/gcc', '/usr/bin/chromium', '/usr/bin/rpm', '/usr/bin/getfacl', '/usr/bin/pkexec', '/usr/bin/pkcheck', '/usr/sbin/getenforce']
        missing = [path for path in executables if not os.access(path, os.X_OK)]
        if missing: raise RuntimeError('Missing required executable(s): ' + ', '.join(missing))
        result = subprocess.run(['/usr/bin/python3', '-I', '-c', 'import sounddevice'], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=10)
        if result.returncode: raise RuntimeError('System Python sounddevice is unavailable.')
        selinux = subprocess.run(['/usr/sbin/getenforce'], capture_output=True, text=True, timeout=10)
        if selinux.returncode or selinux.stdout.strip() != 'Enforcing': raise RuntimeError('SELinux enforcing mode is required for guest qualification.')
        identities = [pwd.getpwnam(name).pw_uid for name in ('nv-workspace', 'nv-protected', 'nv-third')]
        if min(identities) < 1 or len(set(identities)) != 3: raise RuntimeError('The three guest identities must be distinct and unprivileged.')
        return {'status': 'passed', 'completedAt': timestamp(), 'scope': 'guest tools, audio dependency, identities and enforcing SELinux; not a deployment review'}
    elif name == 'source-validation':
        files = [ROOT / 'ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs',
                 ROOT / 'ApplicationSystem/Instrumentation/native/LinuxNativeUsbAudio.mjs',
                 SCRIPTS / 'browser-campaign.mjs', SCRIPTS / 'browser-case.mjs', SCRIPTS / 'browser-negative-case.mjs']
        for path in files:
            if not path.is_file() or ROOT not in path.resolve().parents: raise RuntimeError('Required source is missing or outside the checkout.')
            checked = subprocess.run(['/usr/bin/node', '--check', str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=10)
            if checked.returncode: raise RuntimeError(f'Syntax validation failed for {path.relative_to(ROOT)}.')
        return {'status': 'passed', 'completedAt': timestamp(), 'scope': 'required entry points present and syntax checked; not a source signature'}
    elif name == 'package-build':
        destination = directory / ('rpm-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%f'))
        command = ['/usr/bin/node', str(ROOT / 'scripts/build-instrumentation-native-rpm.mjs'), str(destination)]
    elif name == 'guest-install':
        build = previous.get('package-build', {})
        package = Path(build.get('packagePath', '/nonexistent'))
        if build.get('status') != 'passed' or not package.is_file() or hashlib.sha256(package.read_bytes()).hexdigest() != build.get('sha256'):
            raise RuntimeError('A previously built, unchanged candidate is required.')
        print(f'Review the unsigned RPM and manifest at {package.parent}. Candidate SHA-256: {build["sha256"]}. Type INSTALL to install it in this guest:', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0] or input().strip() != 'INSTALL': raise RuntimeError('Installation review was not confirmed within 10 minutes.')
        command = [*ADMIN, 'install', str(package), build['sha256']]
    elif name == 'clocked-install':
        print('This installs the signed-release clocked plugin in the marked guest. Type INSTALL to continue:', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0] or input().strip() != 'INSTALL': raise RuntimeError('Clocked audio installation was not confirmed within 10 minutes.')
        command = [*ADMIN, 'clocked-install']
    elif name == 'session-review':
        began = time.time()
        print('Complete the evidence-backed signed review. In the active protected graphical terminal run:', file=sys.stderr)
        print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalSessionQualification.mjs > "$XDG_RUNTIME_DIR/nv-p2-session-review.json"', file=sys.stderr)
        print('Return here and press Enter while the probe remains running (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Protected session review checkpoint was not completed.')
        input()
        command = [*ADMIN, 'verify-session', str(began)]
    elif name == 'identity-socket-subset':
        print('Start the ordinary workspace, stop the protected launcher, and run this in the active protected graphical terminal:', file=sys.stderr)
        print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs > "$XDG_RUNTIME_DIR/nv-p2-protected.json"', file=sys.stderr)
        print('Return here and press Enter while the probe remains running (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Protected UID checkpoint was not completed.')
        input()
        command = [*ADMIN, 'identity']
    elif name == 'third-http-denial':
        url = urlparse(os.environ.get('NV_P2_WORKSPACE_URL', ''))
        if url.scheme != 'http' or url.hostname not in ('127.0.0.1', 'localhost') or not url.port or url.path != '/' or url.username or url.password or url.query or url.fragment:
            raise RuntimeError('Set NV_P2_WORKSPACE_URL to the ordinary workspace loopback URL with an explicit port.')
        command = [*ADMIN, 'third-http', str(url.port)]
    elif name == 'server-impersonation':
        ordinary = pwd.getpwnam('nv-workspace').pw_uid
        protected = pwd.getpwnam('nv-protected').pw_uid
        third = pwd.getpwnam('nv-third').pw_uid
        print('Stop the ordinary workspace and press Enter before starting the third-UID listener (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Ordinary workspace stop checkpoint was not completed.')
        input()
        print('Once the third-UID listener says it is ready, run this in the protected graphical terminal:', file=sys.stderr)
        print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalHandoffImpersonationProbe.mjs > "$XDG_RUNTIME_DIR/nv-p2-impersonation.json"', file=sys.stderr, flush=True)
        began = time.time()
        server = subprocess.run([*ADMIN, 'impersonate', str(ordinary), str(protected)], stdout=subprocess.PIPE, stderr=None, text=True, timeout=240)
        if server.returncode or len(server.stdout) > 8192: raise RuntimeError('Third-identity listener failed or timed out.')
        observed = json.loads(server.stdout)
        if observed.get('passed') is not True or observed.get('thirdUid') != third or observed.get('protectedUid') != protected or not isinstance(observed.get('peerPid'), int): raise RuntimeError('Third-identity listener report is invalid.')
        verified = subprocess.run([*ADMIN, 'verify-impersonation', str(observed['peerPid']), str(began)], stdout=subprocess.PIPE, stderr=None, text=True, timeout=120)
        if verified.returncode or len(verified.stdout) > 8192: raise RuntimeError('Protected impersonation report failed verification.')
        checked = json.loads(verified.stdout)
        if checked.get('passed') is not True or checked.get('protectedPid') != observed['peerPid']: raise RuntimeError('Protected impersonation report did not match the listener.')
        return {'status': 'passed', 'completedAt': timestamp(), 'scope': 'real third-UID server impersonation rejected by protected client', 'result': checked}
    elif name == 'socket-integrity':
        began = time.time()
        print('Stop the protected launcher. In the active protected graphical terminal run:', file=sys.stderr)
        print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalSocketIntegrityQualification.mjs > "$XDG_RUNTIME_DIR/nv-p2-socket-integrity.json"', file=sys.stderr)
        print('When that command succeeds, return here and press Enter (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Protected socket integrity checkpoint was not completed.')
        input()
        command = [*ADMIN, 'verify-socket', str(began)]
    elif name == 'handoff-sequence-replay':
        began = time.time()
        print('Start the ordinary workspace and stop the protected launcher. In the active protected graphical terminal run:', file=sys.stderr)
        print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalHandoffReplayQualification.mjs > "$XDG_RUNTIME_DIR/nv-p2-handoff-replay.json"', file=sys.stderr)
        print('When the probe succeeds, return here and press Enter (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Handoff replay checkpoint was not completed.')
        input()
        command = [*ADMIN, 'verify-replay', str(began)]
    elif name == 'socket-wrong-owner':
        print('Stop the protected launcher and press Enter before creating the guest-only wrong-owner socket (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Protected launcher stop checkpoint was not completed.')
        input()
        began = time.time()
        server = subprocess.Popen([*ADMIN, 'wrong-owner'],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True)
        try:
            if not select.select([server.stdout], [], [], 120)[0]: raise RuntimeError('Wrong-owner listener did not start.')
            line = server.stdout.readline(8193)
            if len(line) > 8192: raise RuntimeError('Wrong-owner listener report exceeded its limit.')
            ready = json.loads(line)
            if ready.get('ready') is not True or ready.get('protectedUid') != pwd.getpwnam('nv-protected').pw_uid or ready.get('ownerUid') != pwd.getpwnam('nv-third').pw_uid: raise RuntimeError('Wrong-owner listener report is invalid.')
            print('In the active protected graphical terminal run:', file=sys.stderr)
            print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalSocketIntegrityQualification.mjs --wrong-owner > "$XDG_RUNTIME_DIR/nv-p2-wrong-owner.json"', file=sys.stderr)
            print('Return here and press Enter within 100 seconds.', file=sys.stderr, flush=True)
            if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 100)[0]: raise RuntimeError('Wrong-owner rejection checkpoint was not completed.')
            input()
            checked = subprocess.run([*ADMIN, 'verify-wrong-owner', str(began)], capture_output=True, text=True, timeout=120)
            if checked.returncode or len(checked.stdout) > 8192: raise RuntimeError('Protected wrong-owner report failed verification.')
            value = json.loads(checked.stdout)
            if value.get('passed') is not True or value.get('ownerUid') != ready['ownerUid']: raise RuntimeError('Wrong-owner report did not match the listener.')
            return {'status': 'passed', 'completedAt': timestamp(), 'result': value}
        finally:
            try:
                if server.stdin: server.stdin.write('\n'); server.stdin.close()
            except (BrokenPipeError, OSError): pass
            try: server.wait(timeout=5)
            except subprocess.TimeoutExpired: server.terminate(); server.wait(timeout=5)
    elif name == 'directory-wrong-owner':
        print('Stop the protected launcher and press Enter before substituting the guest runtime directory (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Protected launcher stop checkpoint was not completed.')
        input(); began = time.time(); value = None
        fault = subprocess.Popen([*ADMIN, 'wrong-directory-owner'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True)
        try:
            if not select.select([fault.stdout], [], [], 120)[0]: raise RuntimeError('Wrong-owner directory substitution did not start.')
            line = fault.stdout.readline(8193)
            if len(line) > 8192: raise RuntimeError('Wrong-owner directory report exceeded its limit.')
            ready = json.loads(line)
            protected = pwd.getpwnam('nv-protected').pw_uid; third = pwd.getpwnam('nv-third').pw_uid
            if ready != {'ready': True, 'protectedUid': protected, 'ownerUid': third}: raise RuntimeError('Wrong-owner directory report is invalid.')
            print('In the active protected graphical terminal run:', file=sys.stderr)
            print('umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalSocketIntegrityQualification.mjs --wrong-directory-owner > "$XDG_RUNTIME_DIR/nv-p2-wrong-directory-owner.json"', file=sys.stderr)
            print('When the probe succeeds, return here and press Enter (10-minute limit).', file=sys.stderr, flush=True)
            if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Wrong-owner directory checkpoint was not completed.')
            input()
            checked = subprocess.run([*ADMIN, 'verify-directory-owner', str(began)], capture_output=True, text=True, timeout=120)
            if checked.returncode or len(checked.stdout) > 8192: raise RuntimeError('Protected wrong-owner directory report failed verification.')
            value = json.loads(checked.stdout)
            if value != {'passed': True, 'protectedUid': protected, 'ownerUid': third} or fault.poll() is not None: raise RuntimeError('Wrong-owner directory result is invalid or the fault ended early.')
        finally:
            try:
                if fault.stdin: fault.stdin.write('\n'); fault.stdin.close()
            except (BrokenPipeError, OSError): pass
            try: code = fault.wait(timeout=10)
            except subprocess.TimeoutExpired: fault.terminate(); code = fault.wait(timeout=10)
            if code != 0: raise RuntimeError('Protected runtime directory restoration failed; inspect the guest before continuing.')
        return {'status': 'passed', 'completedAt': timestamp(), 'result': value, 'scope': 'guest wrong-owner runtime directory rejected and original restored'}
    elif name == 'synthetic-adapter':
        command = ['/usr/bin/node', str(SCRIPTS / 'clocked-adapter-integration.mjs')]
    elif name in ('browser-incorrect-audio-configuration', 'browser-missing-synthetic-microphone'):
        mode = 'incorrect-config' if name == 'browser-incorrect-audio-configuration' else 'missing-plugin'
        scenario = name[len('browser-'):]
        if not os.environ.get('NV_P2_RUNTIME_ROOT') or not os.environ.get('NV_P2_WORKSPACE_URL'):
            raise RuntimeError('Set NV_P2_RUNTIME_ROOT and NV_P2_WORKSPACE_URL in the ordinary graphical session.')
        print(f'Stop the protected launcher and press Enter to apply the temporary guest-only {mode} fault (10-minute limit).', file=sys.stderr, flush=True)
        if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Audio fault checkpoint was not completed.')
        input(); began = time.time(); value = None
        fault = subprocess.Popen([*ADMIN, 'audio-fault', mode],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True)
        try:
            if not select.select([fault.stdout], [], [], 120)[0]: raise RuntimeError('The guest audio fault did not start.')
            line = fault.stdout.readline(8193)
            if len(line) > 8192: raise RuntimeError('Audio fault report exceeded its limit.')
            ready = json.loads(line)
            if ready != {'ready': True, 'fault': mode}: raise RuntimeError('Audio fault setup failed.')
            print('In the active protected graphical terminal run:', file=sys.stderr)
            print(f'umask 077; /usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalAudioFaultQualification.mjs {mode} > "$XDG_RUNTIME_DIR/nv-p2-audio-fault.json"', file=sys.stderr)
            print('When the probe succeeds, return here and press Enter (10-minute limit).', file=sys.stderr, flush=True)
            if not sys.stdin.isatty() or not select.select([sys.stdin], [], [], 600)[0]: raise RuntimeError('Installed audio gate checkpoint was not completed.')
            input()
            checked = subprocess.run([*ADMIN, 'verify-audio-fault', str(began), mode], capture_output=True, text=True, timeout=120)
            if checked.returncode or len(checked.stdout) > 8192 or json.loads(checked.stdout).get('passed') is not True: raise RuntimeError('Installed audio gate rejection was not verified.')
            browser = subprocess.run(['/usr/bin/node', str(SCRIPTS / 'browser-campaign.mjs'), scenario], stdout=subprocess.PIPE, stderr=None, text=True, timeout=720)
            if browser.returncode or len(browser.stdout) > 262144 or fault.poll() is not None: raise RuntimeError('The browser fault case failed or the fault ended early.')
            value = json.loads(browser.stdout)
            if not isinstance(value.get('checks'), list): raise RuntimeError('The browser fault report is incomplete.')
            value['checks'].append('installed gate rejected changed configuration' if mode == 'incorrect-config' else 'installed gate rejected missing plugin')
        finally:
            try:
                if fault.stdin: fault.stdin.write('\n'); fault.stdin.close()
            except (BrokenPipeError, OSError): pass
            try: code = fault.wait(timeout=10)
            except subprocess.TimeoutExpired: fault.terminate(); code = fault.wait(timeout=10)
            if code != 0: raise RuntimeError('Guest audio fault restoration failed; inspect the guest before continuing.')
        value['checks'].append('guest audio configuration restored' if mode == 'incorrect-config' else 'guest synthetic plugin restored')
        return {'status': 'passed', 'completedAt': timestamp(), 'result': validate_stage_result(name, value)}
    elif name.startswith('browser-'):
        case = 'success' if name == 'browser-success' else name[len('browser-'):]
        if not os.environ.get('NV_P2_RUNTIME_ROOT') or not os.environ.get('NV_P2_WORKSPACE_URL'):
            raise RuntimeError('Set NV_P2_RUNTIME_ROOT and NV_P2_WORKSPACE_URL in the ordinary graphical session.')
        command = ['/usr/bin/node', str(SCRIPTS / 'browser-campaign.mjs'), case]
    elif name == 'independent-saved-pcm':
        run = previous.get('browser-success', {}).get('result', {})
        root = Path(os.environ.get('NV_P2_RUNTIME_ROOT', '/nonexistent'))
        filename = run.get('file', '')
        if not filename.startswith('p2-qualified-') or '/' in filename or not root.is_absolute(): raise RuntimeError('A previous browser success and its runtime are required.')
        command = ['/usr/bin/python3', '-I', str(SCRIPTS / 'inspect-stereo.py'), str(root / 'Notebook' / filename)]
    elif name == 'evidence-collection':
        # Record a bounded snapshot of prior stages; this stage itself has not yet passed.
        snapshot = directory / 'evidence-campaign-snapshot.json'
        save_text(directory, snapshot.name, json.dumps(report(previous), sort_keys=True) + '\n')
        output = directory / ('evidence-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%f'))
        command = ['/usr/bin/python3', '-I', str(SCRIPTS / 'collect-evidence.py'), str(output), str(snapshot)]
    started = timestamp()
    try:
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=None, text=True, timeout=720)
        if len(result.stdout) > 262144: raise RuntimeError('Stage output exceeded its limit.')
        if result.returncode: raise RuntimeError(f'Stage exited with status {result.returncode}.')
        if name == 'package-build':
            marker = next((line[len('NV_NATIVE_CANDIDATE_RPM '):] for line in result.stdout.splitlines() if line.startswith('NV_NATIVE_CANDIDATE_RPM ')), None)
            value = json.loads(marker or '{}'); package = Path(value.get('packagePath', '/nonexistent'))
            if package.parent != destination or not package.is_file() or value.get('physicalEligible') is not False: raise RuntimeError('Candidate build report is invalid.')
            return {'status': 'passed', 'startedAt': started, 'completedAt': timestamp(), 'packagePath': str(package), 'sha256': hashlib.sha256(package.read_bytes()).hexdigest(), 'scope': 'unsigned candidate build and inspection'}
        if name in ('guest-install', 'clocked-install'):
            return {'status': 'passed', 'startedAt': started, 'completedAt': timestamp(), 'scope': 'guest installation command; deployment review and target qualification remain separate'}
        if name == 'evidence-collection':
            evidence = json.loads((output / 'report.json').read_text())
            if evidence.get('orchestratedCampaign', {}).get('status') != 'imported' or not (output / 'summary.txt').is_file():
                raise RuntimeError('Evidence did not include the campaign snapshot.')
            return {'status': 'passed', 'startedAt': started, 'completedAt': timestamp(), 'reportPath': str(output / 'report.json'), 'scope': 'local, unauthenticated evidence collection'}
        value = validate_stage_result(name, json.loads(result.stdout))
        return {'status': 'passed', 'startedAt': started, 'completedAt': timestamp(), 'result': value}
    except (OSError, subprocess.TimeoutExpired, ValueError, RuntimeError) as error:
        return {'status': 'failed', 'startedAt': started, 'completedAt': timestamp(), 'diagnostic': str(error)}


def invalidate_dependents(name, data):
    # A rebuilt or reconfigured installation changes the basis for all later
    # results. Individual cases are independent except for saved PCM and the
    # consolidated evidence snapshot.
    foundational = ('environment-preflight', 'source-validation', 'package-build', 'guest-install', 'clocked-install', 'session-review')
    if name in foundational:
        dependents = REQUIRED[REQUIRED.index(name) + 1:]
    elif name == 'browser-success':
        dependents = ('independent-saved-pcm', 'evidence-collection')
    elif name != 'evidence-collection':
        dependents = ('evidence-collection',)
    else:
        dependents = ()
    for dependent in dependents:
        if dependent in data:
            data[dependent] = {'status': 'not-executed', 'diagnostic': f'Invalidated when {name} was rerun or skipped.'}


def record_stage(name, directory, data):
    if name not in IMPLEMENTED:
        data[name] = {'status': 'not-executed', 'diagnostic': 'This campaign stage is not implemented.'}
    else:
        previous = dict(data)
        invalidate_dependents(name, data)
        data[name] = {'status': 'not-executed', 'startedAt': timestamp(), 'diagnostic': 'Stage started but has not completed.'}
        save_state(directory, data)
        try: data[name] = run_stage(name, directory, previous)
        except (OSError, RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired) as error: data[name] = {'status': 'failed', 'completedAt': timestamp(), 'diagnostic': str(error)}
    save_state(directory, data)
    return data[name]


def write_report(directory, data):
    summary = report(data)
    save_text(directory, 'report.json', json.dumps(summary, indent=2, sort_keys=True) + '\n')
    lines = [f"INST-021-P2 qualification report: {summary['generatedAt']}", 'Qualification complete: no']
    for label, key in [('Passed', 'passed'), ('Failed', 'failed'), ('Skipped', 'skipped'), ('Not executed', 'notExecuted')]:
        lines.extend(['', f'{label}:', *([f'  - {name}' for name in summary[key]] or ['  - none'])])
    lines.extend(['', 'Some required campaigns remain unimplemented; see report.json for every stage.'])
    save_text(directory, 'summary.txt', '\n'.join(lines) + '\n')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='Private absolute campaign state directory')
    parser.add_argument('action', choices=('init', 'run', 'run-all', 'skip', 'report'))
    parser.add_argument('stage', nargs='?')
    parser.add_argument('--reason', help='Required explanation when recording a skipped stage')
    args = parser.parse_args()
    try:
        directory = state_directory(args.directory, create=args.action == 'init')
        data = load_state(directory)
        if args.action == 'init':
            save_state(directory, data); print(directory / 'stages.json'); return 0
        if args.action in ('run', 'skip'):
            if args.stage not in REQUIRED: raise ValueError('Choose a known stage; see the report.')
            if args.action == 'skip':
                if not args.reason or len(args.reason.strip()) < 3 or len(args.reason) > 256: raise ValueError('A short reason is required to skip a stage.')
                invalidate_dependents(args.stage, data)
                data[args.stage] = {'status': 'skipped', 'completedAt': timestamp(), 'diagnostic': args.reason.strip()}
                save_state(directory, data); print(json.dumps(data[args.stage], sort_keys=True)); return 0
            value = record_stage(args.stage, directory, data); print(json.dumps(value, sort_keys=True)); return 0 if value['status'] == 'passed' else 1
        if args.action == 'run-all':
            if args.stage or args.reason: raise ValueError('run-all does not take a stage or reason.')
            for name in REQUIRED:
                if data.get(name, {}).get('status') == 'passed' and (name != 'session-review' or current_session_review(data[name])): continue
                if data.get(name, {}).get('status') == 'skipped':
                    print(f'Stopped at skipped stage: {name}', file=sys.stderr); write_report(directory, data); return 1
                print(f'Running {name}', file=sys.stderr, flush=True)
                result = record_stage(name, directory, data)
                if result['status'] != 'passed':
                    print(f"Stopped at {name}: {result['status']}", file=sys.stderr); write_report(directory, data); return 1
            write_report(directory, data); return 1  # Qualification cannot be complete while required coverage is unfinished.
        summary = write_report(directory, data)
        print(directory / 'report.json'); print(directory / 'summary.txt')
        return 0 if not summary['failed'] and not summary['skipped'] and not summary['notExecuted'] and summary['qualificationComplete'] else 1
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(str(error), file=sys.stderr); return 2


if __name__ == '__main__':
    sys.exit(main())
