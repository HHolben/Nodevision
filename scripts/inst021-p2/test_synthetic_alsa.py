# Nodevision/scripts/inst021-p2/test_synthetic_alsa.py
# Test only a file-backed ALSA PCM under an isolated, hardware-free configuration.
import ctypes
import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('synthetic_signal', Path(__file__).with_name('synthetic-signal.py'))
signal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(signal)

def read_pcm():
    lib = ctypes.CDLL('libasound.so.2')
    handle = ctypes.c_void_p()
    lib.snd_pcm_open.argtypes = [ctypes.POINTER(ctypes.c_void_p), ctypes.c_char_p, ctypes.c_int, ctypes.c_int]
    lib.snd_pcm_set_params.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_int, ctypes.c_uint]
    lib.snd_pcm_readi.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong]
    lib.snd_pcm_readi.restype = ctypes.c_long
    lib.snd_pcm_close.argtypes = [ctypes.c_void_p]
    if lib.snd_pcm_open(ctypes.byref(handle), b'nv_p2_test', 1, 0) < 0:
        raise RuntimeError('Synthetic PCM open failed')
    try:
        # ALSA S16_LE, RW_INTERLEAVED; no hardware PCM exists in this configuration.
        if lib.snd_pcm_set_params(handle, 2, 3, 2, 48000, 0, 100000) < 0:
            raise RuntimeError('Synthetic PCM configuration failed')
        buffer = ctypes.create_string_buffer(4096 * 4)
        remaining = signal.FRAMES
        while remaining:
            count = min(remaining, 4096)
            received = lib.snd_pcm_readi(handle, buffer, count)
            if received <= 0:
                raise RuntimeError(f'Synthetic PCM read failed: {received}')
            sys.stdout.buffer.write(buffer.raw[:received * 4])
            remaining -= received
    finally:
        lib.snd_pcm_close(handle)

class SyntheticAlsaTest(unittest.TestCase):
    def test_file_pcm_without_device_enumeration(self):
        with tempfile.TemporaryDirectory(prefix='nv-p2-alsa-') as directory:
            raw, config = Path(directory) / 'stereo.raw', Path(directory) / 'alsa.conf'
            signal.generate(raw)
            # The entire configuration contains only a null slave and this file PCM;
            # it does not include system ALSA configuration or any hardware PCM.
            config.write_text('pcm.nv_null { type null }\npcm.nv_p2_test { type file slave.pcm "nv_null" file "/dev/null" infile "' + str(raw) + '" format "raw" }\n')
            run = subprocess.run([sys.executable, '-I', __file__, '--read-pcm'], env={'ALSA_CONFIG_PATH': str(config), 'PATH': '/usr/bin:/bin', 'LANG': 'C'}, capture_output=True, timeout=20)
            self.assertEqual(run.returncode, 0, run.stderr.decode(errors='replace'))
            self.assertEqual(run.stdout, raw.read_bytes())

if __name__ == '__main__':
    if sys.argv[1:] == ['--read-pcm']:
        read_pcm()
    else:
        unittest.main()
