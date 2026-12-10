"""Deterministic fake PortAudio module for worker process tests; never accesses hardware."""
import os
import struct


class CallbackStop(Exception): pass
class CallbackAbort(Exception): pass


def query_devices(index=None):
    device = {'name': 'Fixture input', 'hostapi': 0, 'max_input_channels': 2,
              'max_output_channels': 0, 'default_samplerate': 8000.0}
    return [device] if index is None else device


def query_hostapis(index=None):
    host = {'name': 'Fake backend'}
    return [host] if index is None else host


def check_input_settings(**kwargs): pass


class RawInputStream:
    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.samplerate, self.channels = kwargs['samplerate'], kwargs['channels']

    def start(self):
        if os.environ.get('NV_FAKE_PORTAUDIO_IDLE') == '1': return
        try:
            self.kwargs['callback'](struct.pack('<hhhhhhhh', 1, -2, 3, -4, 5, -6, 7, -8), 4, {}, '')
        except (CallbackStop, CallbackAbort):
            pass
        self.kwargs['finished_callback']()

    def close(self, ignore_errors=True):
        if ignore_errors: raise AssertionError('Close must report failures')
