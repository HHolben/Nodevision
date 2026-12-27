// Typed, bounded first subset of the graphical firmware model and simulator.
import { evaluateArduinoExpression } from './ArduinoExpressions.mjs';
export const BLOCKS = Object.freeze({
  buttonClicked: Object.freeze({ label:'Button Clicked', category:'Events', outputs:{ exec:'execution' }, inputs:{} }),
  toggleBoolean: Object.freeze({ label:'Toggle Boolean', category:'Variables', outputs:{ exec:'execution' }, inputs:{ exec:'execution' } }),
  readVariable: Object.freeze({ label:'Read Variable', category:'Variables', outputs:{ value:'boolean' }, inputs:{} }),
  setVariable: Object.freeze({ label:'Set Variable', category:'Variables', outputs:{ exec:'execution' }, inputs:{ exec:'execution', value:'boolean' } }),
  variableChanged: Object.freeze({ label:'Variable Changed', category:'Events', outputs:{ exec:'execution', value:'boolean' }, inputs:{} }),
  digitalWrite: Object.freeze({ label:'Digital Write', category:'Hardware', outputs:{}, inputs:{ exec:'execution', value:'boolean' } }),
});
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const identifier = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const reserved = new Set(('alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t char32_t class compl concept const consteval constexpr constinit const_cast continue co_await co_return co_yield decltype default delete do double dynamic_cast else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public register reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while xor xor_eq setup loop HIGH LOW INPUT OUTPUT pinMode digitalWrite nodevision_iot_page_main').split(' '));
const keys = (item, names) => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === names.length && names.every(name => Object.hasOwn(item, name));
const id = value => typeof value === 'string' && idPattern.test(value);

export function upgradeIoTDocument(model) {
  if (model.version === 2 || model.version === 3) return model;
  return { version:2, board:model.board, pins:model.pins, variables:[], widgets:[], blocks:[], connections:[] };
}

// Version 3 adds explicitly typed globals. Existing v2 documents remain
// byte-for-byte unchanged until an operation actually needs a typed variable.
export function upgradeIoTTypedDocument(model) {
  const graph=upgradeIoTDocument(model);
  return graph.version===3 ? graph : {...graph,version:3,variables:graph.variables.map(variable=>({...variable,type:'bool'}))};
}
export const iotVariableType = variable => variable?.type || 'bool';

export function validateLogicShape(model) {
  if (!keys(model, ['version', 'board', 'pins', 'variables', 'widgets', 'blocks', 'connections']) || ![2,3].includes(model.version) ||
      !Array.isArray(model.variables) || model.variables.length > 128 || !Array.isArray(model.widgets) || model.widgets.length > 128 ||
      !Array.isArray(model.blocks) || model.blocks.length > 128 || !Array.isArray(model.connections) || model.connections.length > 256) throw Error('Unsupported or malformed IoT version 2 metadata.');
  const names = new Set(), ids = new Set();
  function unique(value) { if (!id(value) || ids.has(value)) throw Error('Invalid or duplicate graphical identifier.'); ids.add(value); }
  for (const variable of model.variables) {
    const type=iotVariableType(variable), fields=model.version===2?['id','name','initial','access']:['id','name','initial','access','type'];
    const initialValid=type==='bool' ? typeof variable.initial==='boolean' : type==='uint32' && Number.isInteger(variable.initial) && variable.initial>=0 && variable.initial<=0xffffffff;
    if (!keys(variable,fields) || (model.version===3 && !['bool','uint32'].includes(variable.type)) || typeof variable.name !== 'string' || !identifier.test(variable.name) ||
        variable.name.includes('__') || reserved.has(variable.name) || !initialValid || !['private','read','readwrite'].includes(variable.access)) throw Error('Invalid or unsupported typed variable.');
    if (names.has(variable.name)) throw Error('Variable names must be unique.'); names.add(variable.name); unique(variable.id);
  }
  for (const widget of model.widgets) {
    const numeric=['numberInput','slider'].includes(widget.type);
    if (!keys(widget, numeric ? ['id','type','label','variable','min','max','step','units'] : ['id','type','label','variable']) || !['toggle','status','button','display','numberInput','slider'].includes(widget.type) || (numeric && (model.version!==3 || !Number.isInteger(widget.min) || !Number.isInteger(widget.max) || !Number.isInteger(widget.step) || widget.min<0 || widget.max>0xffffffff || widget.min>widget.max || widget.step<1 || widget.step>0xffffffff || typeof widget.units!=='string' || widget.units.length>32)) ||
        typeof widget.label !== 'string' || widget.label.length > 100 || !(widget.variable === null || id(widget.variable))) throw Error('Invalid webpage component.');
    unique(widget.id);
  }
  for (const block of model.blocks) {
    if (!keys(block, ['id','type','x','y','variable','pin']) || !Object.hasOwn(BLOCKS, block.type) ||
        !Number.isFinite(block.x) || !Number.isFinite(block.y) || Math.abs(block.x) > 100000 || Math.abs(block.y) > 100000 ||
        !(block.variable === null || id(block.variable)) || !(block.pin === null || (typeof block.pin === 'string' && identifier.test(block.pin)))) throw Error('Invalid logic block.');
    unique(block.id);
  }
  for (const edge of model.connections) {
    if (!keys(edge, ['from','fromPort','to','toPort']) || !id(edge.from) || !id(edge.to) || typeof edge.fromPort !== 'string' || typeof edge.toPort !== 'string') throw Error('Invalid logic connection.');
  }
  return model;
}

