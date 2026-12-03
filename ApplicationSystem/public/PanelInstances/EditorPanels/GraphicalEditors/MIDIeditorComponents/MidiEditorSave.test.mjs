// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorSave.test.mjs
// This test verifies MIDI save failures and edits made while a revision-aware save is in flight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarolFixture } from './MidiCarolFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createMidiEditorSave } from './MidiEditorSave.mjs';

test('MIDI save keeps unsaved revisions on failure and concurrent edits', async () => {
  const document = parseMidiDocument(createCarolFixture()), history = createMidiHistory(document);
  const change = () => history.trackChange({ apply() {} });
  change();
  let disk = 'a'.repeat(64), dirty = true;
  globalThis.window = { dispatchEvent() {} };
  const save = createMidiEditorSave({ getDocument: () => document, getHistory: () => history,
    getFilePath: () => 'score.mid', getDiskRevision: () => disk, setDiskRevision: value => { disk = value; },
    syncMidiDirty: () => { dirty = history.dirty; }, getReloadElement: () => null });
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: 'Worker unavailable', code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' }, { status: 503 });
    const before = new Uint8Array(save.getEditorMIDI());
    await assert.rejects(save.saveMIDIFile('score.mid', { notify: false }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' });
    assert.deepEqual(new Uint8Array(save.getEditorMIDI()), before);
    assert.equal(history.dirty, true); assert.equal(dirty, true); assert.equal(disk, 'a'.repeat(64));
    let resolveRequest, started;
    const requestStarted = new Promise(resolve => { started = resolve; });
    globalThis.fetch = () => new Promise(resolve => { resolveRequest = resolve; started(); });
    const pending = save.saveMIDIFile('score.mid', { notify: false });
    await requestStarted; change();
    resolveRequest(Response.json({ success: true, revision: 'b'.repeat(64) }));
    assert.equal(await pending, false);
    assert.equal(history.dirty, true); assert.equal(dirty, true); assert.notEqual(disk, 'a'.repeat(64));
    globalThis.fetch = async () => Response.json({ success: true, revision: 'c'.repeat(64) });
    await save.saveMIDIFile('score.mid', { notify: false });
    assert.equal(history.dirty, false); assert.equal(dirty, false);
    change(); dirty = true;
    await save.saveMIDIFile('copy.mid', { notify: false });
    assert.equal(history.dirty, true); assert.equal(dirty, true);
  } finally { globalThis.fetch = originalFetch; }
});
