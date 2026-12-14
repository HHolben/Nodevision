# A replay stage must report both rejection and subsequent recovery.
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('replay_report', Path(__file__).with_name('verify-handoff-replay-report.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ReplayReportTest(unittest.TestCase):
    def test_requires_correct_identities_and_every_check(self):
        value = {'campaign': 'handoff-sequence-replay', 'passed': True, 'protectedUid': 1001, 'ordinaryUid': 1002, 'checks': module.CHECKS[:]}
        self.assertTrue(module.validate(value, 1001, 1002))
        self.assertFalse(module.validate(value, 1002, 1001))
        value['checks'].pop()
        self.assertFalse(module.validate(value, 1001, 1002))
        self.assertFalse(module.validate(None, 1001, 1002))


if __name__ == '__main__':
    unittest.main()
