# Verify that guest administrator authorization cannot select arbitrary commands.
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('admin_dispatch', Path(__file__).with_name('admin-dispatch.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class AdminDispatchTest(unittest.TestCase):
    def test_only_fixed_helpers_and_validated_arguments_are_dispatched(self):
        command = module.resolve_action('identity', [], 1001, 1002)
        self.assertEqual(command[:2], ['/usr/bin/python3', '-I'])
        self.assertTrue(command[2].endswith('/identity-campaign.py'))
        self.assertEqual(module.resolve_action('third-http', ['3000'], 1001, 1002)[-1], '3000')
        self.assertEqual(module.resolve_action('impersonate', ['1001', '1002'], 1001, 1002)[-2:], ['1001', '1002'])
        self.assertEqual(module.resolve_action('install', ['/tmp/candidate.rpm', 'a' * 64], 1001, 1002)[-1], 'a' * 64)
        for action, args in [('identity', ['-c', 'arbitrary']), ('third-http', ['65536']),
                             ('impersonate', ['1001', '9999']), ('audio-fault', ['other']),
                             ('install', ['/tmp/../etc/file', 'a' * 64]), ('verify-session', ['1;command']),
                             ('shell', ['/bin/sh'])]:
            with self.subTest(action=action), self.assertRaises(SystemExit):
                module.resolve_action(action, args, 1001, 1002)


if __name__ == '__main__':
    unittest.main()
