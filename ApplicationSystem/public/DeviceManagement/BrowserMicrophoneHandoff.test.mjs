// Verify status interruptions do not immediately revoke an authorized editor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneHandoff } from './BrowserMicrophoneHandoff.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('authorization reports actionable connection, rejection and incompatible endpoint errors', async () => {
  const saved = globalThis.fetch;
  const source = { id: 'mic', instanceId: 'one', discoveryOnly: true, name: 'Mic' };
  const cases = [
    { response: () => { throw new TypeError('Failed to fetch'); }, message: /connection lost.*authorize/i },
    { response: () => ({ ok: false, status: 409, json: async () => ({ error: 'Microphone session unavailable.' }) }), message: /request rejected.*session unavailable.*authorize/i },
    { response: () => ({ ok: false, status: 404, json: async () => ({ error: 'Not found' }) }), message: /endpoint.*incompatible.*reload/i },
    { response: () => ({ ok: true, status: 200, json: async () => { throw Error('invalid JSON'); } }), message: /unexpected response.*incompatible.*reload/i }
  ];
  try {
    for (const entry of cases) {
      globalThis.fetch = async () => entry.response();
      const bridge = createBrowserMicrophoneHandoff({ environment: { open: () => ({ location: { replace() {} }, close() {} }) } });
      await assert.rejects(bridge.authorize({ isTrusted: true }, source), entry.message); bridge.dispose();
    }
  } finally { globalThis.fetch = saved; }
});
test('authorized output channels drive projection and configuration and fail closed when stale',async()=>{
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  let tick,outputChannels=1;
  globalThis.setInterval=callback=>{tick=callback;return 1;};globalThis.clearInterval=()=>{};
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='POST' && url.endsWith('/sessions'))return {ok:true,json:async()=>({id:'a'.repeat(48),launchUrl:`http://nodevision-microphone-${'b'.repeat(32)}.localhost:1234/launch/${'c'.repeat(64)}`})};
    if(url.endsWith('/status'))return {ok:true,json:async()=>({available:true,state:'authorized',selectedLabel:'Microphone',outputChannels})};
    return {ok:true,json:async()=>({ok:true})};
  };
  const bridge=createBrowserMicrophoneHandoff({environment:{open:()=>({location:{replace(){}},close(){}})}}),source={id:'mic',instanceId:'one',discoveryOnly:true,name:'Mic'};
  try {
    await bridge.authorize({isTrusted:true},source);tick();await flush();
    assert.deepEqual(bridge.project(source).channels,['input-1']);
    const mono=bridge.resolve('mic','one');assert.deepEqual(mono.defaultChannels,[0]);
    assert.equal(mono.configure({}, {channels:[0]}).channels,1);
    assert.throws(()=>mono.configure({}, {channels:[0,1]}),/authorized microphone output/);
    outputChannels=2;tick();await flush();
    assert.deepEqual(bridge.project(source).channels,['input-1','input-2']);
    const stereo=bridge.resolve('mic','one');assert.deepEqual(stereo.defaultChannels,[0,1]);
    assert.equal(stereo.configure({}, {channels:[0,1]}).channels,2);
    assert.throws(()=>stereo.configure({}, {channels:[0]}),/authorized microphone output/);
    assert.throws(()=>mono.configure({}, {channels:[0]}),/authorized microphone output/);
    outputChannels=null;tick();await flush();assert.equal(bridge.resolve('mic','one'),null);
    assert.throws(()=>stereo.configure({}, {channels:[0,1]}),/authorized microphone output/);
  } finally {bridge.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;}
});
test('transient status failures retain authorization; an ended session offers recovery',async()=>{
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,now:Date.now};
  let tick,now=1000,mode='ok',statusCalls=0,closedCalls=0,cleared=0;
  globalThis.setInterval=callback=>{tick=callback;return 1;};globalThis.clearInterval=()=>{cleared++;};Date.now=()=>now;
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='POST' && url.endsWith('/sessions'))return {ok:true,json:async()=>({id:'a'.repeat(48),launchUrl:`http://nodevision-microphone-${'b'.repeat(32)}.localhost:1234/launch/${'c'.repeat(64)}`})};
    if(url.endsWith('/status')){
      statusCalls++;
      if(mode==='offline')throw new TypeError('Failed to fetch');
      if(mode==='expired')return {ok:false,status:409,json:async()=>({error:'Microphone session unavailable.'})};
      return {ok:true,json:async()=>({available:true,state:'authorized',selectedLabel:'Microphone',outputChannels:1})};
    }
    if(url.endsWith('/close'))closedCalls++;
    return {ok:true,json:async()=>({ok:true})};
  };
  const popup={location:{replace(){}},close(){}};
  const bridge=createBrowserMicrophoneHandoff({environment:{open:()=>popup}}), source={id:'mic',instanceId:'one',discoveryOnly:true,name:'Mic',availability:'needs-enrollment'};
  try {
    await bridge.authorize({isTrusted:true},source);tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    mode='offline';now+=60000;tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    now+=1000;tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    mode='ok';tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    const firstSession=bridge.resolve(source.id,source.instanceId).recordingSessionKey;
    mode='expired';tick();await flush();assert.match(bridge.project(source).diagnostic,/Authorize Microphone/i);
    assert.ok(cleared>0);const stoppedAt=statusCalls;tick();await flush();assert.equal(statusCalls,stoppedAt,'terminal session must not continue polling');
    mode='ok';await bridge.authorize({isTrusted:true},source);tick();await flush();
    assert.equal(closedCalls,0,'an expired session must not send another close request');
    assert.notEqual(bridge.resolve(source.id,source.instanceId).recordingSessionKey,firstSession,'a new window must not reuse the old controller');
  } finally {bridge.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;Date.now=saved.now;}
});

test('a persistent status connection failure stops polling and requires a fresh session',async()=>{
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,now:Date.now};
  let tick,now=1000,calls=0,cleared=0;
  globalThis.setInterval=callback=>{tick=callback;return 1;};globalThis.clearInterval=()=>{cleared++;};Date.now=()=>now;
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='POST' && url.endsWith('/sessions'))return {ok:true,json:async()=>({id:'a'.repeat(48),launchUrl:`http://nodevision-microphone-${'b'.repeat(32)}.localhost:1234/launch/${'c'.repeat(64)}`})};
    if(url.endsWith('/status')) {calls++;throw new TypeError('Failed to fetch');}
    return {ok:true,json:async()=>({ok:true})};
  };
  const bridge=createBrowserMicrophoneHandoff({environment:{open:()=>({location:{replace(){}},close(){}})}}),source={id:'mic',instanceId:'one',discoveryOnly:true,name:'Mic'};
  try {
    await bridge.authorize({isTrusted:true},source);tick();await flush();now+=15001;tick();await flush();
    assert.match(bridge.project(source).diagnostic,/connection failed.*Authorize Microphone/i);assert.ok(cleared>0);
    const stoppedAt=calls;tick();await flush();assert.equal(calls,stoppedAt);
  } finally {bridge.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;Date.now=saved.now;}
});
