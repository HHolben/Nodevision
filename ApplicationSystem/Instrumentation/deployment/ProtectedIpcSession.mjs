// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.mjs
// Transport-neutral foundation: the trusted host supplies peer authentication, policy and handlers.

import { randomBytes } from 'node:crypto';

const shapes = Object.freeze({
  status: [], capabilities: [], inventory: [], 'request-access': ['deviceId', 'channelId'],
  'review-access': ['requestId', 'decision'], 'start-acquisition': ['requestId'],
  'stop-acquisition': ['acquisitionId'], revoke: ['grantId'], 'release-result': ['resultId']
});
const id = value => typeof value === 'string' && /^[a-f0-9]{32,64}$/.test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const encode = value => new TextEncoder().encode(JSON.stringify(value));

export function parseInstrumentationRequest(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > 4096) throw TypeError('Invalid request size.');
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw TypeError('Invalid request encoding.'); }
  if (!exact(value, ['version', 'sessionId', 'id', 'sequence', 'operation', 'args']) || value.version !== 1 || !id(value.sessionId) || !id(value.id) || !Number.isSafeInteger(value.sequence) || value.sequence < 1 || !Object.hasOwn(shapes, value.operation)) throw TypeError('Invalid request envelope.');
  const keys = shapes[value.operation];
  if (!exact(value.args, keys) || keys.some(key => key === 'decision' ? !['approve', 'deny'].includes(value.args[key]) : !id(value.args[key]))) throw TypeError('Invalid operation arguments.');
  return Object.freeze({ ...value, args: Object.freeze({ ...value.args }) });
}

// Results deliberately contain no inventory, waveform or file data; those require a separately reviewed schema.
function response(request, outcome, reference, handlers) {
  if (!['ok', 'denied', 'unavailable', 'failed'].includes(outcome) || (reference !== undefined && !id(reference))) throw TypeError('Invalid handler result.');
  return encode({ version: 1, sessionId: request.sessionId, id: request.id, sequence: request.sequence, outcome, ...(reference === undefined ? {} : { reference }), ...(request.operation === 'capabilities' && outcome === 'ok' ? { capabilities: ['status', 'capabilities'].filter(name => typeof handlers?.[name] === 'function') } : {}) });
}

