// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryPicker.test.mjs
// This test verifies Notebook picker ownership, path encoding and stale asynchronous initialization cancellation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageryPicker } from './ImageryPicker.mjs';

function fixture() {
  const host = {append(element) { element.isConnected = true; }};
  const original = globalThis.document;
  globalThis.document = {createElement: () => ({isConnected:false, remove() { this.isConnected = false; }})};
  return {host, restore() { globalThis.document = original; }};
}

test('encodes a selected local path and destroys the picker', async () => {
  const env = fixture();
  let options, destroyed = 0, selected = '';
  try {
    const picker = createImageryPicker({host:env.host, onSelect:value => {selected = value;}, onError:() => assert.fail(), loadPicker:async () => ({mountImageMapNotebookPicker:(_, value) => {options = value; return {destroy() {destroyed++;}};}})});
    await picker.open();
    options.onDone({path:'Historic Images/a #1.png',isDirectory:false});
    assert.equal(selected, '/Notebook/Historic%20Images/a%20%231.png');
    assert.equal(destroyed, 1);
    picker.dispose();
  } finally { env.restore(); }
});

test('does not mount a picker after disposal while its module is loading', async () => {
  const env = fixture();
  let resolve, mounted = false;
  try {
    const picker = createImageryPicker({host:env.host, onSelect:() => assert.fail(), onError:() => assert.fail(), loadPicker:() => new Promise(done => {resolve = done;})});
    const pending = picker.open();
    picker.dispose();
    resolve({mountImageMapNotebookPicker() {mounted = true;}});
    await pending;
    assert.equal(mounted, false);
  } finally { env.restore(); }
});
