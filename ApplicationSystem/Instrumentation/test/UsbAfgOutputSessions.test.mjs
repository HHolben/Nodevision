import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsbAfgOutputSessions } from '../UsbAfgOutputSessions.mjs';
import { createSimulatedTekAfg3102Transport } from '../SimulatedTekAfg3102Transport.mjs';
import { encodeAfg3102Waveform } from '../../public/Instrumentation/TekAfg3102Waveform.mjs';

function fixture(options={}) {
  const sim=createSimulatedTekAfg3102Transport(), endpoint={deviceNumber:33,driver:'usbtmc',serial:'SIMULATED'}, activeDevices=new Set(), key='a'.repeat(48);
  let companion, connected=true, opened=0, bindingAllowed=true;
  const identity={manufacturer:'TEKTRONIX',model:'AFG3102',serialNumber:'SIMULATED',firmware:'SCPI:99.0 FV:2.0'};
  const discovery={async resolve(id){if(id!==key||!connected)throw Error('disconnected');return endpoint;}};
  const identification={async binding(id,credential,source,instanceId){if(!bindingAllowed || id!=='review-id' || credential!=='owner' || source!==`usbtmc-${key}` || instanceId!==`usbtmc-discovery:${key}`)throw Error('Identification unavailable');return {endpoint,endpointId:key,identity};}};
  const sessions=createUsbAfgOutputSessions({discovery,identification,activeDevices,...options,startOrigin:async({companion:callback,purpose})=>{assert.equal(purpose,'afg-output');companion=callback;return {launchUrl:'synthetic',close:async()=>{}};},makeOpener:options.makeOpener || (({allowAfgOutput,authorize})=>async selected=>{assert.equal(allowAfgOutput,true);assert.equal(authorize(),true);assert.equal(selected,endpoint);opened++;return sim.open();})});
  const input={id:`usbtmc-${key}`,instanceId:`usbtmc-discovery:${key}`,identificationId:'review-id',documentId:'test.wav',documentRevision:2,channel:'CH1',block:Buffer.from(encodeAfg3102Waveform(new Float64Array([-1,0,1]))).toString('base64'),amplitude:2,offset:0,frequency:1000,load:'50'};
  return {sessions,sim,input,activeDevices,endpoint,get companion(){return companion;},get opened(){return opened;},disconnect(){connected=false;sim.disconnect();},deny(){bindingAllowed=false;}};
}

test('only protected separate approvals open, upload, configure, enable and verify shutdown',async()=>{
  const f=fixture();try{
    const s=await f.sessions.create('owner',f.input);assert.equal(f.opened,0);assert.equal(f.sim.commands.length,0);
    assert.throws(()=>f.sessions.status(s.id,'other'));
    const review=await f.companion({action:'describe'});assert.equal(review.preview.samples,3);assert.equal(review.documentRevision,2);
    assert.equal((await f.companion({action:'upload'})).state,'uploaded');assert.equal(f.opened,1);assert.equal(f.sim.snapshot().channels[0].enabled,false);
    assert.equal((await f.companion({action:'configure'})).state,'configured');assert.equal(f.sim.snapshot().channels[0].enabled,false);
    assert.equal((await f.companion({action:'enable'})).state,'enabled');assert.equal(f.sim.snapshot().channels[0].enabled,true);
    assert.equal(f.sessions.status(s.id,'owner').diagnostics.lastConfirmedOutput,'enabled');
    assert.equal((await f.companion({action:'disable'})).state,'disabled');assert.equal(f.sim.snapshot().channels[0].enabled,false);
    const closed=await f.sessions.cancel(s.id,'owner');assert.equal(closed.shutdownConfirmed,true);assert.equal(f.activeDevices.size,0);
  }finally{await f.sessions.dispose();}
});

