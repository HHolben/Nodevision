#!/usr/bin/env python3
"""Explicitly operated PortAudio microphone reference; never used by Nodevision's server."""
import argparse
import hashlib
import json
import math
import os
import sys
import threading
import wave


def observations(audio):
    """PortAudio indices are session-local, not stable physical identities."""
    devices = audio.query_devices()
    hosts = audio.query_hostapis()
    return [dict(index=i, name=d['name'], host_api=hosts[d['hostapi']]['name'],
                 classification=('input-output' if d['max_input_channels'] and d['max_output_channels'] else
                                 'input' if d['max_input_channels'] else 'output'),
                 max_input_channels=d['max_input_channels'], max_output_channels=d['max_output_channels'],
                 default_sample_rate=d['default_samplerate'], origin='unknown', availability='observed',
                 limitations='PortAudio enumeration does not prove physical origin, connection, supported rates or permission.')
            for i, d in enumerate(devices)]


def acquire(audio, *, device, expected_name, expected_host_api, duration, rate, channels,
            on_chunk=None, on_ready=None, cancel=None):
    if (not isinstance(device, int) or device < 0 or not expected_name or not expected_host_api or
            not isinstance(rate, int) or not 8000 <= rate <= 192000 or channels not in (1, 2) or
            not math.isfinite(duration) or not 0 < duration <= 30 or sys.byteorder != 'little'):
        raise ValueError('Invalid device, duration, rate, channels or unsupported byte order.')
    frames = round(duration * rate)
    if frames < 1 or frames * channels > 4_000_000:
        raise ValueError('Recording exceeds the sample limit.')
    info = audio.query_devices(device)
    host_api = audio.query_hostapis(info['hostapi'])['name']
    if info['name'] != expected_name or host_api != expected_host_api or info['max_input_channels'] < channels:
        raise ValueError('Input index/name changed or requested channels are unavailable; list devices again.')
    audio.check_input_settings(device=device, channels=channels, samplerate=rate, dtype='int16')
    chunks, fault, finished = [], [], threading.Event()
    count = 0

    def callback(data, block_frames, timing, status):
        nonlocal count
        if cancel is not None and cancel.is_set():
            raise audio.CallbackAbort
        if status:
            fault.append('PortAudio reported a discontinuity: ' + str(status))
            raise audio.CallbackAbort
        if block_frames < 1 or block_frames > 262144 or len(data) != block_frames * channels * 2:
            fault.append('Invalid input block size.')
            raise audio.CallbackAbort
        raw = bytes(data)
        take = min(block_frames, frames - count)
        try:
            if on_chunk is None:
                chunks.append(raw[:take * channels * 2])
            else:
                on_chunk(raw[:take * channels * 2])
        except Exception as error:
            fault.append('Cannot deliver input block: ' + str(error))
            raise audio.CallbackAbort
        count += take
        if count == frames:
            raise audio.CallbackStop

    stream = audio.RawInputStream(device=device, samplerate=rate, channels=channels, dtype='int16',
                                  callback=callback, finished_callback=finished.set)
    try:
        stream.start()
        actual_rate = stream.samplerate
        if not math.isfinite(actual_rate) or actual_rate != rate or stream.channels != channels:
            raise RuntimeError('PortAudio stream rate or channel count differs from the request.')
        if on_ready is not None:
            on_ready(actual_rate, stream.channels)
        if cancel is None:
            if not finished.wait(duration + 10):
                raise TimeoutError('Capture did not finish within its deadline; stream is being closed.')
        else:
            import time
            deadline = time.monotonic() + duration + 10
            while not finished.wait(min(.1, max(0, deadline - time.monotonic()))):
                if cancel.is_set(): raise RuntimeError('Capture cancelled.')
                if time.monotonic() >= deadline: raise TimeoutError('Capture did not finish within its deadline; stream is being closed.')
    finally:
        stream.close(ignore_errors=False)
    if fault:
        raise RuntimeError(fault[0])
    if cancel is not None and cancel.is_set():
        raise RuntimeError('Capture cancelled.')
    if count != frames:
        raise RuntimeError('Stream ended before the requested frames were captured.')
    pcm = b''.join(chunks)
    return pcm, dict(device_index=device, device_name=info['name'], host_api=host_api,
                     requested_sample_rate=rate, reported_stream_sample_rate=actual_rate, channels=channels,
                     frames=count, sample_format='signed 16-bit little-endian interleaved PCM',
                     continuity='No PortAudio discontinuity was reported; continuity is not independently verified.')


