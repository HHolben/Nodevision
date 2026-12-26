import test from 'node:test';
import assert from 'node:assert/strict';
import { createArduinoDocumentModel } from './ArduinoDocumentModel.mjs';

test('one document synchronizes two owners and rejects stale changes', () => {
  const model = createArduinoDocumentModel('initial');
  const a = [], b = [];
  const offA = model.subscribe((state, origin) => a.push([state.text, origin]));
  model.subscribe((state, origin) => b.push([state.text, origin]));
  model.change('edit A', 0, 'a');
  assert.deepEqual(a, [['edit A', 'a']]); assert.deepEqual(b, [['edit A', 'a']]);
  assert.throws(() => model.change('stale', 0, 'b'), /changed in another editor/);
  model.change('edit B', 1, 'b');
  assert.equal(model.snapshot().dirty, true);
  model.undo(2, 'a'); assert.equal(model.snapshot().text, 'edit A');
  model.undo(3, 'b'); assert.equal(model.snapshot().text, 'initial'); assert.equal(model.snapshot().dirty, false);
  model.redo(4, 'b'); assert.equal(model.snapshot().text, 'edit A');
  model.saved('edit A'); assert.equal(model.snapshot().dirty, false);
  model.change('new edit while saving', 5, 'b'); model.saved('edit A'); assert.equal(model.snapshot().dirty, true);
  offA(); model.change('remaining owner', 6, 'b'); assert.equal(a.at(-1)[0], 'new edit while saving');
});

test('documents and their bounded history are isolated', () => {
  const a = createArduinoDocumentModel('a', { historyLimit:2 }), b = createArduinoDocumentModel('b');
  a.change('a1', 0); a.change('a2', 1); a.change('a3', 2);
  a.undo(3); a.undo(4); assert.equal(a.undo(5), false);
  assert.equal(a.snapshot().text, 'a1'); assert.equal(b.snapshot().text, 'b');
  a.change('new branch', 5); assert.equal(a.redo(6), false);
});
