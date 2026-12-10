// Narrow private-pipe dispatcher; cancellation can interrupt a pending acquisition startup.
import { createInterface } from 'node:readline';

export function attachNativeRecordingPipe({ input, engine, send, onCommand = () => {} }) {
  const allowed = new Set(['list', 'prepare', 'approve', 'deny', 'stop', 'discard', 'apply', 'save', 'reopen', 'play', 'dispose']);
  const urgent = new Set(['stop', 'discard', 'dispose']);
  const reader = createInterface({ input, crlfDelay: Infinity }), pending = [];
  let running, closing = false, inputClosed = false, urgentCount = 0, urgentQueue = Promise.resolve();
  const reply = (id, result, error) => send(error ? { id, error: error.message } : { id, result: result ?? null });
  async function invoke(message) {
    try { const result = await engine[message.command](message.options); if (!message.silent) reply(message.id, result); }
    catch (error) { if (message.silent) console.error(`Cleanup failed: ${error.message}`); else reply(message.id, null, error); }
  }
  function preempt(message) {
    urgentCount++;
    urgentQueue = urgentQueue.then(() => invoke(message)).finally(() => {
      urgentCount--;
      if (message.command === 'dispose') { reader.close(); input.destroy(); }
      else pump();
    });
  }
  function pump() {
    if (running || urgentCount || !pending.length) return;
    const message = pending.shift(); running = message;
    invoke(message).finally(() => {
      running = null;
      if (message.command === 'dispose') { reader.close(); input.destroy(); }
      else pump();
    });
  }
  reader.on('line', line => {
    let message;
    try {
      if (line.length > 4096) throw Error('Command is too large');
      message = JSON.parse(line);
      if (!message || !Number.isSafeInteger(message.id) || !allowed.has(message.command) || closing) throw Error('Invalid command');
      onCommand(message);
      if (message.command === 'dispose') {
        closing = true;
        for (const queued of pending.splice(0)) reply(queued.id, null, Error('Recorder is closing'));
      }
      if (running?.command === 'approve' && urgent.has(message.command)) preempt(message);
      else { pending.push(message); pump(); }
    } catch (error) { reply(message?.id ?? null, null, error); }
  });
  reader.on('close', () => {
    if (inputClosed) return;
    inputClosed = true;
    if (!closing) {
      closing = true;
      for (const queued of pending.splice(0)) reply(queued.id, null, Error('Recorder is closing'));
      if (running?.command === 'approve') preempt({ id: null, command: 'dispose', silent: true });
      else { pending.push({ id: null, command: 'dispose', silent: true }); pump(); }
    }
  });
}
