#!/usr/bin/env python3
"""Explicit DPO2004B reference capture with separately confirmed transfer settings."""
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


def transfer_window(instrument):
    """Read transfer settings without changing the instrument."""
    text = lambda command: scalar(query_text(instrument, command))
    resolution = text('DATA:RESOLUTION?').upper()
    if resolution not in ('FULL', 'REDU', 'REDUCED'):
        raise ValueError('Unsupported transfer resolution.')
    values = {}
    for name, command in (('start', 'DATA:START?'), ('stop', 'DATA:STOP?'), ('recordLength', 'WFMOUTPRE:RECORDLENGTH?')):
        value = text(command)
        if not re.fullmatch(r'[0-9]{1,9}', value) or int(value) < 1:
            raise ValueError(f'Invalid transfer {name}.')
        values[name] = int(value)
    return {'resolution': 'REDUCED' if resolution in ('REDU', 'REDUCED') else resolution, **values}


def select_transfer_source(instrument, serial, channel):
    if channel not in ('CH1', 'CH2', 'CH3', 'CH4'):
        raise ValueError('Select CH1, CH2, CH3 or CH4.')
    found = identity(instrument, serial)
    text = lambda command: scalar(query_text(instrument, command)).upper()
    if text('ACQUIRE:STATE?') not in ('0', 'OFF', 'STOP'):
        raise ValueError('Stop acquisition before changing the transfer source.')
    previous = text('DATA:SOURCE?')
    if previous != channel:
        instrument.set_transfer_source(channel)
    if text('DATA:SOURCE?') != channel or text('ACQUIRE:STATE?') not in ('0', 'OFF', 'STOP'):
        raise RuntimeError('Transfer source or stopped state could not be confirmed; inspect the instrument settings.')
    return {'identity': found, 'previousTransferSource': previous, 'selectedDataSource': channel,
            'note': 'Transfer source remains changed; no waveform was acquired.'}


def capture(instrument, serial, channel, *, require_full_record=False):
    if channel not in ('CH1', 'CH2', 'CH3', 'CH4'):
        raise ValueError('Select CH1, CH2, CH3 or CH4.')
    instrument_identity = identity(instrument, serial)
    text = lambda command: scalar(query_text(instrument, command))
    state, count = text('ACQUIRE:STATE?').upper(), text('ACQUIRE:NUMACQ?')
    if state not in ('0', 'OFF', 'STOP'):
        raise ValueError(f'Stop acquisition on the instrument first; observed {state!r}.')
    source = text('DATA:SOURCE?').upper()
    if source != channel:
        raise ValueError(f'Select {channel} as the waveform transfer source; observed {source!r}.')
    window = transfer_window(instrument) if require_full_record else None
    if window and (window['resolution'] != 'FULL' or window['start'] != 1 or window['stop'] < window['recordLength'] or window['recordLength'] > 4_000_000):
        raise ValueError('Full-record transfer requires FULL resolution, start 1 and stop at least the bounded record length. No waveform was requested.')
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
    if window and preamble['points'] != window['recordLength']:
        raise ValueError('Transfer point count differs from the full record length. No waveform was requested.')
    block = curve(instrument, preamble['points'] * preamble['bytesPerPoint'])
    if text('ACQUIRE:STATE?').upper() not in ('0', 'OFF', 'STOP') or text('ACQUIRE:NUMACQ?') != count or text('DATA:SOURCE?').upper() != channel:
        raise ValueError('Instrument acquisition or source changed during transfer.')
    if window and transfer_window(instrument) != window:
        raise ValueError('Instrument transfer settings changed during transfer.')
    result = {'kind': 'nodevision.dpo2004b-reference-capture', 'version': 1, 'identity': instrument_identity,
            'acquisitionCount': count, 'preamble': preamble, 'blockBase64': base64.b64encode(block).decode('ascii'),
            'triggerRelationship': 'not independently verified', 'validation': 'Raw reference capture; decode and calibration must be independently checked.'}
    if window:
        result['transferWindow'] = window
    return result


def write_capture(path, result):
    created = False
    try:
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w', encoding='utf-8') as out:
            created = True
            json.dump(result, out, separators=(',', ':'), allow_nan=False); out.write('\n')
    except BaseException:
        if created:
            try: os.unlink(path)
            except OSError: pass
        raise


