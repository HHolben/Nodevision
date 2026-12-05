#!/usr/bin/env python3
# Nodevision/scripts/r1/compare_screenshots_test.py
# Test visual comparison, thresholds and immutable baseline handling with disposable images.
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

try:
    from PIL import Image
except ImportError:
    print('BLOCKED visual comparison tests require Pillow', file=sys.stderr)
    raise SystemExit(2)

SCRIPT = os.path.join(os.path.dirname(__file__), 'compare-screenshots.py')

class ComparisonTests(unittest.TestCase):
    def test_pixels_alpha_dimensions_and_missing_baseline(self):
        with tempfile.TemporaryDirectory() as root:
            baseline, actual = (os.path.join(root, name) for name in ('baseline.png', 'actual.png'))
            Image.new('RGBA', (20, 20), (100, 80, 60, 255)).save(baseline)
            with open(baseline, 'rb') as file:
                before = hashlib.sha256(file.read()).hexdigest()
            image = Image.new('RGBA', (20, 20), (100, 80, 60, 255)); image.putpixel((0, 0), (104, 80, 60, 255)); image.save(actual)
            def run(*arguments): return subprocess.run([sys.executable, SCRIPT, *arguments], capture_output=True, text=True)
            self.assertEqual(run(baseline, actual).returncode, 0)
            image.putpixel((1, 0), (100, 80, 60, 0)); image.putpixel((2, 0), (0, 0, 0, 255)); image.save(actual)
            result = run(baseline, actual); self.assertEqual(result.returncode, 0); self.assertEqual(json.loads(result.stdout)['differentPixels'], 2)
            image.putpixel((3, 0), (0, 0, 0, 255)); image.save(actual); self.assertEqual(run(baseline, actual).returncode, 1)
            Image.new('RGB', (21, 20)).save(actual); self.assertEqual(run(baseline, actual).returncode, 1)
            self.assertEqual(run(os.path.join(root, 'absent.png'), actual).returncode, 2)
            self.assertEqual(run(baseline, actual, '--max-different-fraction', '1').returncode, 2)
            with open(baseline, 'rb') as file: self.assertEqual(hashlib.sha256(file.read()).hexdigest(), before)

if __name__ == '__main__':
    unittest.main()
