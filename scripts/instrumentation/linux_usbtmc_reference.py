"""Standalone Linux USBTMC descriptor for explicitly selected engineering use."""
import fcntl
import os
import platform
import re
import stat
import struct
import time
from pathlib import Path

FIELDS = {'points': 'NR_PT', 'bytesPerPoint': 'BYT_NR', 'format': 'BN_FMT', 'byteOrder': 'BYT_OR',
          'pointFormat': 'PT_FMT', 'pointOffset': 'PT_OFF', 'xIncrement': 'XINCR', 'xZero': 'XZERO',
          'xUnit': 'XUNIT', 'yMultiplier': 'YMULT', 'yOffset': 'YOFF', 'yZero': 'YZERO', 'yUnit': 'YUNIT', 'encoding': 'ENCDG'}
QUERIES = {'*IDN?', 'ACQUIRE:STATE?', 'ACQUIRE:NUMACQ?', 'DATA:SOURCE?', 'DATA:START?', 'DATA:STOP?',
           'DATA:RESOLUTION?', 'WFMOUTPRE:RECORDLENGTH?', 'CURVE?'} | {f'WFMOUTPRE:{v}?' for v in FIELDS.values()}


def observed_usb(node):
    if not re.fullmatch(r'/dev/usbtmc(?:0|[1-9][0-9]{0,5})', node):
        raise ValueError('Select an exact /dev/usbtmcN endpoint.')
    interface = Path('/sys/class/usbmisc', Path(node).name, 'device').resolve(strict=True)
    if not str(interface).startswith('/sys/devices/') or (interface / 'driver').resolve(strict=True).name != 'usbtmc':
        raise ValueError('The selected endpoint is not attached to the Linux USBTMC driver.')
    current = interface
    while str(current).startswith('/sys/devices/'):
        try:
            vendor = (current / 'idVendor').read_text().strip().lower()
            product = (current / 'idProduct').read_text().strip().lower()
            serial = (current / 'serial').read_text().strip()
            return vendor, product, serial, str(interface)
        except (FileNotFoundError, NotADirectoryError):
            current = current.parent
    raise ValueError('USB identity is unavailable.')


class LinuxUsbTmcInstrument:
    def __init__(self, fd):
        self.fd = fd
        self.pending = bytearray()
        self.deadline = time.monotonic() + 60

    def check_deadline(self):
        if time.monotonic() >= self.deadline:
            raise TimeoutError('USBTMC reference session exceeded its 60-second deadline.')

    def write(self, command):
        self.check_deadline()
        if command not in QUERIES:
            raise ValueError('Only the fixed DPO2004B read-only queries are supported.')
        if self.pending:
            raise OSError('Unexpected unread USBTMC response data.')
        payload = (command + '\n').encode('ascii')
        if os.write(self.fd, payload) != len(payload):
            raise OSError('Incomplete USBTMC query write.')

    def set_transfer_resolution(self, value):
        if value not in ('FULL', 'REDUCED'):
            raise ValueError('Unsupported transfer resolution.')
        self._write_transfer_setting(f'DATA:RESOLUTION {value}')

    def set_transfer_stop(self, value):
        if type(value) is not int or not 1 <= value <= 999_999_999:
            raise ValueError('Invalid transfer stop.')
        self._write_transfer_setting(f'DATA:STOP {value}')

    def set_transfer_start(self, value):
        if type(value) is not int or not 1 <= value <= 999_999_999:
            raise ValueError('Invalid transfer start.')
        self._write_transfer_setting(f'DATA:START {value}')

    def set_transfer_source(self, channel):
        if channel not in ('CH1', 'CH2', 'CH3', 'CH4'):
            raise ValueError('Invalid waveform transfer source.')
        self._write_transfer_setting(f'DATA:SOURCE {channel}')

    def _write_transfer_setting(self, command):
        self.check_deadline()
        if self.pending:
            raise OSError('Unexpected unread USBTMC response data.')
        payload = (command + '\n').encode('ascii')
        if os.write(self.fd, payload) != len(payload):
            raise OSError('Incomplete USBTMC transfer setting write.')

    def read_bytes(self, count, **kwargs):
        if type(count) is not int or count < 0 or count > 8_000_000:
            raise ValueError('Invalid USBTMC read size.')
        data = bytearray()
        while len(data) < count:
            self.check_deadline()
            if not self.pending:
                chunk = os.read(self.fd, 65536)
                if not chunk:
                    raise OSError('USBTMC endpoint disconnected or returned an incomplete response.')
                self.pending.extend(chunk)
            size = min(count - len(data), len(self.pending))
            data.extend(self.pending[:size]); del self.pending[:size]
        return bytes(data)

    def close(self):
        if self.fd is not None:
            fd, self.fd = self.fd, None
            os.close(fd)


def open_selected(node, serial):
    if not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', serial or ''):
        raise ValueError('Select the exact instrument USB serial.')
    if platform.machine() not in ('x86_64', 'aarch64') or not hasattr(os, 'O_NOFOLLOW'):
        raise OSError('This reference supports USBTMC timeout checks only on x86-64 and AArch64 Linux.')
    expected = observed_usb(node)
    if expected[:3] != ('0699', '039b', serial):
        raise ValueError('The selected USB endpoint does not match the DPO2004B vendor, product and serial.')
    before = os.lstat(node)
    if not stat.S_ISCHR(before.st_mode):
        raise ValueError('The selected USBTMC path is not a character device.')
    fd = os.open(node, os.O_RDWR | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        actual = os.fstat(fd)
        if not stat.S_ISCHR(actual.st_mode) or (before.st_dev, before.st_ino, before.st_rdev) != (actual.st_dev, actual.st_ino, actual.st_rdev) or observed_usb(node) != expected:
            raise ValueError('The selected USBTMC endpoint changed while opening.')
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.ioctl(fd, 0x40045B0A, struct.pack('=I', 5000))
        timeout = bytearray(4)
        fcntl.ioctl(fd, 0x80045B09, timeout, True)
        if struct.unpack('=I', timeout)[0] != 5000:
            raise OSError('USBTMC kernel I/O timeout could not be confirmed.')
        return LinuxUsbTmcInstrument(fd)
    except BaseException:
        os.close(fd)
        raise
