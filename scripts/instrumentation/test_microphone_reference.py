"""Hardware-free tests for the explicit PortAudio reference tool."""
import os
import json
import struct
import tempfile
import unittest
from unittest.mock import patch
import wave
import microphone_reference as mic


class Stop(Exception):
    pass


class Abort(Exception):
    pass


class FakeAudio:
    CallbackStop = Stop
    CallbackAbort = Abort

    def __init__(self, status='', short=False, different_rate=False, close_error=False, interrupt=False):
        self.status, self.short, self.different_rate = status, short, different_rate
        self.close_error = close_error
        self.interrupt = interrupt
        self.opened = self.closed = False

    def query_devices(self, index=None):
        result = {'name': 'Fixture input', 'hostapi': 0, 'max_input_channels': 2,
                  'max_output_channels': 0, 'default_samplerate': 8000.0}
        return [result] if index is None else result

    def query_hostapis(self, index=None):
        result = {'name': 'Fake backend'}
        return [result] if index is None else result

    def check_input_settings(self, **kwargs):
        pass

    def RawInputStream(self, **kwargs):
        owner = self

        class Stream:
            samplerate = kwargs['samplerate'] + int(owner.different_rate)
            channels = kwargs['channels']

            def start(self):
                owner.opened = True
                if owner.interrupt:
                    raise KeyboardInterrupt()
                data = struct.pack('<hhhh', 1, -2, 3, -4)
                try:
                    kwargs['callback'](data[:-1] if owner.short else data, 2, {}, owner.status)
                except (Stop, Abort):
                    pass
                kwargs['finished_callback']()
            def close(self, ignore_errors=True):
                if ignore_errors:
                    raise AssertionError('Cleanup errors must not be ignored')
                owner.closed = True
                if owner.close_error:
                    raise RuntimeError('PortAudio close failed')

        return Stream()


class MicrophoneReferenceTests(unittest.TestCase):
    def config(self):
        return dict(device=0, expected_name='Fixture input', expected_host_api='Fake backend',
                    duration=2 / 8000, rate=8000, channels=2)

    def test_observations_are_conservative(self):
        item = mic.observations(FakeAudio())[0]
        self.assertEqual(item['origin'], 'unknown')
        self.assertEqual(item['classification'], 'input')
        self.assertEqual(item['max_input_channels'], 2)

    def test_capture_preserves_interleaving_and_wav(self):
        audio = FakeAudio()
        pcm, result = mic.acquire(audio, **self.config())
        self.assertTrue(audio.closed)
        self.assertEqual(struct.unpack('<hhhh', pcm), (1, -2, 3, -4))
        self.assertEqual(result['frames'], 2)
        with tempfile.TemporaryDirectory() as directory:
            path = os.path.join(directory, 'sample.wav')
            mic.write_wav(path, pcm, rate=8000, channels=2)
            with wave.open(path, 'rb') as wav:
                self.assertEqual((wav.getframerate(), wav.getnchannels(), wav.getnframes()), (8000, 2, 2))
                self.assertEqual(wav.readframes(2), pcm)
            metadata_path = os.path.join(directory, 'metadata.json')
            metadata = mic.write_metadata(metadata_path, path, result)
            with open(metadata_path, encoding='utf-8') as source:
                self.assertEqual(json.load(source)['wavSha256'], metadata['wavSha256'])
            self.assertEqual(metadata['kind'], 'nodevision.microphone-wav-acquisition')
            with self.assertRaises(FileExistsError):
                mic.write_wav(path, b'', rate=8000, channels=2)

    def test_discontinuity_and_invalid_blocks_fail_after_cleanup(self):
        for options in ({'status': 'input overflow'}, {'short': True}, {'different_rate': True}, {'close_error': True}):
            audio = FakeAudio(**options)
            with self.assertRaises(RuntimeError):
                mic.acquire(audio, **self.config())
            self.assertTrue(audio.closed)

    def test_wrong_selection_and_limits_do_not_open(self):
        audio = FakeAudio()
        for overrides in ({'expected_name': 'wrong'}, {'expected_host_api': 'wrong'}, {'duration': 31}, {'channels': 3}):
            with self.assertRaises(ValueError):
                mic.acquire(audio, **{**self.config(), **overrides})
            self.assertFalse(audio.opened)

    def test_cancel_and_timeout_close_the_stream(self):
        audio = FakeAudio(interrupt=True)
        with self.assertRaises(KeyboardInterrupt): mic.acquire(audio, **self.config())
        self.assertTrue(audio.closed)
        audio = FakeAudio()
        with patch.object(mic.threading, 'Event') as event:
            event.return_value.wait.return_value = False
            with self.assertRaises(TimeoutError): mic.acquire(audio, **self.config())
        self.assertTrue(audio.closed)


if __name__ == '__main__':
    unittest.main()
