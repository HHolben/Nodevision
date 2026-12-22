#!/usr/bin/python3
# Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdWorker.py
# A trusted parent passes an already-open FD 3. This process never resolves or opens a device path.
import base64
import fcntl
import json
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
if allow_transfer:
    queries.update(('DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000'))
    args = [arg for arg in args if arg != '--transfer-setup']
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
        line = sys.stdin.buffer.readline(513)
        if not line:
            break
        if len(line) > 512 or not line.endswith(b'\n'):
            break
        request = json.loads(line)
        if not isinstance(request, dict):
            break
        if set(request) == {'query'} and (request['query'] in queries or (allow_transfer and isinstance(request['query'], str) and re.fullmatch(r'DATA:STOP [1-9][0-9]{0,5}', request['query']) and int(request['query'][10:]) <= 100000)):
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
