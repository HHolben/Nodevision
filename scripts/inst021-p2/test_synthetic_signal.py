# Nodevision/scripts/inst021-p2/test_synthetic_signal.py
# Verify the independent sample pattern and corruption detection without audio hardware.
import importlib.util
import tempfile
import unittest
import wave
from pathlib import Path

spec = importlib.util.spec_from_file_location('synthetic_signal', Path(__file__).with_name('synthetic-signal.py'))
signal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(signal)

class SyntheticSignalTest(unittest.TestCase):
    def test_stereo_pattern_and_corruption(self):
        with tempfile.TemporaryDirectory() as directory:
            raw, wav = Path(directory) / 'source.raw', Path(directory) / 'output.wav'
            signal.generate(raw)
            data = raw.read_bytes()
            self.assertEqual(len(data), 960000)
            self.assertNotEqual(signal.samples(1)[0], signal.samples(1)[1])
            with wave.open(str(wav), 'wb') as output:
                output.setparams((2, 2, 48000, 0, 'NONE', 'not compressed'))
                output.writeframes(data)
            self.assertEqual(signal.inspect(wav)['frames'], 240000)
            changed = bytearray(wav.read_bytes()); changed[-1] ^= 1; wav.write_bytes(changed)
            with self.assertRaisesRegex(ValueError, 'Unexpected stereo samples'):
                signal.inspect(wav)
            with self.assertRaises(FileExistsError):
                signal.generate(raw)

if __name__ == '__main__':
    unittest.main()