export function connectionProblem(model, edge) {
  const from = model.blocks.find(block => block.id === edge.from), to = model.blocks.find(block => block.id === edge.to);
  const output = BLOCKS[from?.type]?.outputs[edge.fromPort], input = BLOCKS[to?.type]?.inputs[edge.toPort];
  if (!from || !to || !output || !input || from.id === to.id) return 'Connect an output port to an input port.';
  if (output !== input) return 'The port types are incompatible.';
  if (model.connections.some(item => item.to === edge.to && item.toPort === edge.toPort)) return 'This input already has a connection.';
  if (output === 'execution' && model.connections.some(item => item.from === edge.from && item.fromPort === edge.fromPort)) return 'Execution output already has a connection.';
  return '';
}

export function logicDiagnostics(model) {
  const issues = [], seen = [];
  for (const edge of model.connections) {
    const problem = connectionProblem({ ...model, connections:seen }, edge);
    if (problem) issues.push(problem); else seen.push(edge);
  }
  for (const widget of model.widgets) {
    if (widget.type === 'button') continue;
    const variable = model.variables.find(item => item.id === widget.variable);
    const numeric=['numberInput','slider'].includes(widget.type);
    if (!variable) issues.push(`${widget.label || 'Component'} needs a variable.`);
    else if (numeric && (iotVariableType(variable)!=='uint32' || variable.access!=='readwrite')) issues.push(`${widget.label || 'Component'} needs a writable unsigned long variable.`);
    else if (numeric && (variable.initial<widget.min || variable.initial>widget.max || (variable.initial-widget.min)%widget.step!==0)) issues.push(`${widget.label || 'Component'} needs an initial value within its range and step.`);
    else if (iotVariableType(variable)!=='bool' && widget.type!=='display' && !numeric) issues.push(`${widget.label || 'Component'} currently requires a Boolean variable.`);
    else if (variable.access === 'private' || (widget.type === 'toggle' && variable.access !== 'readwrite')) issues.push(`${widget.label || 'Component'} needs appropriate web access.`);
  }
  const numericRanges=new Map();
  for(const widget of model.widgets.filter(item=>['numberInput','slider'].includes(item.type) && item.variable)) {
    const range=`${widget.min}:${widget.max}:${widget.step}`, previous=numericRanges.get(widget.variable);
    if(previous && previous!==range) issues.push(`${widget.label || 'Component'} must use the same range and step as other controls for this variable.`);
    numericRanges.set(widget.variable,range);
  }
  for (const block of model.blocks) {
    if (['variableChanged','toggleBoolean','readVariable','setVariable'].includes(block.type) && !model.variables.some(item => item.id === block.variable)) issues.push(`${BLOCKS[block.type].label} needs a variable.`);
    else if (['variableChanged','toggleBoolean','readVariable','setVariable'].includes(block.type) && iotVariableType(model.variables.find(item=>item.id===block.variable))!=='bool') issues.push(`${BLOCKS[block.type].label} needs a Boolean variable.`);
    if (block.type === 'buttonClicked' && !model.widgets.some(item => item.id === block.pin && item.type === 'button')) issues.push('Button Clicked needs a webpage button.');
    if (['toggleBoolean','setVariable'].includes(block.type) && !model.connections.some(edge => edge.to === block.id && edge.toPort === 'exec')) issues.push(`${BLOCKS[block.type].label} needs an execution connection.`);
    if (block.type === 'setVariable' && !model.connections.some(edge => edge.to === block.id && edge.toPort === 'value')) issues.push('Set Variable needs a Boolean connection.');
    if (block.type === 'digitalWrite') {
      if (!model.pins.some(pin => pin.name === block.pin && pin.direction === 'output')) issues.push('Digital Write needs a named output pin.');
      for (const port of ['exec','value']) if (!model.connections.some(edge => edge.to === block.id && edge.toPort === port)) issues.push(`Digital Write needs a ${port} connection.`);
    }
  }
  const visiting = new Set(), visited = new Set();
  function visit(blockId) {
    if (visiting.has(blockId)) return true;
    if (visited.has(blockId)) return false;
    visiting.add(blockId);
    for (const edge of model.connections) if (edge.from === blockId && edge.fromPort === 'exec' && visit(edge.to)) return true;
    visiting.delete(blockId); visited.add(blockId); return false;
  }
  if (model.blocks.some(block => visit(block.id))) issues.push('Execution connections must not form a cycle.');
  return issues;
}

