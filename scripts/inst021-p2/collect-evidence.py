#!/usr/bin/python3
# Nodevision/scripts/inst021-p2/collect-evidence.py
# Collect bounded, non-audio observations and existing campaign results.
import json
import os
import pwd
import stat
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

PACKAGE = 'nodevision-instrumentation-physical-native-candidate'
UNITS = ['nodevision-instrumentation-physical.service', 'nodevision-instrumentation-native.socket']
CASES = {
    'identity': Path('/tmp/inst021-identity-result.json'),
    'synthetic_audio': Path('/tmp/inst021-synthetic-result.json'),
    'chromium': Path('/tmp/inst021-browser-result.json'),
    'session': Path('/tmp/inst021-session-result.json'),
}
REMAINING = ('full_real_uid_campaign', 'endpoint_impersonation', 'session_transition_campaign',
             'synthetic_portaudio_integration', 'installed_chromium_success', 'chromium_negative_cases',
             'independent_saved_pcm', 'fedora_installation_lifecycle', 'selinux_qualification')

def command(args, timeout=15):
    try:
        env = {'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LANG': 'C'}
        runtime = f'/run/user/{os.getuid()}'
        if os.environ.get('XDG_RUNTIME_DIR') == runtime and os.environ.get('DBUS_SESSION_BUS_ADDRESS') == f'unix:path={runtime}/bus':
            env.update(XDG_RUNTIME_DIR=runtime, DBUS_SESSION_BUS_ADDRESS=f'unix:path={runtime}/bus')
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout, env=env)
        return {'exitCode': result.returncode, 'output': result.stdout[:12000], 'error': result.stderr[:2000]}
    except (OSError, subprocess.TimeoutExpired) as error:
        return {'exitCode': None, 'error': str(error)}

def metadata(path):
    try:
        info = path.lstat()
        return {'exists': True, 'uid': info.st_uid, 'gid': info.st_gid, 'mode': oct(stat.S_IMODE(info.st_mode)),
                'type': 'socket' if stat.S_ISSOCK(info.st_mode) else 'directory' if stat.S_ISDIR(info.st_mode) else 'other'}
    except FileNotFoundError:
        return {'exists': False}
    except OSError as error:
        return {'exists': None, 'error': str(error)}

def result_file(path):
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            info = os.fstat(descriptor)
            if not stat.S_ISREG(info.st_mode) or info.st_uid not in (0, os.getuid()) or info.st_size > 262144:
                return {'status': 'failed', 'diagnostic': 'Result must be a small regular file owned by the collector or root.'}
            data = json.loads(os.read(descriptor, 262145))
        finally:
            os.close(descriptor)
        if not isinstance(data, dict):
            raise ValueError('Expected a JSON object')
        # This is a reported result, not an independently authenticated attestation.
        declared = data.get('status')
        if declared in ('skipped', 'not-executed', 'failed') and data.get('passed') is True:
            return {'status': 'failed', 'diagnostic': 'Contradictory campaign result.', 'authenticated': False}
        if declared in ('skipped', 'not-executed'):
            status = declared
        elif declared == 'failed':
            status = 'failed'
        else:
            status = 'passed' if data.get('passed') is True else 'failed' if data.get('passed') is False else 'not-executed'
        return {'status': status, 'reportedResult': {key: data[key] for key in ('passed', 'p2Complete', 'physicalAcceptance') if isinstance(data.get(key), bool)}, 'authenticated': False}
    except FileNotFoundError:
        return {'status': 'not-executed', 'diagnostic': 'Result file absent.'}
    except (OSError, ValueError, json.JSONDecodeError) as error:
        return {'status': 'failed', 'diagnostic': str(error)}

def campaign_file(path):
    """Import only stage statuses; local reports are observations, not attestations."""
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077
                    or info.st_nlink != 1 or info.st_size > 262144):
                raise ValueError('Campaign report must be a private, caller-owned regular file.')
            data = json.load(stream)
        if data.get('schema') != 'inst021-p2-campaign-v1' or not isinstance(data.get('stages'), dict):
            raise ValueError('Invalid campaign report.')
        stages = {}
        for name, value in data['stages'].items():
            if (not isinstance(name, str) or len(name) > 128 or not isinstance(value, dict)
                    or value.get('status') not in ('passed', 'failed', 'skipped', 'not-executed')):
                raise ValueError('Invalid campaign stage.')
            stages[name] = value['status']
        return {'status': 'imported', 'authenticated': False, 'stages': stages}
    except (OSError, ValueError, AttributeError) as error:
        return {'status': 'failed', 'authenticated': False, 'diagnostic': str(error)}

