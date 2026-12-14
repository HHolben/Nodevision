// Nodevision/ApplicationSystem/public/DeviceManagement/BrowserMicrophoneRecordingCatalog.mjs
// This module projects passive browser microphone inventory into the recording catalog.
// User-initiated passive inventory; no microphone is opened or granted capture.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { createBrowserMicrophoneHandoff } from './BrowserMicrophoneHandoff.mjs';

export function createBrowserMicrophoneRecordingCatalog(environment = globalThis) {
  const service = createApplicationDeviceService(environment), admin = service.trusted.permissionAdmin;
  const owner = admin.createSession('Recording input discovery'), principal = admin.createPrincipal(owner, 'Recording input inventory');
  const consumer = service.trusted.createBoundConsumer(principal, 'browser.media');
  admin.decide(consumer.requestDiscovery(), 'granted'); admin.decide(consumer.requestInventory(), 'granted');
  const source = createAuthorizedRecordingCatalog(consumer); let disposed = false, queued = false; const listeners = new Set();
  const notify = () => { if (disposed || queued) return; queued = true; queueMicrotask(() => { queued = false; if (!disposed) for (const listener of [...listeners]) { try { listener(); } catch { /* One observer cannot block others. */ } } }); };
  const bridge = createBrowserMicrophoneHandoff({ notify, environment });
  const offSource = source.subscribe(notify), offRefresh = service.trusted.subscribeMediaDiscovery(notify);
  const catalog = Object.freeze({
    list() { if (disposed) return []; const visible = service.trusted.observedMediaRuntimeIds(), status = consumer.status().status; return source.list().filter(item => ['success', 'incomplete'].includes(status) && visible.has(item.id) && item.endpointKind === 'audioinput' && item.availability !== 'unavailable' && item.connection !== 'disconnected' && !/\bmonitor of\b|\.monitor(?:\s|$)/i.test(item.name)).map(item => Object.freeze({ ...item, instanceId: `browser.media:${item.id}`, discoveryOnly: true,
      name: item.name === 'Unnamed input' ? (item.defaultRole === 'default' ? 'Default audio input' : 'Microphone (name unavailable)') : item.name,
      diagnostic: 'Authorize this microphone in a separate isolated window.' })).map(item => bridge.project(item)); },
    subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('Active catalog and listener required.'); listeners.add(listener); return () => listeners.delete(listener); }
  });
  return Object.freeze({ catalog,
    async refresh() { if (disposed) throw Error('Microphone discovery disposed.'); return consumer.refresh(); },
    authorize: bridge.authorize, resolve: bridge.resolve, closeOther: bridge.closeOther,
    dispose() { if (disposed) return; disposed = true; bridge.dispose(); offSource(); offRefresh(); listeners.clear(); source.dispose(); service.dispose(); }
  });
}
