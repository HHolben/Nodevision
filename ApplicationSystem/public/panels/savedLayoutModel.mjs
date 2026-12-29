// Nodevision/ApplicationSystem/public/panels/savedLayoutModel.mjs
// Named layouts keep only the explicitly supported Arduino document association;
// source contents, histories, credentials and arbitrary panel variables stay out.
const key = 'nodevision.workspace.layouts.v1';
const nodeKeys = ['type', 'direction', 'flex', 'panelType', 'panelClass', 'tabOrientation', 'collapsed'];
const variableKeys = ['theme', 'orientation', 'showToolbar', 'zoom', 'renderMode'];
const arduinoModes = ['arduino-logic', 'arduino-web', 'arduino-source'];
function arduinoLayoutPath(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\x00-\x1f\x7f]/.test(value)) return '';
  const input = value.trim().replace(/\\/g, '/');
  if (input.startsWith('/') && !/^\/Notebook\//i.test(input)) return '';
  const path = input.replace(/^\/+/, '');
  if (!path || /^[a-z]+:/i.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) return '';
  return /(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(path) ? path : '';
}
export function sanitizeWorkspaceLayout(node) {
  if (!node || typeof node !== 'object') throw Error('Invalid layout');
  const result = {};
  for (const name of nodeKeys) if (['string','number','boolean'].includes(typeof node[name])) result[name] = node[name];
  if (Array.isArray(node.children)) result.children = node.children.map(sanitizeWorkspaceLayout);
  else {
    result.type = 'cell';
    result.panelType = node.panelType || node.instanceName || node.id || 'FileView';
    result.id = result.panelType;
    result.panelVars = { layoutEmpty: true };
    if (result.panelType === 'GraphicalEditor' && arduinoModes.includes(node.panelVars?.editorMode)) {
      result.panelVars.editorMode = node.panelVars.editorMode;
      const filePath = arduinoLayoutPath(node.panelVars?.filePath);
      if (filePath) { result.panelVars.filePath = filePath; result.panelVars.layoutEmpty = false; }
      const viewport = node.panelVars?.arduinoViewport;
      if (filePath && node.panelVars.editorMode === 'arduino-logic' && viewport &&
          Number.isFinite(viewport.scale) && viewport.scale >= 0.4 && viewport.scale <= 2 &&
          Number.isFinite(viewport.scrollX) && Math.abs(viewport.scrollX) <= 1000000 &&
          Number.isFinite(viewport.scrollY) && Math.abs(viewport.scrollY) <= 1000000) {
        result.panelVars.arduinoViewport = {scale:viewport.scale, scrollX:viewport.scrollX, scrollY:viewport.scrollY};
      }
      const sourceView=node.panelVars?.arduinoSourceView;
      const positiveInteger=value=>Number.isInteger(value) && value>=1 && value<=10000000;
      const scroll=value=>Number.isFinite(value) && value>=0 && value<=10000000;
      if(filePath && node.panelVars.editorMode==='arduino-source' && sourceView &&
         ['anchorLine','anchorColumn','activeLine','activeColumn'].every(key=>positiveInteger(sourceView[key])) &&
         scroll(sourceView.scrollTop) && scroll(sourceView.scrollLeft)) {
        result.panelVars.arduinoSourceView={anchorLine:sourceView.anchorLine,anchorColumn:sourceView.anchorColumn,activeLine:sourceView.activeLine,activeColumn:sourceView.activeColumn,scrollTop:sourceView.scrollTop,scrollLeft:sourceView.scrollLeft};
      }
      const webView=node.panelVars?.arduinoWebView;
      if(filePath && node.panelVars.editorMode==='arduino-web' && webView && typeof webView.resource==='string' && webView.resource.length<=256 && scroll(webView.scrollX) && scroll(webView.scrollY)) {
        const selection=webView.selection;
        const path=Array.isArray(selection?.path) && selection.path.length<=64 && selection.path.every(step=>Number.isInteger(step.index) && step.index>=0 && step.index<=100000 && typeof step.tag==='string' && /^[a-z][a-z0-9-]{0,63}$/.test(step.tag)) ? selection.path.map(step=>({index:step.index,tag:step.tag})) : null;
        result.panelVars.arduinoWebView={resource:webView.resource,scrollX:webView.scrollX,scrollY:webView.scrollY,...(path?{selection:{path}}:{})};
      }
    }
    for (const name of variableKeys) if (['string','number','boolean'].includes(typeof node.panelVars?.[name])) result.panelVars[name] = node.panelVars[name];
    if (node.tabs?.length) {
      result.tabs = node.tabs.map((tab, index) => ({ ...sanitizeWorkspaceLayout({ ...tab, type: 'cell' }), tabId: `layout-tab-${index}` }));
      const index = Math.max(0, node.tabs.findIndex(tab => tab.tabId === node.activeTabId));
      result.activeTabId = `layout-tab-${index}`;
    }
  }
  return result;
}
export function listSavedLayouts(storage, query = '') {
  const entries = JSON.parse(storage.getItem(key) || '[]');
  if (!Array.isArray(entries)) throw Error('Saved layouts are invalid.');
  return entries.filter(entry => String(entry.name).toLowerCase().includes(query.trim().toLowerCase()));
}
export function saveNamedLayout(storage, name, layout) {
  name = String(name || '').trim();
  if (!name) throw Error('Enter a layout name.');
  const entries = listSavedLayouts(storage);
  if (entries.some(entry => entry.name.toLowerCase() === name.toLowerCase())) throw Error('That name already exists. Choose a different name.');
  const entry = { name, layout: sanitizeWorkspaceLayout(layout) };
  storage.setItem(key, JSON.stringify([...entries, entry]));
  return entry;
}
