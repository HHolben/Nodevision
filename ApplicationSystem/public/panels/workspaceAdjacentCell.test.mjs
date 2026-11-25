// Nodevision/ApplicationSystem/public/panels/workspaceAdjacentCell.test.mjs
// This file verifies programmatic workspace cell placement, including proportional splits and reuse of adjacent utility panels.

import assert from "node:assert/strict";
import { FakeElement, connectTree, makeDocument } from "./workspaceAdjacentTestDom.mjs";

globalThis.document = makeDocument();
globalThis.window = { _activePanelTrackingSetup: true, addEventListener() {} };
const { ensureAdjacentPanelCell } = await import("./workspaceParts/workspaceAdjacentPanel.mjs");

function flexWeight(element) {
  return Number.parseFloat(String(element?.style?.flex || ""));
}

function rounded(value) {
  return Math.round(Number(value) * 100) / 100;
}

// Reset the synthetic workspace for each independent placement scenario.
function createWorkspaceApi() {
  globalThis.document = makeDocument();
  globalThis.window = {
    NodevisionState: {},
    activeCell: null,
    addEventListener: () => {},
    dispatchEvent: () => {},
    highlightActiveCell: (cell) => { if (cell) cell.classList.add("active-panel"); },
  };
  globalThis.CustomEvent = class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } };
  return { ensureAdjacentPanelCell };
}

// A fixed-width row is normalized while preserving its proportional allocation.
{
  const { ensureAdjacentPanelCell } = createWorkspaceApi();
  const row = new FakeElement("div");
  row.className = "panel-row";
  row.dataset.direction = "row";
  row.dataset.isVertical = "0";

  const fileManager = new FakeElement("div");
  fileManager.className = "panel-cell";
  fileManager.dataset.id = "FileManager";
  fileManager.dataset.panelId = "FileManager";
  fileManager.style.flex = "0 0 33%";

  const origin = new FakeElement("div");
  origin.className = "panel-cell";
  origin.dataset.id = "GraphicalEditor";
  origin.dataset.panelId = "GraphicalEditor";
  origin.style.flex = "0 0 67%";

  row.append(fileManager, origin);
  document.body.appendChild(row);
  connectTree(document.body);

  const result = ensureAdjacentPanelCell({
    originCell: origin,
    panelId: "WebResourceBrowserPanel",
    panelClass: "InfoPanel",
    edge: "right",
    splitPercent: 68,
    reuseAdjacentSibling: false,
  });

  assert.equal(result.didCreate, true, "fixed declarative row should create a browser split when no utility sibling is reused");
  assert.equal(rounded(flexWeight(fileManager)), 33, "unrelated sibling keeps its previous allocation weight");
  assert.equal(rounded(flexWeight(origin)), 45.56, "origin is reduced to 67% times the retained 68% split share");
  assert.equal(rounded(flexWeight(result.cell)), 21.44, "browser receives 67% times the 32% split share");
  assert.equal(rounded(flexWeight(fileManager) + flexWeight(origin) + flexWeight(result.cell)), 100, "dynamic split weights should not exceed the row allocation");
  assert.match(fileManager.style.flex, / 1 0px$/, "fixed declarative sibling should be normalized to shrinkable proportional flex");
  assert.match(origin.style.flex, / 1 0px$/, "split origin should be normalized to shrinkable proportional flex");
  assert.match(result.cell.style.flex, / 1 0px$/, "browser split should use shrinkable proportional flex");
}

