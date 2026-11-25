// Nodevision/ApplicationSystem/public/panels/toolbarBuildersLifecycle.test.mjs
// These tests verify that toolbar menu availability follows the current context and that logical headings remain available after a user-facing label changes.
import assert from 'node:assert/strict';
import { createToolbarBuilders } from './toolbarBuilders.mjs';

function element() {
  return {
    dataset: {}, children: [], listeners: {}, attributes: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild(child) { this.children.push(child); child.parentElement = this; },
    prepend(child) { this.children.unshift(child); child.parentElement = this; },
    addEventListener(type, handler) { this.listeners[type] = handler; },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    getAttribute(key) { return this.attributes[key]; },
    querySelector() { return null; },
  };
}

globalThis.document = { createElement: element, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { location: { origin: 'http://localhost' }, NodevisionState: { currentMode: 'Default' }, addEventListener() {} };
const data = { 'fileToolbar.json': [{ heading: 'Only CSV', conditions: { activeFileIsCsv: true } }],
  'userToolbar.json': [{ heading: 'Preferences' }] };
const staleMenus = { File: element() };
let callbackCount = 0;
const builder = createToolbarBuilders({ toolbarDataCache: data, prebuiltDropdowns: staleMenus,
  toolbarChildrenForHeading: () => [], playToolbarHighlightSound() {}, toolbarDropdownForAnchor: () => null,
  showToolbarDropdown() {}, scheduleToolbarDropdownClose() {}, hideUnrelatedDropdowns() {},
  runToolbarItemCallback() { callbackCount++; }, hasSubToolbarContainer: () => false, showSubToolbar() {},
});
const fileRoot = element();
builder.buildToolbar(fileRoot, [{ heading: 'File' }]);
assert.equal(fileRoot.children[0].listeners.mouseenter, undefined, 'a stale menu does not advertise unavailable actions');
window.NodevisionState.activeFileViewPath = 'fresh.csv';
const csvRoot = element();
builder.buildToolbar(csvRoot, [{ heading: 'File' }]);
assert.equal(typeof csvRoot.children[0].listeners.mouseenter, 'function', 'a newly applicable menu is available without a cached panel');
const lockedRoot = element();
builder.buildToolbar(lockedRoot, [{ heading: 'Locked', conditions: { activeFileIsCsv: false }, disableWhenConditionsFail: true }]);
assert.equal(lockedRoot.children[0].children[0].disabled, true, 'unavailable actions remain visibly disabled');
lockedRoot.children[0].children[0].listeners.click({ stopPropagation() {} });
assert.equal(callbackCount, 0, 'disabled actions do not invoke callbacks');
const userRoot = element();
builder.buildToolbar(userRoot, [{ heading: 'Henry', toolbarHeading: 'User' }]);
assert.equal(typeof userRoot.children[0].listeners.mouseenter, 'function', 'the logical User heading resolves its menu after the label changes');

// MIDI Insert accepts only explicitly MIDI-scoped entries, even after general items.
window.NodevisionState.currentMode = 'MIDIediting';
data['insertToolbar.json'] = [{ heading: 'General' }, { heading: 'Note', modes: ['MIDIediting'] }];
const midiRoot = element();
builder.buildToolbar(midiRoot, [{ heading: 'Insert' }]);
assert.equal(typeof midiRoot.children[0].listeners.mouseenter, 'function');
data['insertToolbar.json'] = [{ heading: 'General' }];
const emptyMidiRoot = element();
builder.buildToolbar(emptyMidiRoot, [{ heading: 'Insert' }]);
assert.equal(emptyMidiRoot.children[0].listeners.mouseenter, undefined);

// The short availability check must agree with full dropdown construction.
for (const mode of ['Default', 'MIDIediting', 'ArduinoBlockEditing']) {
  window.NodevisionState.currentMode = mode;
  for (const entries of [
    [{ heading: 'General' }],
    [{ heading: 'Note', modes: ['MIDIediting'] }],
    [{ heading: 'General' }, { heading: 'Note', modes: ['MIDIediting'] }],
    [{ heading: 'Hidden', conditions: { activeFileIsCsv: false } }],
    [{ heading: 'Direct', parentHeading: 'Insert', modes: ['ArduinoBlockEditing'] }, { heading: 'General' }],
  ]) {
    data['insertToolbar.json'] = entries;
    const root = element(), item = { heading: 'Insert' };
    builder.buildToolbar(root, [item]);
    const full = builder.buildDropdownFromItem(item);
    assert.equal(Boolean(root.children[0].listeners.mouseenter), Boolean(full), `${mode}: ${JSON.stringify(entries)}`);
  }
}
