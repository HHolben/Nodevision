#!/usr/bin/env python3
"""Explicit trusted-process streaming wrapper around the standalone microphone reference."""
import argparse
import base64
import json
import os
import queue
import signal
import sys
import threading

import microphone_reference as microphone


def run(audio, config, output, cancelled):
    blocks = queue.Queue(maxsize=16)
    ready, finished = threading.Event(), threading.Event()
    outcome = {}

    def on_chunk(raw):
        # Never block PortAudio's callback. A full queue invalidates continuity.
        for offset in range(0, len(raw), 65536):
            try:
                blocks.put_nowait(raw[offset:offset + 65536])
            except queue.Full as error:
                raise RuntimeError('Streaming consumer fell behind') from error

    def on_ready(rate, channels):
        outcome['ready'] = {'rate': rate, 'channels': channels}
        ready.set()

    def capture():
        try:
            _, outcome['report'] = microphone.acquire(audio, **config, on_chunk=on_chunk,
                                                       on_ready=on_ready, cancel=cancelled)
        except BaseException as error:
            outcome['error'] = str(error) or type(error).__name__
        finally:
            finished.set()

    def emit(message):
        output.write(json.dumps(message, separators=(',', ':')) + '\n')
        output.flush()

    thread = threading.Thread(target=capture, daemon=True)
    thread.start()
    try:
        while not ready.wait(.05):
            if finished.is_set() or cancelled.is_set(): break
        if ready.is_set() and not cancelled.is_set():
            emit({'type': 'ready', **outcome['ready']})
        while not cancelled.is_set() and (not finished.is_set() or not blocks.empty()):
            try: raw = blocks.get(timeout=.05)
            except queue.Empty: continue
            emit({'type': 'pcm', 'data': base64.b64encode(raw).decode('ascii')})
        if cancelled.is_set():
            thread.join(12)
        else:
            thread.join()
        if thread.is_alive(): raise RuntimeError('Capture thread did not close')
        if cancelled.is_set(): raise RuntimeError('Capture cancelled')
        if 'error' in outcome: raise RuntimeError(outcome['error'])
        emit({'type': 'complete', 'report': outcome['report']})
        return 0
    except (BrokenPipeError, KeyboardInterrupt):
        cancelled.set()
        thread.join(12)
        return 1
    except Exception as error:
        cancelled.set()
        thread.join(12)
        try: emit({'type': 'error', 'message': str(error)})
        except BrokenPipeError: pass
        return 1


def main():
    parser = argparse.ArgumentParser(description='Trusted explicit PortAudio PCM streaming worker')
    parser.add_argument('--device', type=int, required=True)
    parser.add_argument('--expect-name', required=True)
    parser.add_argument('--expect-host-api', required=True)
    parser.add_argument('--frames', type=int, required=True)
    parser.add_argument('--rate', type=int, required=True)
    parser.add_argument('--channels', type=int, choices=(1, 2), required=True)
    args = parser.parse_args()
    if not 8000 <= args.rate <= 192000 or args.frames < 1 or args.frames * args.channels > 4_000_000 or args.frames / args.rate > 30:
        parser.error('Invalid rate, frame count or duration')
    import sounddevice as audio
    cancelled = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: cancelled.set())
    def parent_watch():
        try: os.read(0, 1)
        finally: cancelled.set()
    threading.Thread(target=parent_watch, daemon=True).start()
    config = dict(device=args.device, expected_name=args.expect_name, expected_host_api=args.expect_host_api,
                  duration=args.frames / args.rate, rate=args.rate, channels=args.channels)
    return run(audio, config, sys.stdout, cancelled)


if __name__ == '__main__':
    sys.exit(main())
