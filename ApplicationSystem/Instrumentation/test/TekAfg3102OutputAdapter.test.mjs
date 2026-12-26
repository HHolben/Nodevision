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

test('changed burst, modulation, sweep, polarity or combined input prevents activation', async () => {
  for (const [command, value] of [['SOUR1:BURST:STAT?','1'],['SOUR1:AM:STAT?','1'],['SOUR1:FREQ:MODE?','SWE'],['OUTP1:POL?','INV'],['SOUR1:COMB:FEED?','"NOIS"']]) {
    const f=fixture(); try {
      const p=f.proposal('CH1'); await f.adapter.upload(p); await f.adapter.configure(p);
      f.sim.setReply(command,value); await assert.rejects(f.adapter.enable(p),/output mode/);
      assert.equal(f.sim.snapshot().channels[0].enabled,false);
    } finally { await f.adapter.close(); }
  }
});

test('binary readback preserves a payload ending in carriage return before the newline terminator', async () => {
  const f=fixture(); try {
    const block=encodeAfg3102Waveform(new Float64Array([0,13/8191-1])); assert.equal(block.at(-1),13);
    const p=f.adapter.prepare({channel:'CH1',block,load:'50',amplitude:1,offset:0,frequency:1000});
    await f.adapter.upload(p); await f.adapter.configure(p);
  } finally { await f.adapter.close(); }
});

test('a timed-out worker with failed cleanup cannot later report a successful close', async () => {
  const channel={write:async()=>{},read:()=>new Promise(()=>{}),close:async()=>{throw Error('worker termination unconfirmed');}};
  const adapter=createTekAfg3102OutputAdapter({channel,identity,authorize:()=>true,timeoutMs:10});
  await assert.rejects(adapter.inspect(),/timed out/);
  await assert.rejects(adapter.close(),/termination unconfirmed/);
});

test('independent byte decoding verifies reference waveform families on both simulated channels', async () => {
  const waveforms = {
    sine:i=>Math.sin(2*Math.PI*i/64), square:i=>i<32?1:-1,
    triangle:i=>1-4*Math.abs(i/64-.5), sawtooth:i=>2*i/63-1,
    dc:()=>.25, asymmetric:i=>i<16?-.7:i<49?.3:.9,
    microphone:i=>.35*Math.sin(2*Math.PI*i/17)+.2*Math.sin(2*Math.PI*i/9)
  };
  const f=fixture();try{
    for(const [name,source] of Object.entries(waveforms))for(const which of ['CH1','CH2']){
      const samples=Float64Array.from({length:64},(_,i)=>source(i));
      const proposal=f.adapter.prepare({channel:which,block:encodeAfg3102Waveform(samples),load:'50',amplitude:2,offset:0,frequency:750});
      await f.adapter.upload(proposal);await f.adapter.configure(proposal);await f.adapter.enable(proposal);
      const raw=f.sim.snapshot().waveform;
      for(let i=0;i<samples.length;i++){const code=raw[2*i]*256+raw[2*i+1],decoded=code/8191-1;assert.ok(Math.abs(decoded-samples[i])<=1/16382+1e-12,`${name}, ${which}, sample ${i}`);}
      await f.adapter.disable(which);
    }
  }finally{await f.adapter.close();}
});