def collect(campaign_path=None):
    release = {}
    try:
        for line in Path('/etc/os-release').read_text().splitlines():
            if line.startswith(('ID=', 'VERSION_ID=', 'PRETTY_NAME=')):
                key, value = line.split('=', 1); release[key] = value.strip('"')
    except OSError:
        pass
    identities = {}
    for name in ('nv-workspace', 'nv-protected', 'nv-third'):
        try:
            entry = pwd.getpwnam(name)
            runtime = Path('/run/user') / str(entry.pw_uid)
            identities[name] = {'uid': entry.pw_uid, 'runtime': metadata(runtime),
                                'privateDirectory': metadata(runtime / 'nodevision-instrumentation'),
                                'nativeSocket': metadata(runtime / 'nodevision-instrumentation/native-acquisition.sock')}
        except KeyError:
            identities[name] = {'status': 'not-executed', 'diagnostic': 'Identity absent.'}
    services = {}
    for unit in UNITS:
        # Do not capture journal messages: they can include user labels or paths.
        services[unit] = command(['/usr/bin/systemctl', '--user', 'show', unit, '--property=LoadState,ActiveState,SubState,MainPID'])
    campaigns = {name: result_file(path) for name, path in CASES.items()}
    # These are separate requirements, not aliases for the partial reports.
    required = {name: {'status': 'not-executed', 'diagnostic': 'No complete campaign result is implemented.'} for name in REMAINING}
    return {
        'schema': 'inst021-p2-evidence-v1', 'qualificationComplete': False,
        'collectedAt': datetime.now(timezone.utc).isoformat(),
        'system': {'osRelease': release, 'kernel': command(['/usr/bin/uname', '-r']), 'selinux': command(['/usr/sbin/getenforce'])},
        'package': {'version': command(['/usr/bin/rpm', '-q', PACKAGE]), 'integrity': command(['/usr/bin/rpm', '-V', PACKAGE])},
        'identities': identities, 'services': services,
        'campaigns': campaigns, 'requiredCampaigns': required,
        'orchestratedCampaign': campaign_file(campaign_path) if campaign_path else {'status': 'not-executed'},
        'failedStages': [name for name, item in campaigns.items() if item['status'] == 'failed'],
        'skippedStages': [name for name, item in campaigns.items() if item['status'] == 'skipped'],
        'unexecutedStages': [name for name, item in campaigns.items() if item['status'] == 'not-executed'] + list(required),
        'unsatisfiedPrerequisites': ['Complete and run the required campaigns in a disposable Fedora guest.',
                                     'Run the implemented clocked PortAudio endpoint through the installed guest workflow.',
                                     'Complete the independently reviewed protected deployment and device binding.'],
        'limitations': ['Campaign reports are not signed attestations.', 'Missing results are not passes.',
                        'Service status is for the invoking user.', 'No journal messages, audio or Notebook files are collected.']}

def main():
    if len(sys.argv) not in (2, 3) or not Path(sys.argv[1]).is_absolute() or (len(sys.argv) == 3 and not Path(sys.argv[2]).is_absolute()):
        raise SystemExit('Usage: collect-evidence.py NEW_ABSOLUTE_OUTPUT_DIRECTORY [ABSOLUTE_CAMPAIGN_REPORT]')
    output = Path(sys.argv[1])
    output.mkdir(mode=0o700)
    descriptor = os.open(output / 'report.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    report = collect(Path(sys.argv[2]) if len(sys.argv) == 3 else None)
    with os.fdopen(descriptor, 'w') as stream:
        json.dump(report, stream, indent=2, sort_keys=True)
        stream.write('\n')
    descriptor = os.open(output / 'summary.txt', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w') as stream:
        stream.write(f"INST-021-P2 evidence collected {report['collectedAt']}\nQualification complete: no\n")
        for label, key in [('Failed', 'failedStages'), ('Skipped', 'skippedStages'), ('Not executed', 'unexecutedStages'), ('Unsatisfied prerequisites', 'unsatisfiedPrerequisites')]:
            stream.write(f"\n{label}:\n")
            for item in report[key]:
                stream.write(f'  - {item}\n')
            if not report[key]:
                stream.write('  - none reported\n')
        stream.write('\nImported campaign results are unauthenticated partial reports; see report.json.\n')
    print(output / 'report.json')

if __name__ == '__main__':
    main()
