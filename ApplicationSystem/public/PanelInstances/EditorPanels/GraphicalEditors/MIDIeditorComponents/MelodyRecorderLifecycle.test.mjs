// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MelodyRecorderLifecycle.test.mjs
// These tests verify microphone cancellation and failure cleanup for independent melody recorders.
import assert from 'node:assert/strict';
import { MelodyRecorder } from './MelodyRecorder.mjs';

let resolveFirst, resolveSecond;
const requests = [new Promise(resolve => { resolveFirst = resolve; }), new Promise(resolve => { resolveSecond = resolve; })];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: () => requests.shift() } } });
globalThis.window = {};
const first = new MelodyRecorder(), second = new MelodyRecorder();
const firstStart = first.start(), secondStart = second.start();
first.stop();
let firstStops = 0, secondStops = 0;
resolveFirst({ getTracks: () => [{ stop: () => { firstStops++; } }] });
await firstStart;
assert.equal(firstStops, 1, 'a stream granted after cancellation is stopped');
assert.equal(secondStops, 0, 'cancelling one recorder does not affect another');
resolveSecond({ getTracks: () => [{ stop: () => { secondStops++; } }] });
await assert.rejects(secondStart, /Web Audio is not supported/);
assert.equal(secondStops, 1, 'setup failure releases the granted microphone');
assert.equal(second.stream, null);
