"""Exercise the Linux peer-credential helper using a disposable socket pair."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import unittest


@unittest.skipUnless(sys.platform == 'linux', 'Linux SO_PEERCRED required')
class LinuxSocketPeerTest(unittest.TestCase):
    def test_inherited_socket_reports_kernel_credentials(self):
        first, second = socket.socketpair()
        try:
            helper = Path(__file__).with_name('LinuxSocketPeer.py')
            result = subprocess.run([sys.executable, str(helper)], stdin=second, stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, check=True, timeout=5)
            self.assertEqual(json.loads(result.stdout), {'pid': os.getpid(), 'uid': os.getuid(), 'gid': os.getgid()})
        finally:
            first.close()
            second.close()

    def test_non_socket_is_rejected(self):
        helper = Path(__file__).with_name('LinuxSocketPeer.py')
        result = subprocess.run([sys.executable, str(helper)], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=5)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b'')


if __name__ == '__main__':
    unittest.main()
