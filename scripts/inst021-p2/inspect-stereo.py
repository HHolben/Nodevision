#!/usr/bin/python3
"""Independently check every frame of the P2 deterministic stereo WAV."""
import json
import struct
import sys
import wave
from pathlib import Path


def inspect(path):
    with wave.open(str(path), 'rb') as source:
        if (source.getnchannels(), source.getsampwidth(), source.getframerate(),
                source.getnframes(), source.getcomptype()) != (2, 2, 48000, 240000, 'NONE'):
            raise ValueError('Expected 240000 frames of 48 kHz stereo PCM16.')
        for offset in range(0, 240000, 4096):
            count = min(4096, 240000 - offset)
            raw = source.readframes(count)
            if len(raw) != count * 4:
                raise ValueError('Truncated PCM data.')
            for local, (left, right) in enumerate(struct.iter_unpack('<hh', raw)):
                frame = offset + local
                # Independent specification: two 512-frame integer ramps, with
                # right advancing seven positions for every left position.
                expected_left = ((frame & 511) << 5) - 8192
                expected_right = (((7 * frame) & 511) << 5) - 8192
                if left != expected_left or right != expected_right:
                    raise ValueError(f'Unexpected samples at frame {frame}.')
    return {'passed': True, 'frames': 240000, 'sampleRate': 48000, 'channels': 2,
            'sampleFormat': 'PCM16 little-endian', 'inspectedFrames': 240000}


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_absolute():
        raise SystemExit('Usage: inspect-stereo.py ABSOLUTE_WAV_PATH')
    try:
        print(json.dumps(inspect(sys.argv[1]), sort_keys=True))
    except (OSError, EOFError, ValueError, wave.Error) as error:
        print(json.dumps({'passed': False, 'diagnostic': str(error)}, sort_keys=True))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
