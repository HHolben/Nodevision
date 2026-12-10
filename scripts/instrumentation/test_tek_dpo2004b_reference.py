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
        elif command.startswith('WFMOUTPRE:'): response = (self.fields[command[10:-1]] + '\n').encode()
        elif command == 'CURVE?': response = b'#14\x00\x02\x04\x06\n'
        else: raise AssertionError('unexpected query')
        self.pending.extend(response)

    def read_bytes(self, count, **kwargs):
        data = self.pending[:count]; del self.pending[:count]
        return bytes(data)

    def close(self):
        self.closed = True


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
