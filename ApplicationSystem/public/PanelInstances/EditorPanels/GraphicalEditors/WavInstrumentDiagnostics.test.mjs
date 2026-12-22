import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instrumentDiagnostics } from './WavInstrumentDiagnostics.mjs';

test('exports actionable approved diagnostic fields without identity secrets or document data', () => {
  const report = instrumentDiagnostics({ operation: 'configure', message: 'Failed for serial B012345', identity: { model: 'DPO2004B', firmware: '1.0', serialNumber: 'B012345' }, diagnostics: {
    stage: 'transfer window verification', command: 'DATA:STOP?', actual: '10000', expected: '100000',
    requested: { stop: 100000, authorization: 'secret' }, verified: { stop: 10000 },
    instrumentErrors: ['TEKTRONIX,DPO2004B,B012345,CF:91.1'],
    token: 'secret', session: 'token', documentId: 'private-notebook.wav', samples: [0.5]
  } });
  assert.equal(report.stage, 'transfer window verification');
  assert.deepEqual(report.requested, { stop: 100000 });
  const json = JSON.stringify(report);
  for (const value of ['B012345', 'secret', 'private-notebook.wav', 'samples', 'token']) assert.ok(!json.includes(value));
  assert.match(json, /\[redacted\]/);
});
