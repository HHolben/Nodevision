# Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata.py
# This helper reads and restores supported Linux file metadata through an inherited descriptor. It refuses metadata requiring security-specific handling and reports failures without exposing attribute values.
import base64
import errno
import json
import os
import sys

# ACLs are kernel-managed attributes; other system and security namespaces need separate policy.
def supported(name):
    return name.startswith('user.') or name == 'system.posix_acl_access'

def attributes(fd):
    try:
        names = os.listxattr(fd)
    except OSError as error:
        if error.errno in (errno.ENOTSUP, errno.EOPNOTSUPP):
            return None
        raise
    if any(not supported(name) for name in names):
        raise ValueError('Unsupported security or system metadata requires special handling')
    return {name: base64.b64encode(os.getxattr(fd, name)).decode('ascii') for name in names}

def main():
    fd = 3
    operation = sys.argv[1]
    if operation == 'read':
        print(json.dumps(attributes(fd)))
    elif operation == 'backup-write':
        value = sys.stdin.buffer.read()
        os.setxattr(fd, 'user.nodevision.backup', value)
    elif operation == 'backup-read':
        print(os.getxattr(fd, 'user.nodevision.backup').decode('utf-8'))
    elif operation == 'apply':
        wanted = json.load(sys.stdin)
        current = attributes(fd)
        if current is None:
            if wanted:
                raise ValueError('Destination filesystem does not support required metadata')
            return
        for name in current:
            if name not in (wanted or {}):
                os.removexattr(fd, name)
        for name, value in (wanted or {}).items():
            if not supported(name):
                raise ValueError('Unsupported security or system metadata requires special handling')
            os.setxattr(fd, name, base64.b64decode(value, validate=True))
        if attributes(fd) != (wanted or {}):
            raise ValueError('The filesystem did not retain the required metadata')
    else:
        raise ValueError('Invalid metadata operation')

if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError) as error:
        print('Cannot preserve document access controls or extended attributes; check filesystem support and permissions', file=sys.stderr)
        sys.exit(1)
