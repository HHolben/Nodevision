// Nodevision/ApplicationSystem/public/KeyboardShortcuts/SaveShortcut.test.mjs
// Verify Save mapping, per-owner in-flight deduplication, repeat handling and editor ownership.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getNodevisionCommandDefinition, registerNodevisionCommand } from '../Commands/NodevisionCommandRegistry.mjs';
import { matchesSaveShortcut, routeSaveShortcut } from './SaveShortcut.mjs';

const event = options => ({ key:'s', ctrlKey:true, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...options });
test('configured Save shortcut dispatches once per owner while pending', async () => {
  const original = getNodevisionCommandDefinition('editor.save');
  const owner = {}, other = {}, releases = []; let calls = 0;
  const target = { saveCurrentFile() { calls++; return new Promise(resolve => releases.push(resolve)); } };
  try {
    const first = event(); assert.equal(routeSaveShortcut(first, { target, owner }), true); assert.equal(first.defaultPrevented, true);
    routeSaveShortcut(event(), { target, owner }); routeSaveShortcut(event({ repeat:true }), { target, owner });
    assert.equal(calls, 1);
    routeSaveShortcut(event(), { target, owner:other }); assert.equal(calls, 2);
    releases.splice(0).forEach(resolve => resolve()); await new Promise(resolve => setImmediate(resolve));
    registerNodevisionCommand({ ...original, defaultShortcut:'Alt+Shift+S' });
    assert.equal(matchesSaveShortcut(event()), false);
    const remapped = event({ ctrlKey:false, altKey:true, shiftKey:true });
    assert.equal(routeSaveShortcut(remapped, { target, owner }), true); assert.equal(calls, 3);
    releases.splice(0).forEach(resolve => resolve()); await new Promise(resolve => setImmediate(resolve));
    assert.equal(routeSaveShortcut(event({ defaultPrevented:true, altKey:true, ctrlKey:false, shiftKey:true }), { target, owner }), false);
    assert.equal(routeSaveShortcut(event({ altKey:true, ctrlKey:false, shiftKey:true }), { target, owner, activate: () => false }), true);
    assert.equal(calls, 3, 'a disposed or inactive editor cannot dispatch a save');
  } finally { registerNodevisionCommand(original); }
});

test('pending saves in one tab do not suppress another tab', async () => {
  const releases = []; let calls = 0;
  const tabs = { activeTabId: 'first', tabs: [{ tabId: 'first' }, { tabId: 'second' }] };
  const target = { activeCell: { __nvPanelTabs: tabs }, saveCurrentFile() { calls++; return new Promise(resolve => releases.push(resolve)); } };
  routeSaveShortcut(event(), { target });
  tabs.activeTabId = 'second'; routeSaveShortcut(event(), { target });
  assert.equal(calls, 2);
  releases.forEach(resolve => resolve()); await new Promise(resolve => setImmediate(resolve));
});

test('repeated owner changes release pending guards after successful and failed saves', async () => {
  const originalError = console.error;
  let calls = 0, failures = 0;
  console.error = () => { failures++; };
  try {
    for (let cycle = 0; cycle < 40; cycle++) {
      const owners = [{}, {}], releases = [];
      const target = { saveCurrentFile() {
        calls++;
        return new Promise((resolve, reject) => releases.push(() => cycle % 5 === 0 ? reject(Error('injected failure')) : resolve()));
      } };
      for (const owner of owners) {
        routeSaveShortcut(event(), { target, owner });
        routeSaveShortcut(event(), { target, owner });
        routeSaveShortcut(event({ repeat:true }), { target, owner });
      }
      assert.equal(releases.length, 2, `one pending save per owner in cycle ${cycle}`);
      releases.splice(0).forEach(release => release());
      await new Promise(resolve => setImmediate(resolve));
      routeSaveShortcut(event(), { target, owner:owners[0] });
      assert.equal(releases.length, 1, `owner can save again in cycle ${cycle}`);
      releases.pop()();
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(calls, 120);
    assert.equal(failures, 24);
  } finally { console.error = originalError; }
});
