"""Fake USBTMC protocol tests; no physical instrument is accessed."""
import json
import os
import tempfile
import unittest
from unittest.mock import patch
import tek_dpo2004b_reference as tek


class FakeInstrument:
    def __init__(self, state='0', serial='C123', source='CH1'):
        self.state, self.serial, self.source = state, serial, source
        self.commands, self.pending = [], bytearray()
        self.closed = False
        self.window = {'DATA:RESOLUTION?': 'FULL', 'DATA:START?': '1', 'DATA:STOP?': '4', 'WFMOUTPRE:RECORDLENGTH?': '4'}
        self.fields = {'NR_PT': '4', 'BYT_NR': '1', 'BN_FMT': 'RP', 'BYT_OR': 'MSB', 'PT_FMT': 'Y',
                       'PT_OFF': '0', 'XINCR': '0.000125', 'XZERO': '-0.001', 'XUNIT': 's',
                       'YMULT': '0.5', 'YOFF': '2', 'YZERO': '0', 'YUNIT': 'V', 'ENCDG': 'BIN'}

    def write(self, command):
        self.commands.append(command)
        if command == '*IDN?':
            response = f'TEKTRONIX,DPO2004B,{self.serial},1.0\n'.encode()
        elif command == 'ACQUIRE:STATE?': response = (self.state + '\n').encode()
        elif command == 'ACQUIRE:NUMACQ?': response = b'5\n'
        elif command == 'DATA:SOURCE?': response = (self.source + '\n').encode()
        elif command in self.window: response = (self.window[command] + '\n').encode()
        elif command.startswith('WFMOUTPRE:'): response = (self.fields[command[10:-1]] + '\n').encode()
        elif command == 'CURVE?': response = b'#14\x00\x02\x04\x06\n'
        else: raise AssertionError('unexpected query')
        self.pending.extend(response)

    def read_bytes(self, count, **kwargs):
        data = self.pending[:count]; del self.pending[:count]
        return bytes(data)

    def close(self):
        self.closed = True

    def set_transfer_resolution(self, value):
        self.commands.append('DATA:RESOLUTION ' + value)
        self.window['DATA:RESOLUTION?'] = value

    def set_transfer_stop(self, value):
        self.commands.append(f'DATA:STOP {value}')
        self.window['DATA:STOP?'] = str(value)

    def set_transfer_start(self, value):
        self.commands.append(f'DATA:START {value}')
        self.window['DATA:START?'] = str(value)

    def set_transfer_source(self, value):
        self.commands.append(f'DATA:SOURCE {value}')
        self.source = value