def capture_configured_full_record(instrument, serial, channel):
    """Explicit operator-selected temporary transfer settings; always attempt restoration."""
    identity(instrument, serial)
    text = lambda command: scalar(query_text(instrument, command)).upper()
    if text('ACQUIRE:STATE?') not in ('0', 'OFF', 'STOP') or text('DATA:SOURCE?') != channel:
        raise ValueError('Stop acquisition and select the requested transfer source first.')
    before = transfer_window(instrument)
    resolution_changed = start_changed = stop_changed = False
    try:
        if before['resolution'] != 'FULL':
            resolution_changed = True  # A failed write may have reached the device.
            instrument.set_transfer_resolution('FULL')
        full = transfer_window(instrument)
        if full['resolution'] != 'FULL' or not 1 <= full['recordLength'] <= 4_000_000:
            raise ValueError('Full transfer resolution or bounded record length could not be confirmed.')
        if full['start'] != 1:
            start_changed = True
            instrument.set_transfer_start(1)
        if full['stop'] < full['recordLength']:
            stop_changed = True
            instrument.set_transfer_stop(full['recordLength'])
        return capture(instrument, serial, channel, require_full_record=True)
    finally:
        original_error = sys.exc_info()[1]
        errors = []
        if stop_changed:
            try:
                instrument.set_transfer_stop(before['stop'])
            except BaseException as error:
                errors.append(f'transfer stop: {error}')
        if start_changed:
            try:
                instrument.set_transfer_start(before['start'])
            except BaseException as error:
                errors.append(f'transfer start: {error}')
        if resolution_changed:
            try:
                instrument.set_transfer_resolution(before['resolution'])
            except BaseException as error:
                errors.append(f'transfer resolution: {error}')
        if stop_changed or start_changed or resolution_changed:
            try:
                restored = transfer_window(instrument)
                if restored['resolution'] != before['resolution'] or restored['start'] != before['start'] or restored['stop'] != before['stop']:
                    errors.append('transfer settings did not match their previous values')
            except BaseException as error:
                errors.append(f'verification: {error}')
        if errors:
            detail = f'; original acquisition failure: {original_error}' if original_error else ''
            raise RuntimeError('Transfer setting restoration is unconfirmed: ' + '; '.join(errors) + detail)


def main():
    parser = argparse.ArgumentParser(description='Explicit DPO2004B USBTMC reference; capture defaults to queries only. Transfer-setting changes require confirmation; no output controls.')
    parser.add_argument('action', choices=['identify', 'inspect-transfer', 'select-source', 'capture'])
    parser.add_argument('--device', required=True, help='Exact Linux /dev/usbtmcN node')
    parser.add_argument('--serial', required=True, help='Exact selected USB instrument serial')
    parser.add_argument('--channel', choices=['CH1', 'CH2', 'CH3', 'CH4'])
    parser.add_argument('--output', help='New JSON capture path; never overwritten')
    parser.add_argument('--idn-only', action='store_true', help='For identify, query only the instrument identity')
    parser.add_argument('--require-full-record', action='store_true', help='Reject a reduced or incomplete transfer; never change instrument settings')
    parser.add_argument('--configure-full-record', action='store_true', help='Temporarily change transfer resolution and window, then restore them')
    parser.add_argument('--confirm-transfer-changes', action='store_true', help='Explicitly approve the temporary transfer settings')
    parser.add_argument('--confirm-source-change', action='store_true', help='Explicitly approve a persistent waveform transfer source change')
    args = parser.parse_args()
    if args.action == 'capture' and (not args.channel or not args.output):
        parser.error('capture requires --channel and --output')
    if args.action == 'identify' and (args.channel or args.output):
        parser.error('identify does not accept a channel or output')
    if args.action == 'inspect-transfer' and (args.channel or args.output):
        parser.error('inspect-transfer does not accept a channel or output')
    if args.action == 'select-source' and (not args.channel or args.output or not args.confirm_source_change):
        parser.error('select-source requires --channel and --confirm-source-change, and no output')
    if args.confirm_source_change and args.action != 'select-source':
        parser.error('--confirm-source-change requires select-source')
    if args.idn_only and args.action != 'identify':
        parser.error('--idn-only requires identify')
    if args.require_full_record and args.action != 'capture':
        parser.error('--require-full-record requires capture')
    if args.configure_full_record != args.confirm_transfer_changes or (args.configure_full_record and (args.action != 'capture' or args.require_full_record)):
        parser.error('--configure-full-record requires capture and --confirm-transfer-changes, without --require-full-record')
    try:
        if args.output and os.path.lexists(args.output):
            raise FileExistsError('Choose a new capture path; existing files are not overwritten.')
        instrument = open_selected(args.device, args.serial)
        try:
            if args.action == 'identify':
                result = {'device': args.device, 'identity': identity(instrument, args.serial)}
                if not args.idn_only:
                    result.update({'acquisitionState': scalar(query_text(instrument, 'ACQUIRE:STATE?')),
                                   'selectedDataSource': scalar(query_text(instrument, 'DATA:SOURCE?')),
                                   'acquisitionCapabilities': 'not inferred; query results report current state only'})
            elif args.action == 'inspect-transfer':
                result = {'device': args.device, 'identity': identity(instrument, args.serial),
                          'acquisitionState': scalar(query_text(instrument, 'ACQUIRE:STATE?')),
                          'selectedDataSource': scalar(query_text(instrument, 'DATA:SOURCE?')),
                          'transferWindow': transfer_window(instrument)}
            elif args.action == 'select-source':
                result = {'device': args.device, **select_transfer_source(instrument, args.serial, args.channel)}
            else:
                result = (capture_configured_full_record(instrument, args.serial, args.channel) if args.configure_full_record
                          else capture(instrument, args.serial, args.channel, require_full_record=args.require_full_record))
        finally:
            instrument.close()
        if args.action in ('identify', 'inspect-transfer', 'select-source'):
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
