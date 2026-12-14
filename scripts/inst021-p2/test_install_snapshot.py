# Test the installer's exact RPM snapshot code without running an installation.
import hashlib
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

script = Path(__file__).with_name('install-local-dev.sh').read_text()
START = '/usr/bin/python3 -I - "$rpm_path" "$temporary/candidate.rpm" "$reviewed_hash" <<\'PY\'\n'
SNAPSHOT = script.split(START, 1)[1].split('\nPY\n', 1)[0]


class InstallSnapshotTest(unittest.TestCase):
    def test_only_the_reviewed_regular_file_can_be_copied(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); source = root / 'candidate.rpm'; source.write_bytes(b'disposable candidate')
            digest = hashlib.sha256(source.read_bytes()).hexdigest()
            def run(candidate, name, expected):
                return subprocess.run([sys.executable, '-I', '-', str(candidate), str(root / name), expected], input=SNAPSHOT, text=True, capture_output=True)
            self.assertEqual(run(source, 'good.rpm', digest).returncode, 0)
            self.assertEqual((root / 'good.rpm').read_bytes(), source.read_bytes())
            self.assertNotEqual(run(source, 'wrong.rpm', '0' * 64).returncode, 0)
            link = root / 'link.rpm'; link.symlink_to(source)
            self.assertNotEqual(run(link, 'linked.rpm', digest).returncode, 0)
            hardlink = root / 'hardlink.rpm'; hardlink.hardlink_to(source)
            self.assertNotEqual(run(source, 'hardlinked.rpm', digest).returncode, 0)


if __name__ == '__main__':
    unittest.main()
