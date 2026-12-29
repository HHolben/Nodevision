// Source-preserving IoT configuration editor, using the shared revision-aware text session.
import { createBaseLayout, fetchArrayBuffer } from './FamilyEditorCommon.mjs';
import { createArduinoDocumentSession } from './ArduinoDocumentSession.mjs';
import { mountArduinoMonaco } from './ArduinoMonacoEditor.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { showTemplateFormDialog } from '/TemplateSystem/TemplateFormDialog.mjs';
import { mountIoTWebPagePanel } from './IoTWebPagePanel.mjs';
import { mountIoTLogicPanel } from './IoTLogicPanel.mjs';
import { upgradeIoTDocument } from './IoTLogic.mjs';
import { iotWebBindingDiagnostics } from './IoTWebBindings.mjs';
import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
import { prepareIoTGpioGeneration } from './IoTGenerate.mjs';
import { documentRevision } from '/utils/documentRevision.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { insertArduinoWebpage, recognizeArduinoWebpages, inspectArduinoWebController } from './ArduinoWebResources.mjs';
import { prepareIoTWebGeneration } from './IoTWebIntegration.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { analyzeArduinoProceduralReferences } from './ArduinoProceduralReferences.mjs';
import { reconcileArduinoVariableEdits } from './ArduinoVariableEdits.mjs';
import { createArduinoInspector } from './ArduinoInspector.mjs';
import { synchronizeIoTFirmware } from './IoTFirmwareConsistency.mjs';
import { installArduinoWorkspaceCoordinator } from './ArduinoWorkspaceCoordinator.mjs';

