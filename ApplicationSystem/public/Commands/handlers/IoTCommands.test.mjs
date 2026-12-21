import test from 'node:test';
import assert from 'node:assert/strict';
import { iotCommand } from './IoTCommands.mjs';

test('IoT commands target only the active document', () => {
  let calls = 0;
  globalThis.window = { NodevisionIoTContext:{ isActive:() => false, run:() => { calls++; return true; } } };
  assert.equal(iotCommand([], { commandId:'iot.run' }).ok, false);
  assert.equal(calls, 0);
  window.NodevisionIoTContext.isActive = () => true;
  assert.equal(iotCommand([], { commandId:'iot.run' }).ok, true);
  assert.equal(calls, 1);
  assert.equal(iotCommand([], { commandId:'iot.pause' }).ok, false);
  delete globalThis.window;
});
