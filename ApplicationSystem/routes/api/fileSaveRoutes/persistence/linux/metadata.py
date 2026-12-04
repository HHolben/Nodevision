# Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata.py
# Inspect metadata through an inherited descriptor; never disclose attribute values in errors.
import base64
import errno
import json
import os
import sys

class MetadataError(Exception):
    def __init__(self, operation, category, error=None):
        self.operation, self.category, self.error = operation, category, error

def category(name):
    if name == 'system.posix_acl_access':
        return 'acl'
    if name == 'security.selinux':
        return 'security_label'
    if name.startswith('user.'):
        return 'xattr'
    return 'unsupported_metadata'

def invoke(operation, kind, function, *args):
    try:
        return function(*args)
    except OSError as error:
        raise MetadataError(operation, kind, error) from error

def attributes(fd):
    try:
        names = os.listxattr(fd)
    except OSError as error:
        if error.errno in (errno.ENOTSUP, errno.EOPNOTSUPP):
            return None
        raise MetadataError('listxattr', 'xattr_enumeration', error) from error
    result = {}
    for name in sorted(names):
        kind = category(name)
        if kind == 'unsupported_metadata':
            raise MetadataError('inspect', kind)
        result[name] = base64.b64encode(invoke('getxattr', kind, os.getxattr, fd, name)).decode('ascii')
    return result

def apply(fd, wanted):
    current = attributes(fd)
    if current is None:
        if wanted:
            raise MetadataError('listxattr', 'unsupported_filesystem')
        return
    wanted = wanted or {}
    for name in wanted:
        if category(name) == 'unsupported_metadata':
            raise MetadataError('inspect', 'unsupported_metadata')
    # Labels are kernel/policy controlled. Only accept the label already assigned
    # to the new inode; never relabel a file on behalf of a backup record.
    if current.get('security.selinux') != wanted.get('security.selinux'):
        raise MetadataError('verify_inherited_label', 'security_label')
    for name in current:
        if name not in wanted:
            invoke('removexattr', category(name), os.removexattr, fd, name)
    for name, value in wanted.items():
        if name == 'security.selinux' or current.get(name) == value:
            continue
        try:
            decoded = base64.b64decode(value, validate=True)
        except (ValueError, TypeError) as error:
            raise MetadataError('decode', category(name)) from error
        invoke('setxattr', category(name), os.setxattr, fd, name, decoded)
    if attributes(fd) != wanted:
        raise MetadataError('verify', 'metadata_mismatch')

def main():
    fd = 3
    operation = sys.argv[1]
    if operation == 'read':
        print(json.dumps(attributes(fd)))
    elif operation == 'backup-write':
        invoke('setxattr', 'backup_metadata', os.setxattr, fd, 'user.nodevision.backup', sys.stdin.buffer.read())
    elif operation == 'backup-read':
        print(invoke('getxattr', 'backup_metadata', os.getxattr, fd, 'user.nodevision.backup').decode('utf-8'))
    elif operation == 'apply':
        apply(fd, json.load(sys.stdin))
    else:
        raise MetadataError('dispatch', 'invalid_request')

if __name__ == '__main__':
    try:
        main()
    except MetadataError as error:
        print(json.dumps({'operation': error.operation, 'reason': error.category,
                          'osCode': errno.errorcode.get(error.error.errno) if error.error else None}), file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({'operation': 'helper', 'reason': 'invalid_metadata', 'osCode': errno.errorcode.get(error.errno) if isinstance(error, OSError) else None}), file=sys.stderr)
        sys.exit(1)
