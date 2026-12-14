// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffSocket.mjs
// This module carries bounded handoff messages over Linux Unix sockets.
import { execFile } from 'node:child_process';
import { createConnection, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('../native/LinuxSocketPeer.py', import.meta.url));
export const handoffAddress = uid => `\0nodevision-instrumentation-handoff-v1-${uid}`;
export function socketPeer(socket) {
  return new Promise((resolve, reject) => execFile('/usr/bin/python3', ['-I', helper], { stdio: [socket, 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000, maxBuffer: 1024 }, (error, output) => {
    if (error) return reject(Error('Cannot verify handoff peer.', { cause: error }));
    try { const value = JSON.parse(output); if (!value || Object.keys(value).sort().join(',') !== 'gid,pid,uid' || !Number.isSafeInteger(value.pid) || value.pid < 1 || !Number.isSafeInteger(value.uid) || value.uid < 1 || !Number.isSafeInteger(value.gid) || value.gid < 0) throw Error('Invalid peer.'); resolve(value); }
    catch (cause) { reject(Error('Invalid handoff peer credentials.', { cause })); }
  }));
}
const frame = object => { const bytes = Buffer.from(JSON.stringify(object)); if (!bytes.length || bytes.length > 1024 * 1024) throw Error('Handoff frame exceeds its limit.'); const head = Buffer.alloc(4); head.writeUInt32BE(bytes.length); return Buffer.concat([head, bytes]); };

export async function listenHandoff({ queue, ordinaryUid, protectedUid } = {}) {
  if (process.platform !== 'linux' || !queue || !Number.isSafeInteger(ordinaryUid) || ordinaryUid !== process.getuid?.() || !Number.isSafeInteger(protectedUid) || protectedUid < 1 || protectedUid === ordinaryUid) throw TypeError('Distinct protected and ordinary Linux identities are required.');
  const sockets = new Set(), server = createServer(socket => {
    if (sockets.size >= 8) { socket.destroy(); return; }
    sockets.add(socket); socket.pause(); socket.on('error', () => {}); socket.once('close', () => sockets.delete(socket));
    void (async () => {
      const peer = await socketPeer(socket); if (socket.destroyed || peer.uid !== protectedUid) throw Error('Unauthorized handoff peer.');
      const owner = Object.freeze({}), commands = {
        ping: () => ({ ready: true }), poll: () => queue.poll(owner), check: a => queue.check(owner, a.id), progress: a => queue.progress(owner, a.id, a.state), fail: a => queue.fail(owner, a.id, a.stage),
        begin: a => queue.begin(owner, a.id, a.header), chunk: a => queue.chunk(owner, a.id, a.offset, a.channels), finish: a => queue.finish(owner, a.id, a.sha256)
      };
      queue.connect(owner); let buffer = Buffer.alloc(0), busy = false, sequence = 0;
      socket.once('close', () => queue.disconnect(owner));
      socket.on('data', chunk => {
        if (busy || buffer.length + chunk.length > 1024 * 1024 + 4) return socket.destroy();
        buffer = Buffer.concat([buffer, chunk]); if (buffer.length < 4) return;
        const length = buffer.readUInt32BE(); if (!length || length > 1024 * 1024 || buffer.length > length + 4) return socket.destroy();
        if (buffer.length !== length + 4) return; busy = true;
        try {
          const message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(4)));
          if (!message || Object.keys(message).sort().join(',') !== 'args,operation,sequence' || message.sequence !== ++sequence || !Object.hasOwn(commands, message.operation) || !message.args || typeof message.args !== 'object' || Array.isArray(message.args)) throw Error('Invalid handoff request.');
          const result = commands[message.operation](message.args); socket.write(frame({ sequence, result: result ?? null }));
        } catch { socket.destroy(); } finally { buffer = Buffer.alloc(0); busy = false; }
      }); socket.resume();
    })().catch(() => socket.destroy());
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(handoffAddress(ordinaryUid), resolve); }); server.unref();
  return Object.freeze({ close() { for (const socket of sockets) socket.destroy(); return new Promise(resolve => server.close(resolve)); } });
}

export async function connectHandoff({ ordinaryUid, gate, signal } = {}) {
  if (process.platform !== 'linux' || !Number.isSafeInteger(ordinaryUid) || ordinaryUid < 1 || ordinaryUid === process.getuid?.() || typeof gate?.assertCurrent !== 'function') throw TypeError('A protected deployment and distinct ordinary identity are required.');
  await gate.assertCurrent({ allowInactive: true }); if (signal?.aborted) throw Error('Handoff connection cancelled.');
  const socket = createConnection({ path: handoffAddress(ordinaryUid) }); socket.pause(); socket.on('error', () => {});
  const cancel = () => socket.destroy(); signal?.addEventListener('abort', cancel, { once: true });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { socket.destroy(); reject(Error('Handoff connection timed out.')); }, 5000);
      socket.once('connect', () => { clearTimeout(timer); resolve(); }); socket.once('error', error => { clearTimeout(timer); reject(error); }); socket.once('close', () => { clearTimeout(timer); reject(Error('Handoff connection closed.')); });
    });
    const peer = await socketPeer(socket); await gate.assertCurrent({ allowInactive: true }); if (peer.uid !== ordinaryUid || socket.destroyed) throw Error('The handoff server is not the configured ordinary identity.');
    let buffer = Buffer.alloc(0), pending, sequence = 0, closed = false;
    const close = () => { if (closed) return; closed = true; pending?.reject(Error('Handoff connection closed.')); pending = null; socket.destroy(); };
    socket.on('error', close); socket.on('close', close); socket.on('end', close);
    socket.on('data', chunk => {
      if (!pending || buffer.length + chunk.length > 1024 * 1024 + 4) return close(); buffer = Buffer.concat([buffer, chunk]); if (buffer.length < 4) return;
      const length = buffer.readUInt32BE(); if (!length || length > 1024 * 1024 || buffer.length > length + 4) return close(); if (buffer.length !== length + 4) return;
      try { const reply = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(4))); if (!reply || Object.keys(reply).sort().join(',') !== 'result,sequence' || reply.sequence !== sequence) throw Error('Invalid response.'); const task = pending; pending = null; buffer = Buffer.alloc(0); task.resolve(reply.result); } catch { close(); }
    }); socket.resume();
    signal?.removeEventListener('abort', cancel);
    return Object.freeze({ request(operation, args = {}) { if (closed || pending || !['ping', 'poll', 'check', 'progress', 'fail', 'begin', 'chunk', 'finish'].includes(operation)) return Promise.reject(Error('Handoff request unavailable.')); let data; try { data = frame({ sequence: ++sequence, operation, args }); } catch (error) { return Promise.reject(error); } return new Promise((resolve, reject) => { pending = { resolve, reject }; socket.write(data, error => { if (error) close(); }); }); }, close });
  } catch (error) { signal?.removeEventListener('abort', cancel); socket.destroy(); throw error; }
}
