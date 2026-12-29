// The Blockly workspace projects the shared, validated IoT graph; source remains authoritative.
import { loadBlockly } from './ArduinoBlocksEditor.mjs';
import { graphProjectionProblem, loadGraphIntoBlockly, graphFromBlockly } from './IoTBlocklyAdapter.mjs';
import { createIoTSimulator, iotVariableType, logicDiagnostics, upgradeIoTDocument } from './IoTLogic.mjs';
import { readIoTDocument } from './IoTDocument.mjs';
import { randomId } from '/utils/randomId.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { registerArduinoProceduralBlocks, loadProceduresIntoBlockly, editProceduralField, writeProcedureValues, writeProcedureStructure, detachUnrootedProcedureOrigins, isProceduralBlock } from './ArduinoProceduralBlockly.mjs';
import { connectInsertedLogicBlock } from './ArduinoLogicInsertion.mjs';
import { createArduinoBlocklyMenu } from './ArduinoBlocklyMenu.mjs';
import { arduinoLogicCategories } from './ArduinoLogicToolbox.mjs';
import { blockLayoutBounds, findAvailableBlockPosition } from './ArduinoWorkspaceLayout.mjs';
import { registerIoTBlocklyBlocks, registerIoTBlocklyRenderer } from './IoTBlocklyBlocks.mjs';
import { loadRecursiveEventsIntoBlockly, recursiveEventsFromBlockly } from './ArduinoEventBlockly.mjs';
import { migrateLegacyArduinoEvents } from './ArduinoProgram.mjs';
import { mapArduinoSourceIdentities } from './ArduinoSourceIdentity.mjs';

const make = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
const button = (label, handler) => { const node = make('button', label); node.type = 'button'; node.addEventListener('click', handler); return node; };
const option = (value, text) => { const node = make('option', text); node.value = value; return node; };
const field = (label, control) => { const node = make('label', label + ' '); node.append(control); return node; };

