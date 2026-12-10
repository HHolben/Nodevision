// Nodevision/ApplicationSystem/Instrumentation/client/ProtectedRecordingInventory.mjs
// Own an inventory-only scoped grant inside the protected application; this never grants discovery or capture.
import { createAuthorizedRecordingCatalog } from '../../public/DeviceManagement/AuthorizedRecordingCatalog.mjs';
import { renderMicrophoneDevices } from './MicrophoneDeviceList.mjs';

export function createProtectedRecordingInventory({ service, authority, session, document, isDisposed }) {
  const principal = authority.createPrincipal(session, 'Protected recording inventory');
  const consumer = service.trusted.createBoundConsumer(principal, 'browser.media');
  authority.decide(consumer.requestInventory(), 'granted');
  const catalog = createAuthorizedRecordingCatalog(consumer);
  const stop = catalog.subscribe(() => queueMicrotask(() => { if (!isDisposed()) renderMicrophoneDevices({ catalog, document }); }));
  return Object.freeze({ catalog, dispose() { stop(); catalog.dispose(); authority.disposePrincipal(principal); } });
}
