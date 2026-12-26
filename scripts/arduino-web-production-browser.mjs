// Authenticated ordinary Arduino source and static webpage regression.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (predicate, message) => { for (let i = 0; i < 500; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error(`Timeout: ${message}`); };
  const check = (value, message) => { if (!value) throw Error(message); };
  const login = document.querySelector('#login-form');
  login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { createNewFile } = await import('/TemplateSystem/NewDocumentController.mjs');
  const creation = createNewFile();
  const filename = await wait(() => document.querySelector('#nv-new-document-filename'), 'New File');
  filename.value = 'WebController.ino'; filename.dispatchEvent(new Event('input', { bubbles:true }));
  filename.closest('form').requestSubmit();
  const created = await creation;
  const workspace = await import('/panels/workspace.mjs');
  let cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  let host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'ordinary Arduino editor');
  check(window.__nodevisionGraphicalEditorLastAttempt?.editorFile === 'ArduinoSketchEditor.mjs', 'ordinary ino uses the Arduino editor');
  const input = host.querySelector('textarea');
  const ordinary = '#include <WiFi.h>\nvoid setup() { pinMode(5, OUTPUT); }\nvoid loop() { digitalWrite(5, HIGH); }\n';
  input.value = ordinary; input.dispatchEvent(new Event('input', { bubbles:true }));
  check(!host.querySelector('[aria-label="Logic editor"]').hidden, 'logic editor is present');
  check(!host.querySelector('[aria-label="Web page editor"]'), 'no page editor for firmware without a hosted page');
  const sketch = `#include <WebServer.h>
WebServer server(80);
// <html>this is a comment</html>
const char homePage[] PROGMEM = R"HTML(<!DOCTYPE html><html><body><h1>Home</h1></body></html>)HTML";
const char settingsPage[] = "<html><body>" /* preserve */ "Settings</body></html>";
void home() { server.send_P(200, "text/html", homePage); }
void setup() { server.on("/", HTTP_GET, home); server.on("/alt", HTTP_GET, home); server.on("/settings", [](){server.send(200, "text/html", settingsPage);}); }
void loop() { server.handleClient(); }
`;
  input.value = sketch; input.dispatchEvent(new Event('input', { bubbles:true }));
  document.querySelector('#global-toolbar [data-heading="Edit"] > button').click();
  const openPage = await wait(() => document.querySelector('[data-heading="Graphical Editor"] > button'), 'Graphical Editor menu'); openPage.click();
  const pageHost = await wait(() => [...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node => node.dataset.nvArduinoView === 'web' && node.__nvFamilyTextContext), 'separate webpage editor');
  const page = pageHost.querySelector('[aria-label="Web page editor"]');
  check(!page.hidden, 'page editor opens for served HTML');
  const selector = page.querySelector('[aria-label="Webpage resource"]');
  check(selector.options.length === 2 && selector.options[0].textContent.includes('/, /alt') && selector.options[1].textContent.includes('/settings'), 'shared routes and second resource appear');
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('Home'), 'home page preview');
  page.querySelector('iframe').contentDocument.querySelector('h1').click();
  check(page.querySelector('[aria-label="Selected webpage element"]').textContent.includes('Selected: h1'), 'select the actual projected element');
  page.querySelector('[aria-label="Selected element text"]').value = 'Edited home';
  [...page.querySelectorAll('button')].find(item => item.textContent === 'Update selected text').click();
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('Edited home'), 'edit selected text');
  const text = [...page.querySelectorAll('label')].find(item => item.textContent.startsWith('Text to insert')).querySelector('input');
  text.value = 'Changed from Nodevision';
  [...page.querySelectorAll('button')].find(item => item.textContent === 'Add paragraph').click();
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('Changed from Nodevision'), 'updated page preview');
  const after = input.value;
  check(after.includes('Changed from Nodevision') && after.includes('// <html>this is a comment</html>') && after.includes('/* preserve */') && after.includes('server.handleClient();'), 'surrounding source is preserved');
  selector.value = 'resource:settingsPage'; selector.dispatchEvent(new Event('change', { bubbles:true }));
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('Settings'), 'second resource preview');
  check(await window.saveCurrentFile(), 'save modified sketch');
  const { getActivePanelTab, closePanelTab } = await import('/panels/panelTabs.mjs');
  const tab = getActivePanelTab(cell); check(tab && closePanelTab(cell, tab.tabId), 'close saved sketch');
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'reopened sketch');
  check(host.dataset.nvArduinoView === 'logic', 'hosted sketch defaults to the Logic Editor');
  await wait(() => [...document.querySelectorAll('[data-nv-graphical-editor-root]')].some(node => node.dataset.nvArduinoView === 'web' && node.__nvFamilyTextContext), 'automatic webpage editor');
  check(host.querySelector('textarea').value === after, 'reopen preserves the edited sketch');
  return { ok:true, checks:['authenticated ordinary .ino', 'source-driven webpage availability', 'multiple resources and shared routes', 'element selection and text editing', 'source-backed paragraph insertion', 'save and reopen'] };
})()
