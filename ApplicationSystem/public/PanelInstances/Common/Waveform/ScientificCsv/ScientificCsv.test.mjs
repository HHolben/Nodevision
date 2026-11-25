// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/ScientificCsv.test.mjs
// This module verifies scientific CSV parsing, calibration, timing integrity, transformed exports, and source preservation without browser or hardware dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importWaveformCsv } from './ImportCsv.mjs';
import { exportWaveformCsv } from './ExportCsv.mjs';
import { channelPhysical, channelRaw } from '../Channel.mjs';
const can = '\ufeff"Time(s)","CAN-H(V)","CAN-L(V)"\r\n-1,2.5,2.5\r\n0,3.5,1.5\r\n1,2.5,2.5\r\n';
const config = { filename: 'can.csv', header: true, startRow: 2, timeColumn: 0, timeUnit: 'us', signals: [{ column: 1, unit: 'V' }, { column: 2, unit: 'V' }] };
test('explicit calibrated multichannel and time units', () => {
 const doc = importWaveformCsv(can, config); assert.equal(doc.channels.length, 2); assert.equal(doc.channels[0].name, 'CAN-H(V)'); assert.equal(doc.channels[0].timing.origin, -1e-6); assert.equal(doc.channels[0].timing.interval, 1e-6); assert.equal(channelPhysical(doc.channels[1], 1), 1.5);
 for (const [unit, factor] of [['s',1],['ms',1e-3],['us',1e-6],['ns',1e-9]]) { const d = importWaveformCsv('0,2\n1,3\n2,4', { timeColumn: 0, timeUnit: unit, signals: [{ column: 1 }] }); assert.equal(d.channels[0].timing.interval, factor); }
});
test('supplied timing, metadata, quoted data and raw calibration', () => {
 const doc = importWaveformCsv('metadata\r\n"A,one";ignore;B\r\n1;foo;2\r\n-2;bar;3\r\n', { delimiter: ';', header: true, startRow: 3, sampleRate: 100, origin: -1, signals: [{ column: 0, unit: 'V', scale: 2, offset: 1 }, { column: 2 }] });
 assert.equal(doc.channels[0].name, 'A,one'); assert.equal(channelRaw(doc.channels[0], 1), -2); assert.equal(channelPhysical(doc.channels[0], 1), -3); assert.equal(doc.channels[0].timing.origin, -1);
 const one = importWaveformCsv('2.5\n3.5', { sampleInterval: 2, intervalUnit: 'ns', signals: [{ column: 0 }] }); assert.equal(one.channels[0].timing.interval, 2e-9);
});
test('invalid or nonuniform data cannot be silently imported', () => {
 for (const text of ['0,1\n1,\n2,3','0,1\n1,NaN\n2,3','0,1\n1,2\n1,3','0,1\n2,2\n1,3','0,1\n1,2\n2.1,3','0,1\n"broken,2']) assert.throws(() => importWaveformCsv(text, { timeColumn: 0, signals: [{ column: 1 }] }));
 assert.throws(() => importWaveformCsv('1\n2', { signals: [{ column: 0 }] })); assert.throws(() => importWaveformCsv('1\n2', { sampleRate: 0, signals: [{ column: 0 }] }));
});
test('original and transformed exports preserve numerical fidelity and reject incompatible grids', () => {
 const doc = importWaveformCsv(can, config), c = doc.channels[0], entries = [{ channel: c, name: 'A,"B"' }, { channel: doc.channels[1], name: 'A,"B"' }];
 const original = exportWaveformCsv(entries); assert.match(original, /"A,""B"" \(V\)"/); assert.match(original, /\[2\]/);
 const transformed = exportWaveformCsv([{ channel: c, transform: { amplitudeScale: -1, signalOffset: 2, timeScale: 2, timeShift: 3e-6, displayOffset: 99 } }], { mode: 'effective' });
 const roundtrip = importWaveformCsv(transformed, { header: true, startRow: 2, timeColumn: 0, signals: [{ column: 1, unit: 'V' }] }); assert.equal(channelPhysical(roundtrip.channels[0], 0), -.5); assert.equal(channelRaw(c, 0), 2.5);
 assert.throws(() => exportWaveformCsv([{ channel: c }, { channel: doc.channels[1], transform: { timeShift: 1e-6 } }], { mode: 'effective' }), /incompatible/);
});
test('decimal rounding is bounded and delimiters and headers retain escaped text', () => {
 const d = importWaveformCsv('meta\r\n"t"\t"a ""quoted"""\r\n0\t1\r\n1\t2\r\n2.0000001\t3\r\n', { delimiter: '\t', header: true, startRow: 3, timeColumn: 0, timeUnit: 'ns', signals: [{ column: 1, unit: 'A' }] });
 assert.equal(d.channels[0].name, 'a "quoted"'); assert.equal(d.channels[0].calibration.unit, 'A');
 assert.throws(() => importWaveformCsv('0,1\n1,2\n2.0001,3', { timeColumn: 0, signals: [{ column: 1 }] }), /nonuniform/);
 assert.throws(() => importWaveformCsv('1700000000,1\n1700000000.0000002,2\n1700000000.0000005,3', { timeColumn: 0, signals: [{ column: 1 }] }), /absolute timestamp|precision/);
});
test('large explicit grid uses endpoints without accumulated first-interval drift', () => {
 const text = Array.from({ length: 10000 }, (_, i) => `${-0.0001 + i * 2e-9},${i % 2}`).join('\n');
 const doc = importWaveformCsv(text, { timeColumn: 0, signals: [{ column: 1, unit: 'V' }] }); assert.equal(doc.channels[0].count, 10000); assert.ok(Math.abs(doc.channels[0].timing.interval - 2e-9) < 1e-20);
});