// No code evaluation, I/O, timers, or implicit physical-device access. One event is bounded by graph size.
export function createIoTSimulator(input, onChange = () => {}, options = {}) {
  validateLogicShape(input);
  const model = structuredClone(input), issues = logicDiagnostics(model);
  if (issues.length) throw Error(issues.join(' '));
  const initial = () => Object.fromEntries(model.variables.map(variable => [variable.id, variable.initial]));
  let values = initial(), pins = Object.fromEntries(model.pins.map(pin => [pin.name, false])), state = 'stopped', disposed = false;
  let machine = null, timer = null, lastTick = 0, pendingRequests = [], simulationError='';
  const procedural = options.procedures;
  if (procedural?.errors?.length) throw Error(`Arduino source cannot be simulated safely: ${procedural.errors.join(' ')}`);
  const proceduralWarning = procedural && model.blocks.length && procedural.webServers?.length !== 1 ? 'A single recognized WebServer is needed to process simulated webpage requests.' : '';
  function newMachine() {
    return procedural && !procedural.errors.length ? createProceduralMachine(procedural, (number, value) => {
      for (const pin of model.pins) if (pin.gpio === number) pins[pin.name] = value;
    }, { getVariable:id=>values[id], setVariable:(id,value)=>execute({type:'setInternal',variableId:id,value}), onWebRequest(server) {
      if (procedural.webServers?.length===1 && procedural.webServers[0]===server && pendingRequests.length) execute(pendingRequests.shift());
    } }) : null;
  }
  function stopTimer() { if (timer !== null) { clearInterval(timer); timer = null; } }
  function schedule() {
    if (!machine || options.autoSchedule === false || timer !== null) return;
    lastTick = performance.now();
    timer = setInterval(() => {
      if (state !== 'running') return;
      const now = performance.now(), elapsed = Math.max(0, now - lastTick); lastTick = now;
      try { machine.advance(elapsed); publish(); }
      catch (error) { simulationError=error.message; state='paused'; stopTimer(); publish(); }
    }, 25);
  }
  const live = () => { if (disposed) throw Error('The simulation has been disposed.'); };
  const publish = () => onChange(snapshot());
  const snapshot = () => ({ state, values:{ ...values }, pins:{ ...pins }, ...(procedural ? { procedural:machine?.snapshot() || null, pendingRequests:pendingRequests.length, warning:[proceduralWarning,simulationError].filter(Boolean).join(' ') } : {}) });
  function execute(action) {
    let changed=false;
    const queue = [], enqueueEvents = variableId => {
      for (const block of model.blocks) if (block.type === 'variableChanged' && block.variable === variableId) queue.push(block);
    };
    function setValue(variableId, value) {
      const variable=model.variables.find(item=>item.id===variableId), type=iotVariableType(variable);
      if (!variable || (type==='bool' && typeof value!=='boolean') || (type==='uint32' && (!Number.isInteger(value) || !Number.isFinite(value)))) throw Error('A compatible variable and value are required.');
      if (type==='uint32') value=value>>>0;
      if (values[variableId] !== value) { values[variableId] = value; changed=true; enqueueEvents(variableId); }
    }
    function readInput(block) {
      const edge = model.connections.find(item => item.to === block.id && item.toPort === 'value');
      const producer = model.blocks.find(item => item.id === edge?.from);
      if (!producer || !['variableChanged','readVariable'].includes(producer.type)) throw Error('A supported Boolean producer is required.');
      return Boolean(values[producer.variable]);
    }
    if (action.type === 'set' || action.type==='setInternal') setValue(action.variableId, action.value);
    else for (const block of model.blocks) if (block.type === 'buttonClicked' && block.pin === action.widgetId) queue.push(block);
    let steps = 0;
    try {
      while (queue.length) {
        if (++steps > 4096) throw Error('Simulation event limit exceeded.');
        const block = queue.shift();
        if (block.type === 'toggleBoolean') setValue(block.variable, !values[block.variable]);
        else if (block.type === 'setVariable') setValue(block.variable, readInput(block));
        else if (block.type === 'digitalWrite') {
          const pin=model.pins.find(item=>item.name===block.pin), value=readInput(block); if (pins[block.pin]!==value) changed=true; pins[block.pin]=value;
          if (pin) machine?.setPin(pin.gpio,value);
        }
        for (const edge of model.connections) if (edge.from === block.id && edge.fromPort === 'exec') {
          const target = model.blocks.find(item => item.id === edge.to); if (target) queue.push(target);
        }
      }
    } catch (error) { state = 'stopped'; publish(); throw error; }
    if (action.type!=='setInternal' || changed) publish();
  }
  const api = {
    snapshot,
    start() { live(); simulationError=''; if (state === 'stopped') { machine = newMachine(); machine?.advance(0); } state = 'running'; schedule(); publish(); },
    pause() { live(); if (state === 'running') { state = 'paused'; stopTimer(); publish(); } },
    stop() { live(); stopTimer(); machine = null; pendingRequests=[]; simulationError=''; state = 'stopped'; values = initial(); pins = Object.fromEntries(model.pins.map(pin => [pin.name, false])); publish(); },
    reset() { live(); values = initial(); pins = Object.fromEntries(model.pins.map(pin => [pin.name, false])); pendingRequests=[]; simulationError=''; machine = newMachine(); if (state === 'running') machine?.advance(0); publish(); },
    step() { live(); stopTimer(); if (!machine) machine=newMachine(); if (!machine) throw Error('Stepping requires supported procedural simulation.'); state='paused'; machine.step(); publish(); },
    advance(milliseconds) { live(); if (state !== 'running' || !machine) throw Error('A procedural simulation must be running.'); machine.advance(milliseconds); publish(); },
    set(variableId, value) {
      live(); if (state !== 'running') throw Error('Start or resume simulation first.');
      if (!model.variables.some(variable=>variable.id===variableId && iotVariableType(variable)==='bool') || typeof value!=='boolean') throw Error('A Boolean variable and value are required.');
      const action={ type:'set', variableId, value };
      if (machine) { if (pendingRequests.length>=128) throw Error('Simulated webpage request queue is full.'); pendingRequests.push(action); publish(); } else execute(action);
    },
    click(widgetId) {
      live(); if (state !== 'running') throw Error('Start or resume simulation first.');
      if (!model.widgets.some(widget => widget.id === widgetId && widget.type === 'button')) throw Error('The webpage button is missing.');
      const action={ type:'click', widgetId };
      if (machine) { if (pendingRequests.length>=128) throw Error('Simulated webpage request queue is full.'); pendingRequests.push(action); publish(); } else execute(action);
    },
    setNumeric(widgetId,value) {
      live(); if (state!=='running') throw Error('Start or resume simulation first.');
      const widget=model.widgets.find(item=>item.id===widgetId && ['numberInput','slider'].includes(item.type));
      const variable=model.variables.find(item=>item.id===widget?.variable);
      if (!widget || !variable || iotVariableType(variable)!=='uint32' || variable.access!=='readwrite' || !Number.isInteger(value) || value<widget.min || value>widget.max || (value-widget.min)%widget.step!==0) throw Error('Enter an authorized value within the configured range and step.');
      const action={type:'set',variableId:variable.id,value};
      if (machine) { if (pendingRequests.length>=128) throw Error('Simulated webpage request queue is full.'); pendingRequests.push(action); publish(); } else execute(action);
    },
    dispose() { stopTimer(); machine = null; state = 'stopped'; disposed = true; },
  };
  return Object.freeze(api);
}

