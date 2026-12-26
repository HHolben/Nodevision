// Insert a page through the authenticated application's Insert menu.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (predicate, label) => { for (let i=0; i<500; i++) { const value = predicate(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); };
  const login = document.querySelector('#login-form'); login.elements.username.value='admin'; login.elements.password.value='admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  const { createNewFile } = await import('/TemplateSystem/NewDocumentController.mjs'); const pending = createNewFile();
  const filename = await wait(() => document.querySelector('#nv-new-document-filename'), 'new file'); filename.value='Insert.ino'; filename.dispatchEvent(new Event('input', { bubbles:true })); filename.closest('form').requestSubmit(); const created=await pending;
  const workspace = await import('/panels/workspace.mjs'); const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  const logic=await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'logic');
  const text=logic.querySelector('textarea'); const original='#include <WiFi.h>\nvoid setup() { WiFi.begin("Wokwi-GUEST", "", 6); }\nvoid loop() { delay(100); }\n';
  text.value=original; text.dispatchEvent(new Event('input', { bubbles:true }));
  window.__nvActivateGraphicalEditorHost(logic);
  const menu=await wait(() => document.querySelector('#global-toolbar [data-heading="Insert"] > button'), 'Insert menu'); menu.click();
  const item=await wait(() => document.querySelector('[data-heading="Webpage"] > button'), 'Webpage item'); check(!item.disabled, 'Webpage enabled'); item.click();
  const dialog=await wait(() => [...document.querySelectorAll('[role="dialog"]')].find(node => node.textContent.includes('Insert Webpage')), 'insertion dialog');
  const set=(name, value) => { const input=dialog.querySelector(`[name="${name}"]`); input.value=value; input.dispatchEvent(new Event('input', { bubbles:true })); };
  set('name','ledPage'); set('route','/led'); set('title','LED Control');
  await pause(100); dialog.querySelector('form').requestSubmit();
  const web=await wait(() => [...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node => node.dataset.nvArduinoView==='web' && node.__nvFamilyTextContext), 'automatic webpage panel');
  await wait(() => web.querySelector('iframe')?.contentDocument?.body?.textContent.includes('LED Control'), 'inserted page preview');
  check(text.value.includes('server.on("/led"') && text.value.includes('server.handleClient()'), 'server integration inserted');
  check((text.value.match(/WiFi\.begin/g) || []).length === 1, 'existing network reused');
  window.NodevisionState.fileIsDirty = false;
  const { loadSavedLayout } = await import('/panels/savedLayouts.mjs');
  let blocked = false;
  try { await loadSavedLayout({ layout:{ type:'cell', panelType:'FileView' } }); } catch (error) { blocked = /unsaved/.test(error.message); }
  check(blocked && logic.isConnected, 'layout restoration protects inactive dirty Arduino owners');
  window.__nvActivateGraphicalEditorHost(logic);
  check(logic.__nvFamilyTextContext.undo(), 'undo insertion');
  check(text.value === original, 'single undo restores original sketch');
  check(logic.__nvFamilyTextContext.redo(), 'redo insertion');
  check(await window.saveCurrentFile(), 'save inserted page');
  return { ok:true, checks:['authenticated Insert menu', 'configurable webpage dialog', 'existing Wi-Fi reuse', 'automatic graphical webpage panel', 'single-step undo and redo', 'revision-aware save'] };
})()
