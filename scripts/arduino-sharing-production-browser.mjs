// Exercise shared source ownership through real independently managed workspace cells.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (predicate, message) => { for (let i = 0; i < 500; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error(`Timeout: ${message}`); };
  const check = (value, message) => { if (!value) throw Error(message); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { createNewFile } = await import('/TemplateSystem/NewDocumentController.mjs');
  const creation = createNewFile(); const filename = await wait(() => document.querySelector('#nv-new-document-filename'), 'new file');
  filename.value = 'Shared.ino'; filename.dispatchEvent(new Event('input', { bubbles:true })); filename.closest('form').requestSubmit();
  const created = await creation;
  const workspace = await import('/panels/workspace.mjs');
  const firstCell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  const first = await wait(() => firstCell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && firstCell.querySelector('[data-nv-graphical-editor-root]'), 'first view');
  const firstSource = first.querySelector('textarea');
  firstSource.value = 'void setup() {}\nvoid loop() {}\n'; firstSource.dispatchEvent(new Event('input', { bubbles:true }));
  check(await window.saveCurrentFile(), 'save baseline');
  firstSource.value += '// unsaved from first\n'; firstSource.dispatchEvent(new Event('input', { bubbles:true }));
  const { ensureAdjacentPanelCell } = await import('/panels/workspaceParts/workspaceAdjacentPanel.mjs');
  const split = ensureAdjacentPanelCell({ originCell:firstCell, panelId:'GraphicalEditor', panelClass:'EditorPanel', reuseExistingPanel:false, reuseAdjacentSibling:false });
  check(split?.cell && split.cell !== firstCell, 'second independent workspace cell');
  window.activeCell = split.cell;
  await workspace.loadPanelIntoCell('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  const second = await wait(() => split.cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && split.cell.querySelector('[data-nv-graphical-editor-root]'), 'second view');
  const secondSource = second.querySelector('textarea');
  check(secondSource.value.includes('// unsaved from first'), 'second view opens the authoritative unsaved source');
  check(first.__nvFamilyTextContext.ownerCount() === 2, 'both panels share document ownership');
  secondSource.value += '// edit from second\n'; secondSource.dispatchEvent(new Event('input', { bubbles:true }));
  check(firstSource.value === secondSource.value && first.__nvFamilyTextContext.isDirty(), 'edits synchronize and share dirty state');
  [...second.querySelectorAll('button')].find(button => button.textContent === 'Undo').click();
  check(firstSource.value === secondSource.value && !firstSource.value.includes('edit from second'), 'undo synchronizes both panels');
  [...second.querySelectorAll('button')].find(button => button.textContent === 'Redo').click();
  check(firstSource.value === secondSource.value && firstSource.value.includes('edit from second'), 'redo synchronizes both panels');
  const { getActivePanelTab, closePanelTab } = await import('/panels/panelTabs.mjs');
  const firstTab = getActivePanelTab(firstCell);
  check(closePanelTab(firstCell, firstTab.tabId), 'closing one dirty owner keeps the shared document open');
  check(second.__nvFamilyTextContext.ownerCount() === 1 && secondSource.value.includes('unsaved from first'), 'remaining owner retains unsaved changes');
  window.__nvActivateGraphicalEditorHost(second);
  const previousMonaco = window.monacoEditor, previousMonacoPath = window.__nvCodeEditorActivePath;
  window.monacoEditor = { getValue:() => 'unrelated retained Monaco buffer' }; window.__nvCodeEditorActivePath = 'unrelated.cpp';
  try { check(await window.saveCurrentFile(), 'remaining owner saves all edits even with a retained Monaco instance'); }
  finally { window.monacoEditor = previousMonaco; window.__nvCodeEditorActivePath = previousMonacoPath; }
  const saved = await fetch('/Notebook/' + created.path + '?fresh=' + Math.random(), { cache:'no-store' }).then(response => response.text());
  check(saved.includes('unsaved from first') && saved.includes('edit from second'), 'saved source contains both edits');
  const creation2 = createNewFile(); const filename2 = await wait(() => document.querySelector('#nv-new-document-filename'), 'second new file');
  filename2.value = 'Other.ino'; filename2.dispatchEvent(new Event('input', { bubbles:true })); filename2.closest('form').requestSubmit(); const other = await creation2;
  const third = ensureAdjacentPanelCell({ originCell:split.cell, panelId:'GraphicalEditor', panelClass:'EditorPanel', reuseExistingPanel:false, reuseAdjacentSibling:false });
  window.activeCell = third.cell; await workspace.loadPanelIntoCell('GraphicalEditor', { panelClass:'EditorPanel', filePath:other.path });
  const otherHost = await wait(() => third.cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && third.cell.querySelector('[data-nv-graphical-editor-root]'), 'other document');
  const otherSource = otherHost.querySelector('textarea'); otherSource.value = '// independent document\nvoid setup() {}\nvoid loop() {}\n'; otherSource.dispatchEvent(new Event('input', { bubbles:true }));
  check(!secondSource.value.includes('independent document') && !otherSource.value.includes('unsaved from first'), 'different documents remain isolated');
  check(await window.saveCurrentFile(), 'save independent document'); window.__nvActivateGraphicalEditorHost(second);
  secondSource.value += '// local revision\n'; secondSource.dispatchEvent(new Event('input', { bubbles:true }));
  const disk = await fetch('/api/fileCodeContent?path=' + encodeURIComponent(created.path)).then(response => response.json());
  const external = await fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:created.path, sourcePath:created.path, content:saved + '// external revision\n', encoding:'utf8', expectedSha256:disk.revision }) });
  check(external.ok, 'external revision fixture writes');
  const priorConfirm = window.confirm; window.confirm = () => false;
  let conflict = false;
  try { await second.__nvFamilyTextContext.save(); } catch (error) { conflict = error.code === 'REVISION_CONFLICT'; }
  finally { window.confirm = priorConfirm; }
  check(conflict && secondSource.value.includes('// local revision') && second.__nvFamilyTextContext.isDirty(), 'external revision conflict preserves the shared unsaved source');
  const diskAfter = await fetch('/Notebook/' + created.path + '?fresh=' + Math.random(), { cache:'no-store' }).then(response => response.text());
  check(diskAfter.includes('// external revision') && !diskAfter.includes('// local revision'), 'conflict leaves external disk contents unchanged');
  window.activeCell = firstCell; await workspace.loadPanelIntoCell('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path, editorMode:'arduino-source' });
  const reopened = await wait(() => firstCell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && firstCell.querySelector('[data-nv-graphical-editor-root]'), 'reopened shared owner');
  check(reopened.querySelector('textarea').value.includes('// local revision'), 'new owner sees local revision even when disk differs');
  window.__nvActivateGraphicalEditorHost(second);
  let questions = 0; window.confirm = () => ++questions === 2;
  try { await second.__nvFamilyTextContext.save(); } finally { window.confirm = priorConfirm; }
  check(secondSource.value === diskAfter && reopened.querySelector('textarea').value === diskAfter && !second.__nvFamilyTextContext.isDirty(), 'confirmed reload updates all owners and clears dirty state');
  return { ok:true, checks:['authenticated two-cell document ownership', 'unsaved source shared on open', 'synchronized edits and history', 'dirty owner closure', 'shared save', 'concurrent document isolation', 'external revision conflict and shared reload'] };
})()
