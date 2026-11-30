// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreConfig.test.mjs
// This module tests independent score overrides, default inheritance and stale source track handling without altering MIDI source data.
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from '../MIDIeditorComponents/MidiDocument.mjs';
import { createThreeTrackFixture } from '../MIDIeditorComponents/MidiMultiFixture.mjs';
import { parseScoreConfig, resolveScoreConfig, scoreTrackReference } from './HtmlMidiScoreConfig.mjs';

const source = createThreeTrackFixture(), doc = parseMidiDocument(source);
const visibility = { isVisible: track => track.index !== 1 };
const inherited = resolveScoreConfig(parseScoreConfig(null), doc, visibility);
assert.equal(inherited.visible(doc.tracks[1]), false);
assert.equal(inherited.audible(1), true);
const entry = { ...scoreTrackReference(doc.tracks[1]), display: true, audible: false, program: 42 };
const configured = parseScoreConfig(JSON.stringify({ version: 1, lyrics: false, controls: true, tracks: [entry] }));
const resolved = resolveScoreConfig(configured, doc, visibility);
assert.equal(resolved.visible(doc.tracks[1]), true); assert.equal(resolved.audible(1), false); assert.equal(resolved.program(1), 42);
assert.equal(inherited.audible(1), true); assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), new Uint8Array(source));
doc.tracks[1].events[0].tick++;
const stale = resolveScoreConfig(configured, doc, visibility);
assert.equal(stale.visible(doc.tracks[1]), false); assert.equal(stale.audible(1), true); assert.equal(stale.program(1), null); assert.equal(stale.warnings.length, 1);
const empty = resolveScoreConfig(parseScoreConfig(JSON.stringify({ version: 1, lyrics: true, controls: true, tracks: [] })), doc, visibility);
assert.equal(empty.visible(doc.tracks[0]), false); assert.equal(empty.audible(0), false);
assert.throws(() => parseScoreConfig('{'), /JSON/);
assert.throws(() => parseScoreConfig(JSON.stringify({ version: 2, lyrics: true, controls: true, tracks: null })), /unsupported/);
assert.throws(() => parseScoreConfig(JSON.stringify({ version: 1, lyrics: true, controls: true, tracks: [{ ...entry, program: 127 }] })), /track/);
