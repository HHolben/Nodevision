# An audio fault report must identify the expected protected UID and gate check.
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('audio_fault_report', Path(__file__).with_name('verify-audio-fault-report.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class AudioFaultReportTest(unittest.TestCase):
    def test_requires_the_installed_gate_check(self):
        value = {'campaign': 'qualification-audio-fault', 'passed': True, 'protectedUid': 1001, 'mode': 'incorrect-config', 'checks': [module.CHECKS['incorrect-config']]}
        self.assertTrue(module.validate(value, 1001, 'incorrect-config'))
        self.assertFalse(module.validate(value, 1002, 'incorrect-config'))
        self.assertFalse(module.validate(value, 1001, 'missing-plugin'))
        self.assertFalse(module.validate({**value, 'checks': []}, 1001, 'incorrect-config'))
        self.assertFalse(module.validate(None, 1001, 'incorrect-config'))


if __name__ == '__main__':
    unittest.main()