class TekReferenceTests(unittest.TestCase):
    def test_identity_and_query_only_capture(self):
        instrument = FakeInstrument()
        capture = tek.capture(instrument, 'C123', 'CH1')
        self.assertEqual(capture['identity']['model'], 'DPO2004B')
        self.assertEqual(capture['preamble']['points'], 4)
        self.assertEqual(capture['preamble']['xZero'], -0.001)
        self.assertEqual(capture['triggerRelationship'], 'not independently verified')
        self.assertTrue(all(query in tek.QUERIES for query in instrument.commands))
        self.assertEqual(instrument.commands.count('CURVE?'), 1)
        with tempfile.TemporaryDirectory() as root:
            path = os.path.join(root, 'capture.json')
            tek.write_capture(path, capture)
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
            with open(path, encoding='utf-8') as source:
                self.assertEqual(json.load(source)['preamble']['channel'], 'CH1')
            with self.assertRaises(FileExistsError): tek.write_capture(path, capture)

    def test_wrong_identity_state_and_channel_refuse_waveform(self):
        for instrument, serial, channel in [(FakeInstrument(serial='OTHER'), 'C123', 'CH1'),
                                            (FakeInstrument(state='1'), 'C123', 'CH1'),
                                            (FakeInstrument(source='CH2'), 'C123', 'CH1')]:
            with self.assertRaises(ValueError): tek.capture(instrument, serial, channel)
            self.assertNotIn('CURVE?', instrument.commands)

    def test_query_scope(self):
        instrument = FakeInstrument()
        with self.assertRaises(ValueError): tek.query_text(instrument, 'ACQUIRE:STATE ON')
        self.assertEqual(instrument.commands, [])

    def test_explicit_source_selection_checks_state_and_identity(self):
        instrument = FakeInstrument(source='CH2')
        result = tek.select_transfer_source(instrument, 'C123', 'CH1')
        self.assertEqual(result['previousTransferSource'], 'CH2')
        self.assertEqual(instrument.source, 'CH1')
        self.assertEqual([cmd for cmd in instrument.commands if not cmd.endswith('?')], ['DATA:SOURCE CH1'])
        self.assertNotIn('CURVE?', instrument.commands)
        for instrument in (FakeInstrument(state='1'), FakeInstrument(serial='OTHER')):
            with self.assertRaises(ValueError): tek.select_transfer_source(instrument, 'C123', 'CH1')
            self.assertTrue(all(command.endswith('?') for command in instrument.commands))

    def test_source_change_requires_explicit_cli_confirmation(self):
        arguments = ['tool', 'select-source', '--device', '/dev/usbtmc0', '--serial', 'C123', '--channel', 'CH1']
        with patch.object(tek, 'open_selected') as opened, patch('sys.argv', arguments), patch('sys.stderr'):
            with self.assertRaises(SystemExit): tek.main()
        opened.assert_not_called()

    def test_full_record_is_verified_without_setting_commands(self):
        instrument = FakeInstrument()
        instrument.window['DATA:STOP?'] = '100'
        capture = tek.capture(instrument, 'C123', 'CH1', require_full_record=True)
        self.assertEqual(capture['transferWindow'], {'resolution': 'FULL', 'start': 1, 'stop': 100, 'recordLength': 4})
        self.assertTrue(all(command.endswith('?') for command in instrument.commands))
        self.assertEqual(instrument.commands.count('CURVE?'), 1)

    def test_incomplete_full_record_is_refused_before_curve(self):
        for field, value in [('DATA:RESOLUTION?', 'REDU'), ('DATA:START?', '2'),
                             ('DATA:STOP?', '3'), ('WFMOUTPRE:RECORDLENGTH?', '4000001'),
                             ('WFMOUTPRE:RECORDLENGTH?', '5'), ('DATA:STOP?', 'invalid')]:
            instrument = FakeInstrument()
            instrument.window[field] = value
            with self.assertRaises(ValueError): tek.capture(instrument, 'C123', 'CH1', require_full_record=True)
            self.assertNotIn('CURVE?', instrument.commands)

    def test_transfer_change_during_capture_is_rejected(self):
        instrument = FakeInstrument()
        original_write = instrument.write
        def changed(command):
            if command == 'CURVE?': instrument.window['DATA:STOP?'] = '3'
            original_write(command)
        instrument.write = changed
        with self.assertRaisesRegex(ValueError, 'settings changed'):
            tek.capture(instrument, 'C123', 'CH1', require_full_record=True)

    def test_configured_full_record_restores_previous_settings_on_success_and_failure(self):
        for fail in (False, True):
            instrument = FakeInstrument()
            instrument.window.update({'DATA:RESOLUTION?': 'REDU', 'DATA:START?': '2', 'DATA:STOP?': '2'})
            if fail: instrument.fields['ENCDG'] = 'ASC'
            if fail:
                with self.assertRaises(ValueError): tek.capture_configured_full_record(instrument, 'C123', 'CH1')
            else:
                result = tek.capture_configured_full_record(instrument, 'C123', 'CH1')
                self.assertEqual(result['transferWindow']['recordLength'], 4)
            self.assertEqual(instrument.window['DATA:RESOLUTION?'], 'REDUCED')
            self.assertEqual(instrument.window['DATA:STOP?'], '2')
            self.assertEqual(instrument.window['DATA:START?'], '2')
            writes = [command for command in instrument.commands if not command.endswith('?')]
            self.assertEqual(writes, ['DATA:RESOLUTION FULL', 'DATA:START 1', 'DATA:STOP 4', 'DATA:STOP 2', 'DATA:START 2', 'DATA:RESOLUTION REDUCED'])

    def test_failed_restore_reports_original_failure(self):
        instrument = FakeInstrument()
        instrument.window['DATA:RESOLUTION?'] = 'REDU'
        instrument.fields['ENCDG'] = 'ASC'
        original = instrument.set_transfer_resolution
        def failing(value):
            if value == 'REDUCED': raise OSError('disconnected')
            original(value)
        instrument.set_transfer_resolution = failing
        with self.assertRaisesRegex(RuntimeError, 'restoration is unconfirmed.*original acquisition failure'):
            tek.capture_configured_full_record(instrument, 'C123', 'CH1')

    def test_failed_setting_write_that_reached_device_is_restored(self):
        instrument = FakeInstrument()
        instrument.window.update({'DATA:RESOLUTION?': 'REDU', 'DATA:START?': '2'})
        original = instrument.set_transfer_start
        def ambiguous(value):
            original(value)
            if value == 1: raise OSError('write completion unknown')
        instrument.set_transfer_start = ambiguous
        with self.assertRaisesRegex(OSError, 'completion unknown'):
            tek.capture_configured_full_record(instrument, 'C123', 'CH1')
        self.assertEqual(instrument.window['DATA:START?'], '2')
        self.assertEqual(instrument.window['DATA:RESOLUTION?'], 'REDUCED')
        self.assertNotIn('CURVE?', instrument.commands)

    def test_configured_transfer_refuses_running_scope_or_wrong_source(self):
        for instrument in (FakeInstrument(state='1'), FakeInstrument(source='CH2')):
            with self.assertRaises(ValueError): tek.capture_configured_full_record(instrument, 'C123', 'CH1')
            self.assertTrue(all(command.endswith('?') for command in instrument.commands))

    def test_idn_only_and_inspection_close_without_curve(self):
        for action, extra in [('identify', ['--idn-only']), ('inspect-transfer', [])]:
            instrument = FakeInstrument()
            arguments = ['tool', action, '--device', '/dev/usbtmc0', '--serial', 'C123'] + extra
            with patch.object(tek, 'open_selected', return_value=instrument), patch('sys.argv', arguments), patch('sys.stdout'):
                tek.main()
            self.assertTrue(instrument.closed)
            self.assertNotIn('CURVE?', instrument.commands)
            self.assertTrue(all(command.endswith('?') for command in instrument.commands))
            if action == 'identify': self.assertEqual(instrument.commands, ['*IDN?'])

    def test_invalid_binary_length_is_rejected(self):
        instrument = FakeInstrument()
        instrument.write = lambda command: instrument.pending.extend(b'#180000001')
        with self.assertRaises(ValueError): tek.curve(instrument)

    def test_excessive_preamble_and_changed_acquisition_are_refused(self):
        instrument = FakeInstrument()
        instrument.fields['NR_PT'] = '4000001'
        with self.assertRaises(ValueError): tek.capture(instrument, 'C123', 'CH1')
        self.assertNotIn('CURVE?', instrument.commands)
        instrument = FakeInstrument()
        original_write = instrument.write
        def changed(command):
            if command == 'CURVE?': instrument.state = '1'
            original_write(command)
        instrument.write = changed
        with self.assertRaisesRegex(ValueError, 'changed during transfer'):
            tek.capture(instrument, 'C123', 'CH1')

    def test_cli_closes_resource_on_failure_and_cancellation(self):
        for cancel in (False, True):
            instrument = FakeInstrument(serial='OTHER')
            if cancel:
                def interrupted(*args, **kwargs): raise KeyboardInterrupt()
                instrument.read_bytes = interrupted
            arguments = ['tool', 'identify', '--device', '/dev/usbtmc0', '--serial', 'C123']
            with patch.object(tek, 'open_selected', return_value=instrument), patch('sys.argv', arguments):
                with self.assertRaises(SystemExit) as exit_code: tek.main()
            self.assertEqual(exit_code.exception.code, 130 if cancel else 1)
            self.assertTrue(instrument.closed)


if __name__ == '__main__':
    unittest.main()
