"""Fake-backend tests for the shared reference streaming worker; no devices are opened."""
import io
import json
import threading
import unittest

from test_microphone_reference import FakeAudio
import portaudio_stream_worker as worker


class StreamingTests(unittest.TestCase):
    def config(self):
        return dict(device=0, expected_name='Fixture input', expected_host_api='Fake backend',
                    duration=2 / 8000, rate=8000, channels=2)

    def test_incremental_output_and_confirmed_close(self):
        audio, out = FakeAudio(), io.StringIO()
        self.assertEqual(worker.run(audio, self.config(), out, threading.Event()), 0)
        messages = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual([m['type'] for m in messages], ['ready', 'pcm', 'complete'])
        self.assertEqual(messages[-1]['report']['frames'], 2)
        self.assertTrue(audio.closed)

    def test_discontinuity_or_close_failure_does_not_complete(self):
        for args in ({'status': 'overflow'}, {'close_error': True}, {'different_rate': True}):
            audio, out = FakeAudio(**args), io.StringIO()
            self.assertEqual(worker.run(audio, self.config(), out, threading.Event()), 1)
            self.assertNotIn('"type":"complete"', out.getvalue())
            self.assertTrue(audio.closed)

    def test_backpressure_aborts_without_claiming_continuity(self):
        class BurstAudio(FakeAudio):
            def RawInputStream(self, **kwargs):
                owner = self
                class Stream:
                    samplerate = kwargs['samplerate']
                    channels = kwargs['channels']
                    def start(self):
                        owner.opened = True
                        try:
                            for _ in range(20): kwargs['callback'](bytes(65536), 16384, {}, '')
                        except (owner.CallbackAbort, owner.CallbackStop): pass
                        kwargs['finished_callback']()
                    def close(self, ignore_errors=True): owner.closed = True
                return Stream()
        audio, out = BurstAudio(), io.StringIO()
        config = {**self.config(), 'rate': 48000, 'duration': 20 * 16384 / 48000}
        self.assertEqual(worker.run(audio, config, out, threading.Event()), 1)
        self.assertIn('Streaming consumer fell behind', out.getvalue())
        self.assertNotIn('"type":"complete"', out.getvalue())
        self.assertTrue(audio.closed)

    def test_cancellation_closes_an_idle_stream(self):
        class IdleAudio(FakeAudio):
            def RawInputStream(self, **kwargs):
                owner = self
                class Stream:
                    samplerate = kwargs['samplerate']
                    channels = kwargs['channels']
                    def start(self): owner.opened = True
                    def close(self, ignore_errors=True): owner.closed = True
                return Stream()
        audio, out, cancelled = IdleAudio(), io.StringIO(), threading.Event()
        timer = threading.Timer(.1, cancelled.set); timer.start()
        try: self.assertEqual(worker.run(audio, self.config(), out, cancelled), 1)
        finally: timer.cancel()
        self.assertIn('Capture cancelled', out.getvalue())
        self.assertTrue(audio.closed)


if __name__ == '__main__':
    unittest.main()
