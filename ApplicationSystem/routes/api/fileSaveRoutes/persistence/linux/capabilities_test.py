# Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/capabilities_test.py
# This test exercises Linux persistence capability diagnostics with controlled syscall responses. It verifies failure messages without changing the host kernel or weakening the production policy.
import ctypes
import errno
import importlib.util
import pathlib
import unittest

# Load the production capability check without launching a worker.
spec = importlib.util.spec_from_file_location('nodevision_landlock', pathlib.Path(__file__).with_name('landlock.py'))
landlock = importlib.util.module_from_spec(spec)
spec.loader.exec_module(landlock)

class CapabilityDiagnostics(unittest.TestCase):
    def test_supported_and_missing_proc(self):
        landlock.check_capabilities(lambda: 3, True)
        with self.assertRaisesRegex(RuntimeError, 'procfs is unavailable'):
            landlock.check_capabilities(lambda: 3, False)

    def test_old_or_unavailable_landlock(self):
        with self.assertRaisesRegex(RuntimeError, 'ABI 3 or newer'):
            landlock.check_capabilities(lambda: 2, True)
        for code, message in [(errno.ENOSYS, 'unsupported'), (errno.EOPNOTSUPP, 'disabled')]:
            def failed():
                ctypes.set_errno(code)
                return -1
            with self.assertRaisesRegex(RuntimeError, message):
                landlock.check_capabilities(failed, True)

if __name__ == '__main__':
    unittest.main()
