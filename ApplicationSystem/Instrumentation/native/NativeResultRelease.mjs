// Nodevision/ApplicationSystem/Instrumentation/native/NativeResultRelease.mjs
// This module coordinates a trusted, document-bound release of a completed acquisition.

// authorizeNow is a synchronous check of the authority owned by this process. An
// asynchronous policy lookup cannot serialize revocation with the release point.
export function createNativeResultRelease({ principal, review, authorizeNow, isCurrent, timeoutMs = 60000 } = {}) {
  if (!principal || typeof review !== 'function' || typeof authorizeNow !== 'function' || typeof isCurrent !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw TypeError('Trusted release policy is required.');
  let active, disposed = false;
  function cancel() { active?.abort(); }
  return Object.freeze({
    async release(record, destination) {
      if (disposed || active || !record || !destination || typeof destination !== 'object' || Array.isArray(destination) || Object.keys(destination).length !== 2 || typeof destination.documentId !== 'string' || !destination.documentId || destination.documentId.length > 1024 || /[\u0000-\u001f\u007f]/.test(destination.documentId) || !Number.isSafeInteger(destination.revision) || destination.revision < 0) throw Error('Invalid or concurrent result release.');
      if (!isCurrent(record) || record.taken || record.deliveryFault || record.session?.state !== 'completed' || record.session.cleanupStatus !== 'adapter-stop-completed' || !record.session.authorizationCurrent) throw Error('Completed authorized result unavailable.');
      const target = Object.freeze({ documentId: destination.documentId, revision: destination.revision });
      const controller = new AbortController(); active = controller; let timer, onAbort;
      try {
        const aborted = new Promise((_, reject) => { onAbort = () => reject(Error('Result release cancelled or timed out.')); controller.signal.addEventListener('abort', onAbort, { once: true }); });
        timer = setTimeout(() => controller.abort(), timeoutMs);
        const verifyEndpoint = async () => {
          if (typeof record.provider.verify === 'function') await Promise.race([Promise.resolve().then(() => record.provider.verify()), aborted]);
          if (controller.signal.aborted || disposed || !isCurrent(record) || !record.session?.authorizationCurrent) throw Error('Result release cancelled or acquisition changed.');
        };
        await verifyEndpoint();
        const approved = await Promise.race([Promise.resolve().then(() => review({ principal, destination: target, selection: record.selection, description: structuredClone(record.review.description), configuration: structuredClone(record.config), signal: controller.signal })), aborted]);
        if (approved !== true || controller.signal.aborted || disposed || !isCurrent(record) || record.taken || record.deliveryFault || record.session?.state !== 'completed' || record.session.cleanupStatus !== 'adapter-stop-completed' || !record.session.authorizationCurrent) throw Error('Result release denied or acquisition changed.');
        await verifyEndpoint();
        // No await may occur between this policy check, the DMS check and takeResult.
        const authority = authorizeNow({ principal, destination: target, selection: record.selection });
        if (authority && typeof authority.then === 'function') Promise.resolve(authority).catch(() => {});
        if (authority !== true || !record.session.authorizationCurrent || !isCurrent(record)) throw Error('Result release authorization unavailable.');
        const result = record.session.takeResult(); record.taken = true;
        const metadata = record.provider.captureMetadata?.(record.session, record.config) || null;
        return Object.freeze({ result, metadata, destination: target });
      } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', onAbort); if (active === controller) active = null; }
    },
    cancel,
    dispose() { disposed = true; cancel(); }
  });
}
