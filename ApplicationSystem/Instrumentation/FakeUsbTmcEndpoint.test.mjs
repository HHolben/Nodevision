// Nodevision/ApplicationSystem/Instrumentation/FakeUsbTmcEndpoint.test.mjs
// Hardware-free fixture verifies the injected opener, query allowlist and bounded framing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFakeUsbTmcEndpoint } from './FakeUsbTmcEndpoint.mjs';

test('fake opener and framed transport expose only reviewed queries and close deterministically', async () => {
  const abort = new AbortController(), endpoint = await openFakeUsbTmcEndpoint({ '*IDN?': 'TEKTRONIX,DPO2004B,FAKE,1' }, abort.signal);
  const reply = await endpoint.transport.request('*IDN?', { limit: 128 });
  assert.equal(new TextDecoder().decode(reply), 'TEKTRONIX,DPO2004B,FAKE,1\n');
  await assert.rejects(endpoint.transport.request('ACQUIRE:STATE', { limit: 128 }), /Unexpected fake Tek query/);
  assert.equal(endpoint.closed, true);
});
