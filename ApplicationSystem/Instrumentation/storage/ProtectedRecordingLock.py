#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingLock.py
# This helper acquires an advisory lock on the directory descriptor inherited from the recording store. The parent retains the same open file description until its transaction ends, so the kernel releases the lock after every holder closes it.
import fcntl
import sys

try:
    fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(75)
except OSError:
    sys.exit(1)
