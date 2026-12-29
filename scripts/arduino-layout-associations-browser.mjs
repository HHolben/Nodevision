(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, label) => { for (let i = 0; i < 500; i++) { const value = fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); };
  window.__nvLayoutStage = 'login';
  const login = document.querySelector('#login-form');
  login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  window.__nvLayoutStage = 'open fixture';
  const workspace = await import('/panels/workspace.mjs');
  const manager = await workspace.replaceWorkspaceWithPanel('FileManager', {panelClass:'InfoPanel'});
  const file = await wait(() => [...manager.querySelectorAll('#file-list a.file')].find(node => node.dataset.fullPath?.endsWith('OutputPage.ino')), 'fixture');
  file.click();
  document.querySelector('#global-toolbar [data-heading="Edit"] > button').click();
  (await wait(() => document.querySelector('[data-heading="Graphical Editing"] > button'), 'graphical editing')).click();
  const logic = await wait(() => [...document.querySelectorAll('[data-nv-arduino-view="logic"]')].find(node => node.__nvFamilyTextContext && node.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace), 'logic');
  await wait(() => [...document.querySelectorAll('[data-nv-arduino-view="web"]')].find(node => node.querySelector('iframe')?.contentDocument?.querySelector('h1')), 'web');
  const path = logic.dataset.nvGraphicalEditorPath;
  const blockly = logic.querySelector('[aria-label="Blockly workspace"]').__nvBlocklyWorkspace;
  await wait(() => blockly.__nvInitialViewportReady, 'initial Blockly fit');
  blockly.setScale(0.75); blockly.scroll(-120, -100);
  const viewport = {scale:blockly.scale, scrollX:blockly.scrollX, scrollY:blockly.scrollY};
  const viewMenu = async item => {
    document.querySelector('#global-toolbar [data-heading="View"] > button').click();
    (await wait(() => document.querySelector('[data-heading="Layout Controls"] > button'), 'layout controls')).click();
    (await wait(() => document.querySelector(`[data-heading="${item}"] > button`), item)).click();
  };
  window.__nvLayoutStage = 'save layout';
  const originalPrompt = window.prompt, originalAlert = window.alert;
  window.prompt = () => 'Arduino association check'; let alertText = '';
  window.alert = message => { alertText = String(message); };
  try { await viewMenu('Save Current Layout'); await wait(() => alertText, 'saved layout confirmation'); }
  finally { window.prompt = originalPrompt; window.alert = originalAlert; }
  check(alertText === 'Layout saved.', `saving layout: ${alertText}`);
  const saved = localStorage.getItem('nodevision.workspace.layouts.v1');
  check(saved?.includes(path) && !saved.includes('Software-only source analysis fixture'), 'layout stores path without source');
  window.__nvLayoutStage = 'replace workspace';
  await workspace.replaceWorkspaceWithPanel('FileManager', {panelClass:'InfoPanel'});
  window.__nvLayoutStage = 'load layout';
  await viewMenu('Load Saved Layout');
  const dialog = await wait(() => [...document.querySelectorAll('dialog')].find(node => node.open && node.querySelector('[aria-label="Saved layouts"]')), 'saved layouts dialog');
  const list = dialog.querySelector('[aria-label="Saved layouts"]'); list.selectedIndex = 0;
  [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Load layout').click();
  await wait(() => !dialog.open, 'layout loaded');
  window.__nvLayoutStage = 'verify restored panels';
  const restoredLogic = await wait(() => [...document.querySelectorAll('[data-nv-arduino-view="logic"]')].find(node => node.dataset.nvGraphicalEditorPath === path && node.__nvFamilyTextContext && node.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace), 'restored logic association');
  const restoredWeb = await wait(() => [...document.querySelectorAll('[data-nv-arduino-view="web"]')].find(node => node.dataset.nvGraphicalEditorPath === path && node.querySelector('iframe')?.contentDocument?.querySelector('h1')), 'restored webpage association');
  check(restoredLogic.closest('.panel-cell') !== restoredWeb.closest('.panel-cell'), 'restored independent panels');
  const restoredBlockly = restoredLogic.querySelector('[aria-label="Blockly workspace"]').__nvBlocklyWorkspace;
  await wait(() => Math.abs(restoredBlockly.scale - viewport.scale) < 0.001 && Math.abs(restoredBlockly.scrollX - viewport.scrollX) < 3 && Math.abs(restoredBlockly.scrollY - viewport.scrollY) < 3, 'restored Blockly viewport');
  return {ok:true, path, viewport, checks:['save through View menu', 'file association without document buffer', 'restore through View menu', 'logic and webpage associations', 'Blockly viewport']};
})()
