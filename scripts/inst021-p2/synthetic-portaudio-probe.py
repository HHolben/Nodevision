#!/usr/bin/python3
"""Diagnostic PortAudio worker probe with an isolated, hardware-free ALSA config.

This is not the installed production adapter or a P2 acceptance campaign.
"""
import argparse
import base64
import importlib.util
import json
import os
import struct
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT_DIR = ROOT / 'scripts/instrumentation'
LIMIT = 2_000_000


def invoke(script, arguments, environment, dependency_dir=None, timeout=20):
    # -I ignores PYTHONPATH and user site configuration. The optional directory
    # is explicit, solely for development hosts without a system sounddevice.
    bootstrap = ('import runpy,sys; '
                 'sys.path[:0]=[sys.argv[1],sys.argv[2]] if sys.argv[2] else [sys.argv[1]]; '
                 'sys.argv=sys.argv[3:]; runpy.run_path(sys.argv[0],run_name="__main__")')
    command = ['/usr/bin/python3', '-I', '-c', bootstrap, str(SCRIPT_DIR), dependency_dir or '', str(script), *arguments]
    started = time.monotonic()
    process = subprocess.Popen(command, env=environment, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    output, errors = bytearray(), bytearray()
    def drain(stream, target, limit):
        while True:
            block = stream.read(65536)
            if not block:
                break
            target.extend(block[:max(0, limit + 1 - len(target))])
    readers = [threading.Thread(target=drain, args=(process.stdout, output, LIMIT)),
               threading.Thread(target=drain, args=(process.stderr, errors, 8192))]
    for reader in readers: reader.start()
    try:
        process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        process.kill(); process.wait(); raise RuntimeError('PortAudio probe timed out.')
    finally:
        process.stdin.close()
        for reader in readers: reader.join()
        process.stdout.close(); process.stderr.close()
    if len(output) > LIMIT:
        raise RuntimeError('PortAudio probe exceeded the output limit.')
    return process.returncode, bytes(output), bytes(errors), time.monotonic() - started


def build_clocked(directory, include=None):
    if include and (not Path(include).is_absolute() or not Path(include).is_dir()):
        raise ValueError('ALSA include directory must be an existing absolute path.')
    output = Path(directory) / 'libasound_module_pcm_nvclock.so'
    command = ['/usr/bin/gcc', '-std=c11', '-D_POSIX_C_SOURCE=200809L', '-DPIC', '-Wall', '-Wextra', '-Werror', '-fPIC', '-shared']
    if include: command.extend(['-I', include])
    command.extend([str(Path(__file__).with_name('clocked-pcm.c')), '-Wl,-z,relro,-z,now', '-l:libasound.so.2', '-o', str(output)])
    result = subprocess.run(command, env={'PATH': '/usr/bin:/bin', 'LANG': 'C'}, capture_output=True, text=True, timeout=30)
    if result.returncode: raise RuntimeError('Clocked ALSA plugin build failed: ' + result.stderr[:1000])


def probe(dependency_dir=None, alsa_include=None, source='clocked'):
    if os.path.exists('/dev/snd') or os.path.exists('/dev/dsp'):
        raise RuntimeError('A guest without audio devices is required.')
    if dependency_dir and (not Path(dependency_dir).is_absolute() or not Path(dependency_dir).is_dir()):
        raise ValueError('Dependency directory must be an existing absolute path.')
    with tempfile.TemporaryDirectory(prefix='nv-p2-portaudio-') as directory:
        root = Path(directory)
        config = root / 'alsa.conf'
        env = {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'ALSA_CONFIG_PATH': str(config)}
        if source == 'clocked':
            build_clocked(root, alsa_include)
            name = 'nv_p2_clocked'
            config.write_text('pcm.nv_p2_clocked { type nvclock hint { show on description "Nodevision P2 clocked synthetic input" } }\n')
            env['ALSA_PLUGIN_DIR'] = str(root)
        elif source == 'unclocked':
            spec = importlib.util.spec_from_file_location('p2_signal', Path(__file__).with_name('synthetic-signal.py'))
            module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
            module.generate(root / 'stereo.raw'); name = 'nv_p2_stereo'
            config.write_text('pcm.nv_null { type null }\npcm.nv_p2_stereo { type file slave.pcm "nv_null" file "/dev/null" infile "' +
                              str(root / 'stereo.raw') + '" format "raw" hint { show on description "Nodevision P2 synthetic input" } }\n')
        else:
            raise ValueError('Unknown synthetic source.')
        code, output, error, _ = invoke(SCRIPT_DIR / 'microphone_reference.py', ['list'], env, dependency_dir)
        if code:
            raise RuntimeError('PortAudio discovery failed: ' + error.decode('utf-8', 'replace')[:500])
        inventory = json.loads(output)
        matches = [item for item in inventory['devices'] if item['name'] == name and item['host_api'] == 'ALSA']
        if len(matches) != 1 or matches[0]['max_input_channels'] < 2:
            raise RuntimeError('Synthetic ALSA input is absent, ambiguous or lacks stereo input.')
        args = ['--device', str(matches[0]['index']), '--expect-name', name, '--expect-host-api', 'ALSA',
                '--frames', '240000', '--rate', '48000', '--channels', '2']
        code, output, error, elapsed = invoke(SCRIPT_DIR / 'portaudio_stream_worker.py', args, env, dependency_dir)
        messages = [json.loads(line) for line in output.splitlines()]
        if code or not messages or messages[0] != {'type': 'ready', 'rate': 48000.0, 'channels': 2} or messages[-1].get('type') != 'complete':
            detail = next((item.get('message') for item in messages if item.get('type') == 'error'), None)
            raise RuntimeError('Production worker failed: ' + str(detail or error.decode('utf-8', 'replace')[:500]))
        if any(item.get('type') != 'pcm' for item in messages[1:-1]):
            raise RuntimeError('Unexpected PortAudio worker message.')
        chunks = [base64.b64decode(item['data'], validate=True) for item in messages[1:-1]]
        if any(not chunk or len(chunk) > 65536 or len(chunk) % 4 for chunk in chunks):
            raise RuntimeError('Invalid synthetic PCM block boundary.')
        pcm = b''.join(chunks)
        report = messages[-1].get('report', {})
        if len(pcm) != 960000 or (report.get('frames'), report.get('reported_stream_sample_rate'), report.get('channels')) != (240000, 48000, 2):
            raise RuntimeError('Synthetic worker frame count differs from the request.')
        for frame, (left, right) in enumerate(struct.iter_unpack('<hh', pcm)):
            if left != ((frame & 511) << 5) - 8192 or right != (((frame * 7) & 511) << 5) - 8192:
                raise RuntimeError(f'Unexpected PCM at frame {frame}.')
        if not 4.7 <= elapsed <= 8.5:
            raise RuntimeError(f'Synthetic input was not paced near real time: {elapsed:.3f} seconds.')
        return {'passed': True, 'frames': 240000, 'channels': 2, 'sampleRate': 48000, 'elapsedSeconds': round(elapsed, 3),
                'backend': 'ALSA', 'source': source, 'scope': 'isolated worker probe; not installed production integration'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dependency-dir', help='Explicit development-only directory containing sounddevice')
    parser.add_argument('--alsa-include', help='Explicit development-only ALSA header directory')
    parser.add_argument('--source', choices=('clocked', 'unclocked'), default='clocked')
    args = parser.parse_args()
    try:
        print(json.dumps(probe(args.dependency_dir, args.alsa_include, args.source), sort_keys=True))
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.TimeoutExpired, json.JSONDecodeError) as error:
        print(json.dumps({'passed': False, 'diagnostic': str(error), 'scope': 'isolated worker probe'}, sort_keys=True))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
