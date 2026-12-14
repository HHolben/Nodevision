# Validate probe verdicts without invoking audio or creating device nodes.
import base64
import importlib.util
import json
import struct
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('probe', Path(__file__).with_name('synthetic-portaudio-probe.py'))
probe = importlib.util.module_from_spec(spec); spec.loader.exec_module(probe)


def responses(elapsed=5, frames=240000):
    inventory = {'devices': [{'name': 'nv_p2_clocked', 'host_api': 'ALSA', 'index': 1, 'max_input_channels': 2}]}
    pcm = b''.join(struct.pack('<hh', ((i & 511) << 5) - 8192, (((i * 7) & 511) << 5) - 8192) for i in range(frames))
    messages = [{'type': 'ready', 'rate': 48000, 'channels': 2}]
    messages.extend({'type': 'pcm', 'data': base64.b64encode(pcm[i:i + 65536]).decode()} for i in range(0, len(pcm), 65536))
    messages.append({'type': 'complete', 'report': {'frames': frames, 'reported_stream_sample_rate': 48000, 'channels': 2}})
    return [(0, json.dumps(inventory).encode(), b'', .1),
            (0, ('\n'.join(map(json.dumps, messages)) + '\n').encode(), b'', elapsed)]


class ProbeTest(unittest.TestCase):
    def test_pacing_and_frame_count_are_mandatory(self):
        with patch.object(probe.os.path, 'exists', return_value=False), patch.object(probe, 'build_clocked'):
            with patch.object(probe, 'invoke', side_effect=responses()):
                self.assertEqual(probe.probe()['frames'], 240000)
            with patch.object(probe, 'invoke', side_effect=responses(elapsed=.2)):
                with self.assertRaisesRegex(RuntimeError, 'not paced'):
                    probe.probe()
            with patch.object(probe, 'invoke', side_effect=responses(frames=32)):
                with self.assertRaisesRegex(RuntimeError, 'frame count'):
                    probe.probe()

    def test_refuses_to_invoke_audio_when_device_nodes_exist(self):
        with patch.object(probe.os.path, 'exists', return_value=True), patch.object(probe, 'invoke') as invoke:
            with self.assertRaisesRegex(RuntimeError, 'without audio devices'):
                probe.probe()
            invoke.assert_not_called()


if __name__ == '__main__':
    unittest.main()
