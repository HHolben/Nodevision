#!/usr/bin/python3
# Nodevision/scripts/inst021-p2/synthetic-signal.py
# Generate and independently inspect the deterministic guest-only stereo signal.
import os
import struct
import sys
import wave
from pathlib import Path

FRAMES = 240000
RATE = 48000

def samples(index):
    return ((index % 512 - 256) * 32, ((index * 7) % 512 - 256) * 32)

def generate(path):
    descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
    with os.fdopen(descriptor, 'wb') as output:
        for offset in range(0, FRAMES, 4096):
            block = bytearray()
            for index in range(offset, min(offset + 4096, FRAMES)):
                block.extend(struct.pack('<hh', *samples(index)))
            output.write(block)

def inspect(path):
    with wave.open(str(path), 'rb') as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes(), wav.getcomptype()) != (2, 2, RATE, FRAMES, 'NONE'):
            raise ValueError('Expected five seconds of 48 kHz stereo PCM16.')
        offset = 0
        while offset < FRAMES:
            count = min(4096, FRAMES - offset)
            data = wav.readframes(count)
            if len(data) != count * 4:
                raise ValueError('Incomplete PCM data.')
            for local, pair in enumerate(struct.iter_unpack('<hh', data)):
                if pair != samples(offset + local):
                    raise ValueError(f'Unexpected stereo samples at frame {offset + local}.')
            offset += count
    return {'frames': FRAMES, 'sampleRate': RATE, 'channels': 2, 'expectedSamples': True}

def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ('generate', 'inspect') or not Path(sys.argv[2]).is_absolute():
        raise SystemExit('Usage: synthetic-signal.py generate|inspect ABSOLUTE_PATH')
    if sys.argv[1] == 'generate':
        generate(sys.argv[2]); print('Generated 240000 deterministic stereo PCM16 frames.')
    else:
        import json
        print(json.dumps(inspect(sys.argv[2]), sort_keys=True))

if __name__ == '__main__':
    main()
