// The Blockly workspace projects the shared, validated IoT graph; source remains authoritative.
import { loadBlockly } from './ArduinoBlocksEditor.mjs';
import { graphProjectionProblem, loadGraphIntoBlockly, graphFromBlockly } from './IoTBlocklyAdapter.mjs';
import { createIoTSimulator, iotVariableType, logicDiagnostics, upgradeIoTDocument } from './IoTLogic.mjs';
import { readIoTDocument } from './IoTDocument.mjs';
import { randomId } from '/utils/randomId.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { registerArduinoProceduralBlocks, loadProceduresIntoBlockly, editProceduralField, writeProcedureValues, writeProcedureStructure, detachUnrootedProcedureOrigins, isProceduralBlock } from './ArduinoProceduralBlockly.mjs';

const make = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
const button = (label, handler) => { const node = make('button', label); node.type = 'button'; node.addEventListener('click', handler); return node; };
const option = (value, text) => { const node = make('option', text); node.value = value; return node; };
const field = (label, control) => { const node = make('label', label + ' '); node.append(control); return node; };
let registered = false;

function registerBlocks(Blockly) {
  if (registered) return;
  function dropdown(kind) {
    return new Blockly.FieldDropdown(function() {
      const block = this.getSourceBlock(), workspace = block?.workspace;
      const model = (workspace?.targetWorkspace || workspace)?.nvModelProvider?.();
      let entries = [];
      if (model) {
        if (kind === 'variable') entries = model.variables.filter(v=>iotVariableType(v)==='bool').map(v => [v.name, v.id]);
        else if (kind === 'button') entries = model.widgets.filter(w => w.type === 'button').map(w => [w.label || w.id, w.id]);
        else entries = model.pins.filter(p => p.direction === 'output').map(p => [`${p.name} (GPIO ${p.gpio})`, p.name]);
      }
      const selected = this.nvRestoringValue || this.getValue();
      if (selected && selected !== '__none__' && !entries.some(([, value]) => value === selected)) entries.push([`Missing: ${selected}`, selected]);
      return [['Select…', '__none__'], ...entries];
    });
  }
  function define(type, label, kind, shape, colour) {
    Blockly.Blocks[type] = { init() {
      this.appendDummyInput().appendField(label).appendField(dropdown(kind), 'REF');
      if (shape === 'event') this.appendStatementInput('DO').setCheck('nv_event').appendField('do');
      if (shape === 'value') this.setOutput(true, 'Boolean');
      if (shape === 'statement' || shape === 'terminal' || shape === 'input') this.setPreviousStatement(true, 'nv_event');
      if (shape === 'statement' || shape === 'input') this.setNextStatement(true, 'nv_event');
      if (shape === 'terminal' || shape === 'input') this.appendValueInput('VALUE').setCheck('Boolean').appendField('value');
      this.setColour(colour);
    } };
  }
  define('nv_button_clicked', 'When button clicked', 'button', 'event', 35);
  define('nv_variable_changed', 'When variable changes', 'variable', 'event', 35);
  define('nv_toggle_boolean', 'Toggle Boolean', 'variable', 'statement', 280);
  define('nv_read_variable', 'Read Boolean', 'variable', 'value', 280);
  define('nv_set_variable', 'Set Boolean', 'variable', 'input', 280);
  define('nv_digital_write', 'Digital write', 'pin', 'terminal', 210);
  registered = true;
}

