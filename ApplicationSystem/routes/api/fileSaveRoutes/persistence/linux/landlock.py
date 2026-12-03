# Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/landlock.py
# This launcher installs a Linux Landlock ruleset before starting the Notebook filesystem worker. It grants filesystem mutations only to explicitly configured storage roots and rejects unavailable kernel enforcement.
import ctypes
import errno
import os
import shutil
import stat
import sys

# Landlock ABI 3 adds truncation control required for the write boundary.
LIBC = ctypes.CDLL(None, use_errno=True)
READ = (1 << 2) | (1 << 3)
EXECUTE = 1
ALL = (1 << 15) - 1
STORAGE = READ | (1 << 1) | (1 << 5) | (1 << 7) | (1 << 8) | (1 << 14)
WORKER_FILES = (
    'worker.mjs', 'localAdapter.mjs', 'directories.mjs', 'files.mjs',
    'backup.mjs', 'retention.mjs', 'metadata.mjs', 'metadata.py', '../paths.mjs', '../../notebookBackups.js', '../../paths.js',
)

class Ruleset(ctypes.Structure):
    _fields_ = [('access', ctypes.c_uint64)]

class PathRule(ctypes.Structure):
    _fields_ = [('access', ctypes.c_uint64), ('fd', ctypes.c_int32)]

def checked(result):
    if result < 0:
        number = ctypes.get_errno()
        raise OSError(number, os.strerror(number))
    return result

def add_descriptor_rule(ruleset, descriptor, rights):
    rule = PathRule(rights, descriptor)
    checked(LIBC.syscall(445, ruleset, 1, ctypes.byref(rule), 0))

def add_rule(ruleset, target, rights, nofollow=False, regular=False):
    if not os.path.exists(target):
        return
    descriptor = os.open(target, os.O_PATH | os.O_CLOEXEC | (os.O_NOFOLLOW if nofollow else 0))
    try:
        if nofollow:
            mode = os.fstat(descriptor).st_mode
            if (regular and not stat.S_ISREG(mode)) or (not regular and not stat.S_ISDIR(mode)):
                raise RuntimeError('Persistence rule target must have the expected file type')
        add_descriptor_rule(ruleset, descriptor, rights)
    finally:
        os.close(descriptor)

def check_capabilities(abi_query, proc_available):
    if not proc_available:
        raise RuntimeError('procfs is unavailable; mount procfs before saving')
    abi = abi_query()
    if abi < 0:
        number = ctypes.get_errno()
        if number == errno.ENOSYS:
            raise RuntimeError('Landlock is unsupported by this kernel; Linux Landlock ABI 3 or newer is required')
        if number == errno.EOPNOTSUPP:
            raise RuntimeError('Landlock is disabled; enable the Landlock Linux security module')
        raise OSError(number, 'Landlock capability check failed: ' + os.strerror(number))
    if abi < 3:
        raise RuntimeError('Landlock ABI 3 or newer is required')

def main():
    notebook, settings, app, executable, worker = sys.argv[1:]
    executable = shutil.which(executable)
    if not executable:
        raise RuntimeError('Node executable missing; install Node or set NODEVISION_NODE_EXECUTABLE')
    if not os.path.isfile(worker):
        raise RuntimeError('Persistence worker resource missing; reinstall ApplicationSystem')
    check_capabilities(lambda: LIBC.syscall(444, 0, 0, 1), os.path.isdir('/proc/self/fd'))
    # The configured roots are trusted deployment inputs; reject a linked backup root.
    os.makedirs(settings, exist_ok=True)
    settings_path = os.path.realpath(settings)
    notebook_path = os.path.realpath(notebook) if notebook else None
    settings_fd = os.open(settings_path, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.mkdir('NotebookBackups', 0o700, dir_fd=settings_fd)
    except FileExistsError:
        pass
    backup_fd = os.open('NotebookBackups', os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=settings_fd)
    notebook_fd = os.open(notebook_path, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW) if notebook else None
    attr = Ruleset(ALL)
    ruleset = checked(LIBC.syscall(444, ctypes.byref(attr), ctypes.sizeof(attr), 0))
    try:
        for target in ('/usr', '/lib', '/lib64'):
            add_rule(ruleset, target, READ | EXECUTE)
        add_rule(ruleset, '/etc/ssl', READ)
        # Some distributions link this file into /etc/pki; Landlock rules
        # apply to the resolved inode, not the symlink's containing directory.
        add_rule(ruleset, '/etc/ssl/openssl.cnf', 1 << 2)
        worker_dir = os.path.join(app, 'routes/api/fileSaveRoutes/persistence/linux')
        for relative in WORKER_FILES:
            add_rule(ruleset, os.path.join(worker_dir, relative), 1 << 2)
        add_rule(ruleset, os.path.join(app, 'package.json'), 1 << 2)
        add_rule(ruleset, os.path.join(os.path.dirname(app), 'package.json'), 1 << 2)
        add_rule(ruleset, executable, (1 << 2) | EXECUTE)
        add_descriptor_rule(ruleset, settings_fd, 1 << 3)
        settings_file = '/proc/self/fd/%d/NotebookBackupSettings.json' % settings_fd
        add_rule(ruleset, settings_file, 1 << 2, nofollow=True, regular=True)
        add_descriptor_rule(ruleset, backup_fd, STORAGE)
        if notebook_fd is not None:
            add_descriptor_rule(ruleset, notebook_fd, STORAGE)
        checked(LIBC.prctl(38, 1, 0, 0, 0))
        checked(LIBC.syscall(446, ruleset, 0))
    finally:
        os.close(ruleset)
    # Pass the exact root objects used in the ruleset to the worker across exec.
    for key, descriptor in [('NV_SETTINGS_FD', settings_fd), ('NV_BACKUP_FD', backup_fd), ('NV_NOTEBOOK_FD', notebook_fd)]:
        if descriptor is not None:
            os.set_inheritable(descriptor, True)
            os.environ[key] = str(descriptor)
        else:
            os.environ.pop(key, None)
    os.environ['NV_NOTEBOOK_ROOT'] = notebook
    os.environ['NV_PERSISTENCE_PYTHON'] = sys.executable
    os.environ['NV_SETTINGS_ROOT'] = settings
    os.environ['NV_SETTINGS_PATH'] = settings_path
    os.environ['NV_BACKUP_PATH'] = os.path.join(settings_path, 'NotebookBackups')
    if notebook_fd is not None:
        os.environ['NV_NOTEBOOK_PATH'] = notebook_path
    os.execv(executable, [executable, worker])

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('Notebook isolation unavailable: ' + str(error), file=sys.stderr, flush=True)
        sys.exit(1)
