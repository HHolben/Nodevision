// Exercise Insert > Text > Hyperlink through the production HTML editor in a disposable workspace.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (value, message) => { if (!value) throw Error(message); console.log('[R1 HTML]', message); };
  const until = async (predicate, message) => { for (let i = 0; i < 200; i++) { const value = predicate(); if (value) return value; await pause(50); } throw Error(message); };
  const form = document.querySelector('#login-form'); form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await until(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login failed');
  const workspace = await import('/panels/workspace.mjs');
  const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'fixture.html' });
  const editor = await until(() => cell.__nvHtmlEditorContext, 'HTML editor did not open');
  const root = editor.getEditorElement();
  const selectText = (element, start, end) => {
    root.focus(); const doc = element.ownerDocument, range = doc.createRange();
    range.setStart(element.firstChild, start); range.setEnd(element.firstChild, end);
    const selection = doc.defaultView.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  };
  const chooseInsertLink = async () => {
    (await until(() => document.querySelector('#global-toolbar [data-heading="Insert"] > button'), 'Insert menu missing')).click();
    (await until(() => document.querySelector('[data-heading="Insert Text"] > button'), 'Insert Text menu missing')).click();
    (await until(() => document.querySelector('[data-heading="Insert Hyperlink"] > button'), 'Insert Hyperlink command missing')).click();
  };
  const chooseSource = async text => {
    const button = await until(() => [...document.querySelectorAll('button')].find(el => el.textContent === text && el.closest('div')?.parentElement?.textContent.includes('Choose link source:')), 'link source dialog missing: ' + text);
    button.click();
  };
  const applyDetails = async () => {
    const details = await until(() => [...document.querySelectorAll('form')].find(el => el.textContent.includes('Destination') && el.textContent.includes('Link text')), 'link details missing');
    details.querySelector('button[type=submit]').click(); await pause(350);
  };

  const originalPrompt = window.prompt; window.prompt = () => 'https://example.com/test';
  selectText(root.querySelector('h1'), 0, 7);
  await chooseInsertLink(); await chooseSource('Hyperlink URL'); await applyDetails();
  let link = root.querySelector('a[href="https://example.com/test"]');
  check(link?.textContent === 'Visible' && link.target === '_blank' && link.rel.includes('noopener'), 'External hyperlink preserves selection and safe target attributes');
  await pause(500);
  check(editor.isDirty, 'Hyperlink insertion marks the document dirty');
  root.focus(); root.ownerDocument.execCommand('undo');
  check(!root.querySelector('a[href="https://example.com/test"]') && root.querySelector('h1').textContent === 'Visible heading', 'Undo restores selected text');
  root.ownerDocument.execCommand('redo');
  check(root.querySelector('a[href="https://example.com/test"]')?.textContent === 'Visible', 'Redo restores the inserted hyperlink');
  await editor.save('fixture.html');
  check((await fetch('/Notebook/fixture.html?hyperlink-external', {cache:'no-store'}).then(r => r.text())).includes('href="https://example.com/test"'), 'External hyperlink persists to disk');
  const beforeCancel = editor.getHTML();
  selectText(root.querySelector('strong'), 0, 6);
  await chooseInsertLink(); await chooseSource('Cancel'); await pause(100);
  check(editor.getHTML() === beforeCancel && !editor.isDirty, 'Cancelling insertion leaves the document unchanged');
  window.prompt = () => 'javascript:alert(1)';
  await chooseInsertLink(); await chooseSource('Hyperlink URL');
  const unsafeForm = await until(() => [...document.querySelectorAll('form')].find(el => el.textContent.includes('Destination') && el.textContent.includes('Link text')), 'unsafe-link details missing');
  unsafeForm.querySelector('button[type=submit]').click();
  check(unsafeForm.isConnected && unsafeForm.textContent.includes('safe primary destination'), 'Unsafe hyperlink scheme is rejected');
  [...unsafeForm.querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  check(editor.getHTML() === beforeCancel && !editor.isDirty, 'Rejected unsafe link does not change the document');

  selectText(root.querySelector('strong'), 0, 6);
  await chooseInsertLink(); await chooseSource('Notebook File');
  const picker = await until(() => document.querySelector('[data-nv-link-file-manager-overlay]'), 'Notebook picker missing');
  const item = await until(() => picker.querySelector('[data-full-path="second.html"]'), 'Notebook destination missing');
  item.click();
  (await until(() => [...picker.querySelectorAll('button')].find(el => el.textContent === 'Select' && !el.disabled), 'Notebook selection unavailable')).click();
  await applyDetails();
  link = root.querySelector('a[data-nv-link-type="internal"]');
  check(link?.textContent === 'nested' && !link.hasAttribute('target') && editor.getHTML().includes('href="second.html"'), 'Notebook hyperlink retains a relative path and internal target');
  check(editor.isDirty, 'Notebook hyperlink marks the document dirty');
  await editor.save('fixture.html');
  check((await fetch('/Notebook/fixture.html?hyperlink-internal', {cache:'no-store'}).then(r => r.text())).includes('href="second.html"'), 'Notebook hyperlink persists to disk');

  window.prompt = () => 'links/index.html';
  const last = [...root.querySelectorAll('p')].find(p => p.textContent === 'Last paragraph');
  selectText(last, 0, 4);
  await chooseInsertLink(); await chooseSource('Hyperlink URL'); await applyDetails();
  link = [...root.querySelectorAll('a')].find(a => a.textContent === 'Last');
  check(link?.dataset.nvLinkType === 'internal' && !link.hasAttribute('target') && editor.getHTML().includes('href="links/index.html"'), 'A Notebook path entered as a URL remains an internal relative link');
  await editor.save('fixture.html');
  check((await fetch('/Notebook/fixture.html?hyperlink-relative', {cache:'no-store'}).then(r => r.text())).includes('href="links/index.html"'), 'Typed relative hyperlink persists to disk');

  const image = root.querySelector('img[alt="fixture image"]');
  root.focus();
  const imageRange = root.ownerDocument.createRange(); imageRange.selectNode(image);
  const imageSelection = root.ownerDocument.defaultView.getSelection(); imageSelection.removeAllRanges(); imageSelection.addRange(imageRange);
  window.prompt = () => 'second.html';
  await chooseInsertLink(); await chooseSource('Hyperlink URL'); await applyDetails();
  check(Boolean(root.querySelector('a img[alt="fixture image"]')), 'Inserting a hyperlink preserves the selected image');
  await editor.save('fixture.html');
  const imageSaved = await fetch('/Notebook/fixture.html?hyperlink-image', {cache:'no-store'}).then(r => r.text());
  check(/<a\b[^>]*href="second.html"[^>]*>\s*<img\b[^>]*src="\.\/picture\.svg"/.test(imageSaved), 'Image hyperlink and original image reference persist to disk');

  const originalClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function (...args) {
    if (this.type !== 'file') return originalClick.apply(this, args);
    const transfer = new DataTransfer(); transfer.items.add(new File(['local test content'], 'hyperlink-local.txt', {type:'text/plain'}));
    this.files = transfer.files; queueMicrotask(() => this.dispatchEvent(new Event('change', {bubbles:true})));
  };
  const headingText = [...root.querySelector('h1').childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.includes('heading'));
  root.focus(); const localRange = root.ownerDocument.createRange(); localRange.setStart(headingText, 1); localRange.setEnd(headingText, 8);
  const localSelection = root.ownerDocument.defaultView.getSelection(); localSelection.removeAllRanges(); localSelection.addRange(localRange);
  await chooseInsertLink(); await chooseSource('Local File'); await applyDetails();
  HTMLInputElement.prototype.click = originalClick;
  link = [...root.querySelectorAll('a')].find(a => a.textContent === 'heading');
  check(link?.dataset.nvLinkType === 'local' && editor.getHTML().includes('href="hyperlink-local.txt"'), 'Local-file hyperlink uses the uploaded Notebook path');
  check(await fetch('/Notebook/hyperlink-local.txt').then(r=>r.text()) === 'local test content', 'Local file is uploaded to the disposable Notebook');
  await editor.save('fixture.html');
  check((await fetch('/Notebook/fixture.html?hyperlink-local', {cache:'no-store'}).then(r => r.text())).includes('href="hyperlink-local.txt"'), 'Local-file hyperlink persists to disk');

  const tabs = await import('/panels/panelTabs.mjs');
  const firstTab = cell.__nvPanelTabs.tabs.find(tab => tab.tabId === cell.__nvPanelTabs.activeTabId);
  const firstHtml = editor.getHTML();
  const html = await import('/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/IsSvgEditorSavePath.mjs');
  const secondTab = await tabs.openPanelTabInCell(cell, {panelType:'GraphicalEditor',panelClass:'EditorPanel',panelVars:{filePath:'second.html'},allowDuplicate:true}, async tabHost => {
    const host = document.createElement('div'); host.dataset.nvGraphicalEditorRoot = ''; tabHost.append(host);
    return html.renderEditor('second.html', host);
  });
  const secondEditor = secondTab.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext;
  const secondRoot = secondEditor.getEditorElement(), secondText = secondRoot.querySelector('h1').firstChild;
  secondRoot.focus(); const secondRange = secondRoot.ownerDocument.createRange(); secondRange.setStart(secondText, 0); secondRange.setEnd(secondText, 6);
  const secondSelection = secondRoot.ownerDocument.defaultView.getSelection(); secondSelection.removeAllRanges(); secondSelection.addRange(secondRange);
  window.prompt = () => 'fixture.html';
  await chooseInsertLink(); await chooseSource('Hyperlink URL'); await applyDetails();
  check(secondEditor.getHTML().includes('href="fixture.html"') && editor.getHTML() === firstHtml, 'Hyperlink insertion targets the active editor tab only');
  await secondEditor.save('second.html');
  tabs.activatePanelTab(cell, firstTab.tabId); await pause(100);

  const alerts = [], originalAlert = window.alert; window.alert = value => alerts.push(String(value));
  (await until(() => document.querySelector('#global-toolbar [data-heading="Edit"] > button'), 'Edit menu missing')).click();
  (await until(() => document.querySelector('[data-heading="HTML Editor Mode"] > button'), 'HTML editor mode menu missing')).click();
  (await until(() => document.querySelector('[data-heading="Isolated HTML Editor (Limited)"] > button'), 'Isolated editor command missing')).click();
  const isolated = await until(() => cell.__nvHtmlEditorContext?.editingSurface === 'isolated-basic' && cell.__nvHtmlEditorContext, 'isolated editor did not open');
  const isolatedRoot = isolated.getEditorElement(), beforeIsolated = isolated.getHTML();
  isolatedRoot.focus();
  await chooseInsertLink();
  await until(() => alerts.some(value => value.includes('unavailable in the isolated HTML editor')), 'isolated mode did not explain the limitation');
  check(isolated.getHTML() === beforeIsolated && !isolated.isDirty, 'Isolated editor explains unsupported insertion without changing the document');
  window.alert = originalAlert;
  window.prompt = originalPrompt;
  return { passed:true };
})()
