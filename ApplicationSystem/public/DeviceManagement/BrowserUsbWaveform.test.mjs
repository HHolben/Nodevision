import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserUsbWaveform } from './BrowserUsbWaveform.mjs';
const token = 'a'.repeat(48), source = `usbtmc-${token}`, instance = `usbtmc-discovery:${token}`, session = 'b'.repeat(48), inspectionId = 'c'.repeat(48);
const launchUrl = `http://nodevision-instrument-${'d'.repeat(32)}.localhost:12345/launch/${'e'.repeat(64)}`;
const response = value => ({ ok:true, json:async () => value });
function fixture(statuses) {
  const calls = [], popup = { closed:false, location:{ replace(value) { calls.push(['launch',value]); } }, close() { calls.push(['close']); } };
  const fetchRequest = async (url, options) => { calls.push([url, options]); if (url === '/api/instrumentation/usb-waveform') return response({id:session,launchUrl}); if (url.endsWith('/cancel')) return response({}); return response(statuses.shift()); };
  return { calls, run:createBrowserUsbWaveform({fetchRequest, openWindow:() => popup, delay:async () => {}}) };
}
test('inspection and acquisition require distinct requests and release before returning', async () => {
  const f = fixture([{state:'awaiting-approval'}, {state:'communicating'}, {state:'awaiting-release'}, {state:'completed',result:{inspectionId,samples:[1]}}]);
  const states = [], result = await f.run(source,instance,'acquire','test.wav',2,{ inspectionId,onStatus:text => states.push(text) });
  assert.deepEqual(result.samples,[1]);
  assert.deepEqual(JSON.parse(f.calls[0][1].body),{id:source,instanceId:instance,operation:'acquire',documentId:'test.wav',documentRevision:2,inspectionId});
  assert.equal(states.length,3); assert.match(states[2],/release/i); assert.equal(f.calls.filter(call => String(call[0]).endsWith('/cancel')).length,0);
});
test('denial stops polling; cancellation requests cleanup', async () => {
  const denied = fixture([{state:'failed',error:'Acquisition denied.'}]);
  await assert.rejects(denied.run(source,instance,'inspect','test.wav',0), /denied/);
  assert.equal(denied.calls.filter(call => String(call[0]).endsWith('/cancel')).length,0);
  const c = new AbortController(), pending = fixture([{state:'awaiting-approval'}]);
  await assert.rejects(pending.run(source,instance,'inspect','test.wav',0,{signal:c.signal,onStatus:() => c.abort()}), /cancelled/i);
  assert.equal(pending.calls.filter(call => String(call[0]).endsWith('/cancel')).length,1);
});
test('document and selected device must be valid before opening review', async () => {
  const f=fixture([]);
  await assert.rejects(f.run(source,instance,'acquire','test.wav',0,{}), /Invalid waveform request/);
  await assert.rejects(f.run(source,'other','inspect','test.wav',0), /currently detected/);
  assert.equal(f.calls.length,0);
});
