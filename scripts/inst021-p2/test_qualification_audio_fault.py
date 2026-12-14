# Exercise guest audio fault restoration on disposable local files only.
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('audio_fault', Path(__file__).with_name('qualification-audio-fault.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class AudioFaultTest(unittest.TestCase):
    def test_restores_on_success_and_error(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'alsa.conf'; path.write_bytes(module.EXPECTED); path.chmod(0o600)
            with module.altered_config(path, os.getuid()): self.assertEqual(path.read_bytes(), module.FAULT)
            self.assertEqual(path.read_bytes(), module.EXPECTED)
            with self.assertRaisesRegex(ValueError, 'fixture'):
                with module.altered_config(path, os.getuid()): raise ValueError('fixture')
            self.assertEqual(path.read_bytes(), module.EXPECTED)

    def test_does_not_overwrite_concurrent_replacement_or_follow_symlink(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root / 'alsa.conf'; path.write_bytes(module.EXPECTED); path.chmod(0o600)
            with self.assertRaisesRegex(RuntimeError, 'changed by another process'):
                with module.altered_config(path, os.getuid()): path.write_bytes(b'other admin change')
            self.assertEqual(path.read_bytes(), b'other admin change')
            link = root / 'link'; link.symlink_to(path)
            with self.assertRaises(OSError):
                with module.altered_config(link, os.getuid()): pass

    def test_replaced_file_is_never_overwritten(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root / 'alsa.conf'; path.write_bytes(module.EXPECTED); path.chmod(0o600)
            with self.assertRaisesRegex(RuntimeError, 'replaced'):
                with module.altered_config(path, os.getuid()):
                    path.rename(root / 'original'); path.write_bytes(b'replacement')
            self.assertEqual(path.read_bytes(), b'replacement')

    def test_missing_plugin_is_restored_without_replacing_another_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root / 'plugin.so'; path.write_bytes(b'plugin'); path.chmod(0o600)
            inode = path.stat().st_ino
            with self.assertRaisesRegex(ValueError, 'fixture'):
                with module.missing_plugin(path, os.getuid()):
                    self.assertFalse(path.exists()); raise ValueError('fixture')
            self.assertEqual(path.read_bytes(), b'plugin'); self.assertEqual(path.stat().st_ino, inode)
            with self.assertRaisesRegex(RuntimeError, 'manual guest recovery'):
                with module.missing_plugin(path, os.getuid()): path.write_bytes(b'replacement')
            self.assertEqual(path.read_bytes(), b'replacement')

    def test_plugin_links_are_not_moved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root / 'plugin.so'; path.write_bytes(b'plugin'); path.chmod(0o600)
            link = root / 'symlink'; link.symlink_to(path)
            with self.assertRaises(ValueError):
                with module.missing_plugin(link, os.getuid()): pass
            hardlink = root / 'hardlink'; hardlink.hardlink_to(path)
            with self.assertRaises(ValueError):
                with module.missing_plugin(path, os.getuid()): pass
            self.assertEqual(path.read_bytes(), b'plugin')


if __name__ == '__main__':
    unittest.main()
