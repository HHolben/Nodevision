// Nodevision/ApplicationSystem/Instrumentation/native/NativeAcquisitionChannel.mjs
// This module exposes bounded framed acquisition operations over a trusted stream.
// Narrow framed stream protocol. The caller must supply a peer handle obtained by
// its trusted transport; neither peer credentials nor approval travel in messages.
const shapes = Object.freeze({ inventory: [], discover: [], enroll: ['source', 'instanceId'], unenroll: [], prepare: ['source', 'instanceId', 'channels', 'settings'], start: [], status: [], samples: [], stop: [], cancel: [], 'release-result': ['destination'], 'release-status': [], 'open-result': [], 'read-result': ['offset', 'frames'], 'verify-result': [], dispose: [] });
const exact = (object, keys) => object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
const asJson = value => JSON.stringify(value, (_key, item) => ArrayBuffer.isView(item) ? Array.from(item) : item);

export async function attachNativeAcquisitionChannel(stream, service, peer) {
  const connection = await service.connect(peer); let buffer = Buffer.alloc(0), busy = false, ended = false, sequence = 0, startPending = false, startFailure = false, epoch = 0, releaseState = 'idle';
  const send = value => { const body = Buffer.from(asJson(value)); if (body.length > 4 * 1024 * 1024) throw Error('Response exceeds transfer bound.'); const header = Buffer.alloc(4); header.writeUInt32BE(body.length); stream.write(Buffer.concat([header, body])); };
  const close = () => { if (ended) return; ended = true; connection.close().catch(() => {}); stream.destroy(); };
  async function dispatch(request) {
    if (!exact(request, ['sequence', 'operation', 'args']) || request.sequence !== sequence + 1 || !Object.hasOwn(shapes, request.operation) || !exact(request.args, shapes[request.operation])) throw Error('Invalid request.');
    sequence++;
    switch (request.operation) {
      case 'inventory': return connection.inventory();
      case 'discover': return connection.discover();
      case 'enroll': return connection.enroll(request.args);
      case 'unenroll': return connection.unenroll();
      case 'prepare': epoch++; startFailure = false; startPending = false; releaseState = 'idle'; return connection.prepare(request.args);
      case 'start':
        if (startPending) throw Error('Review already pending.');
        startPending = true; startFailure = false;
        { const token = epoch; connection.start().catch(() => { if (token === epoch) startFailure = true; }).finally(() => { if (token === epoch) startPending = false; }); }
        return null;
      case 'status': return startFailure ? { state: 'faulted', reason: 'Acquisition was denied or failed.', cleanupStatus: 'unknown' } : connection.status();
      case 'samples': return connection.readSamples();
      case 'stop': return connection.stop();
      case 'cancel': epoch++; startPending = false; startFailure = false; releaseState = 'idle'; return connection.cancel();
      case 'release-result':
        if (releaseState !== 'idle') throw Error('Release already requested.');
        releaseState = 'pending';
        { const token = epoch; connection.releaseResult(request.args.destination).then(() => { if (token === epoch) releaseState = 'completed'; }, () => { if (token === epoch) releaseState = 'failed'; }); }
        return null;
      case 'release-status': return { state: releaseState };
      case 'open-result': return connection.openResult();
      case 'read-result': return connection.readResult(request.args);
      case 'verify-result': return connection.verifyResult();
      case 'dispose': epoch++; startPending = false; startFailure = false; releaseState = 'idle'; return connection.disposeSession();
    }
  }
  stream.on('data', async chunk => {
    if (busy || ended || buffer.length + chunk.length > 8196) return close();
    buffer = Buffer.concat([buffer, chunk]); if (buffer.length < 4) return;
    const length = buffer.readUInt32BE(); if (length < 1 || length > 8192 || buffer.length > length + 4) return close();
    if (buffer.length !== length + 4) return;
    busy = true;
    try {
      const request = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(4)));
      const result = await dispatch(request);
      if (!ended) send({ sequence, ok: true, result: result ?? null });
    } catch { close(); }
    finally { buffer = Buffer.alloc(0); busy = false; }
  });
  stream.on('end', close); stream.on('error', close); stream.on('close', close);
  return Object.freeze({ close });
}
