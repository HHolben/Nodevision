import test from 'node:test';
import assert from 'node:assert/strict';
import { createInstrumentTransport } from '../InstrumentTransport.mjs';
import { createSimulatedTekAfg3102 } from './SimulatedTekAfg3102.mjs';
import { inspectAfg3102 } from '../../public/Instrumentation/TekAfg3102Inspection.mjs';

test('model-specific inspection uses bounded read-only queries for both channels', async () => {
  const sim = createSimulatedTekAfg3102({ overrides: { 'OUTP2:STAT?':'1', 'SOUR2:VOLT:OFFS?':'-0.25' } });
  const transport = createInstrumentTransport(sim, { maxResponseBytes:1024 });
  try {
    const result = await inspectAfg3102(transport);
    assert.equal(result.identity.model, 'AFG3102'); assert.equal(result.channels[0].enabled, false);
    assert.equal(result.channels[1].enabled, true); assert.equal(result.channels[1].offsetV, -.25);
    assert.ok(sim.requests.every(command => command.endsWith('?')));
    await assert.rejects(sim.exchange('OUTP1:STAT ON'), /Unsupported/);
  } finally { await transport.dispose(); }
});

test('rejects incompatible model, bad readback and disconnection', async () => {
  for (const opts of [{ identity:'TEKTRONIX,AFG3102C,1,FV:2.0' }, { overrides:{ 'OUTP1:STAT?':'maybe' } }]) {
    const transport = createInstrumentTransport(createSimulatedTekAfg3102(opts), { maxResponseBytes:1024 });
    try { await assert.rejects(inspectAfg3102(transport)); } finally { await transport.dispose(); }
  }
  const sim = createSimulatedTekAfg3102(); sim.disconnect();
  const transport = createInstrumentTransport(sim, { maxResponseBytes:1024 });
  await assert.rejects(inspectAfg3102(transport), /disconnected/); await transport.dispose();
});

test('a non-responsive read-only query times out and closes its transport', async () => {
  const sim = createSimulatedTekAfg3102({ overrides: { '*IDN?': () => new Promise(() => {}) } });
  const transport = createInstrumentTransport(sim, { maxResponseBytes:1024, timeoutMs:20 });
  await assert.rejects(inspectAfg3102(transport), /timed out/);
  assert.equal(transport.state, 'closed');
});
