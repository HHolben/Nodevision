// Source-preserving IoT configuration editor, using the shared revision-aware text session.
import { createBaseLayout, fetchArrayBuffer, ensureNodevisionState, resetEditorHooks } from './FamilyEditorCommon.mjs';
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { showTemplateFormDialog } from '/TemplateSystem/TemplateFormDialog.mjs';
import { mountIoTWebPagePanel } from './IoTWebPagePanel.mjs';
import { mountIoTLogicPanel } from './IoTLogicPanel.mjs';
import { upgradeIoTDocument } from './IoTLogic.mjs';
import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
import { prepareIoTGpioGeneration } from './IoTGenerate.mjs';
import { documentRevision } from '/utils/documentRevision.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';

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

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState('IoTFirmwareEditing');
  const { status, body } = createBaseLayout(container, `IoT Firmware — ${filePath}`);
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
  const note = element('p', 'Configure the intended board and GPIO assignments. This configuration does not yet generate firmware or access a device.');
  const board = element('select');
  for (const [value, label] of [['', 'No board selected'], ['esp32-dev-module', 'ESP32 Dev Module (classic ESP32)']]) {
    const option = element('option', label); option.value = value; board.append(option);
  }
  const list = element('ul');
  const name = element('input'); name.placeholder = 'statusLED'; name.maxLength = 64;
  const gpio = element('select');
  for (const number of [16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]) {
    const option = element('option', `GPIO ${number}${number >= 34 ? ' (input only)' : ''}`); option.value = String(number); gpio.append(option);
  }
  const direction = element('select');
  for (const value of ['input', 'output']) { const option = element('option', value); option.value = value; direction.append(option); }
  const assign = element('button', 'Add pin assignment'); assign.type = 'button';
  const saveBoard = element('button', 'Apply board'); saveBoard.type = 'button';
  const message = element('div'); message.setAttribute('role', 'status');
  hardware.append(heading, note, field('Board', board), saveBoard, list, field('Pin name', name), field('GPIO', gpio), field('Direction', direction), assign, message);
  const sourceHeading = element('h3', 'Source code');
  const generate = element('button', 'Generate GPIO-only source…'); generate.type = 'button';
  const generateNote = element('p', 'GPIO-only generation does not host the webpage or generate network bindings. It currently requires no handwritten source outside the IoT regions.');
  const workbench = element('div'); workbench.style.cssText = 'display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px';
  const historyBar = element('div');
  const undo = element('button', 'Undo'); undo.type = 'button';
  const redo = element('button', 'Redo'); redo.type = 'button';
  historyBar.append(undo, redo);
  const webHost = element('div'); webHost.style.cssText = 'min-width:320px;flex:1 1 400px';
  const anchor = element('div'); webHost.append(anchor); workbench.append(webHost);
  body.append(historyBar, hardware, workbench, sourceHeading, generate, generateNote, source);

  let iotContext;
  const session = await createFamilyTextSession({ filePath, host: container, textarea: source, bytes, mode: 'IoTFirmwareEditing', onActivate() { if (iotContext) window.NodevisionIoTContext = iotContext; } });
  const saveCopy = element('button', 'Save Copy…'); saveCopy.type = 'button';
  heading.after(saveCopy);
  saveCopy.addEventListener('click', async () => {
    const extension = filePath.toLowerCase().endsWith('.nodevision.iot.ino') ? '.nodevision.iot.ino' : '.nodevision.iot.cpp';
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
  status.textContent = session.formatError() || 'Source loaded. Changes are saved with the document.';
  if (session.formatError()) source.readOnly = true;
  const history = action => {
    if (!session.isActive() || session.formatError()) return;
    source.focus({ preventScroll:true });
    if (!document.execCommand?.(action)) status.textContent = `Nothing to ${action}.`;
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
    if (!inserted) source.setRangeText(replacement, start, end, 'end');
    if (!fired) source.dispatchEvent(new Event('input', { bubbles: true }));
    if (previouslyFocused?.isConnected && previouslyFocused !== source) previouslyFocused.focus?.({ preventScroll:true });
  }
  function apply(change) {
    try {
      if (session.formatError()) throw Error(session.formatError());
      const { model } = readIoTDocument(source.value);
      change(model);
      updateSource(writeIoTDocument(source.value, model));
      refresh();
      message.textContent = 'Configuration updated in source. Save the document to keep it.';
    } catch (error) { message.textContent = error.message; }
  }
  function refresh() {
    list.replaceChildren();
    try {
      const { model } = readIoTDocument(source.value);
      board.value = model.board || '';
      for (const pin of model.pins) {
        const item = element('li', `${pin.name}: GPIO ${pin.gpio} — ${pin.direction} `);
        const remove = element('button', `Remove ${pin.name}`); remove.type = 'button';
        remove.addEventListener('click', () => apply(current => {
          if (current.version === 2 && current.blocks.some(block => block.pin === pin.name)) throw Error(`${pin.name} is used by a logic block; remove that reference first.`);
          current.pins = current.pins.filter(entry => entry.name !== pin.name);
        }));
        item.append(remove); list.append(item);
      }
      saveBoard.disabled = assign.disabled = Boolean(session.formatError());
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
    const model = upgradeIoTDocument(readIoTDocument(source.value).model);
    change(model);
    updateSource(writeIoTDocument(source.value, model));
  };
  generate.addEventListener('click', async () => {
    const snapshot = source.value;
    try {
      const model = readIoTDocument(snapshot).model;
      if (model.version !== 2) throw Error('Create graphical variables and logic first.');
      const result = await prepareIoTGpioGeneration(snapshot, model, documentRevision);
      if (result.conflict && !await confirmWorkspace('The generated region was edited manually. Replace it with generated GPIO code?')) return;
      if (source.value !== snapshot) throw Error('The document changed while generation was pending; try again.');
      updateSource(result.source);
      status.textContent = 'GPIO-only source generated. Webpage hosting and network bindings are not generated.';
    } catch (error) { status.textContent = `Generation failed: ${error.message}`; }
  });
  const web = mountIoTWebPagePanel({ before: anchor, source, updateSource, applyGraph });
  const logic = mountIoTLogicPanel({ host:workbench, source, apply:applyGraph, onSimulation:(...args) => web.setSimulation(...args) });
  iotContext = {
    isActive:session.isActive, run:logic.start, pause:logic.pause, stop:logic.stop, reset:logic.reset, verify:logic.verify, preview:web.preview,
    handleToolbarAction(key) {
      const commands = { iotRun:'iot.run', iotPause:'iot.pause', iotStop:'iot.stop', iotReset:'iot.reset', iotPreview:'iot.preview', iotVerify:'iot.verify' };
      if (!this.isActive() || !commands[key]) return false;
      dispatchNodevisionCommand(commands[key]).catch(error => { status.textContent = error.message; });
      return true;
    },
  };
  if (session.isActive()) window.NodevisionIoTContext = iotContext;
  source.addEventListener('input', () => { logic.stopForEdit(); refresh(); web.refresh(); logic.refresh(); });
  refresh();
  return { ...session, destroy() { if (window.NodevisionIoTContext === iotContext) window.NodevisionIoTContext = null; logic.destroy(); web.destroy(); session.destroy(); } };
}