export function mountIoTLogicPanel({ host, source, apply, updateSource, commitProgram, prepareProgram, revealSource = () => {}, revealWebWidget = () => {}, onBlockSelected = () => {}, undo = () => {}, redo = () => {}, onSimulation = () => {}, additionalDiagnostics = () => [], beforeStart = () => {}, compact = false }) {
  const root = make('section'); root.setAttribute('aria-label', 'Logic editor');
  root.style.cssText = 'min-width:0;min-height:0;flex:1 1 auto;display:flex;flex-direction:column;gap:4px;height:100%';
  const controls = make('details'); controls.append(make('summary', 'Variables and simulation'));
  const name = make('input'); name.placeholder = 'ledState'; name.setAttribute('aria-label', 'Variable name');
  const initial = make('input'); initial.type = 'checkbox';
  const access = make('select'); access.setAttribute('aria-label', 'Web access');
  access.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write'));
  const variableList = make('div');
  const migrateButton=button('Migrate event logic to recursive format',async()=>{
    try {
      const snapshot=source.value, current=model();
      if (current.version===4) return;
      const candidate=migrateLegacyArduinoEvents(current), revision=workspaceRevision;
      const next=await prepareProgram(snapshot,snapshot,current,candidate);
      if (source.value!==snapshot || workspaceRevision!==revision) throw Error('The document changed during migration; retry with the current version.');
      updateSource(next); renderedGraph=''; renderedProcedure=''; refresh();
      status.textContent='Event logic migrated. Save the document to keep the migration.';
    } catch (error) {status.textContent=`Migration failed: ${error.message}`;}
  });
  controls.append(field('Variable name', name), field('Initial value', initial), field('Web access', access),
    button('Add Boolean variable', () => mutate(model => model.variables.push({ id:'i' + randomId().replaceAll('-', ''), name:name.value.trim(), initial:initial.checked, access:access.value,...(model.version>=3?{type:'bool'}:{}) }))), migrateButton, variableList);
  const sim = make('div'); sim.setAttribute('aria-label', 'Simulation');
  const state = make('div'); state.setAttribute('role', 'status');
  const values = make('div'), pinStates = make('div'), serial = make('pre'); serial.setAttribute('aria-label', 'Simulated serial output');
  sim.append(button('Run simulation', start), button('Pause simulation', () => runtime?.pause()), button('Step instruction', step), button('Stop simulation', () => runtime?.stop()), button('Reset simulation', () => runtime?.reset()), state, values, pinStates, serial);
  controls.append(sim);
  const workspaceTools=make('details');workspaceTools.append(make('summary','Workspace view'));
  workspaceTools.setAttribute('aria-label','Blockly workspace view controls');
  const selectedBlock=()=>workspace?.getBlockById(selectedBlockId);
  function focusSelected(fit=false) {
    const block=selectedBlock();
    if(!block) { status.textContent='Select a Blockly block first.';return; }
    if(fit) {
      const size=block.getHeightWidth(), metrics=workspace.getMetrics();
      const scale=Math.max(0.65,Math.min(1.5,(metrics.viewWidth-36)/Math.max(size.width,1),(metrics.viewHeight-36)/Math.max(size.height,1)));
      workspace.setScale(scale);
    }
    workspace.centerOnBlock(block.id);
  }
  function arrangeBlocks() {
    if(!workspace || !Blockly)return;
    const roots=workspace.getTopBlocks(true), occupied=roots.filter(block=>!block.isMovable()).map(blockLayoutBounds);
    Blockly.Events.setGroup(true);
    try {
      for(const block of roots.filter(block=>block.isMovable())) {
        const target=findAvailableBlockPosition(block.getHeightWidth(),occupied),current=block.getRelativeToSurfaceXY();
        block.moveBy(target.x-current.x,target.y-current.y);occupied.push(blockLayoutBounds(block));
      }
    } finally { Blockly.Events.setGroup(false); }
  }
  workspaceTools.append(
    button('Fit all blocks',()=>{if(!workspace)return;workspace.zoomToFit();if(workspace.scale<0.65){workspace.setScale(0.65);workspace.scrollCenter();}}),
    button('Fit selection',()=>focusSelected(true)),
    button('Reset zoom',()=>{if(workspace){workspace.setScale(1);const block=selectedBlock();if(block)workspace.centerOnBlock(block.id);}}),
    button('Arrange blocks',arrangeBlocks),
    button('Center on selected block',()=>focusSelected(false)));
  const status = make('div'); status.setAttribute('role', 'status');
  const diagnosticLinks = make('div'); diagnosticLinks.setAttribute('aria-label','Source diagnostics');
  const viewport = make('div'); viewport.setAttribute('aria-label', 'Blockly workspace');
  viewport.style.cssText = 'position:relative;flex:1 1 auto;min-height:280px;width:100%';
  let configurationDialog=null;
  if (compact) {
    configurationDialog=make('dialog');configurationDialog.setAttribute('aria-label','Arduino variables and simulation');
    configurationDialog.style.cssText='max-width:min(40rem,90vw);max-height:85vh;overflow:auto';
    const title=make('h3','Variables and simulation'),close=button('Close',()=>configurationDialog.close());
    controls.open=true;configurationDialog.append(title,controls,close);
    const tools=make('div');tools.hidden=true;tools.append(workspaceTools);
    const diagnostics=make('details');diagnostics.append(make('summary','Logic diagnostics'),status,diagnosticLinks);
    root.append(configurationDialog,tools,diagnostics,viewport);
  } else root.append(controls, workspaceTools, status, diagnosticLinks, viewport);
  host.append(root);
  let runtime = null, runtimeModel = null, disposed = false, workspace = null, Blockly = null, writing = false, renderedGraph = '', renderedChoices = '', renderedProcedure = '', timer = null;
  let pendingEvent = null, refreshAfterDrag = false, dragBaseSource = null, selectedBlockId = null, workspaceRevision=0, updateToolbox=()=>{};
  const model = () => {const loaded=readIoTDocument(source.value).model;return loaded.version===4?loaded:upgradeIoTDocument(loaded);};
  const issuesFor=current=>logicDiagnostics(current);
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
      if (!runtime) { beforeStart(); runtimeModel=structuredClone(model()); const issues=additionalDiagnostics(runtimeModel); if(issues.length)throw Error(issues.join(' '));const procedures=recognizeArduinoProcedures(source.value,{variables:runtimeModel.variables});if(procedures.errors.length)throw Error(procedures.errors.join(' '));runtime=createIoTSimulator(runtimeModel,renderSimulation,{procedures}); }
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
    // Source and graph projection replace blocks. Keep the live workspace intact
    // until Blockly has finished moving the dragged stack and its insertion marker.
    if (workspace?.isDragging()) { refreshAfterDrag = true; return; }
    refreshAfterDrag = false;
    let current;
    try { current = model(); } catch (error) { status.textContent = error.message; return; }
    migrateButton.disabled=current.version===4;
    updateToolbox(current);
    variableList.replaceChildren();
    for (const variable of current.variables.filter(item=>iotVariableType(item)==='bool')) {
      const row = make('div', `${variable.name} (${variable.access}, initial ${variable.initial}) `);
      const rename = make('input'); rename.value = variable.name; rename.setAttribute('aria-label', `Rename ${variable.name}`);
      const initialValue = make('input'); initialValue.type = 'checkbox'; initialValue.checked = variable.initial;
      const visibility = make('select'); visibility.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write')); visibility.value = variable.access;
      row.append(field('Name', rename), field('Initial', initialValue), field('Access', visibility), button(`Update ${variable.name}`, () => mutate(next => {
        const v = next.variables.find(item => item.id === variable.id); v.name = rename.value.trim(); v.initial = initialValue.checked; v.access = visibility.value;
      })), button(`Remove ${variable.name}`, () => mutate(next => {
        if ((next.blocks || []).some(b => b.variable === variable.id) || next.widgets.some(w => w.variable === variable.id)) throw Error(`${variable.name} is still in use.`);
        next.variables = next.variables.filter(v => v.id !== variable.id);
      })));
      variableList.append(row);
    }
    const problem = current.version===4?'':graphProjectionProblem(current);
    const procedures = recognizeArduinoProcedures(source.value,{variables:current.variables});
    if (workspace && !writing) {
      // Blockly schedules neighbour bumps even with events disabled. Keep timers
      // already queued by a user gesture, but discard ones created by projection.
      const priorBumps = current.version===4 ? new Map(workspace.getAllBlocks(false).map(block=>[block,block.bumpNeighboursPid])) : null;
      let procedurePositions = null;
      const signature = JSON.stringify(current.version===4?[current.entryPoints,current.workspace]:[current.blocks, current.connections]);
      if (signature !== renderedGraph) {
        clearTimeout(timer);
        try {
          if (problem) throw Error(problem);
          procedurePositions = workspace.getTopBlocks(false).filter(block=>['nv_proc_setup','nv_proc_loop'].includes(block.type)).map(block=>[block.type,block.getRelativeToSurfaceXY()]);
          if (current.version===4) loadRecursiveEventsIntoBlockly(Blockly,workspace,current);
          else loadGraphIntoBlockly(Blockly, workspace, current);
          renderedGraph = signature; renderedProcedure = '';
        }
        catch (error) { workspace.clear(); status.textContent = `${error.message} Original graph preserved; edit it in source or recover with the previous version.`; return; }
      }
      const proceduralSignature = JSON.stringify(procedures);
      if (proceduralSignature !== renderedProcedure) {
        try { loadProceduresIntoBlockly(Blockly, workspace, source.value,procedurePositions); renderedProcedure = proceduralSignature; }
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
      if (priorBumps) for (const block of workspace.getAllBlocks(false)) {
        const pending=block.bumpNeighboursPid;
        if (pending && pending!==priorBumps.get(block)) { clearTimeout(pending); block.bumpNeighboursPid=0; }
      }
    }
    const issues = [problem, ...procedures.errors, ...issuesFor(current), ...additionalDiagnostics(current)].filter(Boolean);
    const sourceOnly=nodes=>nodes.some(node=>['opaque','declaration','diagnostic'].includes(node.type) || sourceOnly(node.body || []) || sourceOnly(node.elseBody || []));
    const partial=Object.values(procedures.functions).some(fn=>sourceOnly(fn.statements)) || Boolean(procedures.helpers?.length);
    status.textContent = issues.length ? `${issues.join(' ')}${procedures.errors.length?' Arduino source is not validated; correct errors before graphical edits or simulation.':''}` : partial ? 'Some C++ is source only; this is a partial representation, not C++ validation.' : 'Logic is ready to simulate. C++ compilation is required for validation.';
    diagnosticLinks.replaceChildren();
    for (const diagnostic of procedures.diagnostics) {
      const line=source.value.slice(0,diagnostic.start).split('\n').length;
      diagnosticLinks.append(button(`${diagnostic.message} Go to line ${line}`,()=>revealSource(diagnostic.start,diagnostic.end)));
    }
  }
  loadBlockly().then(library => {
    if (disposed) return;
    Blockly = library; registerIoTBlocklyBlocks(Blockly); registerArduinoProceduralBlocks(Blockly); registerIoTBlocklyRenderer(Blockly);
    let toolboxMode='';
    updateToolbox=current=>{
      const mode=current.version===4?'recursive':'legacy';if(mode===toolboxMode)return;
      toolboxMode=mode;
    };
    workspace = Blockly.inject(viewport, {
      toolbox:{kind:'flyoutToolbox',contents:[]},
      media:'/vendor/blockly/media/', trashcan:true, scrollbars:true, move:{ scrollbars:true, drag:true, wheel:true },
      zoom:{ controls:true, wheel:true, startScale:1, minScale:0.4, maxScale:2 },
      // These are renderer measurements, not SVG/CSS scaling: Blockly uses the
      // same cavity dimensions when drawing the path and positioning connections.
      renderer:'nodevision-statements',
      rendererOverrides:{ EMPTY_STATEMENT_INPUT_HEIGHT:48, INSERTION_MARKER_OPACITY:0.75 },
    });
    workspace.getFlyout()?.setAutoClose(true);workspace.getFlyout()?.hide();
    viewport.__nvBlocklyWorkspace = workspace;
    workspace.nvRevealSource = revealSource;
    workspace.nvRevealWebWidget = revealWebWidget;
    // Blockly shortcuts and its context menu must use the same history as Monaco and the webpage.
    workspace.undo = isRedo => isRedo ? redo() : undo();
    workspace.nvModelProvider = model;
    const placeVisible = block => {
      const rect=viewport.getBoundingClientRect(), matrix=workspace.getCanvas().getScreenCTM();
      if (!matrix || !rect.width || !rect.height) return;
      const point=new DOMPoint(rect.left+Math.min(90,rect.width/3),rect.top+Math.min(70,rect.height/3)).matrixTransform(matrix.inverse());
      block.moveTo(new Blockly.utils.Coordinate(point.x,point.y));
    };
    const flyoutMenu=createArduinoBlocklyMenu({Blockly,workspace,insertFromKeyboard:(preview,flyout)=>{
      if (!preview.isEnabled()) return;
      const selected=workspace.getBlockById(selectedBlockId);
      Blockly.Events.setGroup(true);
      try { const block=flyout.createBlock(preview); if (!connectInsertedLogicBlock(workspace,block,selected)) placeVisible(block); }
      finally { Blockly.Events.setGroup(false); flyoutMenu.dismiss(); }
    }});
    // Blockly's flyout implements native drag and click. Remember the selected
    // destination only for a click, so dragging retains ordinary placement.
    let flyoutPress=null,flyoutClick=null,flyoutClickTimer=null;
    const onFlyoutDown=event=>{
      const flyout=workspace?.getFlyout(),flyWorkspace=flyout?.getWorkspace();
      if (!flyWorkspace?.getTopBlocks(false).some(block=>block.getSvgRoot()?.contains(event.target)))return;
      flyoutPress={x:event.clientX,y:event.clientY,selected:selectedBlockId};
    };
    let flyoutPointer=null;
    const onFlyoutMove=event=>{
      if (!flyoutPress) return;
      flyoutPointer={x:event.clientX,y:event.clientY};
      if (workspace.isDragging() && viewport.contains(document.elementFromPoint(event.clientX,event.clientY))) flyoutMenu.dismiss();
    };
    const onFlyoutUp=event=>{
      if(!flyoutPress)return;
      if(Math.hypot(event.clientX-flyoutPress.x,event.clientY-flyoutPress.y)<5) {
        flyoutClick=flyoutPress;clearTimeout(flyoutClickTimer);flyoutClickTimer=setTimeout(()=>{flyoutClick=null;},1000);
      }
      flyoutPress=null;flyoutPointer=null;
    };
    const cancelFlyoutPress=()=>{flyoutPress=null;flyoutPointer=null;flyoutClick=null;clearTimeout(flyoutClickTimer);};
    document.addEventListener('pointerdown',onFlyoutDown,true);window.addEventListener('pointermove',onFlyoutMove,true);window.addEventListener('pointerup',onFlyoutUp,true);window.addEventListener('pointercancel',cancelFlyoutPress,true);window.addEventListener('blur',cancelFlyoutPress);
    workspace.addChangeListener(event => {
      if (event.type === 'selected') { selectedBlockId = event.newElementId; onBlockSelected(workspace.getBlockById(event.newElementId)); return; }
      if (event.type === Blockly.Events.BLOCK_DRAG) {
        if (event.isStart) {
          if (flyoutPointer && viewport.contains(document.elementFromPoint(flyoutPointer.x,flyoutPointer.y))) flyoutMenu.dismiss();
          dragBaseSource = source.value;
          const block = workspace.getBlockById(event.blockId);
          if (['nv_button_clicked','nv_variable_changed'].includes(block?.type)) status.textContent = 'Event handlers must be placed at the top level.';
          else if (['nv_proc_break','nv_proc_continue'].includes(block?.type)) status.textContent = `${block.type === 'nv_proc_break' ? 'Break' : 'Continue'} requires an enclosing loop.`;
          else if (block?.outputConnection) status.textContent = 'Connect this value to a compatible value socket.';
          else if (block?.previousConnection) status.textContent = 'Connect this statement to a compatible statement location.';
        }
        else {
          if (pendingEvent || refreshAfterDrag) scheduleCommit();
          else dragBaseSource = null;
        }
        return;
      }
      if (disposed || event.isUiEvent || !['create','delete','move','change'].includes(event.type)) return;
      workspaceRevision++;
      if (writing) { pendingEvent=event; return; }
      if (event.type === 'create' && flyoutClick) {
        const block=workspace.getBlockById(event.blockId),selected=workspace.getBlockById(flyoutClick.selected);
        flyoutClick=null;clearTimeout(flyoutClickTimer);
        if(block) {
          Blockly.Events.setGroup(event.group || true);
          try { if (!connectInsertedLogicBlock(workspace,block,selected)) placeVisible(block); } finally { Blockly.Events.setGroup(false); }
        }
        flyoutMenu.dismiss();
      }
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
      pendingEvent = event;
      scheduleCommit();
    });
    function scheduleCommit() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (disposed || workspace.isDragging()) return;
        if (dragBaseSource !== null && source.value !== dragBaseSource) {
          pendingEvent = null; dragBaseSource = null;
          refresh();
          status.textContent = 'The document changed during the drag. The workspace was refreshed; please repeat the move.';
          return;
        }
        dragBaseSource = null;
        const event = pendingEvent;
        pendingEvent = null;
        if (!event) { if (refreshAfterDrag) refresh(); return; }
        let failure = '', current, previous, next, graphChanged = false, v4Transaction=false;
        const crossTransfer=workspace.getAllBlocks(false).some(block => {
          const root=block.getRootBlock?.();
          return block.type==='nv_proc_digital_write' && ['nv_button_clicked','nv_variable_changed'].includes(root?.type) ||
            block.type==='nv_digital_write' && ['nv_proc_setup','nv_proc_loop'].includes(root?.type);
        });
        try {
          detachUnrootedProcedureOrigins(workspace);
          current = model(); previous=current;
          // A document with no legacy event logic starts new event authoring
          // directly in v4. Existing graphs migrate only through the explicit action.
          if ([2,3].includes(current.version) && !current.blocks.length && !current.connections.length &&
              workspace.getTopBlocks(false).some(block=>['nv_button_clicked','nv_variable_changed'].includes(block.type)) &&
              !workspace.getAllBlocks(false).some(block=>['nv_toggle_boolean','nv_set_variable','nv_read_variable','nv_digital_write'].includes(block.type))) {
            current=migrateLegacyArduinoEvents(current);
          }
          if (current.version!==4 && graphProjectionProblem(current)) throw Error('This graph cannot safely be edited in Blockly.');
          next = current.version===4?recursiveEventsFromBlockly(workspace,current):graphFromBlockly(workspace, current);
          graphChanged = current.version===4?JSON.stringify([next.entryPoints,next.workspace])!==JSON.stringify([current.entryPoints,current.workspace]):JSON.stringify([next.blocks,next.connections]) !== JSON.stringify([current.blocks,current.connections]);
          writing = true;
          const block = workspace.getBlockById(event.blockId);
          const sourceAnalysis=recognizeArduinoProcedures(source.value,{variables:current.variables});
          if (isProceduralBlock(block) && sourceAnalysis.errors.length) throw Error(sourceAnalysis.errors.join(' '));
          const nextSource = event.type === 'change' && block ? editProceduralField(source.value, block, event) : source.value;
          const valuesChanged = nextSource === source.value ? writeProcedureValues(source.value, workspace) : nextSource;
          const structured = valuesChanged === source.value ? writeProcedureStructure(source.value, workspace) : valuesChanged;
          if (current.version===4 && (graphChanged || structured!==source.value)) {
            v4Transaction=true;
            next=mapArduinoSourceIdentities(workspace,structured,next);
            const snapshot=source.value, revision=workspaceRevision;
            const prepared=await prepareProgram(snapshot,structured,previous,next);
            if (source.value!==snapshot || workspaceRevision!==revision) throw Error('The document or workspace changed while firmware was being synchronized; the transaction was not applied.');
            updateSource(prepared);
            // Statements moved out of source now belong to event metadata;
            // their old source ranges must not be reused on later edits.
            for (const root of workspace.getTopBlocks(false).filter(block=>['nv_button_clicked','nv_variable_changed'].includes(block.type))) for (const block of root.getDescendants(false)) {
              try {const data=JSON.parse(block.data || '{}');delete data.procedure;delete data.procedureArgument;block.data=JSON.stringify(data);} catch { /* No source provenance. */ }
            }
          } else if (graphChanged) commitProgram(structured,current,next);
          else if (structured !== source.value) updateSource(structured);
          renderedGraph = current.version===4 && previous.version!==4?'':JSON.stringify(current.version===4?[next.entryPoints,next.workspace]:[next.blocks, next.connections]);
        } catch (error) {
          failure = error.message;
          if(isProceduralBlock(workspace.getBlockById(event.blockId)))renderedProcedure='';
          if (current?.version!==4 && graphChanged && !crossTransfer && next) {
            // A separate, incomplete source block must not prevent event edits.
            try { apply(target => { target.blocks=next.blocks; target.connections=next.connections; }); renderedGraph=JSON.stringify([next.blocks,next.connections]); }
            catch (fallbackError) { failure=fallbackError.message; }
          }
          if (crossTransfer || current?.version===4 && (graphChanged || v4Transaction)) { renderedGraph = ''; renderedProcedure = ''; }
          if (failure.includes('prevent this structural edit') || failure.includes('cannot be removed') || failure.includes('Reconnect or replace the missing Arduino value') || failure.includes('must be inside a loop')) renderedProcedure = '';
        }
        finally {
          writing = false; refresh();
          if (failure) status.textContent = failure;
          else if (current?.version!==4 && graphChanged && source.value.includes('@nv-fw-hook')) status.textContent = 'Logic changed. Generate firmware again before using this sketch.';
          if (pendingEvent) scheduleCommit();
        }
      }, 0);
    }
    openMenu=(category,panel)=>flyoutMenu.open(category,panel);
    flyoutCleanup=()=>{flyoutMenu.close();document.removeEventListener('pointerdown',onFlyoutDown,true);window.removeEventListener('pointermove',onFlyoutMove,true);window.removeEventListener('pointerup',onFlyoutUp,true);window.removeEventListener('pointercancel',cancelFlyoutPress,true);window.removeEventListener('blur',cancelFlyoutPress);clearTimeout(flyoutClickTimer);};
    refresh(); Blockly.svgResize(workspace);
    const editorHost = viewport.closest('[data-nv-graphical-editor-root]'), saved = editorHost?.__nvArduinoRestoredViewport;
    const restoredViewport = saved && saved.filePath === editorHost.dataset.nvGraphicalEditorPath && [saved.scale,saved.scrollX,saved.scrollY].every(Number.isFinite) ? saved : null;
    if (restoredViewport) delete editorHost.__nvArduinoRestoredViewport;
    let initialViewportDone=false, initialViewportScheduled=false;workspace.__nvInitialViewportReady=false;
    const userViewportChoice=()=>{initialViewportDone=true;workspace.__nvInitialViewportReady=true;};
    viewport.addEventListener('pointerdown',userViewportChoice,true);viewport.addEventListener('wheel',userViewportChoice,{capture:true,passive:true});viewport.addEventListener('keydown',userViewportChoice,true);
    workspaceTools.addEventListener('click',userViewportChoice,true);
    const attemptInitialViewport=()=>{
      if (disposed || initialViewportDone || initialViewportScheduled || !workspace || !viewport.isConnected) return;
      const rect=viewport.getBoundingClientRect();if (rect.width<40 || rect.height<40 || !viewport.getClientRects().length) return;
      initialViewportScheduled=true;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        initialViewportScheduled=false;
        if (disposed || initialViewportDone || !workspace) return;
        const size=viewport.getBoundingClientRect();if(size.width<40 || size.height<40 || !viewport.getClientRects().length)return;
        Blockly.svgResize(workspace);
        if (restoredViewport) {workspace.setScale(restoredViewport.scale);workspace.scroll(restoredViewport.scrollX,restoredViewport.scrollY);}
        else if (workspace.getTopBlocks(false).length) {workspace.zoomToFit();if(workspace.scale<0.65){workspace.setScale(0.65);workspace.scrollCenter();}}
        initialViewportDone=true;workspace.__nvInitialViewportReady=true;
      }));
    };
    const previousCleanup=flyoutCleanup;
    flyoutCleanup=()=>{previousCleanup();viewport.removeEventListener('pointerdown',userViewportChoice,true);viewport.removeEventListener('wheel',userViewportChoice,true);viewport.removeEventListener('keydown',userViewportChoice,true);workspaceTools.removeEventListener('click',userViewportChoice,true);};
    resize = new ResizeObserver(() => { if (workspace) {Blockly.svgResize(workspace);attemptInitialViewport();} }); resize.observe(viewport);attemptInitialViewport();
  }).catch(error => { status.textContent = `Unable to load Blockly: ${error.message}`; });
  let resize = null, flyoutCleanup = () => {}, openMenu = () => false;
  renderSimulation(); refresh();
  return { refresh, stopForEdit, start, step,
    revealButtonEvent(id) {
      const matches=workspace?.getTopBlocks(false).filter(block=>block.type==='nv_button_clicked' && block.getFieldValue('REF')===id) || [];
      if(matches.length!==1)throw Error('This button does not have one unique graphical event handler.');
      matches[0].select();workspace.centerOnBlock(matches[0].id);matches[0].getSvgRoot()?.animate?.([{filter:'drop-shadow(0 0 5px #ffb000)'},{filter:'none'}],{duration:1400});return true;
    },
    showConfiguration() { if (!configurationDialog) { controls.open=true; return true; } if (!configurationDialog.open) configurationDialog.showModal(); return true; },
    workspaceAction(action) {
      const labels={fit:'Fit all blocks',fitSelection:'Fit selection',reset:'Reset zoom',arrange:'Arrange blocks',center:'Center on selected block'};
      const target=[...workspaceTools.querySelectorAll('button')].find(item=>item.textContent===labels[action]);
      if (!target) return false;target.click();return true;
    },
    getLogicCategories() { try { return arduinoLogicCategories(model().version); } catch { return []; } },
    openLogicCategory(name,panel) { const category=this.getLogicCategories().find(item=>item.name===name); return Boolean(workspace && category && panel && openMenu(category,panel)); },
    pause() { if (!runtime) return false; runtime.pause(); return true; },
    stop() { if (!runtime) return false; runtime.stop(); return true; }, reset() { if (!runtime) return false; runtime.reset(); return true; },
    verify() { const current = model(), issues = [...issuesFor(current), ...additionalDiagnostics(current)]; status.textContent = issues.length ? issues.join(' ') : 'Logic is ready to simulate.'; return !issues.length; },
    destroy() { disposed = true; clearTimeout(timer); resize?.disconnect(); flyoutCleanup(); workspace?.dispose(); delete viewport.__nvBlocklyWorkspace; runtime?.dispose(); runtime = null; } };
}
