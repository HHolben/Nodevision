#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalLogindProbe.py
# Resolve the parent launcher's session through libsystemd; no environment-supplied session ID is trusted.
import ctypes
import json
import os
import subprocess
import sys

if sys.platform != 'linux' or os.geteuid() == 0 or len(sys.argv) != 1:
    raise SystemExit('A non-root Linux session is required.')
lib = ctypes.CDLL('libsystemd.so.0')
libc = ctypes.CDLL(None)
libc.free.argtypes = [ctypes.c_void_p]

def string_result(function, arg):
    value = ctypes.c_void_p()
    fn = getattr(lib, function)
    fn.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_void_p)]
    fn.restype = ctypes.c_int
    if fn(arg, ctypes.byref(value)) < 0 or not value.value:
        raise RuntimeError('logind session property is unavailable')
    try:
        return ctypes.string_at(value).decode('ascii')
    finally:
        libc.free(value)

session_ptr = ctypes.c_void_p()
lib.sd_pid_get_session.argtypes = [ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
lib.sd_pid_get_session.restype = ctypes.c_int
if lib.sd_pid_get_session(os.getppid(), ctypes.byref(session_ptr)) < 0 or not session_ptr.value:
    raise SystemExit('Parent process has no logind session.')
try:
    session = ctypes.string_at(session_ptr)
    if not session or len(session) > 64:
        raise RuntimeError('invalid logind session')
    uid = ctypes.c_uint()
    lib.sd_session_get_uid.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint)]
    lib.sd_session_get_uid.restype = ctypes.c_int
    if lib.sd_session_get_uid(session, ctypes.byref(uid)) < 0:
        raise RuntimeError('logind UID unavailable')
    for name in ('sd_session_is_active', 'sd_session_is_remote'):
        getattr(lib, name).argtypes = [ctypes.c_char_p]
        getattr(lib, name).restype = ctypes.c_int
    locked = subprocess.run(['/usr/bin/loginctl', 'show-session', session.decode('ascii'), '--property=LockedHint', '--value'],
                            env={'PATH': '/usr/bin:/bin', 'LANG': 'C'}, capture_output=True, text=True, timeout=3, check=True).stdout.strip()
    if locked not in ('yes', 'no'):
        raise RuntimeError('logind session lock state unavailable')
    print(json.dumps({'sessionId': session.decode('ascii'), 'uid': uid.value,
                      'type': string_result('sd_session_get_type', session),
                      'class': string_result('sd_session_get_class', session),
                      'seat': string_result('sd_session_get_seat', session),
                      'active': lib.sd_session_is_active(session),
                      'locked': 1 if locked == 'yes' else 0,
                      'remote': lib.sd_session_is_remote(session)}))
finally:
    libc.free(session_ptr)
