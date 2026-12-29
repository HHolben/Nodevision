import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installArduinoWorkspaceCoordinator } from './ArduinoWorkspaceCoordinator.mjs';

function fixture() {
  const hosts=[], cells=['logic','web','source'].map(role=>({role,isConnected:true,__nvPanelTabs:{activeTabId:`${role}:a.ino`,tabs:[]}}));
  const makeHost=(cell,path,tabId)=>({dataset:{nvArduinoView:cell.role,nvGraphicalEditorPath:path},__nvFamilyTextContext:{filePath:path},closest:()=>cell,tabId});
  for(const cell of cells) {
    const host=makeHost(cell,'a.ino',cell.__nvPanelTabs.activeTabId);hosts.push(host);
    cell.__nvPanelTabs.tabs.push({tabId:host.tabId,contentElement:{querySelector:()=>host}});
  }
  globalThis.document={querySelectorAll:()=>hosts};
  globalThis.window={__nvActiveFamilyTextContext:hosts[0].__nvFamilyTextContext,NodevisionState:{activeEditorFilePath:'a.ino'},
    __nvPanelTabContentIsActive:host=>host.closest().__nvPanelTabs.activeTabId===host.tabId,
    __nvActivateGraphicalEditorHost:host=>{window.__nvActiveFamilyTextContext=host.__nvFamilyTextContext;window.NodevisionState.activeEditorFilePath=host.dataset.nvGraphicalEditorPath;}};
  let gate=null;
  const loadPanelIntoSpecificCell=async(cell,_type,vars)=>{
    if (gate && vars.filePath==='b.ino' && cell.role==='logic') await gate;
    const path=vars.filePath || '', id=`${cell.role}:${path || 'empty'}`;
    let tab=cell.__nvPanelTabs.tabs.find(item=>item.tabId===id);
    if(!tab){const host=makeHost(cell,path,id);hosts.push(host);tab={tabId:id,contentElement:{querySelector:()=>host},vars};cell.__nvPanelTabs.tabs.push(tab);}
    cell.__nvPanelTabs.activeTabId=id;return tab;
  };
  const activatePanelTab=(cell,id)=>{cell.__nvPanelTabs.activeTabId=id;};
  const api=installArduinoWorkspaceCoordinator({loadPanelIntoSpecificCell,activatePanelTab});
  return {api,cells,hosts,hold(promise){gate=promise;}};
}

test('switching retains all existing role tabs and returns to them',async()=>{
  const {api,cells}=fixture();
  assert.equal(api.canHandle('b.ino'),true);
  assert.equal(await api.switchTo('b.ino'),true);
  assert.deepEqual(cells.map(cell=>cell.__nvPanelTabs.activeTabId),['logic:b.ino','web:b.ino','source:b.ino']);
  assert.equal(await api.switchTo('a.ino'),true);
  assert.deepEqual(cells.map(cell=>cell.__nvPanelTabs.activeTabId),['logic:a.ino','web:a.ino','source:a.ino']);
  assert.ok(cells.every(cell=>cell.__nvPanelTabs.tabs.length===2));
});

test('a later selection wins while an earlier panel is loading',async()=>{
  const {api,cells,hold}=fixture();let release;hold(new Promise(resolve=>{release=resolve;}));
  const first=api.switchTo('b.ino');await new Promise(resolve=>setTimeout(resolve,0));
  const second=api.switchTo('c.ino');release();
  assert.equal(await first,false);assert.equal(await second,true);
  assert.deepEqual(cells.map(cell=>cell.__nvPanelTabs.activeTabId),['logic:c.ino','web:c.ino','source:c.ino']);
});
