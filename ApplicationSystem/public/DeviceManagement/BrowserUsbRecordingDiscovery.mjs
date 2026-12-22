// Read-only inventory for the ordinary workspace. No device handle or enrollment
// operation is available to the browser through this catalog.
import { createNativeUsbRecordingDiscovery } from './NativeUsbRecordingDiscovery.mjs';
import { createBrowserUsbIdentifier } from './BrowserUsbIdentification.mjs';
import { createBrowserUsbWaveform } from './BrowserUsbWaveform.mjs';

export function createBrowserUsbRecordingDiscovery({ fetchInventory = globalThis.fetch } = {}) {
  if (typeof fetchInventory !== 'function') throw TypeError('USB inventory fetch is unavailable.');
  let status = '';
  const discovery = createNativeUsbRecordingDiscovery({ client: { async discover() {
    const response = await fetchInventory('/api/instrumentation/usb-discovery', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) {
      let detail;
      try { const body = await response.json(); if (typeof body?.error === 'string' && body.error.length <= 256) detail = body.error; } catch { /* No usable server diagnostic. */ }
      throw Error(detail || `USB discovery service unavailable (HTTP ${response.status}).`);
    }
    const result = await response.json();
    if (!result || !Array.isArray(result.devices)) throw Error('Invalid USB discovery service response.');
    status = typeof result.status === 'string' && result.status.length <= 512 ? result.status : '';
    return result.devices;
  } } });
  const identify = createBrowserUsbIdentifier({ fetchRequest: fetchInventory });
  const inspectAfg = createBrowserUsbIdentifier({ fetchRequest: fetchInventory, operation:'afg-inspection' });
  const waveform = createBrowserUsbWaveform({ fetchRequest: fetchInventory });
  return Object.freeze({ catalog: discovery.catalog, enrollmentAvailable: false, get status() { return status; }, refresh: discovery.refresh, identify, inspectAfg, waveform, dispose: discovery.dispose });
}