test('binding denial and cancellation before approval never open an instrument',async()=>{
  const f=fixture();try{f.deny();await assert.rejects(f.sessions.create('owner',f.input),/Identification unavailable/);assert.equal(f.opened,0);}
  finally{await f.sessions.dispose();}
  const g=fixture();try{const s=await g.sessions.create('owner',g.input);const closed=await g.sessions.cancel(s.id,'owner');assert.equal(g.opened,0);assert.equal(closed.shutdownConfirmed,false);assert.equal(closed.outputUntouched,true);}
  finally{await g.sessions.dispose();}
});

test('cancellation aborts a pending authorized device open and releases its reservation',async()=>{
  let started;const opening=new Promise(resolve=>{started=resolve;});
  const f=fixture({makeOpener:()=>async (_endpoint,{signal})=>{started();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('open cancelled')),{once:true}));}});
  try{const s=await f.sessions.create('owner',f.input), upload=f.companion({action:'upload'});await opening;
    const closed=await f.sessions.cancel(s.id,'owner');assert.equal((await upload).ok,false);assert.equal(closed.shutdownConfirmed,false);assert.equal(closed.outputUntouched,true);assert.equal(f.activeDevices.size,0);
  }finally{await f.sessions.dispose();}
});

test('unconfirmed worker cleanup retains the device reservation after a timeout',async()=>{
  const f=fixture({timeoutMs:10,makeOpener:()=>async()=>({write:async()=>{},read:()=>new Promise(()=>{}),close:async()=>{throw Error('worker termination unconfirmed');}})});
  try{const s=await f.sessions.create('owner',f.input);assert.equal((await f.companion({action:'upload'})).ok,false);
    const closed=await f.sessions.cancel(s.id,'owner');assert.equal(closed.cleanupConfirmed,false);assert.equal(f.activeDevices.size,1);
  }finally{await f.sessions.dispose();}
});

test('disconnect after activation reports unknown state and does not assert shutdown',async()=>{
  const f=fixture();try{
    const s=await f.sessions.create('owner',f.input);for(const action of ['upload','configure','enable'])assert.equal((await f.companion({action})).ok,true);
    f.disconnect();const result=await f.sessions.cancel(s.id,'owner');assert.equal(result.shutdownConfirmed,false);assert.match(result.error,/Output state unknown/);assert.equal(f.sim.snapshot().channels[0].enabled,true);
    assert.equal(f.sessions.status(s.id,'owner').state,'failed');assert.equal(f.sessions.status(s.id,'owner').diagnostics.currentOutputState,'unknown or enabled');
  }finally{await f.sessions.dispose();}
});

test('source revision lease is bound to the proposal and expiry requests shutdown',async()=>{
  const f=fixture({leaseMs:1000});try{
    const s=await f.sessions.create('owner',f.input);
    assert.deepEqual(f.sessions.heartbeat(s.id,'owner',{documentId:f.input.documentId,documentRevision:2,digest:s.digest}),{ok:true});
    for(const action of ['upload','configure','enable'])assert.equal((await f.companion({action})).ok,true);
    await new Promise(resolve=>setTimeout(resolve,1700));
    assert.equal(f.sim.snapshot().channels[0].enabled,false);
    assert.equal(f.sessions.status(s.id,'owner').state,'closed');
  }finally{await f.sessions.dispose();}
});

