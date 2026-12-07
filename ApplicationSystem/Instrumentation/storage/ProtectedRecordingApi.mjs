// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingApi.mjs
// Bound recording operations to the protected session; no arbitrary paths or document execution are accepted.
const idPattern = /^[a-f0-9]{48}$/;
const revisionPattern = /^[a-f0-9]{64}$/;
const maximum = 32 * 1024 * 1024;

async function body(req) {
  const size = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(size) || size < 44 || size > maximum) throw Object.assign(Error('Invalid recording size.'), { status: 413 });
  const chunks = []; let total = 0;
  for await (const chunk of req) { total += chunk.length; if (total > size) throw Object.assign(Error('Invalid recording size.'), { status: 413 }); chunks.push(chunk); }
  if (total !== size) throw Error('Incomplete recording upload.');
  const data = Buffer.concat(chunks, total); return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}
async function revisionBody(req) {
  const size = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(size) || size < 2 || size > 70000) throw Object.assign(Error('Invalid revision list size.'), { status: 413 });
  const chunks = []; let total = 0;
  for await (const chunk of req) { total += chunk.length; if (total > size) throw Error('Invalid revision list size.'); chunks.push(chunk); }
  if (total !== size) throw Error('Incomplete revision list.');
  return JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
}

export function createProtectedRecordingApi(store, base) {
  if (!store || ['list', 'load', 'save', 'revisions', 'prune'].some(name => typeof store[name] !== 'function')) throw TypeError('Recording store is required.');
  const prefix = `${base}recordings`;
  return async (req, res) => {
    if (req.url !== prefix && !req.url.startsWith(`${prefix}/`)) return false;
    if (req.headers['sec-fetch-site'] !== 'same-origin') { res.writeHead(403).end(); return true; }
    const respond = (code, bytes, type) => { if (!res.destroyed) { res.setHeader('Content-Type', type); res.setHeader('Content-Length', bytes.length); res.writeHead(code).end(bytes); } };
    try {
      if (req.url === prefix && req.method === 'GET') { respond(200, Buffer.from(JSON.stringify(await store.list())), 'application/json'); return true; }
      const match = /^([a-f0-9]{48})(\/revisions)?$/.exec(req.url.slice(prefix.length + 1)), id = match?.[1];
      if (!idPattern.test(id)) { res.writeHead(404).end(); return true; }
      if (match[2]) {
        if (req.method === 'GET') { respond(200, Buffer.from(JSON.stringify(await store.revisions(id))), 'application/json'); return true; }
        if (req.method === 'DELETE' && req.headers.origin && req.headers['content-type'] === 'application/json' && revisionPattern.test(req.headers['if-match'] || '')) {
          const controller = new AbortController(); res.once('close', () => { if (!res.writableFinished) controller.abort(); });
          const selected = await revisionBody(req), result = await store.prune({ id, expected: req.headers['if-match'], revisions: selected, signal: controller.signal });
          respond(200, Buffer.from(JSON.stringify(result)), 'application/json'); return true;
        }
        res.writeHead(405).end(); return true;
      }
      if (req.method === 'GET') {
        const value = await store.load(id); res.setHeader('X-Recording-Revision', value.diskRevision);
        respond(200, Buffer.from(value.bytes), 'audio/wav'); return true;
      }
      if (req.method === 'PUT' && req.headers.origin && req.headers['content-type'] === 'application/octet-stream') {
        const expected = req.headers['if-match'];
        if (expected !== 'new' && !revisionPattern.test(expected || '')) { res.writeHead(400).end(); return true; }
        const controller = new AbortController();
        res.once('close', () => { if (!res.writableFinished) controller.abort(); });
        const bytes = await body(req), result = await store.save({ id, bytes, expected: expected === 'new' ? null : expected, signal: controller.signal });
        respond(200, Buffer.from(JSON.stringify(result)), 'application/json'); return true;
      }
      res.writeHead(405).end(); return true;
    } catch (error) {
      const code = error.code === 'REVISION_CONFLICT' ? 409 : error.code === 'STORE_BUSY' ? 423 : error.status || (error.code === 'ENOENT' ? 404 : 400);
      const message = error.code === 'COMMIT_UNCERTAIN' ? 'Save durability is unconfirmed; reopen to reconcile.' : error.code === 'PRUNE_UNCERTAIN' ? 'Revision cleanup is unconfirmed; refresh the revision list.' : code === 409 ? 'Recording revision conflict.' : code === 423 ? 'Private recording storage is busy; the current document remains open.' : 'Recording operation failed; the current document remains open.';
      respond(code, Buffer.from(JSON.stringify({ error: message })), 'application/json'); return true;
    }
  };
}
