# Nodevision/scripts/inst021-p2/test_collect_evidence.py
# Ensure missing, malformed and untrusted evidence cannot become passing results.
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('collector', Path(__file__).with_name('collect-evidence.py'))
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)

class EvidenceTest(unittest.TestCase):
    def test_reports_and_symlinks(self):
        with tempfile.TemporaryDirectory() as directory:
            result = Path(directory) / 'result.json'
            self.assertEqual(collector.result_file(result)['status'], 'not-executed')
            result.write_text(json.dumps({'passed': True, 'p2Complete': False, 'secret': 'do not retain'}))
            parsed = collector.result_file(result)
            self.assertEqual(parsed['status'], 'passed')
            self.assertNotIn('secret', parsed['reportedResult'])
            self.assertFalse(parsed['authenticated'])
            link = Path(directory) / 'link.json'; link.symlink_to(result)
            self.assertEqual(collector.result_file(link)['status'], 'failed')
            result.write_text('not JSON')
            self.assertEqual(collector.result_file(result)['status'], 'failed')
            result.write_text('{}')
            self.assertEqual(collector.result_file(result)['status'], 'not-executed')
            result.write_text('{"status":"skipped","passed":false}')
            self.assertEqual(collector.result_file(result)['status'], 'skipped')
            result.write_text('{"status":"skipped","passed":true}')
            self.assertEqual(collector.result_file(result)['status'], 'failed')

    def test_required_campaigns_cannot_be_inferred_from_partial_reports(self):
        report = collector.collect()
        self.assertFalse(report['qualificationComplete'])
        self.assertIn('full_real_uid_campaign', report['unexecutedStages'])
        self.assertIn('installed_chromium_success', report['unexecutedStages'])
        self.assertEqual(report['requiredCampaigns']['synthetic_portaudio_integration']['status'], 'not-executed')
        self.assertTrue(report['collectedAt'])

    def test_campaign_snapshot_imports_only_statuses(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'campaign.json'
            path.write_text(json.dumps({'schema': 'inst021-p2-campaign-v1', 'stages': {
                'browser-success': {'status': 'passed', 'secret': 'not retained'},
                'identity-full': {'status': 'not-executed'}}}))
            path.chmod(0o600)
            result = collector.campaign_file(path)
            self.assertEqual(result['stages'], {'browser-success': 'passed', 'identity-full': 'not-executed'})
            self.assertFalse(result['authenticated'])
            self.assertNotIn('secret', json.dumps(result))
            path.chmod(0o644)
            self.assertEqual(collector.campaign_file(path)['status'], 'failed')
            path.chmod(0o600)
            path.write_text(json.dumps({'schema': 'inst021-p2-campaign-v1', 'stages': {'x': {'status': 'invented'}}}))
            self.assertEqual(collector.campaign_file(path)['status'], 'failed')

if __name__ == '__main__':
    unittest.main()
