# Ensure incomplete or wrong-identity protected reports do not become passes.
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('socket_report', Path(__file__).with_name('verify-socket-integrity-report.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SocketReportTest(unittest.TestCase):
    def test_requires_every_check_and_the_expected_uid(self):
        report = {'campaign': 'protected-socket-integrity', 'passed': True, 'protectedUid': 1234, 'checks': module.CHECKS[:]}
        self.assertTrue(module.validate(report, 1234))
        self.assertFalse(module.validate(report, 1235))
        report['checks'].pop()
        self.assertFalse(module.validate(report, 1234))
        report['passed'] = False
        self.assertFalse(module.validate(report, 1234))


if __name__ == '__main__':
    unittest.main()
