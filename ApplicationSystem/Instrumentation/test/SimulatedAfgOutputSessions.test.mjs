import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedAfgOutputSessions } from '../SimulatedAfgOutputSessions.mjs';
import { createSimulatedTekAfg3102Transport } from '../SimulatedTekAfg3102Transport.mjs';
import { encodeAfg3102Waveform } from '../../public/Instrumentation/TekAfg3102Waveform.mjs';

function fixture() {
  let companion; const sim = createSimulatedTekAfg3102Transport();
  const sessions = createSimulatedAfgOutputSessions({ simulator:sim, startOrigin:async ({ companion:callback, purpose }) => { assert.equal(purpose,'afg-simulation'); companion=callback; return { launchUrl:'synthetic', close:async () => {} }; } });
  const input = { documentId:'test.wav', documentRevision:3, channel:'CH1', block:Buffer.from(encodeAfg3102Waveform(new Float64Array([-1,0,1]))).toString('base64'), amplitude:2, offset:.5, frequency:1000, load:'50' };
  return { sim, sessions, input, get companion() { return companion; } };
}
test('isolated review requires separate upload, configuration and enable actions', async () => {
  const f=fixture(); try {
    const s=await f.sessions.create('owner',f.input); assert.equal(f.sim.commands.length,0); assert.throws(()=>f.sessions.status(s.id,'intruder'));
    assert.equal((await f.companion({action:'describe'})).samples,3);
    assert.equal((await f.companion({action:'enable'})).ok,false); // out-of-order action cannot energize
    assert.equal(f.sim.snapshot().channels[0].enabled,false);
  } finally { await f.sessions.dispose(); }
});
test('reviewed simulated output comes from uploaded instrument memory and shutdown is verified', async () => {
  const f=fixture(); try {
    const s=await f.sessions.create('owner',f.input);
    for (const action of ['upload','configure','enable']) assert.equal((await f.companion({action})).ok,true,action);
    const result=f.sessions.status(s.id,'owner'); assert.equal(result.state,'enabled');
    assert.deepEqual(result.output.samples,[-.5,.5,1.5]); assert.equal(f.sim.snapshot().channels[0].enabled,true);
    assert.equal((await f.companion({action:'disable'})).state,'disabled'); assert.equal(f.sim.snapshot().channels[0].enabled,false);
    await f.sessions.cancel(s.id,'owner');
  } finally { await f.sessions.dispose(); }
});
test('closing an active simulated session attempts a verified shutdown', async () => {
  const f=fixture(); try {
    const s=await f.sessions.create('owner',f.input); for(const action of ['upload','configure','enable']) await f.companion({action});
    await f.sessions.cancel(s.id,'owner'); assert.equal(f.sim.snapshot().channels[0].enabled,false);
  } finally { await f.sessions.dispose(); }
});

test('disconnection during active output never reports confirmed shutdown', async () => {
  const f=fixture(); try {
    const s=await f.sessions.create('owner',f.input); for(const action of ['upload','configure','enable']) await f.companion({action});
    f.sim.disconnect(); const result=await f.sessions.cancel(s.id,'owner');
    assert.equal(result.shutdownConfirmed,false); assert.equal(f.sim.snapshot().channels[0].enabled,true);
  } finally { await f.sessions.dispose(); }
});

test('concurrent cancellation shares one cleanup and does not re-enable output', async () => {
  const f=fixture(); try {
    const s=await f.sessions.create('owner',f.input); for(const action of ['upload','configure','enable']) await f.companion({action});
    const [first,second] = await Promise.all([f.sessions.cancel(s.id,'owner'),f.sessions.cancel(s.id,'owner')]);
    assert.equal(first.shutdownConfirmed,true); assert.equal(second.shutdownConfirmed,true);
    assert.equal(f.sim.snapshot().channels[0].enabled,false);
    assert.equal(f.sim.commands.filter(c=>c === 'OUTP1:STAT OFF').length,1);
  } finally { await f.sessions.dispose(); }
});