function webLoopWarnings(source,variables=[]) {
  const program=recognizeArduinoProcedures(source,{variables}), warnings=[];
  if (program.errors.length) return 'The handwritten loop cannot be analyzed for web responsiveness.';
  function visit(nodes) { for (const node of nodes || []) {
    if (node.type === 'delay' && Number(node.args[0].text)>0) warnings.push(`delay(${node.args[0].text}) can delay webpage requests`);
    if (node.type === 'delayMicroseconds' && Number(node.args[0].text)>0) warnings.push(`delayMicroseconds(${node.args[0].text}) can delay webpage requests`);
    if (node.type === 'while') warnings.push('a while loop can block webpage requests');
    if (node.type === 'repeat') warnings.push('a repeat loop can delay webpage requests');
    if (node.type === 'opaque') warnings.push('a handwritten loop statement may block webpage requests');
    visit(node.body); visit(node.elseBody);
  } }
  visit(program.functions.loop?.statements);
  return [...new Set(warnings)].join('; ');
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function field(label, control) {
  const wrapper = element('label', label + ' ');
  wrapper.append(control);
  return wrapper;
}

export async function renderEditor(filePath, container, { arduinoView = 'combined' } = {}) {
  installArduinoWorkspaceCoordinator();
  window.NodevisionState = window.NodevisionState || {};
  const label = arduinoView === 'web' ? 'Graphical Editor' : arduinoView === 'source' ? 'Source Editor' : 'Logic Editor';
  const { status, body } = createBaseLayout(container, `${label} — ${filePath}`);
  const bytes = await fetchArrayBuffer(filePath);
  const source = element('textarea');
  source.setAttribute('aria-label', 'Firmware source code');
  source.spellcheck = false;
  source.value = new TextDecoder().decode(bytes);
  source.style.cssText = 'box-sizing:border-box;width:100%;min-height:300px;height:55%;font:13px/1.5 monospace;resize:vertical';
  const hardware = element('details');
  hardware.setAttribute('aria-label', 'Hardware configuration');
  hardware.style.cssText = 'margin-bottom:12px';
  const heading = element('summary', 'Hardware configuration');
  const note = element('p', 'Configure the intended board and GPIO assignments.');
  const board = element('select');
  for (const [value, label] of [['', 'No board selected'], ['esp32-dev-module', 'ESP32 Dev Module (classic ESP32)']]) {
    const option = element('option', label); option.value = value; board.append(option);
  }
  const list = element('ul');
  const name = element('input'); name.placeholder = 'statusLED'; name.maxLength = 64;
  const gpio = element('select');
  for (const number of [5, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]) {
    const option = element('option', `GPIO ${number}${number === 5 ? ' (boot strapping pin)' : number >= 34 ? ' (input only)' : ''}`); option.value = String(number); gpio.append(option);
  }
  const direction = element('select');
  for (const value of ['input', 'output']) { const option = element('option', value); option.value = value; direction.append(option); }
  const assign = element('button', 'Add pin assignment'); assign.type = 'button';
  const saveBoard = element('button', 'Apply board'); saveBoard.type = 'button';
  const message = element('div'); message.setAttribute('role', 'status');
  const gpioConflicts = element('div'); gpioConflicts.setAttribute('aria-label', 'Handwritten GPIO conflicts');
  hardware.append(heading, note, field('Board', board), saveBoard, list, field('Pin name', name), field('GPIO', gpio), field('Direction', direction), assign, gpioConflicts, message);
  const sourceHeading = element('h3', 'Source code');
  const generate = element('button', 'Generate firmware…'); generate.type = 'button';
  const generateNote = element('p', 'Web firmware generation requires explicit HTTP credentials. Credentials are stored in source and HTTP does not encrypt them; use only on a trusted network.');
  const workbench = element('div'); workbench.style.cssText = 'display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px';
  const historyBar = element('div');
  const undo = element('button', 'Undo'); undo.type = 'button';
  const redo = element('button', 'Redo'); redo.type = 'button';
  historyBar.append(undo, redo);
  const webHost = element('div'); webHost.style.cssText = 'min-width:0;flex:1 1 400px';
  const anchor = element('div'); webHost.append(anchor); workbench.append(webHost);
  body.append(historyBar, hardware, workbench, sourceHeading, generate, generateNote, source);
  if (arduinoView === 'logic') {
    body.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;gap:4px';
    workbench.style.cssText = 'display:flex;flex:1 1 auto;min-height:0;overflow:hidden';
    webHost.hidden = true;
    historyBar.hidden = true;
    generate.hidden = true;
    sourceHeading.hidden = generateNote.hidden = true;
    source.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  } else if (arduinoView === 'web') {
    hardware.hidden = sourceHeading.hidden = generate.hidden = generateNote.hidden = true;
    source.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  } else if (arduinoView === 'source') {
    hardware.hidden = workbench.hidden = generate.hidden = generateNote.hidden = true;
    source.hidden = true;
    body.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden';
  }

  let iotContext;
  const session = await createArduinoDocumentSession({ filePath, host: container, textarea: source, bytes, mode: 'IoTFirmwareEditing', onActivate() {
    if (iotContext && window.NodevisionIoTContext !== iotContext) { window.NodevisionIoTContext = iotContext; window.dispatchEvent(new Event('nv-arduino-context-changed')); }
    iotContext?.activateHtml?.();
  } });
  const inspector=createArduinoInspector({source,replace:async next=>{
    const snapshot=source.value, current=readIoTDocument(snapshot).model;
    const synchronized=current.version===4?await synchronizeIoTFirmware(snapshot,next,documentRevision):next;
    if (source.value!==snapshot) throw Error('The document changed while firmware was being synchronized; retry the edit.');
    return session.replaceFromInspector(synchronized);
  },isCurrent:()=>window.NodevisionIoTContext===iotContext && window.NodevisionState?.currentMode==='IoTFirmwareEditing'});
  const saveCopy = element('button', 'Save Copy…'); saveCopy.type = 'button';
  heading.after(saveCopy);
  saveCopy.addEventListener('click', async () => {
    const extension = filePath.toLowerCase().endsWith('.nodevision.iot.ino') ? '.nodevision.iot.ino' : filePath.toLowerCase().endsWith('.nodevision.iot.cpp') ? '.nodevision.iot.cpp' : '.ino';
    const result = await showTemplateFormDialog({ form: { fields: [] } }, {
      title: 'Save IoT Firmware Copy', description: 'Choose a new Notebook-relative path. Existing files will not be overwritten.',
      includeFilename: true, defaultFilename: filePath.slice(0, -extension.length) + ' copy' + extension, confirmText: 'Save Copy',
    });
    if (!result) return;
    try {
      if (!result.filename.toLowerCase().endsWith(extension)) throw Error(`The copy must end with ${extension}.`);
      if (!await session.saveCopy(result.filename)) throw Error('The editor is no longer active or another save is in progress.');
      status.textContent = `Saved a copy to ${result.filename}. The original editor remains open.`;
    } catch (error) { status.textContent = `Save copy failed: ${error.message}`; }
  });
  let hardwareDialog=null;
  if (arduinoView === 'logic') {
    hardwareDialog=element('dialog');hardwareDialog.setAttribute('aria-label','Arduino hardware configuration');
    hardwareDialog.style.cssText='max-width:min(40rem,90vw);max-height:85vh;overflow:auto';
    const close=element('button','Close');close.type='button';close.addEventListener('click',()=>hardwareDialog.close());
    hardware.open=true;hardwareDialog.append(hardware,close);body.append(hardwareDialog);
  }
  status.textContent = session.formatError() || 'Source loaded. Changes are saved with the document.';
  if (session.formatError()) source.readOnly = true;
  const monacoView = arduinoView === 'source' ? mountArduinoMonaco({ filePath, source, session, body, status, revealLogic, revealWeb, initialView:container.__nvArduinoRestoredSourceView }) : null;
  delete container.__nvArduinoRestoredSourceView;
  const history = action => {
    if (!session.isActive() || session.formatError()) return;
    if (!session[action]()) status.textContent = `Nothing to ${action}.`;
  };
  undo.addEventListener('click', () => history('undo'));
  redo.addEventListener('click', () => history('redo'));

  function updateSource(next) {
    if (!session.isActive()) throw Error('The owning editor is no longer active.');
    if (session.formatError()) throw Error(session.formatError());
    if (next === source.value) return;
    // Replace only the changed span: whole-text insertText corrupts redo in some browsers.
    const previous = source.value;
    let start = 0, end = previous.length, nextEnd = next.length;
    while (start < end && start < nextEnd && previous[start] === next[start]) start++;
    while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) { end--; nextEnd--; }
    const replacement = next.slice(start, nextEnd);
    const previouslyFocused = document.activeElement;
    source.focus({ preventScroll:true }); source.setSelectionRange(start, end);
    let fired = false;
    const mark = () => { fired = true; };
    source.addEventListener('input', mark, { once: true });
    const inserted = document.execCommand?.('insertText', false, replacement);
    source.removeEventListener('input', mark);
    // Chromium can report success without changing the textarea or emitting an
    // input event after a Blockly drag. In that case use the same range edit
    // fallback as a rejected command; the document session records its input.
    if (!inserted || (!fired && source.value === previous)) source.setRangeText(replacement, start, end, 'end');
    if (!fired) source.dispatchEvent(new Event('input', { bubbles: true }));
    if (previouslyFocused?.isConnected && previouslyFocused !== source) previouslyFocused.focus?.({ preventScroll:true });
  }
  async function apply(change) {
    try {
      if (session.formatError()) throw Error(session.formatError());
      const snapshot=source.value, { model } = readIoTDocument(snapshot);
      change(model);
      const proposed=writeIoTDocument(snapshot, model), next=model.version===4?await synchronizeIoTFirmware(snapshot,proposed,documentRevision):proposed;
      if (source.value!==snapshot) throw Error('The document changed while firmware was being synchronized; retry the edit.');
      updateSource(next);
      refresh();
      message.textContent = 'Configuration updated in source. Save the document to keep it.';
    } catch (error) { message.textContent = error.message; }
  }
  function refresh() {
    list.replaceChildren();
    gpioConflicts.replaceChildren();
    try {
      const { model } = readIoTDocument(source.value);
      board.value = model.board || '';
      for (const pin of model.pins) {
        const item = element('li', `${pin.name}: GPIO ${pin.gpio} — ${pin.direction} `);
        const remove = element('button', `Remove ${pin.name}`); remove.type = 'button';
        remove.addEventListener('click', () => apply(current => {
          if (current.version >= 2 && (current.blocks || []).some(block => block.pin === pin.name)) throw Error(`${pin.name} is used by a logic block; remove that reference first.`);
          current.pins = current.pins.filter(entry => entry.name !== pin.name);
        }));
        item.append(remove); list.append(item);
      }
      saveBoard.disabled = assign.disabled = Boolean(session.formatError());
      if (model.version >= 2 && model.pins.length && !source.value.includes('@nv-fw-hook')) {
        try {
          const server = recognizeArduinoWebpages(source.value).resources.flatMap(page => page.routes)[0]?.server;
          if (server) for (const conflict of inspectArduinoWebController(source.value, model, server,analyzeArduinoProceduralReferences(source.value,model)).conflicts) {
            const row = element('div', `GPIO ${conflict.pin}: ${conflict.text} `);
            if (conflict.removable) {
              const remove = element('button', 'Remove handwritten GPIO write'); remove.type = 'button';
              remove.addEventListener('click', () => {
                if (source.value.slice(conflict.start, conflict.end) !== conflict.text) { message.textContent = 'Source changed; review the GPIO conflict again.'; return; }
                updateSource(source.value.slice(0, conflict.start) + source.value.slice(conflict.end));
              });
              row.append(remove);
            } else row.append('Remove this unsupported statement in the Source Editor.');
            gpioConflicts.append(row);
          }
        } catch { /* Generation reports unsupported source when requested. */ }
      }
      message.textContent = '';
    } catch (error) {
      saveBoard.disabled = assign.disabled = true;
      message.textContent = error.message;
    }
  }
  saveBoard.addEventListener('click', () => apply(model => { model.board = board.value || null; }));
  assign.addEventListener('click', () => apply(model => { model.pins.push({ name: name.value.trim(), gpio: Number(gpio.value), direction: direction.value }); }));
  const applyGraph = change => {
    if (session.formatError()) throw Error(session.formatError());
    const loaded=readIoTDocument(source.value).model, model=loaded.version===4?loaded:upgradeIoTDocument(loaded), previous=structuredClone(model);
    change(model);
    const snapshot=source.value, proposed=reconcileArduinoVariableEdits(snapshot,previous,model);
    if (model.version!==4) {updateSource(proposed);return;}
    return synchronizeIoTFirmware(snapshot,proposed,documentRevision).then(next=>{
      if (source.value!==snapshot) throw Error('The document changed while firmware was being synchronized; retry the edit.');
      updateSource(next);
    }).catch(error=>{status.textContent=error.message;});
  };
  generate.addEventListener('click', async () => {
    const snapshot = source.value;
    try {
      const model = readIoTDocument(snapshot).model;
      if (![2,3,4].includes(model.version)) throw Error('Create graphical variables and logic first.');
      let next;
      if (model.widgets.some(widget => ['button','display'].includes(widget.type))) {
        const loopWarning=webLoopWarnings(snapshot,model.variables);
        const credentials = await showTemplateFormDialog({ form:{ fields:[
          { name:'username', label:'HTTP username', required:true },
          { name:'password', label:'HTTP password (at least 8 characters)', type:'password', required:true },
        ] } }, { title:'Generate ESP32 Firmware', description:`Credentials are written into the sketch. HTTP Basic authentication is not encrypted; use a trusted network or an authenticated encrypted gateway. Wokwi credentials should be used only for development.${loopWarning ? ` Loop warning: ${loopWarning}.` : ''}`, confirmText:'Generate' });
        if (!credentials) return;
        next = await prepareIoTWebGeneration(snapshot, model, credentials.values, documentRevision);
      } else {
        const result = await prepareIoTGpioGeneration(snapshot, model, documentRevision);
        if (result.conflict && !await confirmWorkspace('The generated region was edited manually. Replace it with generated GPIO code?')) return;
        next = result.source;
      }
      if (source.value !== snapshot) throw Error('The document changed while generation was pending; try again.');
      updateSource(next);
      status.textContent = model.widgets.some(widget => ['button','display'].includes(widget.type)) ? 'Firmware generated. Review the source and save the document.' : 'GPIO-only source generated. Review the source and save the document.';
    } catch (error) { status.textContent = `Generation failed: ${error.message}`; }
  });
  async function revealLogic(offset) {
    const result=await dispatchNodevisionCommand('arduino.openLogic');
    if(result?.ok===false){status.textContent=result.reason || 'Logic Editor is unavailable.';return false;}
    let workspace;
    for(let attempt=0;attempt<100&&!workspace;attempt++) {
      workspace=[...document.querySelectorAll('[data-nv-arduino-view="logic"]')].find(node=>node.dataset.nvGraphicalEditorPath===filePath)?.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace;
      if(!workspace)await new Promise(resolve=>setTimeout(resolve,50));
    }
    if(!workspace){status.textContent='The Logic Editor did not finish opening.';return false;}
    const candidates=workspace.getAllBlocks(false).flatMap(block=>{
      try {const range=JSON.parse(block.data || '{}').procedure;return range && Number.isInteger(range.start) && Number.isInteger(range.end) && range.start<=offset && offset<range.end ? [{block,range}] : [];}
      catch{return [];}
    }).sort((a,b)=>(a.range.end-a.range.start)-(b.range.end-b.range.start));
    if(!candidates.length){status.textContent='No mapped Blockly statement contains the source cursor.';return false;}
    if(candidates[1] && candidates[0].range.start===candidates[1].range.start && candidates[0].range.end===candidates[1].range.end){status.textContent='The source cursor has multiple Blockly mappings.';return false;}
    candidates[0].block.select();workspace.centerOnBlock(candidates[0].block.id);return true;
  }
  async function revealWeb(offset) {
    const snapshot=source.value,result=await dispatchNodevisionCommand('arduino.openWeb');
    if(result?.ok===false){status.textContent=result.reason || 'Webpage Editor is unavailable.';return false;}
    const target=session.getWeb();
    if (!target || source.value!==snapshot) {status.textContent='The webpage or source changed; try navigation again.';return false;}
    try {await target.revealSourceOffset(offset);return true;}
    catch(error){status.textContent=error.message;return false;}
  }
  async function revealButtonEvent(id) {
    const snapshot=source.value,result=await dispatchNodevisionCommand('arduino.openLogic');
    if(result?.ok===false)throw Error(result.reason || 'Logic Editor is unavailable.');
    if(source.value!==snapshot)throw Error('The document changed during navigation; try again.');
    const target=session.getLogic();if(!target)throw Error('Logic Editor is unavailable.');
    return target.revealButtonEvent(id);
  }
  async function revealWebWidget(id) {
    try {const snapshot=source.value,result=await dispatchNodevisionCommand('arduino.openWeb');
      if(result?.ok===false)throw Error(result.reason || 'Webpage Editor is unavailable.');
      if(source.value!==snapshot)throw Error('The document changed during navigation; try again.');
      const target=session.getWeb();if(!target)throw Error('Webpage Editor is unavailable.');
      return await target.revealWidget(id);
    } catch(error){status.textContent=error.message;return false;}
  }
  async function revealSource(start, end) {
    const result = await dispatchNodevisionCommand('arduino.openSource');
    if (result?.ok === false) { status.textContent = result.reason || 'Source Editor is unavailable.'; return; }
    let editor;
    for (let attempt=0;attempt<100 && !editor;attempt++) {
      editor=[...document.querySelectorAll('[data-nv-arduino-view="source"]')].find(node => node.dataset.nvGraphicalEditorPath === filePath)?.querySelector('.monaco-editor-container')?.__nvArduinoMonaco;
      if (!editor) await new Promise(resolve=>setTimeout(resolve,50));
    }
    if (!editor) { status.textContent='The Source Editor did not finish opening. Please try again.'; return; }
    const a=editor.getModel().getPositionAt(start), b=editor.getModel().getPositionAt(end);
    editor.setSelection({ startLineNumber:a.lineNumber, startColumn:a.column, endLineNumber:b.lineNumber, endColumn:b.column });
    editor.revealLineInCenter(a.lineNumber); editor.focus();
  }
  const web = arduinoView === 'logic' || arduinoView === 'source' ? null : mountIoTWebPagePanel({ before: anchor, source, updateSource, applyGraph, session, filePath, revealSource, revealButtonEvent, initialView:container.__nvArduinoRestoredWebView, hideWhenEmpty: arduinoView === 'combined' && !/\.nodevision\.iot\.(?:ino|cpp)$/i.test(filePath) });
  delete container.__nvArduinoRestoredWebView;
  if (web) session.setWeb(web);
  const unsubscribeSimulation = web ? session.subscribeSimulation((...args) => web.setSimulation(...args)) : () => {};
  const logic = arduinoView === 'web' || arduinoView === 'source' ? null : mountIoTLogicPanel({ host:workbench, source, apply:applyGraph, updateSource,
    commitProgram:(text,previous,next)=>updateSource(reconcileArduinoVariableEdits(text,previous,next)),
    prepareProgram:(snapshot,text,previous,next)=>synchronizeIoTFirmware(snapshot,reconcileArduinoVariableEdits(text,previous,next),documentRevision),
    onBlockSelected:block=>inspector.selectBlock(block?.toString?.() || block?.type || ''), revealSource, revealWebWidget, undo:() => history('undo'), redo:() => history('redo'), additionalDiagnostics:model => iotWebBindingDiagnostics(source.value, model), beforeStart:() => session.prepareLogic(logic), onSimulation:(...args) => session.publishSimulation(...args), compact:arduinoView==='logic' });
  if (logic) session.setLogic(logic);
  workbench.append(webHost);
  iotContext = {
    layers:web?.layers || inspector.layers, properties:web?.properties || inspector.properties, activateHtml:()=>web?.activate(),
    isActive:session.isActive,
    async insertWebpage() {
      const before = source.value;
      const result = await showTemplateFormDialog({ form:{ fields:[
        { name:'name', label:'Webpage name (C++ identifier)', defaultValue:'devicePage', required:true },
        { name:'route', label:'HTTP route', defaultValue:'/', required:true },
        { name:'title', label:'Page title', defaultValue:'Device', required:true },
        { name:'port', label:'Server port', type:'number', defaultValue:'80', required:true },
        { name:'server', label:'Web server identifier', defaultValue:'server', required:true },
        { name:'network', label:'Network configuration', type:'select', defaultValue:'existing', options:[
          { value:'existing', label:'Use existing Wi-Fi initialization' },
          { value:'wokwi', label:'Wokwi development network' },
        ] },
      ] } }, { title:'Insert Webpage', description:'The page is added only when the sketch can be integrated safely. Wokwi networking is for simulation.', confirmText:'Insert' });
      if (!result) return false;
      try {
        if (source.value !== before) throw Error('The sketch changed while the dialog was open. Reopen the dialog and try again.');
        updateSource(insertArduinoWebpage(before, result.values));
        status.textContent = 'Webpage inserted. Save the document to keep it.';
        const opened = await dispatchNodevisionCommand('arduino.openWeb');
        if (opened?.ok === false) status.textContent = `Webpage inserted; open the graphical view manually: ${opened.reason || 'view unavailable'}`;
        return true;
      } catch (error) { status.textContent = `Webpage insertion failed: ${error.message}`; return false; }
    },
    run:() => session.getLogic()?.start() || false, pause:() => session.getLogic()?.pause() || false, step:() => session.getLogic()?.step() || false,
    stop:() => session.getLogic()?.stop() || false, reset:() => session.getLogic()?.reset() || false,
    verify:() => session.getLogic()?.verify() || false, preview:() => web?.preview() || false,
    canInsert:Boolean(web), canInsertLogic:Boolean(logic), insertHtmlForm:kind => web?.insertHtmlForm(kind) || false, getHtmlEditorRoot:() => web?.getHtmlEditorRoot() || null, insertButton:() => web?.insertButton() || false, insertDisplay:() => web?.insertDisplay() || false, insertNumberInput:()=>web?.insertNumberInput() || false, insertSlider:()=>web?.insertSlider() || false,
    getLogicCategories:()=>logic?.getLogicCategories() || [],
    openLogicCategory:(name,panel)=>Boolean(logic?.openLogicCategory(name,panel)),
    handleToolbarAction(key, item) {
      if(this.isActive() && key==='iotShowLogicCategory') return this.openLogicCategory(item?.logicCategory);
      if (this.isActive() && key==='iotGenerateFirmware') { generate.click(); return true; }
      if (this.isActive() && key==='iotSaveCopy') { saveCopy.click(); return true; }
      if (this.isActive() && (key==='iotUndo' || key==='iotRedo')) { history(key==='iotUndo'?'undo':'redo'); return true; }
      if (this.isActive() && logic) {
        if (key==='iotBoardConfiguration' || key==='iotGpioConfiguration') { if (hardwareDialog && !hardwareDialog.open) hardwareDialog.showModal(); (key==='iotBoardConfiguration'?board:name).focus(); return true; }
        if (key==='iotVariableConfiguration' || key==='iotSimulationDetails') return logic.showConfiguration();
        const viewActions={iotFitBlocks:'fit',iotFitSelection:'fitSelection',iotResetView:'reset',iotArrangeBlocks:'arrange',iotCenterBlock:'center'};
        if (viewActions[key]) return logic.workspaceAction(viewActions[key]);
      }
      const formats={insertBold:'b',insertItalics:'i',insertUnderline:'u',insertStrikethrough:'s'};
      if(this.isActive() && web && formats[key]) { web.formatSelection(formats[key]); return true; }
      if(this.isActive() && web && key==='insertImage') { web.openImageDialog().catch(error=>{status.textContent=error.message;}); return true; }
      const commands = { iotRun:'iot.run', iotPause:'iot.pause', iotStep:'iot.step', iotStop:'iot.stop', iotReset:'iot.reset', iotPreview:'iot.preview', iotVerify:'iot.verify', iotLayers:'arduino.openLayers', iotProperties:'arduino.openProperties', iotInsertWebpage:'iot.insertWebpage', iotInsertButton:'iot.insertButton', iotInsertDisplay:'iot.insertDisplay', iotInsertNumberInput:'iot.insertNumberInput', iotInsertSlider:'iot.insertSlider' };
      if (!this.isActive() || !commands[key]) return false;
      dispatchNodevisionCommand(commands[key]).catch(error => { status.textContent = error.message; });
      return true;
    },
  };
  if (session.isActive()) { window.NodevisionIoTContext = iotContext; window.dispatchEvent(new Event('nv-arduino-context-changed')); session.activate(); }
  source.addEventListener('input', () => { logic?.stopForEdit(); refresh(); web?.refresh(); logic?.refresh(); });
  refresh();
  return { ...session, destroy() { if (window.NodevisionIoTContext === iotContext) { window.NodevisionIoTContext = null; window.dispatchEvent(new Event('nv-arduino-context-changed')); } inspector.destroy(); monacoView?.destroy(); unsubscribeSimulation(); if (logic) { session.clearLogic(logic); logic.destroy(); } if(web){session.clearWeb(web);web.destroy();} session.destroy(); } };
}
