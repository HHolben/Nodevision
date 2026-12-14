# Session evidence must be current, identify the correct users and use guest audio.
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('session_report', Path(__file__).with_name('verify-session-report.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SessionReportTest(unittest.TestCase):
    def test_rejects_expired_or_mismatched_reports(self):
        report = {'campaign': 'protected-session-review', 'passed': True, 'protectedUid': 1001,
                  'ordinaryUid': 1002, 'protectedPid': 4321, 'expiresAt': 200000, 'qualificationAudio': True}
        self.assertTrue(module.valid_report(report, 1001, 1002, 100))
        self.assertFalse(module.valid_report(report, 1002, 1001, 100))
        self.assertFalse(module.valid_report(report, 1001, 1002, 200))
        self.assertFalse(module.valid_report({**report, 'qualificationAudio': False}, 1001, 1002, 100))
        self.assertFalse(module.valid_report({**report, 'protectedPid': True}, 1001, 1002, 100))
        self.assertFalse(module.valid_report(None, 1001, 1002, 100))


if __name__ == '__main__':
    unittest.main()
