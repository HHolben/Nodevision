# Exercise the independent verifier against generated data and deliberate faults.
import importlib.util
import tempfile
import unittest
import wave
from pathlib import Path


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


signal = load('signal', 'synthetic-signal.py')
inspector = load('inspector', 'inspect-stereo.py')


class IndependentInspectionTest(unittest.TestCase):
    def test_all_frames_and_channel_order(self):
        with tempfile.TemporaryDirectory() as directory:
            raw, wav = Path(directory) / 'source.raw', Path(directory) / 'capture.wav'
            signal.generate(raw)
            data = raw.read_bytes()
            def write(samples):
                with wave.open(str(wav), 'wb') as output:
                    output.setparams((2, 2, 48000, 0, 'NONE', 'not compressed'))
                    output.writeframes(samples)
            write(data)
            self.assertEqual(inspector.inspect(wav)['inspectedFrames'], 240000)
            damaged = bytearray(data); damaged[-1] ^= 1; write(damaged)
            with self.assertRaisesRegex(ValueError, 'frame 239999'):
                inspector.inspect(wav)
            swapped = bytearray(data)
            for offset in range(0, len(swapped), 4):
                swapped[offset:offset + 4] = swapped[offset + 2:offset + 4] + swapped[offset:offset + 2]
            write(swapped)
            with self.assertRaisesRegex(ValueError, 'frame 1'):
                inspector.inspect(wav)
            write(data[:-4])
            with self.assertRaisesRegex(ValueError, 'Expected 240000'):
                inspector.inspect(wav)


if __name__ == '__main__':
    unittest.main()