// A cooperative interpreter for the same source projection displayed in Blockly.
// It advances virtual time without evaluating C++ or performing I/O.
export function createProceduralMachine(program, onPin = () => {}, options = {}) {
  if (program.errors?.length) throw Error(program.errors.join(' '));
  const setup=program.functions.setup?.statements || [], loop=program.functions.loop?.statements || [];
  const gpio={}, modes={}, warnings=new Set(), startedServers=new Set(); let time=0, due=0, serial='', wifiAt=Infinity, phase='setup', current=null;
  const stack=[{nodes:setup,index:0}];
  function value(node) { return evaluateArduinoExpression(node,{time,wifi:time>=wifiAt?'WL_CONNECTED':'WL_DISCONNECTED',variable:id=>options.getVariable?.(id)}); }
  function step() {
    while (stack.length && stack.at(-1).index>=stack.at(-1).nodes.length) {
      const done=stack.at(-1);
      if (done.loopKind==='repeat' && done.remaining>1 && done.nodes.length) { done.remaining--; done.index=0; break; }
      stack.pop();
    }
    if (!stack.length) {
      if (phase==='setup') phase='loop';
      if (!loop.length) return false;
      stack.push({nodes:loop,index:0});
    }
    const frame=stack.at(-1), node=frame.nodes[frame.index], args=node.args || []; current={start:node.start,end:node.end};
    if (node.type==='while') {
      if (value(node.expression)) stack.push({nodes:node.body,index:0,loopKind:'while',parent:frame}); else frame.index++;
      return true;
    }
    if (node.type==='if') {
      frame.index++; const selected=value(node.expression)?node.body:node.elseBody;
      if (selected) stack.push({nodes:selected,index:0}); return true;
    }
    if (node.type==='repeat') {
      frame.index++; const count=Number(args[0].text);
      if (count>0 && node.body.length) stack.push({nodes:node.body,index:0,loopKind:'repeat',remaining:count});
      return true;
    }
    frame.index++;
    switch(node.type) {
      case 'break': case 'continue': {
        let index=stack.length-1; while (index>=0 && !stack[index].loopKind) index--;
        if (index<0) { warnings.add(`${node.type} outside a loop was not simulated.`); break; }
        const loopFrame=stack[index];
        if (node.type==='break') { stack.splice(index); if (loopFrame.loopKind==='while') loopFrame.parent.index++; }
        else if (loopFrame.loopKind==='while') stack.splice(index);
        else { stack.splice(index+1); loopFrame.index=loopFrame.nodes.length; }
        break;
      }
      case 'pinMode': modes[Number(args[0].text)]=args[1].text; break;
      case 'digitalWrite': { const pin=Number(args[0].text), level=node.valueExpression?Boolean(value(node.valueExpression)):args[1].text==='HIGH'; gpio[pin]=level; onPin(pin,level); break; }
      case 'setVariable': if (options.setVariable) options.setVariable(node.target.id,value(node.valueExpression)); else warnings.add(`Variable ${node.target.name} is not connected to a simulation registry.`); break;
      case 'delay': due=time+Number(args[0].text); break;
      case 'delayMicroseconds': due=time+Number(args[0].text)/1000; break;
      case 'serialBegin': break;
      case 'serialPrint': case 'serialPrintln': {
        let value=args[0].text;
        if (value.startsWith('"')) { try { value=JSON.parse(value); } catch { warnings.add('A serial string could not be simulated.'); break; } }
        serial += value + (node.type==='serialPrintln'?'\n':'');
        if (serial.length>65536) serial=serial.slice(-65536);
        break;
      }
      case 'wifiBegin': wifiAt=time+300; break;
      case 'webBegin': startedServers.add(node.server); break;
      case 'webHandle': if (startedServers.has(node.server)) options.onWebRequest?.(node.server); else warnings.add(`Web server ${node.server} has not started; requests remain pending.`); break;
      default: warnings.add(`Source-only statement was not simulated: ${node.raw.slice(0,100)}`);
    }
    return true;
  }
  return Object.freeze({
    setPin(pin,value) { gpio[pin]=Boolean(value); },
    step() { if (due>time) time=due; return step(); },
    advance(milliseconds, budget=4096) {
      if (!Number.isFinite(milliseconds) || milliseconds<0) throw Error('Elapsed time must be non-negative.');
      const initialTime=time, target=time+milliseconds; let steps=0;
      while (steps++<budget) {
        if (due>target) { time=target; return; }
        if (due>time) time=due;
        if (!step()) { time=target; return; }
      }
      // Tight loops yield, then get a bounded chance to observe the target
      // time. This keeps nonblocking millis() programs deterministic even
      // when virtual time advances in one large test step.
      time=target;
      if (target>initialTime) for (let i=0;i<budget && due<=time;i++) if (!step()) break;
    },
    snapshot() { return { time, gpio:{...gpio}, modes:{...modes}, serial, wifi:time>=wifiAt?'connected':'disconnected', warnings:[...warnings], current }; },
  });
}
