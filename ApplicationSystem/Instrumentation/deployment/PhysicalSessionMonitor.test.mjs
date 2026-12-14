// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalSessionMonitor.test.mjs
// Exercise login monitor startup, invalidation and failure handling deterministically.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { watchPhysicalSession } from './PhysicalSessionMonitor.mjs';

function fixture() {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.kill = () => { child.killed = true; };
  return child;
}
test('session changes and unexpected monitor exit invalidate authority', async () => {
  const child = fixture(); let changes = 0;
  const pending = watchPhysicalSession(() => changes++, { launch: () => child });
  child.stdout.write('rea'); child.stdout.write('dy\nchange\n');
  const stop = await pending;
  assert.equal(changes, 1); child.emit('exit'); assert.equal(changes, 2);
  stop(); child.emit('exit'); assert.equal(changes, 2); assert.equal(child.killed, true);
});
test('monitor startup fails closed', async () => {
  const child = fixture();
  const pending = watchPhysicalSession(() => assert.fail('not ready'), { launch: () => child });
  child.emit('exit'); await assert.rejects(pending, /unavailable/);
});
test('monitor output closure invalidates once even if the process remains alive', async () => {
  const child = fixture(); let changes = 0;
  const pending = watchPhysicalSession(() => changes++, { launch: () => child });
  child.stdout.write('ready\n'); const stop = await pending;
  child.stdout.emit('end'); child.emit('exit');
  assert.equal(changes, 1); assert.equal(child.killed, true); stop();
});
test('monitor output errors before readiness reject startup', async () => {
  const child = fixture();
  const pending = watchPhysicalSession(() => assert.fail('not ready'), { launch: () => child });
  child.stdout.emit('error', Error('broken pipe'));
  await assert.rejects(pending, /unavailable/); assert.equal(child.killed, true);
});
