# Check substitution preserves the original inode and refuses unsafe cleanup.
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('directory_fault', Path(__file__).with_name('wrong-owner-directory.py'))
fault = importlib.util.module_from_spec(spec); spec.loader.exec_module(fault)
spec = importlib.util.spec_from_file_location('directory_report', Path(__file__).with_name('verify-directory-owner-report.py'))
report = importlib.util.module_from_spec(spec); spec.loader.exec_module(report)


class WrongOwnerDirectoryTest(unittest.TestCase):
    def test_restores_original_contents_and_inode_even_on_error(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp) / 'private'; directory.mkdir(mode=0o700)
            (directory / 'review').write_bytes(b'original')
            before = directory.stat()
            with self.assertRaisesRegex(RuntimeError, 'test exception'):
                with fault.substituted_directory(directory, os.getuid(), os.getuid()):
                    self.assertEqual(list(directory.iterdir()), [])
                    raise RuntimeError('test exception')
            self.assertEqual((directory.stat().st_dev, directory.stat().st_ino), (before.st_dev, before.st_ino))
            self.assertEqual((directory / 'review').read_bytes(), b'original')

    def test_does_not_remove_a_nonempty_substitute(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp) / 'private'; directory.mkdir(mode=0o700)
            with self.assertRaises(OSError):
                with fault.substituted_directory(directory, os.getuid(), os.getuid()):
                    (directory / 'new').write_text('do not remove')
            self.assertEqual((directory / 'new').read_text(), 'do not remove')
            self.assertEqual(len(list(Path(temp).glob('private.nv-p2-held-*'))), 1)

    def test_report_requires_both_expected_real_identities(self):
        value = {'campaign': 'protected-directory-wrong-owner', 'passed': True, 'protectedUid': 1200, 'ownerUid': 1300}
        self.assertTrue(report.validate(value, 1200, 1300))
        self.assertFalse(report.validate(value, 1200, 1301))
        self.assertFalse(report.validate({**value, 'extra': True}, 1200, 1300))


if __name__ == '__main__':
    unittest.main()
