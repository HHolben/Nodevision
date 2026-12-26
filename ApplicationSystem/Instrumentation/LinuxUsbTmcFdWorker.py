#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdWorker.py
# A trusted parent passes an already-open FD 3. This process never resolves or opens a device path.
import base64
import fcntl
import json
import math
import os
import platform
import re
import struct
import sys

queries = {'*IDN?', '*OPC?', 'SELECT:CH1?', 'ACQUIRE:STATE?', 'ACQUIRE:NUMACQ?', 'DATA:SOURCE?', 'DATA:ENCDG?', 'DATA:RESOLUTION?', 'DATA:COMPOSITION?', 'DATA:COMPOSITION:AVAILABLE?', 'DATA:START?', 'DATA:STOP?', 'CURVE?'}
queries.update('WFMOUTPRE:' + field + '?' for field in ('NR_PT', 'BYT_NR', 'BN_FMT', 'BYT_OR', 'PT_FMT', 'PT_ORDER', 'PT_OFF', 'XINCR', 'XZERO', 'XUNIT', 'YMULT', 'YOFF', 'YZERO', 'YUNIT', 'ENCDG', 'RECORDLENGTH'))
for channel in (1, 2):
    queries.update((f'OUTP{channel}:STAT?', f'OUTP{channel}:IMP?', f'SOUR{channel}:FUNC?', f'SOUR{channel}:FREQ?', f'SOUR{channel}:VOLT?', f'SOUR{channel}:VOLT:UNIT?', f'SOUR{channel}:VOLT:OFFS?'))
args = sys.argv[1:]
allow_transfer = '--transfer-setup' in args
allow_afg = '--afg-output' in args
if allow_afg:
    args = [arg for arg in args if arg != '--afg-output']
if allow_afg and allow_transfer:
    sys.exit(1)
if allow_transfer:
    queries.update(('DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000'))
    args = [arg for arg in args if arg != '--transfer-setup']

def afg_command_allowed(command):
    if not isinstance(command, str) or len(command) > 128:
        return False
    queries = {'*IDN?', '*OPC?', 'TRACE:DATA? EMEMORY'}
    for n in (1, 2):
        queries.update((f'OUTP{n}:STAT?', f'OUTP{n}:IMP?', f'OUTP{n}:POL?', f'SOUR{n}:FUNC?', f'SOUR{n}:FREQ?', f'SOUR{n}:VOLT?', f'SOUR{n}:VOLT:UNIT?', f'SOUR{n}:VOLT:OFFS?', f'SOUR{n}:FREQ:CONC?', f'SOUR{n}:VOLT:CONC?', f'SOUR{n}:FREQ:MODE?', f'SOUR{n}:COMB:FEED?'))
        queries.update(f'SOUR{n}:{mode}:STAT?' for mode in ('BURST', 'AM', 'FM', 'PM', 'FSK', 'PWM'))
    if command in queries or re.fullmatch(r'OUTP[12]:STAT (?:ON|OFF)|OUTP[12]:IMP (?:50|INFINITY)|SOUR[12]:FUNC EMEMORY', command):
        return True
    match = re.fullmatch(r'SOUR[12]:(FREQ|VOLT|VOLT:OFFS) ([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)', command)
    if not match:
        return False
    value = float(match.group(2))
    if not math.isfinite(value):
        return False
    return (0.001 <= value <= 50000000 if match.group(1) == 'FREQ' else 0.02 <= value <= 20 if match.group(1) == 'VOLT' else abs(value) <= 10)

def afg_waveform(encoded):
    if not isinstance(encoded, str) or len(encoded) > 350000:
        raise ValueError('Invalid waveform')
    data = base64.b64decode(encoded, validate=True)
    if len(data) < 6 or data[0] != 35 or not 49 <= data[1] <= 57:
        raise ValueError('Invalid waveform header')
    count = data[1] - 48
    if len(data) < count + 2 or not data[2:2 + count].isdigit():
        raise ValueError('Invalid waveform length')
    length = int(data[2:2 + count])
    payload = data[2 + count:]
    if length < 4 or length > 262144 or length % 2 or len(payload) != length:
        raise ValueError('Invalid waveform size')
    if any((payload[i] << 8 | payload[i + 1]) > 16382 for i in range(0, length, 2)):
        raise ValueError('Invalid waveform code')
    return b'TRACE:DATA EMEMORY,' + data + b'\n'
try:
    try:
        fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.stdout.write('{"error":"busy"}\n')
        sys.stdout.flush()
        sys.exit(1)
    if args == ['--usbtmc']:
        if platform.machine() not in ('x86_64', 'aarch64'):
            raise OSError('Unsupported USBTMC ioctl architecture')
        fcntl.ioctl(3, 0x40045B0A, struct.pack('=I', 5000))
        timeout = bytearray(4)
        fcntl.ioctl(3, 0x80045B09, timeout, True)
        if struct.unpack('=I', timeout)[0] != 5000:
            raise OSError('USBTMC kernel timeout is unconfirmed')
    elif args:
        raise OSError('Unsupported worker mode')
    sys.stdout.write('{"ready":true}\n')
    sys.stdout.flush()
    while True:
        line = sys.stdin.buffer.readline(350512 if allow_afg else 513)
        if not line:
            break
        if len(line) > (350511 if allow_afg else 512) or not line.endswith(b'\n'):
            break
        request = json.loads(line)
        if not isinstance(request, dict):
            break
        if allow_afg and set(request) == {'afg_command'} and afg_command_allowed(request['afg_command']):
            data = (request['afg_command'] + '\n').encode('ascii')
            if os.write(3, data) != len(data):
                raise OSError('Partial AFG command write')
            result = {'ok': True}
        elif allow_afg and set(request) == {'afg_waveform'}:
            data = afg_waveform(request['afg_waveform'])
            if os.write(3, data) != len(data):
                raise OSError('Partial AFG waveform write')
            result = {'ok': True}
        elif not allow_afg and set(request) == {'query'} and (request['query'] in queries or (allow_transfer and isinstance(request['query'], str) and re.fullmatch(r'DATA:STOP [1-9][0-9]{0,5}', request['query']) and int(request['query'][10:]) <= 100000)):
            data = (request['query'] + '\n').encode('ascii')
            if os.write(3, data) != len(data):
                raise OSError('Partial USBTMC query write')
            result = {'ok': True}
        elif set(request) == {'read'} and type(request['read']) is int and 1 <= request['read'] <= 65536:
            data = os.read(3, request['read'])
            result = {'data': base64.b64encode(data).decode('ascii')}
        else:
            break
        sys.stdout.write(json.dumps(result, separators=(',', ':')) + '\n')
        sys.stdout.flush()
except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError):
    pass
finally:
    os.close(3)
