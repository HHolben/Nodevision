// Authenticate and build the actual-page LED simulation through the application UI.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (predicate, message) => { for (let i = 0; i < 500; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error(`Timeout: ${message}; mode=${window.NodevisionState?.currentMode}; active=${window.NodevisionIoTContext?.isActive?.()}; insert=${window.NodevisionIoTContext?.canInsert}; headings=${[...document.querySelectorAll('#global-toolbar [data-heading]')].map(n=>n.dataset.heading).join(',')}`); };
  const check = (value, message) => { if (!value) throw Error(message); };
  const captured = new Set();
  const capture = async name => { if (captured.has(name)) return; window.__nvIotCaptureComplete = null; window.__nvIotCaptureRequest = name; await wait(() => window.__nvIotCaptureComplete === name, `screenshot ${name}`); captured.add(name); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { createNewFile } = await import('/TemplateSystem/NewDocumentController.mjs'); const creation = createNewFile();
  const filename = await wait(() => document.querySelector('#nv-new-document-filename'), 'new file'); filename.value = 'LED.ino'; filename.dispatchEvent(new Event('input', { bubbles:true })); filename.closest('form').requestSubmit(); const created = await creation;
  const workspace = await import('/panels/workspace.mjs'); let cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  let logic = await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'initial logic');
  const sketch = `#include <WiFi.h>\n\nvoid setup() {\n    Serial.begin(9600);\n\n    pinMode(5, OUTPUT);\n\n    Serial.print("Connecting to WiFi");\n    WiFi.begin("Wokwi-GUEST", "", 6);\n\n    while (WiFi.status() != WL_CONNECTED) {\n        delay(100);\n        Serial.print(".");\n    }\n\n    Serial.println(" Connected!");\n}\n\nvoid loop() {\n    digitalWrite(5, HIGH);\n    delay(100);\n}\n`;
  let text = logic.querySelector('textarea'); text.value = sketch; text.dispatchEvent(new Event('input', { bubbles:true })); check(await window.saveCurrentFile(), 'save initial sketch');
  window.__nvActivateGraphicalEditorHost(logic);
  document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();
  const webpageItem = await wait(() => document.querySelector('[data-heading="Webpage"] > button'), 'Insert Webpage'); webpageItem.click();
  const dialog = await wait(() => [...document.querySelectorAll('[role="dialog"]')].find(node => node.textContent.includes('Insert Webpage')), 'webpage dialog');
  const titleField = dialog.querySelector('[name="title"]'); titleField.value = 'LED Controller'; titleField.dispatchEvent(new Event('input', { bubbles:true }));
  await pause(100); dialog.querySelector('form').requestSubmit();
  let web = await wait(() => [...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node => node.dataset.nvArduinoView === 'web' && node.__nvFamilyTextContext), 'inserted webpage');
  check(logic.closest('.panel-cell') !== web.closest('.panel-cell'), 'hosted sketch opens independent panels');
  const oldWidth = logic.closest('.panel-cell').getBoundingClientRect().width, oldFlex = logic.closest('.panel-cell').style.flex; window.__nvIotResizeRequest = true;
  await wait(() => window.__nvIotResizeComplete, 'native panel resize');
  check(Math.abs(logic.closest('.panel-cell').getBoundingClientRect().width - oldWidth) > 10 || logic.closest('.panel-cell').style.flex !== oldFlex, `native divider resizes panels: before=${oldWidth}/${oldFlex}, after=${logic.closest('.panel-cell').getBoundingClientRect().width}/${logic.closest('.panel-cell').style.flex}`);
  const button = (host, label) => [...host.querySelectorAll('button')].find(item => item.textContent === label);
  const pick = (host, label) => [...host.querySelectorAll('label')].find(item => item.textContent.startsWith(label)).querySelector('select');
  logic.querySelector('[aria-label="Hardware configuration"] > summary').click();
  pick(logic, 'Board').value = 'esp32-dev-module'; button(logic, 'Apply board').click();
  logic.querySelector('input[placeholder="statusLED"]').value = 'LED'; pick(logic, 'GPIO').value = '5'; pick(logic, 'Direction').value = 'output'; button(logic, 'Add pin assignment').click();
  logic.querySelector('[aria-label="Logic editor"] details > summary').click();
  logic.querySelector('[aria-label="Variable name"]').value = 'ledState'; logic.querySelector('[aria-label="Web access"]').value = 'read'; button(logic, 'Add Boolean variable').click();
  logic.querySelector('[aria-label="Hardware configuration"] > summary').click();
  logic.querySelector('[aria-label="Logic editor"] details > summary').click();
  const page = web.querySelector('[aria-label="Web page editor"]');
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('LED Controller'), 'page projection');
  window.__nvActivateGraphicalEditorHost(web);
  [...page.querySelectorAll('label')].find(item => item.textContent.startsWith('Text to insert')).querySelector('input').value = 'LED controls';
  button(page, 'Add heading').click();
  await wait(() => page.querySelector('iframe')?.contentDocument?.body?.textContent.includes('LED controls'), 'inserted webpage heading');
  window.__nvActivateGraphicalEditorHost(web);
  async function insert(name) {
    window.__nvActivateGraphicalEditorHost(web);
    const menu = await wait(() => document.querySelector('#global-toolbar [data-heading="Insert"] > button'), 'Insert menu'); menu.click();
    const item = await wait(() => document.querySelector(`[data-heading="${name}"] > button`), name + ' menu'); check(!item.disabled, name + ' enabled'); item.click(); await pause(100);
  }
  page.querySelector('[aria-label="Component label"]').value = 'LED Status'; page.querySelector('[aria-label="Element ID"]').value = 'ledStatus'; await insert('Variable Display');
  const binding = await wait(() => page.querySelector('[aria-label="Variable for LED Status"]'), 'display variable selector'); binding.focus(); binding.value = [...binding.options].find(item => item.textContent === 'ledState').value; binding.dispatchEvent(new Event('change', { bubbles:true }));
  try { await wait(() => page.querySelector('[aria-label="Variable for LED Status"]')?.selectedOptions[0]?.textContent === 'ledState', 'first display binding persisted'); }
  catch(error) { throw Error(`${error.message}; status=${[...web.querySelectorAll('[role=status]')].map(node=>node.textContent).join('|')}; active=${web.__nvFamilyTextContext.isActive()}`); }
  page.querySelector('[aria-label="Component label"]').value = 'LED mirror'; page.querySelector('[aria-label="Element ID"]').value = 'ledMirror'; await insert('Variable Display');
  const mirrorBinding = await wait(() => page.querySelector('[aria-label="Variable for LED mirror"]'), 'second display variable selector'); mirrorBinding.value = [...mirrorBinding.options].find(item => item.textContent === 'ledState').value; mirrorBinding.dispatchEvent(new Event('change', { bubbles:true }));
  try { await wait(() => page.querySelector('[aria-label="Variable for LED mirror"]')?.selectedOptions[0]?.textContent === 'ledState', 'second display binding persisted'); }
  catch(error) { throw Error(`${error.message}; status=${[...web.querySelectorAll('[role=status]')].map(node=>node.textContent).join('|')}; active=${web.__nvFamilyTextContext.isActive()}`); }
  await wait(() => page.querySelector('iframe')?.contentDocument?.querySelector('#ledMirror'), 'second display in page');
  page.querySelector('iframe').contentDocument.querySelector('#ledMirror').click();
  page.querySelector('[aria-label="Update interval milliseconds"]').value = '60000'; button(page, 'Apply element properties').click();
  page.querySelector('[aria-label="Component label"]').value = 'Toggle LED'; page.querySelector('[aria-label="Element ID"]').value = 'toggleButton'; await insert('Button');
  await wait(() => page.querySelector('iframe')?.contentDocument?.querySelector('#toggleButton'), 'actual button');
  page.querySelector('iframe').contentDocument.querySelector('#toggleButton').click();
  check(page.querySelector('[aria-label="Selected webpage element"]').textContent.includes('Selected: button'), 'button can be selected in design mode');
  page.querySelector('[aria-label="Selected element text"]').value = 'Toggle LED'; button(page, 'Update selected text').click();
  page.querySelector('iframe').contentDocument.querySelector('#ledStatus').click();
  page.querySelector('[aria-label="Boolean true text"]').value = 'ON'; page.querySelector('[aria-label="Boolean false text"]').value = 'OFF';
  page.querySelector('[aria-label="Update interval milliseconds"]').value = '500'; page.querySelector('[aria-label="Selected element styling"]').value = 'font-weight: bold';
  button(page, 'Apply element properties').click();
  await wait(() => page.querySelector('iframe')?.contentDocument?.querySelector('#ledStatus')?.getAttribute('data-nv-iot-true') === 'ON', 'saved display properties');
  window.__nvActivateGraphicalEditorHost(logic);
  const viewport = await wait(() => logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'), 'Blockly workspace');
  const blockly = viewport.__nvBlocklyWorkspace;
  let mouseSequence = 0;
  const mouse = async (from, to = from) => { const sequence = ++mouseSequence; window.__nvBlocklyMouseRequest = { sequence, x:from.x, y:from.y, tx:to.x, ty:to.y }; await wait(() => window.__nvBlocklyMouseComplete === sequence, 'native Blockly mouse'); await pause(250); };
  const middle = node => { const r=node.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; };
  // Make room for the event handlers beside the reconstructed setup and loop.
  for (const type of ['nv_proc_setup','nv_proc_loop']) {
    const root=blockly.getTopBlocks(false).find(block=>block.type===type), box=root.getSvgRoot().getBoundingClientRect(), area=viewport.getBoundingClientRect();
    await mouse({x:box.x+18,y:box.y+14}, {x:area.x+650,y:box.y+14});
  }
  const category=async name=>{window.__nvActivateGraphicalEditorHost(logic);document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();(await wait(()=>document.querySelector('[data-heading="Logic Blocks"] > button'),'Logic Blocks menu')).click();(await wait(()=>document.querySelector(`[data-heading="${name}"] > button`),'category '+name)).click();await pause(100);};
  const add = async (categoryName, type, x, y) => {
    await category(categoryName);
    const block = await wait(() => blockly.getFlyout().getWorkspace().getTopBlocks(false).find(b => b.type === type), `flyout ${type}`);
    const r = viewport.getBoundingClientRect(); await mouse(middle(block.getSvgRoot()), { x:r.x+x, y:r.y+y });
    return await wait(() => blockly.getAllBlocks(false).find(b => b.type === type), `created ${type}`);
  };
  const choose = async (block, value) => {
    await mouse(middle(block.getField('REF').getSvgRoot()));
    const menu = await wait(() => [...document.querySelectorAll('.blocklyMenuItem')].find(item => item.textContent.trim() === value), `dropdown ${value}`); await mouse(middle(menu));
  };
  const connect = async (parent, input, child) => {
    const target = parent.getInput(input).connection, source = child.previousConnection || child.outputConnection;
    const transform = blockly.getCanvas().getScreenCTM();
    const point = p => { const v = new DOMPoint(p.x,p.y).matrixTransform(transform); return {x:v.x,y:v.y}; };
    const a=point(source), b=point(target), start=middle(child.getSvgRoot());
    await mouse(start, {x:start.x+b.x-a.x, y:start.y+b.y-a.y});
    await wait(() => parent.getInputTargetBlock(input) === child, `snap ${child.type} into ${parent.type}`);
  };
  let clickEvent = await add('Events','nv_button_clicked',220,100); await choose(clickEvent,'Toggle LED');
  try { await wait(()=>logic.querySelector('textarea').value.includes('@nodevision-iot-v4'),'recursive event document'); }
  catch (error) { throw Error(`${error.message}; status=${[...logic.querySelectorAll('[role=status]')].map(node=>node.textContent).join('|')}; blocks=${blockly.getTopBlocks(false).map(block=>block.type).join(',')}; event=${JSON.stringify(clickEvent.getFieldValue('REF'))}; bindings=${[...page.querySelectorAll('select[aria-label^="Variable for"]')].map(node=>`${node.getAttribute('aria-label')}:${node.value}`).join('|')}`); }
  clickEvent=await wait(()=>blockly.getTopBlocks(false).find(block=>block.type==='nv_button_clicked'),'reprojected event');
  const toggle = await add('Variables','nv_proc_toggle_boolean',310,200); await choose(toggle,'ledState'); await connect(clickEvent,'DO',toggle);
  const changed = await add('Events','nv_variable_changed',230,330); await choose(changed,'ledState');
  const write = await add('GPIO','nv_proc_digital_write',340,450); await connect(changed,'DO',write);
  const read = await add('Variables','nv_proc_get_boolean',390,570); await choose(read,'ledState'); await connect(write,'VALUE',read);
  await wait(() => logic.querySelector('textarea').value.includes('@nodevision-iot-v4'), 'recursive Blockly program saved in source');
  const beforeUndo = logic.querySelector('textarea').value;
  await mouse(middle(read.getSvgRoot()));
  window.__nvBlocklyKeyRequest = { sequence:1, redo:false }; await wait(() => window.__nvBlocklyKeyComplete === 1, 'native undo shortcut'); await pause(100); check(logic.querySelector('textarea').value !== beforeUndo, 'Blockly shortcut participates in document undo');
  window.__nvBlocklyKeyRequest = { sequence:2, redo:true }; await wait(() => window.__nvBlocklyKeyComplete === 2, 'native redo shortcut'); await pause(100); check(logic.querySelector('textarea').value === beforeUndo, 'Blockly shortcut restores document redo');
  await capture('blockly-and-designed-page');
  await capture('blockly-project-d');
  const rename = logic.querySelector('[aria-label="Rename ledState"]'); rename.value = 'ledPower'; button(logic, 'Update ledState').click();
  await wait(() => viewport.textContent.includes('ledPower'), 'renamed variable updates Blockly labels');
  check(page.querySelector('[aria-label="Variable for LED Status"]').selectedOptions[0].textContent === 'ledPower', `variable rename preserves display binding: select=${page.querySelector('[aria-label="Variable for LED Status"]').selectedOptions[0]?.textContent}, active=${logic.__nvFamilyTextContext.isActive()}, status=${logic.querySelector('[aria-label="Logic editor"] [role=status]')?.textContent}`);
  logic.querySelector('[aria-label="Rename ledPower"]').value = 'ledState'; button(logic, 'Update ledPower').click();
  await wait(()=>logic.querySelector('[aria-label="Rename ledState"]'),'restored variable name');
  check(logic.querySelector('textarea').value.includes('id="toggleButton"') && logic.querySelector('textarea').value.includes('@nodevision-iot-v4'), 'controls and logic are in shared source');
  window.__nvActivateGraphicalEditorHost(logic);
  const conflictButton = await wait(() => button(logic, 'Remove handwritten GPIO write'), 'GPIO conflict control');
  check(logic.querySelector('[aria-label="Handwritten GPIO conflicts"]').textContent.includes('digitalWrite(5, HIGH)'), 'handwritten conflict identified');
  conflictButton.click();
  check(!logic.querySelector('textarea').value.includes('digitalWrite(5, HIGH)'), 'explicit graphical removal');
  check(await window.saveCurrentFile(), 'save configured workflow');
  async function simulate() {
    window.__nvActivateGraphicalEditorHost(logic);
    const runMenu = await wait(() => document.querySelector('#global-toolbar [data-heading="Run"] > button'), 'Run menu'); runMenu.click();
    const run = await wait(() => document.querySelector('[data-heading="Run IoT Simulation"] > button'), 'Run simulation'); run.click();
    const sim = logic.querySelector('[aria-label="Simulation"]'); await pause(100); check(!sim.textContent.includes('Cannot run:'), sim.textContent); await wait(() => sim.textContent.includes('Simulation: running'), 'running');
    check(sim.textContent.includes('Wi-Fi:'), 'procedural and event runtime share simulated state');
    const pageView = await wait(() => web.querySelector('iframe')?.contentDocument?.querySelector('#toggleButton'), 'projected button');
    const status = () => web.querySelector('iframe').contentDocument.querySelector('#ledStatus').textContent;
    check(!pageView.disabled && status() === 'OFF', 'actual page starts off');
    await capture('simulation-off');
    pageView.scrollIntoView({ block:'center', inline:'center' }); web.querySelector('iframe').scrollIntoView({ block:'center', inline:'center' }); await pause(100);
    const firstClick = (window.__nvIotWebButtonRequest || 0) + 1; window.__nvIotWebButtonRequest = firstClick; await wait(() => window.__nvIotWebButtonComplete === firstClick, 'native webpage click'); await wait(() => status() === 'ON' && web.querySelector('iframe').contentDocument.querySelector('#ledMirror').textContent === 'ON' && sim.textContent.includes('ledState: true') && sim.textContent.includes('LED (GPIO 5, output): HIGH'), 'actual button turns on both displays, variable and GPIO');
    await capture('simulation-on');
    const secondClick = firstClick + 1; window.__nvIotWebButtonRequest = secondClick; await wait(() => window.__nvIotWebButtonComplete === secondClick, 'second native webpage click'); await wait(() => status() === 'OFF' && sim.textContent.includes('ledState: false') && sim.textContent.includes('LED (GPIO 5, output): LOW'), 'actual button turns everything off');
    check(!logic.__nvFamilyTextContext.isDirty(), 'runtime state does not dirty source');
    window.__nvActivateGraphicalEditorHost(logic); document.querySelector('#global-toolbar [data-heading="Run"] > button').click();
    const stop = await wait(() => document.querySelector('[data-heading="Stop IoT Simulation"] > button'), 'Stop simulation menu'); stop.click();
    await wait(() => sim.textContent.includes('Simulation: stopped'), 'simulation stopped');
    check(button(web, 'Design mode').getAttribute('aria-pressed') === 'true', 'stop restores design mode');
  }
  await simulate();
  window.__nvActivateGraphicalEditorHost(logic);
  button(logic, 'Generate firmware…').click();
  const authDialog = await wait(() => [...document.querySelectorAll('[role="dialog"]')].find(node => node.textContent.includes('Generate ESP32 Firmware')), 'firmware credentials');
  check(authDialog.textContent.includes('delay(100) can delay webpage requests'), 'generation warns about the blocking handwritten delay');
  const setAuth = (name, value) => { const input=authDialog.querySelector(`[name="${name}"]`); input.value=value; input.dispatchEvent(new Event('input', {bubbles:true})); };
  setAuth('username','wokwi'); setAuth('password','simulation-only');
  await pause(100); authDialog.querySelector('form').requestSubmit();
  await wait(() => logic.querySelector('textarea').value.includes('nv_fw_dispatch'), 'generated controller');
  check(logic.querySelector('textarea').value.includes('WiFi.begin("Wokwi-GUEST", "", 6)'), 'existing Wi-Fi preserved');
  check(await window.saveCurrentFile(), 'save generated firmware');
  const buttonId = web.querySelector('iframe').contentDocument.querySelector('#toggleButton').getAttribute('data-nv-iot-widget');
  const sourceBuffer = logic.querySelector('textarea'); sourceBuffer.value = sourceBuffer.value.replace(`data-nv-iot-widget="${buttonId}"`, ''); sourceBuffer.dispatchEvent(new Event('input', { bubbles:true }));
  button(logic, 'Run simulation').click();
  check(logic.querySelector('[aria-label="Simulation"]').textContent.includes('missing'), 'broken webpage binding prevents simulation');
  button(logic, 'Undo').click(); check(!logic.__nvFamilyTextContext.isDirty(), 'undo restores the saved binding');
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  logic = await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'reopened logic');
  web = await wait(() => [...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node => node.dataset.nvArduinoView === 'web' && node.__nvFamilyTextContext), 'reopened webpage');
  await wait(() => web.querySelector('iframe')?.contentDocument?.querySelector('#toggleButton'), 'reopened actual button');
  await simulate();
  window.__nvActivateGraphicalEditorHost(web);
  button(web, 'Remove Toggle LED').click();
  check(web.textContent.includes('Remove the Button Clicked block reference first'), 'referenced button removal is refused');
  button(web, 'Remove LED Status').click();
  check(!web.querySelector('textarea').value.includes('id="ledStatus"') && !web.querySelector('textarea').value.includes('LED Status: '), 'removing display removes its labelled element');
  button(web, 'Undo').click(); check(!web.__nvFamilyTextContext.isDirty() && web.querySelector('textarea').value.includes('id="ledStatus"'), 'undo restores removed display');
  const sourceMenu = document.querySelector('#global-toolbar [data-heading="Edit"] > button'); sourceMenu.click();
  const sourceItem = await wait(() => document.querySelector('[data-heading="Arduino Source Editor"] > button'), 'source menu'); sourceItem.click();
  const sourceHost = await wait(() => [...document.querySelectorAll('[data-nv-arduino-view="source"]')].find(node => node.querySelector('.monaco-editor-container')?.__nvArduinoMonaco), 'Monaco source');
  const sourceEditor = sourceHost.querySelector('.monaco-editor-container').__nvArduinoMonaco;
  check(sourceEditor.getValue().includes('nv_fw_dispatch'), 'generated source is visible in Monaco');
  sourceEditor.revealLineInCenter(sourceEditor.getModel().getPositionAt(sourceEditor.getValue().indexOf('nv_fw_dispatch')).lineNumber);
  await pause(100);
  await capture('generated-source');
  const { fetchArrayBuffer } = await import('/PanelInstances/EditorPanels/GraphicalEditors/FamilyEditorCommon.mjs');
  const savedSource = new TextDecoder().decode(await fetchArrayBuffer(created.path));
  check(savedSource.includes('nv_fw_dispatch') && savedSource.includes('data-nv-iot-widget'), 'saved sketch contains generated controller and graphical bindings');
  const migratedSource = logic.querySelector('textarea');
  migratedSource.value = window.__nvOldGraphSource; migratedSource.dispatchEvent(new Event('input', { bubbles:true }));
  const migratedWorkspace = logic.querySelector('[aria-label="Blockly workspace"]').__nvBlocklyWorkspace;
  await wait(() => migratedWorkspace.getAllBlocks(false).some(b => b.type === 'nv_read_variable'), 'existing graph projected into Blockly');
  check(migratedSource.value === window.__nvOldGraphSource, 'opening old graph does not rewrite its source');
  const migratedEvent = migratedWorkspace.getAllBlocks(false).find(b => b.type === 'nv_variable_changed');
  check(migratedEvent?.getInputTargetBlock('DO')?.getInputTargetBlock('VALUE')?.type === 'nv_read_variable', 'event value connection migrated into typed socket');
  return { generatedSource:savedSource, ok:true, checks:['authenticated handwritten Wi-Fi sketch', 'Insert Webpage and controls', 'native Blockly toolbox drags, dropdown selection and snapping', 'two displays and LED simulation', 'explicit handwritten GPIO conflict removal', 'firmware generation and Monaco inspection', 'save, reopen and repeat simulation', 'existing graph projects without source changes'] };
})()
