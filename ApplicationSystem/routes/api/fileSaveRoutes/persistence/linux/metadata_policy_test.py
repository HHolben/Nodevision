# Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata_policy_test.py
# Deterministic simulated kernel behavior does not establish host filesystem support.
import errno
import importlib.util
import pathlib
import sys
sys.dont_write_bytecode = True
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('metadata', pathlib.Path(__file__).with_name('metadata.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class MetadataPolicyTest(unittest.TestCase):
    def test_unsupported_enumeration_is_distinct_from_denied(self):
        with patch.object(m.os, 'listxattr', side_effect=OSError(errno.ENOTSUP, 'unsupported')):
            self.assertIsNone(m.attributes(3))
            m.apply(3, None)
            with self.assertRaises(m.MetadataError) as caught:
                m.apply(3, {'user.required': 'eA=='})
            self.assertEqual(caught.exception.category, 'unsupported_filesystem')
        with patch.object(m.os, 'listxattr', side_effect=OSError(errno.EACCES, 'denied')):
            with self.assertRaises(m.MetadataError) as caught:
                m.attributes(3)
            self.assertEqual((caught.exception.operation, caught.exception.category, caught.exception.error.errno), ('listxattr', 'xattr_enumeration', errno.EACCES))

    def test_read_and_copy_failures_are_classified(self):
        with patch.object(m.os, 'listxattr', return_value=['user.private']), patch.object(m.os, 'getxattr', side_effect=OSError(errno.EACCES, 'denied')):
            with self.assertRaises(m.MetadataError) as caught:
                m.attributes(3)
            self.assertEqual((caught.exception.operation, caught.exception.category), ('getxattr', 'xattr'))
        with patch.object(m, 'attributes', return_value={}), patch.object(m.os, 'setxattr', side_effect=OSError(errno.EOPNOTSUPP, 'unsupported')):
            for name, kind in [('user.fixture', 'xattr'), ('system.posix_acl_access', 'acl')]:
                with self.assertRaises(m.MetadataError) as caught:
                    m.apply(3, {name: 'eA=='})
                self.assertEqual((caught.exception.operation, caught.exception.category, caught.exception.error.errno), ('setxattr', kind, errno.EOPNOTSUPP))

    def test_inherited_label_must_match_and_is_never_set(self):
        with patch.object(m, 'attributes', return_value={'security.selinux': 'bGFiZWw='}), patch.object(m.os, 'setxattr') as setter:
            m.apply(3, {'security.selinux': 'bGFiZWw='})
            setter.assert_not_called()
            with self.assertRaises(m.MetadataError) as caught:
                m.apply(3, {'security.selinux': 'b3RoZXI='})
            self.assertEqual((caught.exception.operation, caught.exception.category), ('verify_inherited_label', 'security_label'))
            setter.assert_not_called()

    def test_unreadable_selinux_label_is_not_ignored(self):
        with patch.object(m.os, 'listxattr', return_value=['security.selinux']), patch.object(m.os, 'getxattr', side_effect=OSError(errno.EACCES, 'denied')):
            with self.assertRaises(m.MetadataError) as caught:
                m.attributes(3)
            self.assertEqual((caught.exception.operation, caught.exception.category, caught.exception.error.errno), ('getxattr', 'security_label', errno.EACCES))

    def test_inherited_acl_is_removed_when_original_lacks_it(self):
        inherited = {'system.posix_acl_access': 'eA=='}
        with patch.object(m, 'attributes', side_effect=[inherited, {}]), patch.object(m.os, 'removexattr') as remove:
            m.apply(3, {})
            remove.assert_called_once_with(3, 'system.posix_acl_access')

    def test_verification_and_unknown_namespace_fail_closed(self):
        with patch.object(m, 'attributes', side_effect=[{}, {}]), patch.object(m.os, 'setxattr'):
            with self.assertRaises(m.MetadataError) as caught:
                m.apply(3, {'user.fixture': 'eA=='})
            self.assertEqual(caught.exception.category, 'metadata_mismatch')
        with patch.object(m.os, 'listxattr', return_value=['security.other']):
            with self.assertRaises(m.MetadataError) as caught:
                m.attributes(3)
            self.assertEqual(caught.exception.category, 'unsupported_metadata')

if __name__ == '__main__':
    unittest.main()
