#!/usr/bin/env python3
"""Explicit Linux USBTMC DPO2004B identification and query-only capture reference."""
import argparse
import base64
import json
import math
import os
import re
import sys
from linux_usbtmc_reference import FIELDS, QUERIES, open_selected

NUMERIC = {'points', 'bytesPerPoint', 'pointOffset', 'xIncrement', 'xZero', 'yMultiplier', 'yOffset', 'yZero'}


def read_exact(instrument, count):
    result = instrument.read_bytes(count, chunk_size=min(65536, max(count, 1)), break_on_termchar=False)
    if len(result) != count:
        raise ValueError('Incomplete USBTMC response.')
    return bytes(result)


def query_text(instrument, command):
    if command not in QUERIES or command == 'CURVE?':
        raise ValueError('Unsupported query.')
    instrument.write(command)
    result = bytearray()
    for _ in range(2048):
        b = read_exact(instrument, 1)
        if b == b'\n':
            text = result.decode('ascii').strip()
            if not text:
                raise ValueError('Empty instrument response.')
            return text
        result.extend(b)
    raise ValueError('Instrument text response exceeds its limit.')


def scalar(text):
    return re.sub(r'^:?[A-Za-z][A-Za-z0-9_:]*\s+', '', text).strip().strip('"')


def identity(instrument, serial):
    parts = [part.strip() for part in scalar(query_text(instrument, '*IDN?')).lstrip(':').split(',')]
    if len(parts) < 4 or parts[0].upper() != 'TEKTRONIX' or parts[1].upper() != 'DPO2004B' or parts[2] != serial:
        raise ValueError('Instrument identity does not match the selected DPO2004B and USB serial.')
    return {'manufacturer': parts[0], 'model': parts[1], 'serial': parts[2], 'firmware': ','.join(parts[3:])}


def curve(instrument, expected_bytes=None):
    instrument.write('CURVE?')
    first = read_exact(instrument, 1)
    if first == b':':
        prefix = first + read_exact(instrument, 6)
        if prefix.upper() != b':CURVE ':
            raise ValueError('Unexpected waveform response header.')
        first = read_exact(instrument, 1)
    else:
        prefix = b''
    digits_byte = read_exact(instrument, 1)
    if first != b'#' or digits_byte not in b'123456789':
        raise ValueError('Expected a definite-length IEEE waveform block.')
    length_bytes = read_exact(instrument, int(digits_byte))
    if not length_bytes.isdigit() or int(length_bytes) > 8_000_000 or (expected_bytes is not None and int(length_bytes) != expected_bytes):
        raise ValueError('Waveform block is malformed or exceeds the limit.')
    body = read_exact(instrument, int(length_bytes))
    end = read_exact(instrument, 1)
    if end == b'\r':
        end += read_exact(instrument, 1)
    if end not in (b'\n', b'\r\n'):
        raise ValueError('Waveform terminator is missing or unsupported.')
    return prefix + first + digits_byte + length_bytes + body + end


def capture(instrument, serial, channel):
    if channel not in ('CH1', 'CH2', 'CH3', 'CH4'):
        raise ValueError('Select CH1, CH2, CH3 or CH4.')
    instrument_identity = identity(instrument, serial)
    text = lambda command: scalar(query_text(instrument, command))
    state, count = text('ACQUIRE:STATE?').upper(), text('ACQUIRE:NUMACQ?')
    if state not in ('0', 'OFF', 'STOP') or text('DATA:SOURCE?').upper() != channel:
        raise ValueError('Stop acquisition and select the requested source on the instrument first.')
    preamble = {'channel': channel}
    for name, field in FIELDS.items():
        value = text(f'WFMOUTPRE:{field}?')
        preamble[name] = float(value) if name in NUMERIC else value
        if name in NUMERIC and not math.isfinite(preamble[name]):
            raise ValueError('Non-finite instrument preamble field.')
    for key in ('points', 'bytesPerPoint'):
        if not preamble[key].is_integer():
            raise ValueError('Invalid integer preamble field.')
        preamble[key] = int(preamble[key])
    if preamble['encoding'].upper() != 'BIN':
        raise ValueError('Configure binary waveform transfer on the instrument first.')
    if (not 1 <= preamble['points'] <= 4_000_000 or preamble['bytesPerPoint'] not in (1, 2) or
            preamble['format'] not in ('RI', 'RP') or preamble['byteOrder'] not in ('MSB', 'LSB') or
            preamble['pointFormat'] != 'Y' or preamble['pointOffset'] != 0 or preamble['xUnit'] != 's' or
            preamble['yUnit'] != 'V' or preamble['xIncrement'] <= 0 or preamble['yMultiplier'] == 0):
        raise ValueError('Unsupported or inconsistent waveform preamble.')
    block = curve(instrument, preamble['points'] * preamble['bytesPerPoint'])
    if text('ACQUIRE:STATE?').upper() not in ('0', 'OFF', 'STOP') or text('ACQUIRE:NUMACQ?') != count or text('DATA:SOURCE?').upper() != channel:
        raise ValueError('Instrument acquisition or source changed during transfer.')
    return {'kind': 'nodevision.dpo2004b-reference-capture', 'version': 1, 'identity': instrument_identity,
            'acquisitionCount': count, 'preamble': preamble, 'blockBase64': base64.b64encode(block).decode('ascii'),
            'triggerRelationship': 'not independently verified', 'validation': 'Raw reference capture; decode and calibration must be independently checked.'}


def write_capture(path, result):
    created = False
    try:
        with open(path, 'x', encoding='utf-8') as out:
            created = True
            json.dump(result, out, separators=(',', ':'), allow_nan=False); out.write('\n')
    except BaseException:
        if created:
            try: os.unlink(path)
            except OSError: pass
        raise


def main():
    parser = argparse.ArgumentParser(description='Explicit query-only DPO2004B Linux USBTMC reference; no network or output controls.')
    parser.add_argument('action', choices=['identify', 'capture'])
    parser.add_argument('--device', required=True, help='Exact Linux /dev/usbtmcN node')
    parser.add_argument('--serial', required=True, help='Exact selected USB instrument serial')
    parser.add_argument('--channel', choices=['CH1', 'CH2', 'CH3', 'CH4'])
    parser.add_argument('--output', help='New JSON capture path; never overwritten')
    args = parser.parse_args()
    if args.action == 'capture' and (not args.channel or not args.output):
        parser.error('capture requires --channel and --output')
    if args.action == 'identify' and (args.channel or args.output):
        parser.error('identify does not accept a channel or output')
    try:
        if args.output and os.path.lexists(args.output):
            raise FileExistsError('Choose a new capture path; existing files are not overwritten.')
        instrument = open_selected(args.device, args.serial)
        try:
            if args.action == 'identify':
                result = {'device': args.device, 'identity': identity(instrument, args.serial),
                          'acquisitionState': scalar(query_text(instrument, 'ACQUIRE:STATE?')),
                          'selectedDataSource': scalar(query_text(instrument, 'DATA:SOURCE?')),
                          'acquisitionCapabilities': 'not inferred; query results report current state only'}
            else:
                result = capture(instrument, args.serial, args.channel)
        finally:
            instrument.close()
        if args.action == 'identify':
            print(json.dumps(result, indent=2))
        else:
            write_capture(args.output, result)
            print(f'Raw reference capture saved to {args.output}; validate calibration before use.')
    except KeyboardInterrupt:
        parser.exit(130, 'Cancelled; check that the instrument session has closed.\n')
    except Exception as error:
        parser.exit(1, f'Instrument operation failed: {error}\n')


if __name__ == '__main__':
    main()