{
  const { ensureAdjacentPanelCell } = createWorkspaceApi();
  const row = new FakeElement("div");
  row.className = "panel-row";
  row.dataset.direction = "row";
  row.dataset.isVertical = "0";
  const origin = new FakeElement("div");
  origin.className = "panel-cell";
  origin.dataset.id = "GraphicalEditor";
  origin.dataset.panelId = "GraphicalEditor";
  origin.style.flex = "1 1 auto";
  row.appendChild(origin);
  document.body.appendChild(row);
  connectTree(document.body);

  const result = ensureAdjacentPanelCell({ originCell: origin, panelId: "WebResourceBrowserPanel", panelClass: "InfoPanel", edge: "right", splitPercent: 68 });

  assert.equal(result.didCreate, true, "single-cell workspaces should be split for the browser");
  assert.notEqual(result.cell, origin, "browser destination must not be the editor cell");
  assert.equal(result.cell.dataset.panelId, "WebResourceBrowserPanel", "new destination receives browser cell identity");
  assert.equal(row.children.includes(origin), true, "origin editor cell remains in the workspace");
  assert.equal(row.children.includes(result.cell), true, "browser cell is attached beside the origin");
  assert.equal(rounded(flexWeight(origin)), 0.68, "origin keeps the larger side of a unit-weight split");
  assert.equal(rounded(flexWeight(result.cell)), 0.32, "browser receives the smaller side of a unit-weight split");
  assert.match(origin.style.flex, / 1 0px$/, "dynamic split should use shrinkable proportional flex");
  assert.match(result.cell.style.flex, / 1 0px$/, "new split cell should use shrinkable proportional flex");
}

{
  const { ensureAdjacentPanelCell } = createWorkspaceApi();
  const row = new FakeElement("div");
  row.className = "panel-row";
  row.dataset.direction = "row";
  row.dataset.isVertical = "0";
  const origin = new FakeElement("div");
  origin.className = "panel-cell";
  origin.dataset.id = "GraphicalEditor";
  const utility = new FakeElement("div");
  utility.className = "panel-cell";
  utility.dataset.id = "FileManager";
  utility.dataset.panelId = "FileManager";
  utility.__nvPanelTabs = { tabs: [{ tabId: "file-manager", panelType: "FileManager" }], activeTabId: "file-manager" };
  row.append(origin, utility);
  document.body.appendChild(row);
  connectTree(document.body);

  // An adjacent utility cell can accept another panel without replacing its tabs.
  const result = ensureAdjacentPanelCell({ originCell: origin, panelId: "WebResourceBrowserPanel", panelClass: "InfoPanel", edge: "right" });

  assert.equal(result.didCreate, false, "existing adjacent utility cells should be reused");
  assert.equal(result.reused, "adjacent-sibling", "right-hand sibling is the preferred utility destination");
  assert.equal(result.cell, utility, "resource browser should target the utility cell");
  assert.deepEqual(utility.__nvPanelTabs.tabs.map((tab) => tab.panelType), ["FileManager"], "existing utility tabs are preserved before browser tab insertion");
  assert.equal(row.children.includes(origin), true, "origin editor cell remains visible");
}

{
  const { ensureAdjacentPanelCell } = createWorkspaceApi();
  const row = new FakeElement("div");
  row.className = "panel-row";
  row.dataset.direction = "row";
  row.dataset.isVertical = "0";
  const origin = new FakeElement("div");
  origin.className = "panel-cell";
  origin.dataset.id = "GraphicalEditor";
  const otherEditor = new FakeElement("div");
  otherEditor.className = "panel-cell";
  otherEditor.dataset.id = "CodeEditor";
  otherEditor.dataset.panelClass = "EditorPanel";
  row.append(origin, otherEditor);
  document.body.appendChild(row);
  connectTree(document.body);

  const result = ensureAdjacentPanelCell({ originCell: origin, panelId: "WebResourceBrowserPanel", panelClass: "InfoPanel", edge: "right" });

  assert.equal(result.didCreate, true, "adjacent editor cells should not be reused as utility browser destinations");
  assert.notEqual(result.cell, otherEditor, "browser placement must not hide another editor in a sibling tab stack");
  assert.equal(row.children.includes(otherEditor), true, "existing editor sibling remains attached");
  assert.equal(row.children.includes(result.cell), true, "new browser cell is inserted beside the origin");
}

console.log("ok - workspace adjacent panel placement splits or reuses side cells");