export function createInstrumentationIpcFoundation({ authenticatePeer, authorize, handlers = {}, timeoutMs = 5000, maxRequests = 4096, maxSessions = 8 } = {}) {
  if (typeof authenticatePeer !== 'function' || typeof authorize !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000 || !Number.isSafeInteger(maxRequests) || maxRequests < 1 || maxRequests > 65536 || !Number.isSafeInteger(maxSessions) || maxSessions < 1 || maxSessions > 64 || Object.keys(handlers).some(key => !Object.hasOwn(shapes, key) || typeof handlers[key] !== 'function')) throw TypeError('Invalid IPC foundation configuration.');
  const sessions = new Set(), cleanupTasks = new Set(), authentications = new Set(); let stopped = false, cleanupFault = false, connecting = 0;
  const available = () => !stopped && !cleanupFault && cleanupTasks.size === 0;
  function markCleanupFault(reason = Error('IPC cleanup is unconfirmed.')) { cleanupFault = true; for (const controller of authentications) controller.abort(reason); for (const session of [...sessions]) session.close(); }
  return Object.freeze({
    get cleanupState() { return cleanupFault ? 'unconfirmed' : cleanupTasks.size ? 'cleaning' : 'ready'; },
    async connect(peerHandle) {
      if (!available()) throw Error('IPC foundation stopped or cleanup is unconfirmed.');
      if (sessions.size + connecting >= maxSessions) throw Error('IPC session limit reached.');
      // peerHandle and the returned principal are supplied by the trusted transport, never by a request.
      // Authentication must not allocate resources; its cancellation cannot force uncooperative host code to return.
      connecting++; const authentication = new AbortController(); authentications.add(authentication); let timer, principal, onAbort;
      try {
        const cancelled = new Promise((resolve, reject) => { onAbort = () => reject(authentication.signal.reason); authentication.signal.addEventListener('abort', onAbort, { once: true }); });
        timer = setTimeout(() => markCleanupFault(Error('Peer authentication timed out.')), timeoutMs);
        principal = await Promise.race([Promise.resolve().then(() => authenticatePeer(peerHandle, authentication.signal)), cancelled]);
      } finally { clearTimeout(timer); authentication.signal.removeEventListener('abort', onAbort); authentications.delete(authentication); connecting--; }
      if (!available() || !principal || typeof principal !== 'object') throw Error('Peer authentication failed or cleanup is unconfirmed.');
      const sessionId = randomBytes(24).toString('hex'), seen = new Set(), resources = new Set(), disposals = new Set();
      let sequence = 0, closed = false, active, workPromise, closePromise, disposalFailed = false;
      // Trusted handlers must adopt each resource immediately after opening it, before another await.
      // Request data cannot supply a disposer or receive this scope.
      const resourceScope = Object.freeze({
        adopt(dispose) {
          if (typeof dispose !== 'function') throw TypeError('A resource disposer is required.');
          const resource = { dispose, task: undefined }; resources.add(resource);
          if (closed) {
            release(resource);
            if (closePromise && !cleanupTasks.has(closePromise)) markCleanupFault(Error('Resource appeared after IPC cleanup completed.'));
            throw Error('IPC session closed before resource adoption.');
          }
          if (!active) { release(resource); markCleanupFault(Error('Resource appeared outside an IPC request.')); throw Error('IPC request is no longer active.'); }
          if (resources.size > 32) { release(resource); throw Error('IPC resource limit reached.'); }
          return Object.freeze({ release: () => release(resource) });
        }
      });
      function release(resource) {
        if (resource.task) return resource.task;
        const task = Promise.resolve().then(resource.dispose).then(() => { resources.delete(resource); }, error => { disposalFailed = true; markCleanupFault(); throw error; });
        resource.task = task; disposals.add(task); task.then(() => disposals.delete(task), () => disposals.delete(task));
        // Some callers close without waiting; retain failures for the final cleanup report.
        task.catch(() => {}); return task;
      }
      function close() {
        if (closePromise) return closePromise;
        closed = true; active?.abort();
        for (const resource of resources) release(resource);
        let timer;
        const drain = (async () => {
          if (workPromise) await workPromise.catch(() => {});
          while (disposals.size) await Promise.allSettled([...disposals]);
          return !disposalFailed && resources.size === 0;
        })();
        const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
        closePromise = Promise.race([drain, deadline]).then(ok => {
          clearTimeout(timer); if (!ok) markCleanupFault(); sessions.delete(session); cleanupTasks.delete(closePromise); return ok;
        });
        cleanupTasks.add(closePromise); return closePromise;
      }
      const session = Object.freeze({ sessionId, get closed() { return closed; }, close,
        async dispatch(bytes) {
          if (closed || stopped || cleanupFault) throw Error('IPC session closed.');
          let request;
          try { request = parseInstrumentationRequest(bytes); } catch (error) { close(); throw error; }
          if (request.sessionId !== sessionId || request.sequence !== sequence + 1 || seen.has(request.id) || seen.size >= maxRequests) { close(); throw Error('IPC session or replay rejected.'); }
          if (active) { close(); throw Error('Concurrent IPC requests are not supported.'); }
          sequence = request.sequence; seen.add(request.id);
          const controller = new AbortController(); active = controller;
          let timer, onAbort;
          try {
            const cancelled = new Promise((resolve, reject) => { onAbort = () => reject(Error('IPC request cancelled or timed out.')); controller.signal.addEventListener('abort', onAbort, { once: true }); });
            timer = setTimeout(() => controller.abort(), timeoutMs);
            const work = async () => {
              if (!await authorize({ principal, sessionId, operation: request.operation, args: request.args, signal: controller.signal })) return response(request, 'denied');
              if (controller.signal.aborted) throw Error('IPC request cancelled.');
              const handler = handlers[request.operation];
              if (!handler) return response(request, 'unavailable');
              const result = await handler({ principal, sessionId, args: request.args, signal: controller.signal, resourceScope });
              if (controller.signal.aborted) throw Error('IPC request cancelled.');
              if (!exact(result, Object.hasOwn(result ?? {}, 'reference') ? ['outcome', 'reference'] : ['outcome'])) throw TypeError('Invalid handler result.');
              return response(request, result.outcome, result.reference, handlers);
            };
            workPromise = work();
            return await Promise.race([workPromise, cancelled]);
          } catch (error) { close(); throw error; }
          finally { clearTimeout(timer); controller.signal.removeEventListener('abort', onAbort); if (active === controller) active = undefined; }
        }
      });
      sessions.add(session); return session;
    },
    shutdown() { stopped = true; for (const controller of authentications) controller.abort(Error('IPC foundation stopped.')); return Promise.all([...sessions].map(session => session.close())); }
  });
}
