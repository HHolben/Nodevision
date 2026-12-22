import test from 'node:test';
import assert from 'node:assert/strict';
import { createTekAfg3102OutputAdapter } from '../TekAfg3102OutputAdapter.mjs';
import { createSimulatedTekAfg3102Transport } from '../SimulatedTekAfg3102Transport.mjs';
import { encodeAfg3102Waveform } from '../../public/Instrumentation/TekAfg3102Waveform.mjs';

const identity = { manufacturer:'TEKTRONIX', model:'AFG3102', serialNumber:'SIMULATED', firmware:'SCPI:99.0 FV:2.0' };
function fixture() {
  const sim = createSimulatedTekAfg3102Transport(); let authorized = true;
  const adapter = createTekAfg3102OutputAdapter({ channel:sim.open(), identity, authorize:() => authorized, timeoutMs:100 });
  const proposal = channel => adapter.prepare({ channel, block:encodeAfg3102Waveform(new Float64Array([-1,0,1,.5])), load:'50', amplitude:2, offset:.25, frequency:1000 });
  return { sim, adapter, proposal, revoke() { authorized = false; } };
}
test('upload, configure, activate and verify shutdown through the byte-stream simulator for both channels', async () => {
  const f = fixture(); try {
    for (const channel of ['CH1','CH2']) {
      const proposal = f.proposal(channel);
      assert.equal((await f.adapter.upload(proposal)).output,'disabled');
      assert.deepEqual(f.sim.snapshot().channels.map(c=>c.enabled),[false,false]);
      assert.equal((await f.adapter.configure(proposal)).frequencyHz,1000);
      assert.equal((await f.adapter.enable(proposal)).output,'enabled');
      assert.equal(f.sim.snapshot().channels[channel === 'CH1' ? 0 : 1].enabled,true);
      assert.equal((await f.adapter.disable(channel)).output,'disabled');
    }
  } finally { await f.adapter.close(); }
});

test('refuses unreviewed, changed and invalid proposals and blocks shared memory when either output is on', async () => {
  const f=fixture(); try {
    assert.throws(()=>f.adapter.prepare({ channel:'CH1', block:new Uint8Array(), load:'50', amplitude:20, offset:0, frequency:1 }));
    await assert.rejects(f.adapter.upload({}),/review/i);
    const changed=f.proposal('CH1'); changed.block[changed.block.length-1] ^= 1; await assert.rejects(f.adapter.upload(changed),/changed/i);
    const p=f.proposal('CH2'); await f.adapter.upload(p); await f.adapter.configure(p); await f.adapter.enable(p);
    await assert.rejects(f.adapter.upload(f.proposal('CH1')),/Both outputs/);
    assert.equal(f.sim.snapshot().channels[1].enabled,true);
    await f.adapter.disable('CH2');
    const sameWaveDifferentProposal=f.proposal('CH2');
    await assert.rejects(f.adapter.enable(sameWaveDifferentProposal),/have not been configured/);
  } finally { await f.adapter.close(); }
});

test('failed upload, verification and disconnect cannot be reported as success or confirmed shutdown', async () => {
  const f=fixture(); try {
    const p=f.proposal('CH1'); f.sim.setFault('upload','partial-upload'); await assert.rejects(f.adapter.upload(p),/interrupted/);
    f.sim.setFault('upload',null); f.sim.setFault('TRACE:DATA? EMEMORY','malformed'); await assert.rejects(f.adapter.upload(p));
    f.sim.setFault('TRACE:DATA? EMEMORY',null); await f.adapter.upload(p); await f.adapter.configure(p); await f.adapter.enable(p);
    f.sim.disconnect(); await assert.rejects(f.adapter.disable('CH1'),/disconnected/i);
    assert.equal(f.adapter.diagnostics.lastConfirmedOutput,'unknown'); assert.equal(f.sim.snapshot().channels[0].enabled,true);
  } finally { await f.adapter.close(); }
});

test('denied authorization or replaced identity stops communication', async () => {
  const f=fixture(); try { f.revoke(); await assert.rejects(f.adapter.inspect(),/authorization/); assert.equal(f.sim.commands.length,0); }
  finally { await f.adapter.close(); }
  const other=fixture(); try { other.sim.replace('TEKTRONIX,AFG3102,REPLACED,FV:2'); await assert.rejects(other.adapter.inspect(),/replaced/); }
  finally { await other.adapter.close(); }
});
