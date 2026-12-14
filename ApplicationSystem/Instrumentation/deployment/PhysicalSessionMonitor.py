# Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalSessionMonitor.py
# Report login-state changes without opening a privileged control interface.
import ctypes
import select
import sys
import time

lib = ctypes.CDLL('libsystemd.so.0')
pointer = ctypes.c_void_p()
lib.sd_login_monitor_new.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_void_p)]
lib.sd_login_monitor_get_fd.argtypes = [ctypes.c_void_p]
lib.sd_login_monitor_get_events.argtypes = [ctypes.c_void_p]
lib.sd_login_monitor_get_timeout.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint64)]
lib.sd_login_monitor_flush.argtypes = [ctypes.c_void_p]
lib.sd_login_monitor_unref.argtypes = [ctypes.c_void_p]
lib.sd_login_monitor_unref.restype = ctypes.c_void_p

def checked(value):
    if value < 0:
        raise OSError(-value, 'systemd login monitor failed')
    return value

try:
    checked(lib.sd_login_monitor_new(None, ctypes.byref(pointer)))
    fd = checked(lib.sd_login_monitor_get_fd(pointer))
    poller = select.poll()
    poller.register(fd, checked(lib.sd_login_monitor_get_events(pointer)))
    print('ready', flush=True)
    while True:
        deadline = ctypes.c_uint64()
        checked(lib.sd_login_monitor_get_timeout(pointer, ctypes.byref(deadline)))
        timeout = None if deadline.value == 2**64 - 1 else min(2147483647, max(0, (deadline.value - time.monotonic_ns() // 1000 + 999) // 1000))
        events = poller.poll(timeout)
        if any(mask & (select.POLLERR | select.POLLHUP | select.POLLNVAL) for _, mask in events):
            raise RuntimeError('Login monitor disconnected')
        checked(lib.sd_login_monitor_flush(pointer))
        print('change', flush=True)
finally:
    if pointer.value:
        lib.sd_login_monitor_unref(pointer)
