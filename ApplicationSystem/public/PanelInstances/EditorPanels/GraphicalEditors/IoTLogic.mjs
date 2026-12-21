// Typed, bounded first subset of the graphical firmware model and simulator.
export const BLOCKS = Object.freeze({
  variableChanged: Object.freeze({ label:'Variable Changed', category:'Events', outputs:{ exec:'execution', value:'boolean' }, inputs:{} }),
  digitalWrite: Object.freeze({ label:'Digital Write', category:'Hardware', outputs:{}, inputs:{ exec:'execution', value:'boolean' } }),
});
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const identifier = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const reserved = new Set(('alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t char32_t class compl concept const consteval constexpr constinit const_cast continue co_await co_return co_yield decltype default delete do double dynamic_cast else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public register reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while xor xor_eq setup loop HIGH LOW INPUT OUTPUT pinMode digitalWrite nodevision_iot_page_main').split(' '));
const keys = (item, names) => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === names.length && names.every(name => Object.hasOwn(item, name));
const id = value => typeof value === 'string' && idPattern.test(value);

export function upgradeIoTDocument(model) {
  if (model.version === 2) return model;
  return { version:2, board:model.board, pins:model.pins, variables:[], widgets:[], blocks:[], connections:[] };
}

export function validateLogicShape(model) {
  if (!keys(model, ['version', 'board', 'pins', 'variables', 'widgets', 'blocks', 'connections']) || model.version !== 2 ||
      !Array.isArray(model.variables) || model.variables.length > 128 || !Array.isArray(model.widgets) || model.widgets.length > 128 ||
      !Array.isArray(model.blocks) || model.blocks.length > 128 || !Array.isArray(model.connections) || model.connections.length > 256) throw Error('Unsupported or malformed IoT version 2 metadata.');
  const names = new Set(), ids = new Set();
  function unique(value) { if (!id(value) || ids.has(value)) throw Error('Invalid or duplicate graphical identifier.'); ids.add(value); }
  for (const variable of model.variables) {
    if (!keys(variable, ['id','name','initial','access']) || typeof variable.name !== 'string' || !identifier.test(variable.name) ||
        variable.name.includes('__') || reserved.has(variable.name) || typeof variable.initial !== 'boolean' || !['private','read','readwrite'].includes(variable.access)) throw Error('Invalid Boolean variable.');
    if (names.has(variable.name)) throw Error('Variable names must be unique.'); names.add(variable.name); unique(variable.id);
  }
  for (const widget of model.widgets) {
    if (!keys(widget, ['id','type','label','variable']) || !['toggle','status'].includes(widget.type) ||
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
    const variable = model.variables.find(item => item.id === widget.variable);
    if (!variable) issues.push(`${widget.label || 'Component'} needs a Boolean variable.`);
    else if (variable.access === 'private' || (widget.type === 'toggle' && variable.access !== 'readwrite')) issues.push(`${widget.label || 'Component'} needs appropriate web access.`);
  }
  for (const block of model.blocks) {
    if (block.type === 'variableChanged' && !model.variables.some(item => item.id === block.variable)) issues.push('Variable Changed needs a variable.');
    if (block.type === 'digitalWrite') {
      if (!model.pins.some(pin => pin.name === block.pin && pin.direction === 'output')) issues.push('Digital Write needs a named output pin.');
      for (const port of ['exec','value']) if (!model.connections.some(edge => edge.to === block.id && edge.toPort === port)) issues.push(`Digital Write needs a ${port} connection.`);
    }
  }
  return issues;
}

// No code evaluation, I/O, timers, or implicit physical-device access. One event is bounded by graph size.
export function createIoTSimulator(input, onChange = () => {}) {
  validateLogicShape(input);
  const model = structuredClone(input), issues = logicDiagnostics(model);
  if (issues.length) throw Error(issues.join(' '));
  const initial = () => Object.fromEntries(model.variables.map(variable => [variable.id, variable.initial]));
  let values = initial(), pins = Object.fromEntries(model.pins.map(pin => [pin.name, false])), state = 'stopped', disposed = false;
  const live = () => { if (disposed) throw Error('The simulation has been disposed.'); };
  const publish = () => onChange(snapshot());
  const snapshot = () => ({ state, values:{ ...values }, pins:{ ...pins } });
  const api = {
    snapshot,
    start() { live(); state = 'running'; publish(); },
    pause() { live(); if (state === 'running') { state = 'paused'; publish(); } },
    stop() { live(); state = 'stopped'; publish(); },
    reset() { live(); values = initial(); pins = Object.fromEntries(model.pins.map(pin => [pin.name, false])); publish(); },
    set(variableId, value) {
      live();
      if (state !== 'running') throw Error('Start or resume simulation first.');
      const variable = model.variables.find(item => item.id === variableId);
      if (!variable || typeof value !== 'boolean') throw Error('A Boolean variable and value are required.');
      if (values[variableId] === value) return;
      values[variableId] = value;
      const events = model.blocks.filter(block => block.type === 'variableChanged' && block.variable === variableId);
      let steps = 0;
      for (const event of events) for (const edge of model.connections) {
        if (++steps > 32768) throw Error('Simulation event limit exceeded.');
        if (edge.from !== event.id || edge.fromPort !== 'exec') continue;
        const target = model.blocks.find(block => block.id === edge.to && block.type === 'digitalWrite');
        const data = model.connections.find(item => item.to === target?.id && item.toPort === 'value');
        const producer = model.blocks.find(block => block.id === data?.from && block.type === 'variableChanged');
        if (target && producer) pins[target.pin] = Boolean(values[producer.variable]);
      }
      publish();
    },
    dispose() { state = 'stopped'; disposed = true; },
  };
  return Object.freeze(api);
}
