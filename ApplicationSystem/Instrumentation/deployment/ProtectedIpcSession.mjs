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

export function createInstrumentationIpcFoundation({ authenticatePeer, authorize, handlers = {}, timeoutMs = 5000, maxRequests = 4096 } = {}) {
  if (typeof authenticatePeer !== 'function' || typeof authorize !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000 || !Number.isSafeInteger(maxRequests) || maxRequests < 1 || maxRequests > 65536 || Object.keys(handlers).some(key => !Object.hasOwn(shapes, key) || typeof handlers[key] !== 'function')) throw TypeError('Invalid IPC foundation configuration.');
  const sessions = new Set(); let stopped = false;
  return Object.freeze({
    async connect(peerHandle) {
      if (stopped) throw Error('IPC foundation stopped.');
      // peerHandle and the returned principal are supplied by the trusted transport, never by a request.
      const principal = await authenticatePeer(peerHandle);
      if (stopped || !principal || typeof principal !== 'object') throw Error('Peer authentication failed.');
      const sessionId = randomBytes(24).toString('hex'), seen = new Set(); let sequence = 0, closed = false, active;
      function close() { if (closed) return; closed = true; active?.abort(); sessions.delete(session); }
      const session = Object.freeze({ sessionId, get closed() { return closed; }, close,
        async dispatch(bytes) {
          if (closed || stopped) throw Error('IPC session closed.');
          const request = parseInstrumentationRequest(bytes);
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
              const result = await handler({ principal, sessionId, args: request.args, signal: controller.signal });
              if (controller.signal.aborted) throw Error('IPC request cancelled.');
              if (!exact(result, Object.hasOwn(result ?? {}, 'reference') ? ['outcome', 'reference'] : ['outcome'])) throw TypeError('Invalid handler result.');
              return response(request, result.outcome, result.reference, handlers);
            };
            return await Promise.race([work(), cancelled]);
          } catch (error) { close(); throw error; }
          finally { clearTimeout(timer); controller.signal.removeEventListener('abort', onAbort); if (active === controller) active = undefined; }
        }
      });
      sessions.add(session); return session;
    },
    shutdown() { stopped = true; for (const session of [...sessions]) session.close(); }
  });
}