test('changed revision revokes the output session and requests shutdown',async()=>{
  const f=fixture();try{
    const s=await f.sessions.create('owner',f.input);for(const action of ['upload','configure','enable'])assert.equal((await f.companion({action})).ok,true);
    assert.throws(()=>f.sessions.heartbeat(s.id,'owner',{documentId:f.input.documentId,documentRevision:3,digest:s.digest}),/stale/);
    for(let i=0;i<100 && f.sim.snapshot().channels[0].enabled;i++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(f.sim.snapshot().channels[0].enabled,false);
  }finally{await f.sessions.dispose();}
});

test('interrupted upload and malformed readback never permit activation',async()=>{
  for(const [command,fault] of [['upload','partial-upload'],['TRACE:DATA? EMEMORY','malformed'],['upload','disconnect']]){
    const f=fixture();try{
      const s=await f.sessions.create('owner',f.input);f.sim.setFault(command,fault);
      const result=await f.companion({action:'upload'});assert.equal(result.ok,false);assert.equal(result.state,'failed');
      assert.equal(f.sim.snapshot().channels[0].enabled,false);assert.equal(f.sessions.status(s.id,'owner').diagnostics.transferVerified,false);
    }finally{await f.sessions.dispose();}
  }
});

test('a failed upload can be closed and a fresh reviewed session can succeed',async()=>{
  const f=fixture();try{
    const first=await f.sessions.create('owner',f.input);f.sim.setFault('upload','partial-upload');
    assert.equal((await f.companion({action:'upload'})).ok,false);await f.sessions.cancel(first.id,'owner');
    f.sim.setFault('upload',null);const second=await f.sessions.create('owner',f.input);
    for(const action of ['upload','configure','enable','disable'])assert.equal((await f.companion({action})).ok,true);
    assert.equal((await f.sessions.cancel(second.id,'owner')).shutdownConfirmed,true);
  }finally{await f.sessions.dispose();}
});

test('configuration mismatch and changed instrument prevent activation',async()=>{
  for(const replacement of [false,true]){
    const f=fixture();try{
      await f.sessions.create('owner',f.input);assert.equal((await f.companion({action:'upload'})).ok,true);
      if(replacement)f.sim.replace('TEKTRONIX,AFG3102,DIFFERENT,FV:2');else f.sim.setReply('SOUR1:VOLT?','0.5');
      const result=await f.companion({action:'configure'});assert.equal(result.ok,false);assert.equal(f.sim.snapshot().channels[0].enabled,false);
    }finally{await f.sessions.dispose();}
  }
});

test('failed shutdown remains unknown and diagnostics redact the serial',async()=>{
  const f=fixture();try{
    const s=await f.sessions.create('owner',f.input);for(const action of ['upload','configure','enable'])assert.equal((await f.companion({action})).ok,true);
    f.sim.setFault('OUTP1:STAT OFF','reject');const closed=await f.sessions.cancel(s.id,'owner');
    assert.equal(closed.shutdownConfirmed,false);assert.match(closed.error,/Output state unknown/);assert.equal(f.sim.snapshot().channels[0].enabled,true);
    assert.doesNotMatch(JSON.stringify(f.sessions.status(s.id,'owner').diagnostics),/SIMULATED/);
  }finally{await f.sessions.dispose();}
});

test('the protected review can retry disabling after an unconfirmed shutdown',async()=>{
  const f=fixture();try{
    await f.sessions.create('owner',f.input);for(const action of ['upload','configure','enable'])assert.equal((await f.companion({action})).ok,true);
    f.sim.setFault('OUTP1:STAT OFF','reject');const failed=await f.companion({action:'disable'});assert.equal(failed.state,'failed');assert.match(failed.error,/Output state unknown/);
    f.sim.setFault('OUTP1:STAT OFF',null);const result=await f.companion({action:'disable'});assert.equal(result.state,'disabled');assert.equal(result.error,'');assert.equal(f.sim.snapshot().channels[0].enabled,false);
  }finally{await f.sessions.dispose();}
});

test('a second proposal cannot take an instrument already owned by another approved session',async()=>{
  const f=fixture();try{
    const a=await f.sessions.create('owner',f.input), first=f.companion;await f.sessions.create('owner',f.input);const second=f.companion;
    assert.equal((await first({action:'upload'})).ok,true);assert.equal((await second({action:'upload'})).ok,false);assert.equal(f.opened,1);
    await f.sessions.cancel(a.id,'owner');assert.equal(f.activeDevices.size,0);
  }finally{await f.sessions.dispose();}
});