export function mountIoTLogicPanel({ host, source, apply, updateSource, revealSource = () => {}, onBlockSelected = () => {}, undo = () => {}, redo = () => {}, onSimulation = () => {}, additionalDiagnostics = () => [], beforeStart = () => {} }) {
  const root = make('section'); root.setAttribute('aria-label', 'Logic editor');
  root.style.cssText = 'min-width:0;min-height:0;flex:1 1 auto;display:flex;flex-direction:column;gap:4px;height:100%';
  const controls = make('details'); controls.append(make('summary', 'Variables and simulation'));
  const name = make('input'); name.placeholder = 'ledState'; name.setAttribute('aria-label', 'Variable name');
  const initial = make('input'); initial.type = 'checkbox';
  const access = make('select'); access.setAttribute('aria-label', 'Web access');
  access.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write'));
  const variableList = make('div');
  controls.append(field('Variable name', name), field('Initial value', initial), field('Web access', access),
    button('Add Boolean variable', () => mutate(model => model.variables.push({ id:'i' + randomId().replaceAll('-', ''), name:name.value.trim(), initial:initial.checked, access:access.value,...(model.version===3?{type:'bool'}:{}) }))), variableList);
  const sim = make('div'); sim.setAttribute('aria-label', 'Simulation');
  const state = make('div'); state.setAttribute('role', 'status');
  const values = make('div'), pinStates = make('div'), serial = make('pre'); serial.setAttribute('aria-label', 'Simulated serial output');
  sim.append(button('Run simulation', start), button('Pause simulation', () => runtime?.pause()), button('Step instruction', step), button('Stop simulation', () => runtime?.stop()), button('Reset simulation', () => runtime?.reset()), state, values, pinStates, serial);
  controls.append(sim);
  const status = make('div'); status.setAttribute('role', 'status');
  const viewport = make('div'); viewport.setAttribute('aria-label', 'Blockly workspace');
  viewport.style.cssText = 'position:relative;flex:1 1 auto;min-height:280px;width:100%';
  root.append(controls, status, viewport); host.append(root);
  let runtime = null, runtimeModel = null, disposed = false, workspace = null, Blockly = null, writing = false, renderedGraph = '', renderedChoices = '', renderedProcedure = '', timer = null;
  const model = () => upgradeIoTDocument(readIoTDocument(source.value).model);
  function mutate(fn) { try { apply(fn); } catch (error) { status.textContent = error.message; } }
  function stopForEdit() { if (runtime) { runtime.dispose(); runtime = null; runtimeModel = null; renderSimulation(); } }
  function start() {
    try {
      beforeStart();
      if (runtime?.snapshot().state === 'paused') { runtime.start(); return true; }
      runtime?.dispose(); runtimeModel = structuredClone(model());
      const issues = additionalDiagnostics(runtimeModel); if (issues.length) throw Error(issues.join(' '));
      const procedures=recognizeArduinoProcedures(source.value,{variables:runtimeModel.variables});
      if (procedures.errors.length) throw Error(procedures.errors.join(' '));
      runtime = createIoTSimulator(runtimeModel, renderSimulation, { procedures }); runtime.start(); return true;
    } catch (error) { state.textContent = `Cannot run: ${error.message}`; return false; }
  }
  function step() {
    try {
      if (!runtime) { beforeStart(); runtimeModel=structuredClone(model()); runtime=createIoTSimulator(runtimeModel,renderSimulation,{procedures:recognizeArduinoProcedures(source.value,{variables:runtimeModel.variables})}); }
      runtime.step(); return true;
    } catch (error) { state.textContent=`Cannot step: ${error.message}`; return false; }
  }
  function renderSimulation() {
    const snapshot = runtime?.snapshot(); state.textContent = snapshot ? `Simulation: ${snapshot.state}${snapshot.procedural ? ` — ${Math.floor(snapshot.procedural.time)} ms — Wi-Fi: ${snapshot.procedural.wifi}${snapshot.procedural.current ? ` — source ${snapshot.procedural.current.start}–${snapshot.procedural.current.end}` : ''}` : ''}${snapshot.pendingRequests ? ` — ${snapshot.pendingRequests} webpage request(s) pending` : ''}${snapshot.warning ? ` — ${snapshot.warning}` : ''}${snapshot.procedural?.warnings?.length ? ` — ${snapshot.procedural.warnings.join(' ')}` : ''}` : 'Simulation stopped.';
    values.replaceChildren(); pinStates.replaceChildren(); onSimulation(snapshot, runtimeModel, runtime);
    serial.textContent = snapshot?.procedural?.serial || '';
    if (workspace) {
      const current=snapshot?.state === 'running' || snapshot?.state === 'paused' ? snapshot?.procedural?.current : null;
      const executing=current && workspace.getAllBlocks(false).find(block => {
        try { const range=JSON.parse(block.data || '{}').procedure; return range?.start===current.start && range?.end===current.end; } catch { return false; }
      });
      workspace.highlightBlock(executing?.id || null);
    }
    if (!snapshot || !runtimeModel) return;
    for (const v of runtimeModel.variables) values.append(make('div', `${v.name}: ${snapshot.values[v.id]}`));
    for (const p of runtimeModel.pins) pinStates.append(make('div', `${p.name} (GPIO ${p.gpio}, ${p.direction}): ${snapshot.pins[p.name] ? 'HIGH ●' : 'LOW ○'}`));
    if (snapshot.procedural) for (const [number, value] of Object.entries(snapshot.procedural.gpio)) if (!runtimeModel.pins.some(p => String(p.gpio) === number)) pinStates.append(make('div', `GPIO ${number}: ${value ? 'HIGH ●' : 'LOW ○'}`));
  }
  function refresh() {
    if (disposed) return;
    let current;
    try { current = model(); } catch (error) { status.textContent = error.message; return; }
    variableList.replaceChildren();
    for (const variable of current.variables.filter(item=>iotVariableType(item)==='bool')) {
      const row = make('div', `${variable.name} (${variable.access}, initial ${variable.initial}) `);
      const rename = make('input'); rename.value = variable.name; rename.setAttribute('aria-label', `Rename ${variable.name}`);
      const initialValue = make('input'); initialValue.type = 'checkbox'; initialValue.checked = variable.initial;
      const visibility = make('select'); visibility.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write')); visibility.value = variable.access;
      row.append(field('Name', rename), field('Initial', initialValue), field('Access', visibility), button(`Update ${variable.name}`, () => mutate(next => {
        const v = next.variables.find(item => item.id === variable.id); v.name = rename.value.trim(); v.initial = initialValue.checked; v.access = visibility.value;
      })), button(`Remove ${variable.name}`, () => mutate(next => {
        if (next.blocks.some(b => b.variable === variable.id) || next.widgets.some(w => w.variable === variable.id)) throw Error(`${variable.name} is still in use.`);
        next.variables = next.variables.filter(v => v.id !== variable.id);
      })));
      variableList.append(row);
    }
    const problem = graphProjectionProblem(current);
    const procedures = recognizeArduinoProcedures(source.value,{variables:current.variables});
    if (workspace && !writing) {
      const signature = JSON.stringify([current.blocks, current.connections]);
      if (signature !== renderedGraph) {
        clearTimeout(timer);
        try { if (problem) throw Error(problem); loadGraphIntoBlockly(Blockly, workspace, current); renderedGraph = signature; renderedProcedure = ''; }
        catch (error) { workspace.clear(); status.textContent = `${error.message} Original graph preserved; edit it in source or recover with the previous version.`; return; }
      }
      const proceduralSignature = JSON.stringify(procedures);
      if (!procedures.errors.length && proceduralSignature !== renderedProcedure) {
        try { loadProceduresIntoBlockly(Blockly, workspace, source.value); renderedProcedure = proceduralSignature; }
        catch (error) { status.textContent = `Arduino source projection: ${error.message}`; return; }
      }
      const choices = JSON.stringify([current.variables, current.pins, current.widgets]);
      if (choices !== renderedChoices) {
        Blockly.Events.disable();
        try {
          for (const block of workspace.getAllBlocks(false)) {
            const dropdown = block.getField('REF'), value = dropdown?.getValue();
            if (dropdown && value && value !== '__none__') {
              dropdown.nvRestoringValue = value;
              dropdown.getOptions(false);
              dropdown.setValue('__none__'); dropdown.setValue(value);
              delete dropdown.nvRestoringValue;
              block.render();
            }
          }
        } finally { Blockly.Events.enable(); }
        renderedChoices = choices;
      }
    }
    const issues = [problem, ...procedures.errors, ...logicDiagnostics(current), ...additionalDiagnostics(current)].filter(Boolean);
    status.textContent = issues.length ? issues.join(' ') : 'Logic is ready to simulate.';
  }
  loadBlockly().then(library => {
    if (disposed) return;
    Blockly = library; registerBlocks(Blockly); registerArduinoProceduralBlocks(Blockly);
    workspace = Blockly.inject(viewport, {
      toolbox:{ kind:'categoryToolbox', contents:[
        { kind:'category', name:'Program', colour:'170', contents:[{ kind:'label', text:'Setup and Loop are on the workspace.' }] },
        { kind:'category', name:'Events', colour:'35', contents:[{ kind:'block', type:'nv_button_clicked' }, { kind:'block', type:'nv_variable_changed' }] },
        { kind:'category', name:'Variables', colour:'280', contents:[{ kind:'block', type:'nv_toggle_boolean' }, { kind:'block', type:'nv_set_variable' }, { kind:'block', type:'nv_read_variable' },{kind:'block',type:'nv_proc_get_boolean'},{kind:'block',type:'nv_proc_get_uint32'},{kind:'block',type:'nv_proc_set_boolean',inputs:{VALUE:{shadow:{type:'logic_boolean',fields:{BOOL:'FALSE'}}}}},{kind:'block',type:'nv_proc_set_uint32',inputs:{VALUE:{shadow:{type:'math_number',fields:{NUM:0}}}}}] },
        { kind:'category', name:'GPIO', colour:'210', contents:[{ kind:'block', type:'nv_digital_write' }, { kind:'block', type:'nv_proc_pin_mode', inputs:{ PIN:{ shadow:{ type:'math_number', fields:{ NUM:5 } } } } }, { kind:'block', type:'nv_proc_digital_write', inputs:{ PIN:{ shadow:{ type:'math_number', fields:{ NUM:5 } } }, VALUE:{ shadow:{ type:'logic_boolean', fields:{ BOOL:'TRUE' } } } } }] },
        { kind:'category', name:'Timing', colour:'60', contents:[{ kind:'block',type:'nv_proc_millis' },{ kind:'block',type:'nv_proc_micros' },{ kind:'block', type:'nv_proc_delay', inputs:{ TIME:{ shadow:{ type:'math_number', fields:{ NUM:500 } } } } }, { kind:'block', type:'nv_proc_delay_us', inputs:{ TIME:{ shadow:{ type:'math_number', fields:{ NUM:500 } } } } }] },
        { kind:'category', name:'Control', colour:'120', contents:[...['nv_proc_while','nv_proc_if','nv_proc_if_else'].map(type=>({ kind:'block',type,inputs:{ CONDITION:{ shadow:{ type:'logic_boolean',fields:{ BOOL:'FALSE' } } } } })),{kind:'block',type:'nv_proc_repeat',inputs:{COUNT:{shadow:{type:'math_number',fields:{NUM:10}}}}},{kind:'block',type:'nv_proc_break'},{kind:'block',type:'nv_proc_continue'}] },
        { kind:'category', name:'Values', colour:'230', contents:[{ kind:'block', type:'math_number' }, { kind:'block', type:'logic_boolean' }, { kind:'block', type:'text' }, { kind:'block',type:'logic_compare' }, { kind:'block',type:'logic_operation' }, { kind:'block',type:'logic_negate' }] },
        { kind:'category', name:'Mathematics', colour:'230', contents:[{kind:'block',type:'math_number'},{kind:'block',type:'math_arithmetic'},{kind:'block',type:'math_modulo'}] },
        { kind:'category', name:'Serial', colour:'20', contents:[{ kind:'block', type:'nv_proc_serial_begin',inputs:{VALUE:{shadow:{type:'math_number',fields:{NUM:9600}}}} }, { kind:'block', type:'nv_proc_serial_print',inputs:{VALUE:{shadow:{type:'text',fields:{TEXT:''}}}} }, { kind:'block', type:'nv_proc_serial_println',inputs:{VALUE:{shadow:{type:'text',fields:{TEXT:''}}}} }] },
        { kind:'category', name:'Wi-Fi', colour:'300', contents:[{ kind:'block', type:'nv_wifi_status' },{ kind:'block',type:'nv_wifi_constant' },{ kind:'block', type:'nv_proc_wifi_begin', inputs:{ SSID:{ shadow:{ type:'text', fields:{ TEXT:'' } } }, PASSWORD:{ shadow:{ type:'text', fields:{ TEXT:'' } } }, CHANNEL:{ shadow:{ type:'math_number', fields:{ NUM:1 } } } } }] },
      ] },
      media:'/vendor/blockly/media/', trashcan:true, scrollbars:true, move:{ scrollbars:true, drag:true, wheel:true },
      zoom:{ controls:true, wheel:true, startScale:1, minScale:0.4, maxScale:2 },
    });
    viewport.__nvBlocklyWorkspace = workspace;
    workspace.nvRevealSource = revealSource;
    // Blockly shortcuts and its context menu must use the same history as Monaco and the webpage.
    workspace.undo = isRedo => isRedo ? redo() : undo();
    workspace.nvModelProvider = model;
    workspace.addChangeListener(event => {
      if (event.type === 'selected') { onBlockSelected(workspace.getBlockById(event.newElementId)); return; }
      if (disposed || writing || event.isUiEvent || !['create','delete','move','change'].includes(event.type)) return;
      if (event.type === 'create') for (const id of event.ids || []) {
        const block=workspace.getBlockById(id);
        if (['nv_proc_setup','nv_proc_loop'].includes(block?.type) && workspace.getTopBlocks(false).some(other=>other.id!==block.id && other.type===block.type)) {
          Blockly.Events.disable(); try { block.dispose(false); } finally { Blockly.Events.enable(); }
          status.textContent='Only one Setup and one Loop block can be used.'; continue;
        }
        if (!block?.data) continue;
        try {
          const metadata=JSON.parse(block.data);
          // Duplicated source blocks must never retain another statement's source range.
          if (metadata.procedure || metadata.procedureArgument || metadata.procedureRoot) {
            delete metadata.procedure; delete metadata.procedureArgument; delete metadata.procedureRoot;
            block.data=JSON.stringify(metadata);
          }
        } catch { /* New blocks need no source provenance. */ }
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (disposed) return;
        let failure = '';
        try {
          detachUnrootedProcedureOrigins(workspace);
          const current = model();
          if (graphProjectionProblem(current)) throw Error('This graph cannot safely be edited in Blockly.');
          const next = graphFromBlockly(workspace, current);
          writing = true;
          if (JSON.stringify([next.blocks,next.connections]) !== JSON.stringify([current.blocks,current.connections])) apply(target => { target.blocks = next.blocks; target.connections = next.connections; });
          renderedGraph = JSON.stringify([next.blocks, next.connections]);
          const block = workspace.getBlockById(event.blockId);
          const sourceAnalysis=recognizeArduinoProcedures(source.value,{variables:current.variables});
          if (isProceduralBlock(block) && sourceAnalysis.errors.length) throw Error(sourceAnalysis.errors.join(' '));
          const nextSource = event.type === 'change' && block ? editProceduralField(source.value, block, event) : source.value;
          const valuesChanged = nextSource === source.value ? writeProcedureValues(source.value, workspace) : nextSource;
          const structured = valuesChanged === source.value ? writeProcedureStructure(source.value, workspace) : valuesChanged;
          if (structured !== source.value) updateSource(structured);
        } catch (error) {
          failure = error.message;
          if (failure.includes('prevent this structural edit') || failure.includes('cannot be removed') || failure.includes('Reconnect or replace the missing Arduino value') || failure.includes('must be inside a loop')) renderedProcedure = '';
        }
        finally { writing = false; refresh(); if (failure) status.textContent = failure; }
      }, 0);
    });
    refresh(); Blockly.svgResize(workspace);
    resize = new ResizeObserver(() => { if (workspace) Blockly.svgResize(workspace); }); resize.observe(viewport);
  }).catch(error => { status.textContent = `Unable to load Blockly: ${error.message}`; });
  let resize = null;
  renderSimulation(); refresh();
  return { refresh, stopForEdit, start, step, pause() { if (!runtime) return false; runtime.pause(); return true; },
    stop() { if (!runtime) return false; runtime.stop(); return true; }, reset() { if (!runtime) return false; runtime.reset(); return true; },
    verify() { const current = model(), issues = [...logicDiagnostics(current), ...additionalDiagnostics(current)]; status.textContent = issues.length ? issues.join(' ') : 'Logic is ready to simulate.'; return !issues.length; },
    destroy() { disposed = true; clearTimeout(timer); resize?.disconnect(); workspace?.dispose(); delete viewport.__nvBlocklyWorkspace; runtime?.dispose(); runtime = null; } };
}
