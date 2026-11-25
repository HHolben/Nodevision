// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelodyCapture.test.mjs
// These tests verify that separate MIDI editors own independent melody capture controls. They check opening, closing, and disposing capture panels without requiring microphone access.
import assert from 'node:assert/strict';
import { createMidiMelodyCapture } from './MidiMelodyCapture.mjs';

// Minimal DOM elements expose the controls and callbacks created by the capture panel.
function element() {
  return { style: {}, children: [], innerHTML: '', append(...children) { this.children.push(...children); },
    addEventListener(type, callback) { this[type] = callback; } };
}
globalThis.document = { createElement: element };
const firstHost = element(), firstPreview = element(), secondHost = element(), secondPreview = element();
const controller = (capture, preview) => createMidiMelodyCapture({ getCaptureHost: () => capture,
  getPreviewHost: () => preview, getTempo: () => 120, getStatus: () => null, reportMidiEditError: () => {} });
const first = controller(firstHost, firstPreview), second = controller(secondHost, secondPreview);
first.open(); second.open();
assert.equal(firstHost.children.length, 4);
assert.equal(secondHost.children.length, 4);
firstHost.innerHTML = 'first'; secondHost.innerHTML = 'second';
firstHost.children[2].click();
assert.equal(firstHost.innerHTML, '');
assert.equal(secondHost.innerHTML, 'second');
first.dispose(); second.dispose();
