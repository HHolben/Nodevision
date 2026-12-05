#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.py
# Same-UID, status-only Linux socket host. This is not a physical-device broker.
import os
import signal
import socket
import stat
import struct
import subprocess
import sys
import time

if sys.platform != 'linux' or os.geteuid() == 0 or len(sys.argv) != 2:
    raise SystemExit('A non-root Linux identity and private runtime directory are required.')
runtime = os.path.abspath(sys.argv[1])
info = os.lstat(runtime)
if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
    raise SystemExit('Runtime directory must be private and owned by this identity.')
path = os.path.join(runtime, 'instrumentation-status.sock')
node = '/usr/bin/node'
entry = os.path.join(os.path.dirname(os.path.realpath(__file__)), 'ProtectedIpcConnection.mjs')
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
children = set()
stopping = False

def stop(_signum, _frame):
    global stopping
    stopping = True

for sig in (signal.SIGINT, signal.SIGTERM):
    signal.signal(sig, stop)
old_mask = os.umask(0o177)
created = None
try:
    server.bind(path)  # Refuse an existing path; never unlink an unverified file.
    os.umask(old_mask)
    created = os.lstat(path)
    server.listen(8)
    server.settimeout(0.25)
    print('READY', flush=True)
    while not stopping:
        children = {child for child in children if child.poll() is None}
        try:
            conn, _ = server.accept()
        except socket.timeout:
            continue
        with conn:
            try:
                pid, uid, gid = struct.unpack('3i', conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
                if uid != os.geteuid() or pid <= 0 or len(children) >= 8:
                    continue
                child = subprocess.Popen([node, entry, str(pid), str(uid), str(gid)], stdin=conn, stdout=conn,
                    stderr=subprocess.DEVNULL, close_fds=True, env={'PATH': '/usr/bin:/bin', 'LANG': 'C'})
                children.add(child)
            except (OSError, ValueError):
                continue
finally:
    os.umask(old_mask)
    server.close()
    for child in children:
        if child.poll() is None:
            child.terminate()
    deadline = time.monotonic() + 2
    for child in children:
        try:
            child.wait(timeout=max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
    if created:
        try:
            current = os.lstat(path)
            if (current.st_dev, current.st_ino) == (created.st_dev, created.st_ino) and stat.S_ISSOCK(current.st_mode):
                os.unlink(path)
        except FileNotFoundError:
            pass
