// Nodevision/ApplicationSystem/Instrumentation/FakeUsbTmcBroker.mjs
// A bounded, opt-in simulation bridge connects browser fake queries to a disposable socket and descriptor worker.
import { createServer, createConnection } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createFakeTekReplies } from './FakeTekReplies.mjs';
import { createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { isTekReadOnlyQuery } from './TekReadOnlyQueries.mjs';

async function createFixture({ channel, sampleRate, frames, stallFirstQuery = false }) {
  if (!/^CH[1-4]$/.test(channel) || !Number.isSafeInteger(sampleRate) || sampleRate < 1000 || sampleRate > 768000 || !Number.isSafeInteger(frames) || frames < 16 || frames > 8192 || typeof stallFirstQuery !== 'boolean') throw Error('Invalid simulated scope settings.');
  const replies = createFakeTekReplies({ channel, sampleRate, frames }), directory = await mkdtemp('/tmp/nv-fake-usbtmc-');
  const server = createServer(); let peer, socket, backend, stalled = false;
  async function close() {
    peer?.destroy(); socket?.destroy();
    try { await backend?.close(); } finally { if (server.listening) await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); }
  }
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(join(directory, 'fake.sock'), resolve); });
    const incoming = new Promise(resolve => server.once('connection', resolve)); peer = createConnection(join(directory, 'fake.sock'));
    socket = await Promise.race([incoming, new Promise((_, reject) => peer.once('error', reject))]); socket.pause(); let pending = '';
    peer.on('data', bytes => {
      pending += bytes.toString('ascii');
      if (pending.length > 129 || (pending.includes('\n') && !pending.endsWith('\n'))) return peer.destroy();
      if (!pending.endsWith('\n')) return;
      const command = pending.slice(0, -1); pending = '';
      if (!isTekReadOnlyQuery(command) || !Object.hasOwn(replies, command)) return peer.destroy();
      if (stallFirstQuery) { stallFirstQuery = false; stalled = true; return; }
      const reply = replies[command]; peer.write(reply instanceof Uint8Array ? reply : `${reply}\n`);
    });
    peer.on('error', () => {});
    const endpoint = Object.freeze({ node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 });
    const discovery = { resolve: async () => endpoint };
    const opener = createLinuxUsbTmcEndpointOpener({ discovery, endpointId: 'simulated', authorize: () => true, deploymentAccepted: () => true, simulatedDescriptor: true,
      openFile: async () => ({ fd: socket._handle.fd, close: async () => socket.destroy(), stat: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }) }), readInfo: async () => 'flags:\t02000002\n' });
    backend = await opener(endpoint);
    return { transport: createInstrumentTransport(createFramedInstrumentExchange(backend)), close, get stalled() { return stalled; } };
  } catch (error) {
    try { await close(); } catch (cleanupError) { throw Object.assign(new AggregateError([error, cleanupError], 'Simulated worker startup cleanup is unconfirmed.'), { cleanupFailed: true }); }
    throw error;
  }
}

async function readBody(req) {
  const chunks = []; let length = 0;
  const timer = setTimeout(() => req.destroy(Error('Simulated request timed out.')), 5000); timer.unref();
  try {
    for await (const chunk of req) { length += chunk.length; if (length > 512) throw Error('Simulated request too large.'); chunks.push(chunk); }
    return Buffer.concat(chunks);
  } finally { clearTimeout(timer); }
}
async function readJson(req) { return JSON.parse((await readBody(req)).toString('utf8')); }
async function requireEmpty(req) { if ((await readBody(req)).length) throw Error('Unexpected simulated request body.'); }

export function createFakeUsbTmcBroker(base) {
  const prefix = `${base}fake-usbtmc`, sessions = new Map(), closing = new Set(), completed = new Map(); let opening, closed = false, cleanupFailure;
  function disposeSession(token) {
    const session = sessions.get(token); if (!session) return Promise.resolve();
    sessions.delete(token); clearTimeout(session.timer);
    const task = (async () => { try { await session.fixture.transport.dispose(); } finally { await session.fixture.close(); } })();
    if (completed.size >= 64) completed.delete(completed.keys().next().value);
    completed.set(token, task); closing.add(task); task.then(() => closing.delete(task), error => { closing.delete(task); cleanupFailure ||= error; }); return task;
  }
  function keepAlive(token, session) { clearTimeout(session.timer); session.timer = setTimeout(() => { disposeSession(token).catch(() => {}); }, 30000); session.timer.unref(); }
  return Object.freeze({
    async handle(req, res) {
      if (req.headers['sec-fetch-site'] !== 'same-origin' || !req.headers.origin) return res.writeHead(403).end();
      if (closed) return res.writeHead(503).end();
      const abort = new AbortController(); res.once('close', () => { if (!res.writableFinished) abort.abort(); });
      let activeToken;
      try {
        if (req.method === 'POST' && req.url === `${prefix}/open`) {
          if (opening || sessions.size || closing.size || cleanupFailure) throw Error('Simulated scope is busy or cleanup is unconfirmed.');
          opening = (async () => {
            const settings = await readJson(req); if (closed || abort.signal.aborted) return;
            const fixture = await createFixture(settings);
            if (closed || abort.signal.aborted) {
              try { await fixture.close(); } catch (error) { throw Object.assign(Error('Simulated worker startup cleanup is unconfirmed.', { cause: error }), { cleanupFailed: true }); }
              return;
            }
            const token = randomBytes(24).toString('hex'), session = { fixture, timer: undefined }; sessions.set(token, session); keepAlive(token, session);
            res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ token }));
          })().catch(error => { if (error.cleanupFailed) cleanupFailure ||= error; throw error; });
          try { return await opening; } finally { opening = undefined; }
        }
        const match = new RegExp(`^${prefix}/([a-f0-9]{48})(/(?:query|state))?$`).exec(req.url), token = match?.[1], session = sessions.get(token);
        if (!session) {
          if (req.method === 'DELETE' && !match?.[2] && completed.has(token)) { await requireEmpty(req); await completed.get(token); return res.writeHead(204).end(); }
          return res.writeHead(404).end();
        }
        activeToken = token; keepAlive(token, session);
        if (req.method === 'DELETE' && !match[2]) { await requireEmpty(req); await disposeSession(token); return res.writeHead(204).end(); }
        if (req.method === 'POST' && match[2] === '/state') { await requireEmpty(req); res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ stalled: session.fixture.stalled })); }
        if (req.method !== 'POST' || match[2] !== '/query') return res.writeHead(405).end();
        const { command } = await readJson(req);
        if (!isTekReadOnlyQuery(command)) throw Error('Invalid simulated query.');
        const bytes = await session.fixture.transport.request(command, { signal: abort.signal });
        res.setHeader('Content-Type', 'application/octet-stream'); return res.end(bytes);
      } catch { if (activeToken) await disposeSession(activeToken).catch(() => {}); if (!res.destroyed) res.writeHead(400).end(); }
    },
    async close() {
      closed = true; await opening?.catch(() => {});
      for (const token of sessions.keys()) disposeSession(token);
      await Promise.allSettled([...closing]);
      if (cleanupFailure) throw Error('Simulated USBTMC worker cleanup is unconfirmed.', { cause: cleanupFailure });
    }
  });
}
