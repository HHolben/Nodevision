// Nodevision/ApplicationSystem/Instrumentation/native/NativeAcquisitionClient.mjs
// This module sends bounded acquisition requests through a trusted stream.
// Client for an already authenticated and independently trusted stream. It does
// not open a socket, authenticate the server, or provide an approval decision.
const allowed = new Set(['inventory', 'discover', 'enroll', 'unenroll', 'prepare', 'start', 'status', 'samples', 'stop', 'cancel', 'release-result', 'release-status', 'open-result', 'read-result', 'verify-result', 'dispose']);
export function createNativeAcquisitionClient(stream) {
  if (typeof stream?.write !== 'function' || typeof stream?.on !== 'function' || typeof stream?.destroy !== 'function') throw TypeError('A trusted connected stream is required.');
  let sequence = 0, pending, buffer = Buffer.alloc(0), closed = false;
  const close = reason => { if (closed) return; closed = true; const task = pending; pending = null; task?.reject(reason || Error('Native acquisition connection closed.')); stream.destroy(); };
  stream.on('data', data => {
    if (!pending || buffer.length + data.length > 4 * 1024 * 1024 + 4) return close(Error('Invalid native response.'));
    buffer = Buffer.concat([buffer, data]); if (buffer.length < 4) return;
    const size = buffer.readUInt32BE(); if (size < 1 || size > 4 * 1024 * 1024 || buffer.length > size + 4) return close(Error('Invalid native response size.'));
    if (buffer.length !== size + 4) return;
    try {
      const reply = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(4)));
      if (!reply || reply.sequence !== sequence || reply.ok !== true || !Object.hasOwn(reply, 'result') || Object.keys(reply).length !== 3) throw Error('Invalid native response.');
      const task = pending; pending = null; buffer = Buffer.alloc(0); task.resolve(reply.result);
    } catch (error) { close(error); }
  });
  stream.on('error', close); stream.on('end', () => close()); stream.on('close', () => close());
  function request(operation, args = {}) {
    if (closed || pending || !allowed.has(operation)) return Promise.reject(Error('Native request unavailable.'));
    let data;
    try { data = Buffer.from(JSON.stringify({ sequence: sequence + 1, operation, args })); } catch (error) { return Promise.reject(error); }
    if (!data.length || data.length > 8192) return Promise.reject(Error('Native request exceeds its bound.'));
    sequence++; const header = Buffer.alloc(4); header.writeUInt32BE(data.length);
    return new Promise((resolve, reject) => { pending = { resolve, reject }; stream.write(Buffer.concat([header, data]), error => { if (error) close(error); }); });
  }
  return Object.freeze({ inventory: () => request('inventory'), discover: () => request('discover'), enroll: (source, instanceId) => request('enroll', { source, instanceId }), unenroll: () => request('unenroll'),
    prepare: (source, instanceId, channels, settings) => request('prepare', { source, instanceId, channels, settings }), start: () => request('start'), status: () => request('status'),
    samples: () => request('samples'), stop: () => request('stop'), cancel: () => request('cancel'), openResult: () => request('open-result'),
    readResult: (offset, frames) => request('read-result', { offset, frames }), releaseResult: destination => request('release-result', { destination }), releaseStatus: () => request('release-status'), verifyResult: () => request('verify-result'), disposeSession: () => request('dispose'), close: () => close() });
}
