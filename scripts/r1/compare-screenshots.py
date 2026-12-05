#!/usr/bin/env python3
# Nodevision/scripts/r1/compare-screenshots.py
# Compare reviewed PNG baselines without creating or modifying them.
import argparse
import json
import sys

try:
    from PIL import Image, ImageChops, UnidentifiedImageError
except ImportError:
    print('BLOCKED screenshot comparison requires Pillow', file=sys.stderr)
    raise SystemExit(2)

parser = argparse.ArgumentParser(description='Compare a reviewed PNG baseline with an actual screenshot; never update baselines.')
parser.add_argument('baseline')
parser.add_argument('actual')
parser.add_argument('--channel-tolerance', type=int, default=5)
parser.add_argument('--max-different-fraction', type=float, default=0.005)
args = parser.parse_args()
if not 0 <= args.channel_tolerance <= 16 or not 0 <= args.max_different_fraction <= 0.02:
    parser.error('Tolerance must be 0–16 and maximum differing fraction 0–0.02')
try:
    with Image.open(args.baseline) as expected, Image.open(args.actual) as actual:
        if expected.format != 'PNG' or actual.format != 'PNG':
            raise ValueError('Both screenshots must be PNG')
        if expected.size != actual.size:
            print(json.dumps({'status': 'FAIL', 'reason': 'dimensions differ', 'baseline': expected.size, 'actual': actual.size}))
            raise SystemExit(1)
        width, height = expected.size
        if width < 1 or height < 1 or width * height > 20000000:
            raise ValueError('Screenshot dimensions exceed comparison limit')
        baseline = expected.convert('RGBA')
        image = actual.convert('RGBA')
        channels = ImageChops.difference(baseline, image).split()
        threshold = [0 if value <= args.channel_tolerance else 255 for value in range(256)]
        mask = channels[0].point(threshold)
        for channel in channels[1:]:
            mask = ImageChops.lighter(mask, channel.point(threshold))
        different = mask.histogram()[255]
        fraction = different / (width * height)
        passed = fraction <= args.max_different_fraction
        print(json.dumps({'status': 'PASS' if passed else 'FAIL', 'width': width, 'height': height, 'differentPixels': different, 'differentFraction': fraction, 'channelTolerance': args.channel_tolerance, 'maxDifferentFraction': args.max_different_fraction}))
        raise SystemExit(0 if passed else 1)
except FileNotFoundError as error:
    print(f'BLOCKED screenshot missing: {error.filename}', file=sys.stderr)
    raise SystemExit(2)
except (UnidentifiedImageError, OSError, ValueError) as error:
    print(f'FAIL screenshot comparison: {error}', file=sys.stderr)
    raise SystemExit(1)
