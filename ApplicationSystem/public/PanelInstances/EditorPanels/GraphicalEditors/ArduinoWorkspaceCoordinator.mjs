// Retain each document's editor tabs while File Manager switches the visible
// views. The Arduino document session remains owned by those retained tabs.
const normalize = path => String(path || '').replace(/\\/g,'/').replace(/^\/+/, '').replace(/^Notebook\//i, '');
const same = (a,b) => Boolean(a && b && normalize(a) === normalize(b));
const isArduino = path => /(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(path || '');

export function installArduinoWorkspaceCoordinator(dependencies = {}) {
  if (window.__nvArduinoWorkspaceCoordinator) return window.__nvArduinoWorkspaceCoordinator;
  let group=null, sequence=0, queue=Promise.resolve(), switching=false;
  function discover() {
    const active = window.__nvActiveFamilyTextContext;
    const path = active?.filePath || window.NodevisionState?.activeEditorFilePath || window.currentActiveFilePath;
    if (!isArduino(path)) return null;
    const roles=[];
    for (const host of document.querySelectorAll('[data-nv-arduino-view][data-nv-graphical-editor-root]')) {
      if (!same(host.dataset.nvGraphicalEditorPath,path) || !host.__nvFamilyTextContext ||
          (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host))) continue;
      const cell=host.closest('.panel-cell'), role=host.dataset.nvArduinoView;
      if (cell && ['logic','web','source'].includes(role) && !roles.some(item=>item.cell===cell)) roles.push({cell,role});
    }
    return roles.some(item=>item.role==='logic') ? {roles,path} : null;
  }
  function currentGroup() {
    if (switching && group) return group;
    const found=discover();
    if (found) {
      // Include views opened since the previous switch, while retaining the
      // cells currently showing a neutral tab for a non-Arduino document.
      if (group && same(group.path,found.path)) for (const item of group.roles) if (item.cell.isConnected && !found.roles.some(existing=>existing.cell===item.cell)) found.roles.push(item);
      group=found;
      return group;
    }
    if (group && group.roles.some(item=>item.role==='logic' && item.cell.isConnected) && same(group.path,window.NodevisionState?.activeEditorFilePath || window.currentActiveFilePath)) return group;
    return null;
  }
  async function perform(path, current, serial) {
    const {loadPanelIntoSpecificCell}=dependencies.loadPanelIntoSpecificCell ? dependencies : await import('/panels/workspaceParts/workspacePanelLoader.mjs');
    const {activatePanelTab}=dependencies.activatePanelTab ? dependencies : await import('/panels/panelTabs.mjs');
    const roles=current.roles.filter(item=>item.cell.isConnected);
    const previous=roles.map(item=>({cell:item.cell,tabId:item.cell.__nvPanelTabs?.activeTabId}));
    const selected=[];
    try {
      for (const {cell,role} of roles) {
        if (serial!==sequence) return false;
        const arduino=isArduino(path);
        const vars=arduino ? {filePath:path,editorMode:`arduino-${role}`} : role==='logic' ? {filePath:path} : {layoutEmpty:true,editorMode:`arduino-${role}`};
        const tab=await loadPanelIntoSpecificCell(cell,'GraphicalEditor',{panelClass:'EditorPanel',...vars});
        if (!tab) throw Error(`The ${role} panel could not be opened.`);
        selected.push({cell,role,tab});
      }
      if (serial!==sequence) return false;
      const preferred=selected.find(item=>item.role==='logic') || selected[0];
      if (preferred) {
        activatePanelTab(preferred.cell,preferred.tab.tabId,{announce:false});
        const host=preferred.tab.contentElement?.querySelector('[data-nv-graphical-editor-root]');
        if (host) window.__nvActivateGraphicalEditorHost?.(host);
      }
      group={roles,path};
      return true;
    } catch (error) {
      if (serial===sequence) for (const item of previous) if (item.tabId && item.cell.isConnected) activatePanelTab(item.cell,item.tabId,{announce:false});
      throw error;
    }
  }
  const api={
    canHandle(path) { return Boolean(path && currentGroup()); },
    switchTo(path) {
      const current=currentGroup(); if (!current) return Promise.resolve(false);
      const serial=++sequence;
      const result=queue.catch(()=>{}).then(async()=>{switching=true;try{return await perform(path,current,serial);}finally{switching=false;}});
      queue=result; return result;
    },
  };
  window.__nvArduinoWorkspaceCoordinator=api;
  return api;
}
