// Nodevision/ApplicationSystem/public/panels/savedLayoutModel.test.mjs
// These tests verify layout privacy, Arduino path associations, split and tab preservation, searchable naming, and duplicate protection.
import assert from 'node:assert/strict';
import { sanitizeWorkspaceLayout, saveNamedLayout, listSavedLayouts } from './savedLayoutModel.mjs';
const source = { type: 'row', direction: 'column', flex: '2 1 0', children: [
  { type: 'cell', panelType: 'FileView', panelClass: 'ViewPanel', filePath: '/home/private/file', activeTabId: 'private.svg', tabs: [
    { tabId: 'private.svg', panelType: 'FileView', panelVars: { filePath: 'private.svg', reference: { path: 'private.svg' }, history: ['secret'], theme: 'dark' }, displayName: 'private.svg' },
    { panelType: 'GraphicalEditor', panelVars: { content: 'UNSAVED', zoom: 2 } }] },
  { type: 'cell', panelType: 'FileManager', flex: '1 1 0' }, { type: 'cell', panelType: 'GraphManager', collapsed: true }] };
const clean = sanitizeWorkspaceLayout(source), text = JSON.stringify(clean);
for (const secret of ['private', 'secret', 'UNSAVED', 'history', 'reference']) assert.ok(!text.includes(secret));
assert.equal(clean.direction, 'column'); assert.equal(clean.flex, '2 1 0');
assert.equal(clean.children[0].tabs[0].panelVars.theme, 'dark');
assert.equal(clean.children[0].tabs[1].panelVars.layoutEmpty, true);
assert.equal(clean.children[2].collapsed, true);
const map = new Map(), storage = { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v) };
saveNamedLayout(storage, 'Writing', source); saveNamedLayout(storage, 'Drawing', source);
assert.equal(listSavedLayouts(storage, 'writ')[0].name, 'Writing');
assert.throws(() => saveNamedLayout(storage, ' writing ', source), /already exists/);
assert.deepEqual(sanitizeWorkspaceLayout(clean), clean);

const { buildPanelTabMetadata, refreshPanelTabMetadata } = await import('./panelTabMetadata.mjs');
globalThis.window = { selectedFilePath: 'private.svg', NodevisionState: { activeFileViewPath: 'private.svg' } };
const tab = { ...buildPanelTabMetadata({ panelType: 'FileView', panelVars: { layoutEmpty: true } }), panelVars: { layoutEmpty: true }, contentElement: { dataset: {} } };
assert.equal(tab.reference, null);
refreshPanelTabMetadata(tab, { dataset: { currentFilePath: 'private.svg' } });
assert.equal(tab.reference, null, 'empty restored tab never inherits a neighboring document');
delete globalThis.window;
const arduinoLayout = sanitizeWorkspaceLayout({ type:'cell', panelType:'GraphicalEditor', panelVars:{ editorMode:'arduino-web', filePath:'private.ino' } });
assert.equal(arduinoLayout.panelVars.editorMode, 'arduino-web');
assert.equal(arduinoLayout.panelVars.filePath, 'private.ino');
assert.equal(arduinoLayout.panelVars.layoutEmpty, false);
assert.deepEqual(sanitizeWorkspaceLayout(arduinoLayout), arduinoLayout);
for (const invalid of ['../outside.ino', '/home/private.ino', 'https://example.com/x.ino', 'folder/../../outside.ino', 'not-a-sketch.html']) {
  const result = sanitizeWorkspaceLayout({type:'cell',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-logic',filePath:invalid}});
  assert.equal(result.panelVars.filePath, undefined);
  assert.equal(result.panelVars.layoutEmpty, true);
}
const bound = sanitizeWorkspaceLayout({type:'cell',panelType:'GraphicalEditor',activeTabId:'web',tabs:[
  {tabId:'logic',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-logic',filePath:'Notebook/device.ino',arduinoViewport:{scale:0.75,scrollX:-100,scrollY:25,secret:'password'},content:'UNSAVED',history:['secret']}},
  {tabId:'web',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-web',filePath:'Notebook/device.ino',password:'secret'}}
]});
assert.equal(bound.activeTabId, 'layout-tab-1');
assert.deepEqual(bound.tabs.map(tab=>tab.panelVars.filePath), ['Notebook/device.ino','Notebook/device.ino']);
assert.deepEqual(bound.tabs[0].panelVars.arduinoViewport, {scale:0.75,scrollX:-100,scrollY:25});
assert.equal(sanitizeWorkspaceLayout({type:'cell',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-logic',filePath:'x.ino',arduinoViewport:{scale:NaN,scrollX:0,scrollY:0}}}).panelVars.arduinoViewport,undefined);
assert.doesNotMatch(JSON.stringify(bound), /UNSAVED|secret|history|password/);
const sourceLayout=sanitizeWorkspaceLayout({type:'cell',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-source',filePath:'Notebook/device.ino',arduinoSourceView:{anchorLine:2,anchorColumn:3,activeLine:4,activeColumn:5,scrollTop:10,scrollLeft:20,secret:'discard'}}});
assert.deepEqual(sourceLayout.panelVars.arduinoSourceView,{anchorLine:2,anchorColumn:3,activeLine:4,activeColumn:5,scrollTop:10,scrollLeft:20});
const webLayout=sanitizeWorkspaceLayout({type:'cell',panelType:'GraphicalEditor',panelVars:{editorMode:'arduino-web',filePath:'Notebook/device.ino',arduinoWebView:{resource:'resource:page',scrollX:0,scrollY:40,selection:{path:[{index:1,tag:'button',secret:'discard'}]}}}});
assert.deepEqual(webLayout.panelVars.arduinoWebView,{resource:'resource:page',scrollX:0,scrollY:40,selection:{path:[{index:1,tag:'button'}]}});
assert.doesNotMatch(JSON.stringify([sourceLayout,webLayout]),/discard|secret/);
assert.equal(sanitizeWorkspaceLayout({ type:'cell', panelType:'GraphicalEditor', panelVars:{ editorMode:'arbitrary-secret' } }).panelVars.editorMode, undefined);
