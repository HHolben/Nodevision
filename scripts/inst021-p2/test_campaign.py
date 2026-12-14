# Verify resumable reporting never converts incomplete coverage into a pass.
import importlib.util
import contextlib
import io
import json
import subprocess
import sys
import time
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('campaign', Path(__file__).with_name('campaign.py'))
campaign = importlib.util.module_from_spec(spec); spec.loader.exec_module(campaign)


class CampaignTest(unittest.TestCase):
    def test_missing_and_skipped_stages_are_never_completion(self):
        result = campaign.report({'synthetic-adapter': {'status': 'passed'}, 'browser-success': {'status': 'skipped'}})
        self.assertFalse(result['qualificationComplete'])
        self.assertIn('synthetic-adapter', result['passed'])
        self.assertIn('browser-success', result['skipped'])
        self.assertIn('identity-full', result['notExecuted'])
        self.assertIn('browser-negative-remaining', result['notExecuted'])
        self.assertNotIn('browser-lock-during-approval', campaign.IMPLEMENTED)

    def test_state_round_trip_and_unimplemented_stage(self):
        with tempfile.TemporaryDirectory() as directory:
            state = campaign.state_directory(Path(directory) / 'state', create=True)
            campaign.save_state(state, {'synthetic-adapter': {'status': 'passed'}})
            self.assertEqual(campaign.load_state(state)['synthetic-adapter']['status'], 'passed')
            with patch.object(campaign, 'guest_required'):
                with self.assertRaisesRegex(RuntimeError, 'not implemented'):
                    campaign.run_stage('identity-full', state, {})
            campaign.save_text(state, 'report.json', json.dumps(campaign.report(campaign.load_state(state))))
            self.assertFalse(json.loads((state / 'report.json').read_text())['qualificationComplete'])

    def test_expired_session_review_is_not_reported_current(self):
        state = {'session-review': {'status': 'passed', 'result': {'expiresAt': 1}}}
        self.assertIn('session-review', campaign.report(state)['failed'])
        state['session-review']['result']['expiresAt'] = int(time.time() * 1000) + 60000
        self.assertIn('session-review', campaign.report(state)['passed'])
        del state['session-review']['result']['expiresAt']
        self.assertIn('session-review', campaign.report(state)['failed'])

    def test_stage_results_require_measured_and_cleanup_evidence(self):
        synthetic = {'passed': True, 'stereoFrames': 240000, 'sampleRate': 48000, 'channels': 2,
                     'runs': [5.2, 5.3], 'monoFrames': 48000, 'stoppedFrames': 24500,
                     'cancellation': 'passed', 'unsupportedFormats': 'rejected', 'workerFailure': 'rejected',
                     'peakNodeRssBytes': 100000000, 'peakWorkerRssBytes': 28000000}
        self.assertIs(campaign.validate_stage_result('synthetic-adapter', synthetic), synthetic)
        with self.assertRaises(ValueError): campaign.validate_stage_result('synthetic-adapter', {**synthetic, 'runs': [0.22, 5.2]})
        with self.assertRaises(ValueError): campaign.validate_stage_result('synthetic-adapter', {**synthetic, 'peakWorkerRssBytes': True})
        with self.assertRaises(ValueError): campaign.validate_stage_result('browser-success', {'passed': True})
        negative = {'passed': True, 'scenario': 'document-switch', 'checks': ['stored WAV preserved']}
        with self.assertRaises(ValueError): campaign.validate_stage_result('browser-document-switch', negative)
        negative['checks'].append('terminal request and unavailable result')
        self.assertIs(campaign.validate_stage_result('browser-document-switch', negative), negative)
        interrupted = {'passed': True, 'scenario': 'workspace-interruption', 'checks': ['stored WAV preserved']}
        with self.assertRaises(ValueError): campaign.validate_stage_result('browser-workspace-interruption', interrupted)
        interrupted['checks'].append('workspace listener unavailable')
        self.assertIs(campaign.validate_stage_result('browser-workspace-interruption', interrupted), interrupted)
        fault = {'passed': True, 'scenario': 'incorrect-audio-configuration', 'checks': ['stored WAV preserved']}
        with self.assertRaises(ValueError): campaign.validate_stage_result('browser-incorrect-audio-configuration', fault)
        fault['checks'].extend(['installed gate rejected changed configuration', 'guest audio configuration restored'])
        self.assertIs(campaign.validate_stage_result('browser-incorrect-audio-configuration', fault), fault)
        missing = {'passed': True, 'scenario': 'missing-synthetic-microphone', 'checks': ['stored WAV preserved']}
        with self.assertRaises(ValueError): campaign.validate_stage_result('browser-missing-synthetic-microphone', missing)
        missing['checks'].extend(['installed gate rejected missing plugin', 'guest synthetic plugin restored'])
        self.assertIs(campaign.validate_stage_result('browser-missing-synthetic-microphone', missing), missing)

    def test_explicit_skip_requires_a_reason_and_is_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            state = campaign.state_directory(Path(directory) / 'state', create=True)
            script = str(Path(__file__).with_name('campaign.py'))
            missing = subprocess.run([sys.executable, script, str(state), 'skip', 'browser-success'], capture_output=True)
            self.assertNotEqual(missing.returncode, 0)
            recorded = subprocess.run([sys.executable, script, str(state), 'skip', 'browser-success', '--reason', 'Awaiting guest'], capture_output=True)
            self.assertEqual(recorded.returncode, 0, recorded.stderr)
            result = campaign.report(campaign.load_state(state))
            self.assertIn('browser-success', result['skipped'])
            self.assertFalse(result['qualificationComplete'])

    def test_run_all_resumes_and_stops_before_unimplemented_stage(self):
        with tempfile.TemporaryDirectory() as directory:
            state = campaign.state_directory(Path(directory) / 'state', create=True)
            campaign.save_state(state, {'environment-preflight': {'status': 'passed'}})
            calls = []
            def run(name, directory, previous):
                calls.append(name)
                return {'status': 'passed'}
            with patch.object(campaign, 'REQUIRED', ('environment-preflight', 'source-validation', 'session-review')), \
                 patch.object(campaign, 'IMPLEMENTED', ('environment-preflight', 'source-validation')), \
                 patch.object(campaign, 'run_stage', side_effect=run), \
                 patch.object(sys, 'argv', ['campaign.py', str(state), 'run-all']), \
                 contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(campaign.main(), 1)
                self.assertEqual(calls, ['source-validation'])
                saved = campaign.load_state(state)
                self.assertEqual(saved['session-review']['status'], 'not-executed')
                self.assertIn('session-review', json.loads((state / 'report.json').read_text())['notExecuted'])

    def test_rerunning_a_stage_invalidates_dependent_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            state = campaign.state_directory(Path(directory) / 'state', create=True)
            data = {name: {'status': 'passed'} for name in ('browser-success', 'browser-editor-closure', 'independent-saved-pcm', 'evidence-collection')}
            with patch.object(campaign, 'run_stage', return_value={'status': 'failed'}):
                campaign.record_stage('browser-success', state, data)
            self.assertEqual(data['browser-success']['status'], 'failed')
            self.assertEqual(data['browser-editor-closure']['status'], 'passed')
            self.assertEqual(data['independent-saved-pcm']['status'], 'not-executed')
            self.assertEqual(data['evidence-collection']['status'], 'not-executed')
            self.assertEqual(campaign.load_state(state), data)
            campaign.invalidate_dependents('package-build', data)
            self.assertEqual(data['browser-editor-closure']['status'], 'not-executed')

    def test_audio_fault_is_stopped_when_browser_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            for stage, mode in [('browser-incorrect-audio-configuration', 'incorrect-config'), ('browser-missing-synthetic-microphone', 'missing-plugin')]:
                with self.subTest(stage=stage):
                    fault = Mock(); fault.stdin = io.StringIO()
                    fault.stdout = io.StringIO(json.dumps({'ready': True, 'fault': mode}) + '\n')
                    fault.poll.return_value = None; fault.wait.return_value = 0
                    checked = subprocess.CompletedProcess([], 0, stdout='{"passed":true}', stderr='')
                    browser = subprocess.CompletedProcess([], 1, stdout='', stderr='')
                    terminal = Mock(); terminal.isatty.return_value = True
                    with patch.object(campaign, 'guest_required'), patch.object(campaign, 'validate_root_helpers'), patch.object(campaign, 'require_admin_challenge'), patch.object(campaign.select, 'select', return_value=([terminal], [], [])), \
                         patch.object(campaign.subprocess, 'Popen', return_value=fault), patch.object(campaign.subprocess, 'run', side_effect=[checked, browser]), \
                         patch.dict(campaign.os.environ, {'NV_P2_RUNTIME_ROOT': '/tmp/nv-p2-workspace-test', 'NV_P2_WORKSPACE_URL': 'http://127.0.0.1:3000/'}), \
                         patch.object(sys, 'stdin', terminal), patch('builtins.input', return_value=''), contextlib.redirect_stderr(io.StringIO()):
                        with self.assertRaisesRegex(RuntimeError, 'browser fault case failed'):
                            campaign.run_stage(stage, Path(directory), {})
                    fault.wait.assert_called_once_with(timeout=10)

    def test_wrong_owner_directory_is_restored_when_report_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            fault = Mock(); fault.stdin = io.StringIO()
            fault.stdout = io.StringIO(json.dumps({'ready': True, 'protectedUid': 1002, 'ownerUid': 1003}) + '\n')
            fault.poll.return_value = None; fault.wait.return_value = 0
            terminal = Mock(); terminal.isatty.return_value = True
            identity = lambda name: Mock(pw_uid={'nv-protected': 1002, 'nv-third': 1003}[name])
            with patch.object(campaign, 'guest_required'), patch.object(campaign, 'validate_root_helpers'), patch.object(campaign, 'require_admin_challenge'), \
                 patch.object(campaign.pwd, 'getpwnam', side_effect=identity), patch.object(campaign.select, 'select', return_value=([terminal], [], [])), \
                 patch.object(campaign.subprocess, 'Popen', return_value=fault), patch.object(campaign.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, stdout='', stderr='')), \
                 patch.object(sys, 'stdin', terminal), patch('builtins.input', return_value=''), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaisesRegex(RuntimeError, 'report failed verification'):
                    campaign.run_stage('directory-wrong-owner', Path(directory), {})
            fault.wait.assert_called_once_with(timeout=10)

    def test_guest_setup_installs_the_exact_privileged_helpers(self):
        setup = Path(__file__).with_name('guest-setup.sh').read_text()
        lines = [line for line in setup.splitlines() if line.startswith('for helper in ')]
        self.assertEqual(len(lines), 2)
        for line in lines:
            installed = line.removeprefix('for helper in ').removesuffix('; do').split()
            self.assertEqual(set(installed), set(campaign.HELPERS))

    def test_admin_action_requires_interaction(self):
        for code in (0, 1, 2, 3, 126, 127):
            with self.subTest(code=code), patch.object(campaign.subprocess, 'run', return_value=subprocess.CompletedProcess([], code)) as run:
                if code == 2:
                    campaign.require_admin_challenge()
                else:
                    with self.assertRaisesRegex(RuntimeError, 'interactive authorization'):
                        campaign.require_admin_challenge()
                command = run.call_args.args[0]
                self.assertIn('org.nodevision.p2.dispatch', command)
                self.assertIn(str(campaign.ROOT_HELPERS / 'admin-dispatch.py'), command)

    def test_policy_selects_dispatcher_and_requires_admin(self):
        import xml.etree.ElementTree as ET
        root = ET.parse(Path(__file__).with_name('org.nodevision.p2.policy')).getroot()
        action = root.find("action[@id='org.nodevision.p2.dispatch']")
        self.assertIsNotNone(action)
        self.assertEqual([action.findtext('defaults/' + name) for name in ('allow_any', 'allow_inactive', 'allow_active')], ['auth_admin'] * 3)
        self.assertEqual(action.find("annotate[@key='org.freedesktop.policykit.exec.path']").text, str(campaign.ROOT_HELPERS / 'admin-dispatch.py'))


if __name__ == '__main__':
    unittest.main()
