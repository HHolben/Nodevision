// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcConnection.mjs
// Invoked only by the socket host with credentials obtained from SO_PEERCRED.
import { createInstrumentationIpcFoundation } from './ProtectedIpcSession.mjs';

const [pid, uid, gid] = process.argv.slice(2).map(Number);
if (![pid, uid, gid].every(Number.isSafeInteger) || pid < 1 || uid !== process.getuid?.()) process.exit(1);
const principal = Object.freeze({ pid, uid, gid });
const ipc = createInstrumentationIpcFoundation({ authenticatePeer: async peer => peer === principal ? principal : null,
  authorize: async ({ principal: peer, operation }) => peer === principal && ['status', 'capabilities'].includes(operation),
  handlers: { status: async () => ({ outcome: 'ok' }), capabilities: async () => ({ outcome: 'ok' }) }, timeoutMs: 5000, maxRequests: 128 });
const session = await ipc.connect(principal);
let buffer = Buffer.alloc(0), busy = false, ended = false;
const deadline = setTimeout(close, 60000); deadline.unref();
let idle;
function resetIdle() { clearTimeout(idle); idle = setTimeout(close, 10000); idle.unref(); }
function close() { if (ended) return; ended = true; clearTimeout(idle); clearTimeout(deadline); ipc.shutdown(); process.stdin.destroy(); process.stdout.end(); }
function send(bytes) { const header = Buffer.alloc(4); header.writeUInt32BE(bytes.length); process.stdout.write(Buffer.concat([header, Buffer.from(bytes)])); }
send(Buffer.from(JSON.stringify({ version: 1, sessionId: session.sessionId })));
resetIdle();
process.stdin.on('data', async chunk => {
  if (busy || ended || buffer.length + chunk.length > 4100) return close();
  buffer = Buffer.concat([buffer, chunk]); resetIdle();
  if (buffer.length < 4) return;
  const length = buffer.readUInt32BE();
  if (length < 1 || length > 4096 || buffer.length > length + 4) return close();
  if (buffer.length !== length + 4) return;
  busy = true;
  try { const result = await session.dispatch(buffer.subarray(4)); if (!ended) send(result); }
  catch { return close(); }
  finally { buffer = Buffer.alloc(0); busy = false; }
});
process.stdin.on('end', close);
process.stdin.on('error', close);
process.stdout.on('error', close);
