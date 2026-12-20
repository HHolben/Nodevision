import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserUsbIdentifier, identificationCancelledMessage } from './BrowserUsbIdentification.mjs';

const source = `usbtmc-${'a'.repeat(48)}`, instance = `usbtmc-discovery:${'a'.repeat(48)}`, id = 'b'.repeat(48);
const launchUrl = `http://nodevision-instrument-${'c'.repeat(32)}.localhost:54321/launch/${'d'.repeat(64)}`;
const response = body => ({ ok: true, async json() { return body; } });

test('opens a separate review synchronously and displays only a completed result', async () => {
  let opened = false, navigated, closed = false, requests = 0;
  const popup = { location: { replace(url) { navigated = url; } }, close() { closed = true; } };
  const identify = createBrowserUsbIdentifier({ openWindow() { opened = true; return popup; }, delay: async () => {}, fetchRequest: async (url, options) => {
    assert.equal(opened, true, 'popup opens before awaiting the proposal'); requests++;
    if (requests === 1) { assert.deepEqual(JSON.parse(options.body), { id: source, instanceId: instance }); return response({ id, launchUrl }); }
    if (requests === 2) return response({ state: 'awaiting-approval' });
    if (requests === 3) return response({ state: 'communicating' });
    return response({ state: 'completed', result: { manufacturer: 'TEKTRONIX', model: 'DPO2004B' } });
  } });
  const statuses = [], result = await identify(source, instance, { onStatus: status => statuses.push(status) });
  assert.equal(navigated, launchUrl); assert.equal(popup.opener, null); assert.equal(closed, true);
  assert.equal(result.model, 'DPO2004B'); assert.match(statuses[0], /Approve/); assert.match(statuses[1], /Communicating/);
});

test('cancels the selected server session and never navigates an unsafe launch address', async () => {
  const calls = [], popup = { location: { replace() { assert.fail('must not navigate'); } }, close() {} };
  const identify = createBrowserUsbIdentifier({ openWindow: () => popup, fetchRequest: async (url, options) => { calls.push([url, options]); return response({ id, launchUrl: 'http://example.com/' }); } });
  await assert.rejects(identify(source, instance), /Invalid instrument review address/);
  assert.equal(calls.at(-1)[0], `/api/instrumentation/usb-identification/${id}/cancel`);
});

test('user cancellation after submission sends cancel and does not return a result', async () => {
  const calls = [], controller = new AbortController(), popup = { location: { replace() {} }, close() {} };
  const identify = createBrowserUsbIdentifier({ openWindow: () => popup, delay: async () => {}, fetchRequest: async url => {
    calls.push(url); return response(calls.length === 1 ? { id, launchUrl } : { state: 'awaiting-approval' });
  } });
  await assert.rejects(identify(source, instance, { signal: controller.signal, onStatus() { controller.abort(); } }), /cancelled/i);
  assert.equal(calls.at(-1), `/api/instrumentation/usb-identification/${id}/cancel`);
});

test('review cancellation reports that device cleanup may still be in progress', async () => {
  let requests = 0;
  const identify = createBrowserUsbIdentifier({ openWindow: () => ({ location: { replace() {} }, close() {} }), fetchRequest: async () => response(++requests === 1 ? { id, launchUrl } : { state: 'cancelled' }) });
  await assert.rejects(identify(source, instance), error => error.message === identificationCancelledMessage && /unavailable until it finishes/.test(error.message));
});

test('rejects stale device, blocked popup and service denial', async () => {
  let calls = 0;
  const blocked = createBrowserUsbIdentifier({ openWindow: () => null, fetchRequest: async () => { calls++; } });
  await assert.rejects(blocked(source, 'not-the-instance'), /currently detected/);
  await assert.rejects(blocked(source, instance), /pop-ups/); assert.equal(calls, 0);
  const denied = createBrowserUsbIdentifier({ openWindow: () => ({ close() {} }), fetchRequest: async () => ({ ok: false, status: 403, async json() { return { error: 'Authorization denied' }; } }) });
  await assert.rejects(denied(source, instance), /Authorization denied/);
});
