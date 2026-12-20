import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserUsbRecordingDiscovery } from './BrowserUsbRecordingDiscovery.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';
import { createWavRecordingEnvironment } from '../PanelInstances/EditorPanels/GraphicalEditors/WavRecordingEnvironment.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';

function scope(hex, name, diagnostic = 'USBTMC driver bound; device access denied.') {
  const suffix = hex.repeat(48);
  return { id: `usbtmc-${suffix}`, instanceId: `usbtmc-discovery:${suffix}`, name, origin: 'physical', availability: 'needs-enrollment', channels: [], diagnostic };
}

test('ordinary input inventory combines microphones and unauthorized USB instruments across refreshes', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'mic', 'Built-in microphone')]);
  let entries = [scope('a', 'Tektronix scope'), scope('b', 'Second scope')], requests = 0;
  const usb = createBrowserUsbRecordingDiscovery({ fetchInventory: async (url, options) => {
    requests++; assert.equal(url, '/api/instrumentation/usb-discovery'); assert.equal(options.cache, 'no-store');
    return { ok: true, async json() { return { devices: entries }; } };
  } });
  const env = createWavRecordingEnvironment({ usbDiscovery: usb, mediaEnvironment: fake.environment });
  const selection = createRecordingSourceSelection({ catalog: env.catalog });
  try {
    assert.match(await env.refreshInputs(), /2 USBTMC instruments detected/);
    const inputs = env.catalog.list();
    assert.ok(inputs.some(item => item.name === 'Built-in microphone'));
    assert.deepEqual(inputs.filter(item => item.origin === 'physical').map(item => item.name), ['Tektronix scope', 'Second scope']);
    assert.equal(env.usbEnrollmentAvailable, false);
    const first = inputs.find(item => item.name === 'Tektronix scope');
    assert.equal(first.diagnostic, 'USBTMC driver bound; device access denied.');
    assert.equal(env.resolve(first.id, first.instanceId), null, 'inventory never grants a recording provider');
    assert.throws(() => selection.select(first.id), /unavailable/, 'ordinary selection cannot grant access');
    entries = []; await env.refreshInputs(); assert.equal(env.catalog.list().filter(item => item.origin === 'physical').length, 0);
    assert.ok(env.catalog.list().some(item => item.name === 'Built-in microphone'));
    entries = [scope('c', 'Tektronix scope')]; await env.refreshInputs();
    assert.equal(env.catalog.list().filter(item => item.origin === 'physical').length, 1);
    assert.equal(requests, 3);
  } finally { selection.dispose(); env.dispose(); usb.dispose(); }
});

test('service failures clear stale devices and expose a meaningful discovery error', async () => {
  let ok = true;
  const usb = createBrowserUsbRecordingDiscovery({ fetchInventory: async () => ok
    ? { ok: true, async json() { return { devices: [scope('a', 'Scope')] }; } }
    : { ok: false, status: 503, async json() { return { error: 'Linux USB discovery unavailable' }; } } });
  try {
    await usb.refresh(); assert.equal(usb.catalog.list().length, 1);
    ok = false; await assert.rejects(usb.refresh(), /Linux USB discovery unavailable/);
    assert.deepEqual(usb.catalog.list(), []);
  } finally { usb.dispose(); }
});
