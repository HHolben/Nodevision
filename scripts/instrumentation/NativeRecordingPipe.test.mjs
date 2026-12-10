// Hardware-free pipe lifecycle tests for a stalled acquisition startup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { attachNativeRecordingPipe } from './NativeRecordingPipe.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const input = new PassThrough(), events = [], calls = [];
  let release;
  const startup = new Promise(resolve => { release = resolve; });
  const engine = { async approve() { calls.push('approve'); await startup; }, async discard() { calls.push('discard'); },
    async dispose() { calls.push('dispose'); }, async list() { calls.push('list'); return []; } };
  attachNativeRecordingPipe({ input, engine, send: value => events.push(value) });
  return { input, calls, events, release, send(command, id) { input.write(JSON.stringify({ id, command }) + '\n'); } };
}

test('discard interrupts a stalled approval without admitting a second acquisition', async () => {
  const c = fixture();
  c.send('approve', 1); await tick(); c.send('discard', 2); await tick();
  assert.deepEqual(c.calls, ['approve', 'discard']); assert.ok(c.events.some(e => e.id === 2));
  c.send('list', 3); await tick(); assert.equal(c.calls.includes('list'), false);
  c.release(); await tick(); await tick(); assert.deepEqual(c.calls, ['approve', 'discard', 'list']);
  c.input.end(); await tick();
});

test('dispose and parent EOF do not wait for a stalled approval', async () => {
  for (const close of ['dispose', 'eof']) {
    const c = fixture(); c.send('approve', 1); await tick();
    if (close === 'dispose') c.send('dispose', 2); else c.input.end();
    await tick(); assert.deepEqual(c.calls, ['approve', 'dispose']);
    c.release(); await tick();
  }
});


test('close follows pending cancellation without waiting for stalled startup', async () => {
  const input = new PassThrough(), calls = [], events = [];
  let finishCancel, finishStartup;
  const startup = new Promise(resolve => { finishStartup = resolve; });
  const cancellation = new Promise(resolve => { finishCancel = resolve; });
  const engine = { async approve() { calls.push('approve'); await startup; }, async discard() { calls.push('discard'); await cancellation; }, async dispose() { calls.push('dispose'); }, async list() { calls.push('list'); } };
  attachNativeRecordingPipe({ input, engine, send: value => events.push(value) });
  const send = (id, command) => input.write(JSON.stringify({ id, command }) + '\n');
  send(1, 'approve'); await tick(); send(2, 'discard'); await tick(); send(3, 'list'); send(4, 'dispose');
  assert.deepEqual(calls, ['approve', 'discard']);
  finishCancel(); await tick(); await tick();
  assert.deepEqual(calls, ['approve', 'discard', 'dispose']);
  assert.match(events.find(value => value.id === 3).error, /closing/);
  finishStartup(); await tick();
});
