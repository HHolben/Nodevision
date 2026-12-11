"""Mocked descriptor lifecycle; no device paths are opened."""
import stat
import struct
import socket
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch
import linux_usbtmc_reference as usb
import tek_dpo2004b_reference as tek
from test_tek_dpo2004b_reference import FakeInstrument


class LinuxUsbTmcReferenceTests(unittest.TestCase):
    def test_selected_endpoint_and_confirmed_timeout(self):
        info = SimpleNamespace(st_mode=stat.S_IFCHR, st_dev=1, st_ino=2, st_rdev=3)
        observed = ('0699', '039b', 'C123', '/sys/devices/fake')
        def ioctl(fd, operation, value, *args):
            if operation == 0x80045B09:
                value[:] = struct.pack('=I', 5000)
        with patch.object(usb.platform, 'machine', return_value='x86_64'), patch.object(usb, 'observed_usb', return_value=observed), \
             patch.object(usb.os, 'lstat', return_value=info), patch.object(usb.os, 'fstat', return_value=info), \
             patch.object(usb.os, 'open', return_value=9) as opened, patch.object(usb.os, 'close') as closed, \
             patch.object(usb.fcntl, 'flock'), patch.object(usb.fcntl, 'ioctl', side_effect=ioctl):
            instrument = usb.open_selected('/dev/usbtmc0', 'C123')
            instrument.close()
            opened.assert_called_once(); closed.assert_called_once_with(9)

    def test_failed_timeout_closes_descriptor(self):
        info = SimpleNamespace(st_mode=stat.S_IFCHR, st_dev=1, st_ino=2, st_rdev=3)
        with patch.object(usb.platform, 'machine', return_value='x86_64'), patch.object(usb, 'observed_usb', return_value=('0699', '039b', 'C123', '/sys/devices/fake')), \
             patch.object(usb.os, 'lstat', return_value=info), patch.object(usb.os, 'fstat', return_value=info), patch.object(usb.os, 'open', return_value=9), \
             patch.object(usb.os, 'close') as closed, patch.object(usb.fcntl, 'flock'), patch.object(usb.fcntl, 'ioctl'):
            with self.assertRaisesRegex(OSError, 'timeout'): usb.open_selected('/dev/usbtmc0', 'C123')
            closed.assert_called_once_with(9)

    def test_query_allowlist_and_partial_reads(self):
        instrument = usb.LinuxUsbTmcInstrument(9)
        with patch.object(usb.os, 'write', return_value=6) as write:
            instrument.write('*IDN?')
            write.assert_called_once_with(9, b'*IDN?\n')
            with self.assertRaises(ValueError): instrument.write('ACQUIRE:STATE ON')
        with patch.object(usb.os, 'read', side_effect=[b'a', b'bc']):
            self.assertEqual(instrument.read_bytes(3), b'abc')
        with patch.object(usb.os, 'read', return_value=b'abc') as read:
            self.assertEqual(instrument.read_bytes(1), b'a')
            with self.assertRaisesRegex(OSError, 'unread'): instrument.write('*IDN?')
            self.assertEqual(instrument.read_bytes(2), b'bc'); read.assert_called_once()
        with patch.object(usb.os, 'read', return_value=b''):
            with self.assertRaises(OSError): instrument.read_bytes(1)

    def test_other_device_paths_are_rejected_before_access(self):
        for path in ('/dev/ttyUSB0', '/dev/usbtmc0/../null', 'usbtmc0'):
            with self.assertRaises(ValueError): usb.observed_usb(path)

    def test_expired_session_refuses_io(self):
        with patch.object(usb.time, 'monotonic', side_effect=[0, 61]):
            instrument = usb.LinuxUsbTmcInstrument(9)
            with patch.object(usb.os, 'write') as write:
                with self.assertRaises(TimeoutError): instrument.write('*IDN?')
                write.assert_not_called()

    def test_transfer_settings_are_strict_and_reject_short_writes(self):
        instrument = usb.LinuxUsbTmcInstrument(9)
        with patch.object(usb.os, 'write', side_effect=lambda fd, data: len(data)) as write:
            instrument.set_transfer_source('CH1')
            instrument.set_transfer_resolution('FULL')
            instrument.set_transfer_start(1)
            instrument.set_transfer_stop(100)
            self.assertEqual([call.args[1] for call in write.call_args_list],
                             [b'DATA:SOURCE CH1\n', b'DATA:RESOLUTION FULL\n', b'DATA:START 1\n', b'DATA:STOP 100\n'])
            for call in (lambda: instrument.set_transfer_source('CH1;*RST'), lambda: instrument.set_transfer_resolution('ON'),
                         lambda: instrument.set_transfer_start(0), lambda: instrument.set_transfer_stop(True)):
                with self.assertRaises(ValueError): call()
            self.assertEqual(write.call_count, 4)
        with patch.object(usb.os, 'write', return_value=1):
            with self.assertRaisesRegex(OSError, 'Incomplete'): instrument.set_transfer_source('CH1')

    def test_real_disposable_descriptor_carries_fake_scope_responses(self):
        client, server = socket.socketpair()
        instrument = usb.LinuxUsbTmcInstrument(client.detach())
        fake, errors = FakeInstrument(), []
        def peer():
            try:
                with server, server.makefile('rb') as source:
                    for line in source:
                        fake.write(line.decode('ascii').strip())
                        server.sendall(fake.pending); fake.pending.clear()
            except Exception as error:
                errors.append(error)
        thread = threading.Thread(target=peer, daemon=True); thread.start()
        try:
            try: result = tek.capture(instrument, 'C123', 'CH1')
            except Exception as error: raise AssertionError(f'Fake peer failed: {errors}') from error
            self.assertEqual(result['preamble']['points'], 4)
        finally:
            instrument.close(); thread.join(2)
        self.assertFalse(thread.is_alive()); self.assertEqual(errors, [])


if __name__ == '__main__':
    unittest.main()
