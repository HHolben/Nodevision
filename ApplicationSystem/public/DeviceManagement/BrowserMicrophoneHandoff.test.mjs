// Verify status interruptions do not immediately revoke an authorized editor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneHandoff } from './BrowserMicrophoneHandoff.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('transient status failures retain authorization; an ended session offers recovery',async()=>{
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,now:Date.now};
  let tick,now=1000,mode='ok';
  globalThis.setInterval=callback=>{tick=callback;return 1;};globalThis.clearInterval=()=>{};Date.now=()=>now;
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='POST' && url.endsWith('/sessions'))return {ok:true,json:async()=>({id:'a'.repeat(48),launchUrl:`http://nodevision-microphone-${'b'.repeat(32)}.localhost:1234/launch/${'c'.repeat(64)}`})};
    if(url.endsWith('/status')){
      if(mode==='offline')throw new TypeError('Failed to fetch');
      if(mode==='expired')return {ok:false,status:409,json:async()=>({error:'Microphone session unavailable.'})};
      return {ok:true,json:async()=>({available:true,state:'authorized',selectedLabel:'Microphone'})};
    }
    return {ok:true,json:async()=>({ok:true})};
  };
  const popup={location:{replace(){}},close(){}};
  const bridge=createBrowserMicrophoneHandoff({environment:{open:()=>popup}}), source={id:'mic',instanceId:'one',discoveryOnly:true,name:'Mic',availability:'needs-enrollment'};
  try {
    await bridge.authorize({isTrusted:true},source);tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    mode='offline';now+=60000;tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    now+=15001;tick();await flush();assert.match(bridge.project(source).diagnostic,/interrupted/i);
    mode='ok';tick();await flush();assert.equal(bridge.project(source).discoveryOnly,false);
    const firstSession=bridge.resolve(source.id,source.instanceId).recordingSessionKey;
    mode='expired';tick();await flush();assert.match(bridge.project(source).diagnostic,/Authorize Microphone/i);
    mode='ok';await bridge.authorize({isTrusted:true},source);tick();await flush();
    assert.notEqual(bridge.resolve(source.id,source.instanceId).recordingSessionKey,firstSession,'a new window must not reuse the old controller');
  } finally {bridge.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;Date.now=saved.now;}
});
