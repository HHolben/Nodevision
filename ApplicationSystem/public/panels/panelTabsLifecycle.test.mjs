// Nodevision/ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs
// Regression coverage for panel tab lifecycle hooks and canonical tab references.

import assert from "node:assert/strict";

import { FakeDocument, FakeElement } from "./PanelTabsDomFixtures.mjs";

if (typeof globalThis.Event !== "function") {
  globalThis.Event = class Event { constructor(type) { this.type = type; } };
}
if (typeof globalThis.CustomEvent !== "function") {
  globalThis.CustomEvent = class CustomEvent extends Event {
    constructor(type, init = {}) { super(type); this.detail = init.detail; this.bubbles = Boolean(init.bubbles); }
  };
}

// This suite mocks DOM lifecycle; observer delivery is covered by the browser regressions.
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.document = new FakeDocument();
const windowEvents = [];
globalThis.window = {
  NodevisionState: { currentMode: "Default" },
  dispatchEvent(event) { windowEvents.push(event); return true; },
  addEventListener() {},
  removeEventListener() {},
  highlightActiveCell() {},
};

const {
  closePanelTab,
  getActivePanelTab,
  movePanelTab,
  openPanelTabInCell,
} = await import("./panelTabs.mjs");
const { setNodevisionSelectedPath } = await import("../NodevisionSelection.mjs");

function cell(id = "Cell", panelClass = "InfoPanel") {
  const node = new FakeElement("div");
  node.className = "panel-cell";
  node.dataset.id = id;
  node.dataset.panelId = id;
  node.dataset.panelClass = panelClass;
  document.body.appendChild(node);
  return node;
}

function counters() { return { activate: 0, deactivate: 0, destroy: 0 }; }

async function addLifecycleTab(targetCell, filePath, calls = counters()) {
  return openPanelTabInCell(targetCell, {
    panelType: "FileView",
    panelClass: "ViewPanel",
    panelVars: { filePath },
  }, (host) => {
    host.__liveState = { filePath, token: Symbol(filePath) };
    return {
      activate: () => { calls.activate += 1; host.__liveState.active = true; },
      deactivate: () => { calls.deactivate += 1; host.__liveState.active = false; },
      destroy: () => { calls.destroy += 1; host.__liveState.destroyed = true; },
    };
  });
}

const primary = cell("Primary", "ViewPanel");
const alphaCalls = counters();
const betaCalls = counters();
const alpha = await addLifecycleTab(primary, "Notebook/docs/Alpha.md", alphaCalls);
assert.equal(alphaCalls.activate, 1, "opening an active tab runs its activate hook after mount");
assert.equal(alpha.lifecycleState, "active");
assert.equal(alpha.reference.path, "docs/Alpha.md");
assert.equal(alpha.contentElement.__nvNodevisionReference.path, "docs/Alpha.md");

const alphaIdentity = alpha.identityKey;
setNodevisionSelectedPath("Notebook/docs/SomeoneElse.md");
assert.equal(alpha.reference.path, "docs/Alpha.md", "global selection changes do not retarget existing tab references");
assert.equal(alpha.identityKey, alphaIdentity, "global selection changes do not rewrite tab identity");

const beta = await addLifecycleTab(primary, "Notebook/other/Beta.md", betaCalls);
assert.equal(betaCalls.activate, 1);
assert.equal(alphaCalls.deactivate, 1, "opening a second tab quiets the first tab");
assert.equal(getActivePanelTab(primary).tabId, beta.tabId);

const beforeRepeat = { ...betaCalls };
await openPanelTabInCell(primary, {
  panelType: "FileView",
  panelClass: "ViewPanel",
  panelVars: { filePath: "Notebook/other/Beta.md" },
}, () => { throw new Error("duplicate tab should not remount"); });
assert.equal(betaCalls.activate, beforeRepeat.activate, "unchanged repeated refresh does not duplicate activate hooks");
assert.equal(betaCalls.deactivate, beforeRepeat.deactivate);

const activatedAlpha = await openPanelTabInCell(primary, {
  panelType: "FileView",
  panelClass: "ViewPanel",
  panelVars: { filePath: "Notebook/docs/Alpha.md" },
}, () => { throw new Error("existing Alpha tab should be reused"); });
assert.equal(activatedAlpha.tabId, alpha.tabId);
assert.equal(alphaCalls.activate, 2);
assert.equal(betaCalls.deactivate, 1);

closePanelTab(primary, beta.tabId, { force: true });
assert.equal(betaCalls.destroy, 1, "closing an inactive tab destroys it once");
closePanelTab(primary, beta.tabId, { force: true });
assert.equal(betaCalls.destroy, 1, "closing an already removed tab is unchanged");

const source = cell("Source", "ViewPanel");
const destination = cell("Destination", "ViewPanel");
const movedCalls = counters();
const movedTab = await addLifecycleTab(source, "Notebook/move/KeepState.md", movedCalls);
const liveElement = movedTab.contentElement;
const liveState = liveElement.__liveState;
const moved = movePanelTab(source, movedTab.tabId, destination, 0);
assert.equal(moved.tabId, movedTab.tabId);
assert.equal(moved.contentElement, liveElement, "moving a tab preserves the content element");
assert.equal(moved.contentElement.__liveState, liveState, "moving a tab preserves mounted content state");
assert.equal(moved.reference.path, "move/KeepState.md");
assert.equal(movedCalls.destroy, 0, "moving a tab does not destroy preserved content");
assert.equal(getActivePanelTab(destination).tabId, movedTab.tabId);

const pendingCell = cell("Pending", "InfoPanel");
let finishMount;
const lateCalls = counters();
const pendingMount = openPanelTabInCell(pendingCell, { panelType: "GraphManager" }, () => new Promise(resolve => {
  finishMount = () => resolve({ activate: () => lateCalls.activate++, destroy: () => lateCalls.destroy++ });
}));
const pendingTab = getActivePanelTab(pendingCell);
closePanelTab(pendingCell, pendingTab.tabId, { force: true });
finishMount();
assert.equal(await pendingMount, null, "closed async mount is not registered again");
assert.equal(lateCalls.activate, 0, "late completion cannot activate a closed tab");
assert.equal(lateCalls.destroy, 1, "late resources are disposed");
assert.equal(getActivePanelTab(pendingCell), null);

const editors = cell('Editors', 'EditorPanel');
const dirtyEditor = await openPanelTabInCell(editors, { panelType: 'GraphicalEditor', panelClass: 'EditorPanel', panelVars: { filePath: 'dirty.html' } }, host => {
  host.__nvHtmlEditorContext = { kind: 'html', isDirty: true, activate() { window.NodevisionState.fileIsDirty = true; return true; } };
  return () => {};
});
await addLifecycleTab(editors, 'other.md');
let guarded = 0;
window.__nvGuardEditorSwitch = () => { guarded++; };
assert.equal(closePanelTab(editors, dirtyEditor.tabId), false);
assert.equal(guarded, 1, 'closing an inactive dirty HTML editor enters the unsaved-change guard');
assert.equal(getActivePanelTab(editors).tabId, dirtyEditor.tabId);
delete window.__nvGuardEditorSwitch;
assert.equal(closePanelTab(editors, dirtyEditor.tabId), false, 'a missing guard cannot silently close the dirty editor');
closePanelTab(editors, dirtyEditor.tabId, { force: true });

console.log("ok - panel tabs preserve lifecycle, state, canonical references, and close pending mounts");