def write_wav(path, pcm, *, rate, channels):
    """Refuse overwrite; remove a newly created incomplete file if encoding fails."""
    created = False
    try:
        with open(path, 'xb') as out:
            created = True
            with wave.open(out, 'wb') as wav:
                wav.setnchannels(channels); wav.setsampwidth(2); wav.setframerate(rate); wav.writeframes(pcm)
            out.flush(); os.fsync(out.fileno())
    except BaseException:
        if created:
            try: os.unlink(path)
            except OSError: pass
        raise


def write_metadata(path, wav_path, report):
    digest = hashlib.sha256()
    with open(wav_path, 'rb') as source:
        for chunk in iter(lambda: source.read(65536), b''):
            digest.update(chunk)
    metadata = {'kind': 'nodevision.microphone-wav-acquisition', 'version': 1, 'wavSha256': digest.hexdigest(),
                'acquisition': report, 'note': 'Engineering reference metadata is not authenticated.'}
    created = False
    try:
        with open(path, 'x', encoding='utf-8') as out:
            created = True
            json.dump(metadata, out, indent=2, allow_nan=False); out.write('\n')
    except BaseException:
        if created:
            try: os.unlink(path)
            except OSError: pass
        raise
    return metadata


def main():
    parser = argparse.ArgumentParser(description='Standalone microphone engineering reference. No hardware opens until record is explicitly invoked.')
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('list', help='List PortAudio endpoints without recording')
    record = commands.add_parser('record', help='Explicitly acquire one bounded WAV')
    record.add_argument('--device', type=int, required=True, help='Input index from a fresh list')
    record.add_argument('--expect-name', required=True, help='Exact input name shown by list')
    record.add_argument('--expect-host-api', required=True, help='Exact host API shown by list')
    record.add_argument('--seconds', type=float, required=True)
    record.add_argument('--rate', type=int, required=True)
    record.add_argument('--channels', type=int, choices=[1, 2], required=True)
    record.add_argument('--output', required=True, help='New WAV path; existing files are not overwritten')
    record.add_argument('--metadata', help='Optional new Nodevision-compatible JSON metadata path')
    args = parser.parse_args()
    try:
        import sounddevice as audio
    except (ImportError, OSError) as error:
        parser.exit(2, f'PortAudio/sounddevice unavailable: {error}\n')
    try:
        if args.command == 'list':
            print(json.dumps({'backend': 'PortAudio / python-sounddevice', 'devices': observations(audio)}, indent=2))
        else:
            if args.metadata and os.path.abspath(args.metadata) == os.path.abspath(args.output):
                raise ValueError('WAV and metadata paths must be distinct.')
            if os.path.lexists(args.output) or (args.metadata and os.path.lexists(args.metadata)):
                raise FileExistsError('Choose new output and metadata paths; existing files are not overwritten.')
            print(f'Recording selected input {args.device}: {args.expect_name!r}; {args.seconds}s, {args.rate} Hz, {args.channels} channel(s). Ctrl+C cancels.', file=sys.stderr)
            pcm, report = acquire(audio, device=args.device, expected_name=args.expect_name, expected_host_api=args.expect_host_api, duration=args.seconds, rate=args.rate, channels=args.channels)
            write_wav(args.output, pcm, rate=args.rate, channels=args.channels)
            if args.metadata:
                try: write_metadata(args.metadata, args.output, report)
                except Exception as error: raise RuntimeError(f'WAV was written but metadata was not; preserve or remove it deliberately: {error}') from error
            print(json.dumps({**report, 'output': args.output}, indent=2))
    except KeyboardInterrupt:
        parser.exit(130, 'Capture cancelled; no WAV was written.\n')
    except Exception as error:
        parser.exit(1, f'Microphone operation failed: {error}\n')


if __name__ == '__main__':
    main()
