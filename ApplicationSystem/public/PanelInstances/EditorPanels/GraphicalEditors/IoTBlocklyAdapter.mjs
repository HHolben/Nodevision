// Blockly is an editor projection of the validated v2 graph, never a second program store.
import { connectionProblem } from './IoTLogic.mjs';
import { isProceduralBlock } from './ArduinoProceduralBlockly.mjs';

const names = {
  buttonClicked:'nv_button_clicked', variableChanged:'nv_variable_changed',
  toggleBoolean:'nv_toggle_boolean', readVariable:'nv_read_variable',
  setVariable:'nv_set_variable', digitalWrite:'nv_digital_write',
};
const types = Object.fromEntries(Object.entries(names).map(([type, name]) => [name, type]));
const makeId = () => 'b' + globalThis.crypto.randomUUID().replaceAll('-', '');

export function graphProjectionProblem(model) {
  const seen = [], valueUses = new Map();
  for (const edge of model.connections) {
    const problem = connectionProblem({ ...model, connections:seen }, edge);
    if (problem) return problem;
    seen.push(edge);
    const from = model.blocks.find(b => b.id === edge.from);
    if (edge.fromPort === 'value') {
      if (!['readVariable','variableChanged'].includes(from.type)) return 'Unsupported value connection.';
      if (from.type === 'readVariable') valueUses.set(from.id, (valueUses.get(from.id) || 0) + 1);
    }
  }
  if ([...valueUses.values()].some(count => count > 1)) return 'A shared value block cannot yet be represented without changing the graph.';
  const visited = new Set(), active = new Set();
  function cycle(id) {
    if (active.has(id)) return true;
    if (visited.has(id)) return false;
    active.add(id);
    for (const edge of model.connections.filter(e => e.from === id && e.fromPort === 'exec')) if (cycle(edge.to)) return true;
    active.delete(id); visited.add(id); return false;
  }
  if (model.blocks.some(b => cycle(b.id))) return 'An execution cycle cannot be represented in Blockly.';
  return '';
}

export function loadGraphIntoBlockly(Blockly, workspace, model) {
  const problem = graphProjectionProblem(model);
  if (problem) throw Error(problem + ' The original graph remains unchanged.');
  Blockly.Events.disable();
  try {
    workspace.clear();
    const blocks = new Map();
    for (const item of model.blocks) {
      const block = workspace.newBlock(names[item.type], item.id);
      block.data = JSON.stringify({ id:item.id });
      block.initSvg();
      const value = ['buttonClicked','digitalWrite'].includes(item.type) ? item.pin : item.variable;
      block.getField('REF').nvRestoringValue = value;
      block.getField('REF').getOptions(false);
      block.setFieldValue(value || '__none__', 'REF');
      delete block.getField('REF').nvRestoringValue;
      blocks.set(item.id, block);
    }
    for (const edge of model.connections) {
      const from = blocks.get(edge.from), to = blocks.get(edge.to);
      if (edge.fromPort === 'exec') {
        const output = ['buttonClicked','variableChanged'].includes(types[from.type]) ? from.getInput('DO').connection : from.nextConnection;
        output.connect(to.previousConnection);
      } else {
        let value = from;
        if (types[from.type] === 'variableChanged') {
          value = workspace.newBlock(names.readVariable);
          value.data = JSON.stringify({ virtualEvent:edge.from });
          value.initSvg(); value.getField('REF').getOptions(false); value.setFieldValue(from.getFieldValue('REF'), 'REF');
        }
        to.getInput('VALUE').connection.connect(value.outputConnection);
      }
    }
    for (const item of model.blocks) {
      const block = blocks.get(item.id);
      if (!block.getParent()) block.moveBy(item.x, item.y);
    }
    for (const block of workspace.getAllBlocks(false)) block.render();
  } finally { Blockly.Events.enable(); }
}

export function graphFromBlockly(workspace, current) {
  const inEvent = block => ['nv_button_clicked','nv_variable_changed'].includes(block.getRootBlock?.()?.type);
  const transferredWrite = block => block.type==='nv_proc_digital_write' && inEvent(block);
  const transferredRead = block => block.type==='nv_proc_get_boolean' && inEvent(block) && transferredWrite(block.getParent?.());
  const graphType = block => transferredWrite(block) ? 'digitalWrite' : transferredRead(block) ? 'readVariable' : types[block.type];
  const blocks = workspace.getAllBlocks(false).filter(b => !b.isInsertionMarker?.() && (!isProceduralBlock(b) || transferredWrite(b) || transferredRead(b)));
  if (blocks.some(b => !graphType(b))) throw Error('Unsupported Blockly block; the existing program was not changed.');
  for (const block of blocks.filter(transferredWrite)) {
    const pin=block.getInputTargetBlock('PIN'), value=block.getInputTargetBlock('VALUE');
    if (block.getNextBlock() || pin?.type!=='math_number' || !current.pins.some(item=>item.direction==='output' && item.gpio===Number(pin.getFieldValue('NUM'))) || !['nv_proc_get_boolean','nv_read_variable'].includes(value?.type) || !current.variables.some(item=>item.id===value?.getFieldValue('REF') && (item.type || 'bool')==='bool')) {
      throw Error('Moving this Digital Write into an event currently requires a named output GPIO, a Boolean variable value, and no following statements.');
    }
  }
  const oldById = new Map(current.blocks.map(b => [b.id, b]));
  const used = new Set(), ids = new Map(), virtual = new Map();
  const liveEvents = new Map();
  for (const block of blocks) {
    if (graphType(block) !== 'variableChanged') continue;
    try { const data = JSON.parse(block.data || '{}'); if (data.id) liveEvents.set(data.id, block); } catch { /* A pasted block receives an identity below. */ }
  }
  for (const block of blocks) {
    let data = {};
    try { data = JSON.parse(block.data || '{}'); } catch { /* pasted blocks get a fresh identity */ }
    const ref = block.getFieldValue('REF');
    if (data.virtualEvent && liveEvents.get(data.virtualEvent)?.getFieldValue('REF') === ref) {
      virtual.set(block, data.virtualEvent); continue;
    }
    let id = data.id;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || '') || used.has(id)) id = makeId();
    used.add(id); ids.set(block, id); block.data = JSON.stringify({ id });
  }
  const result = [], edges = [];
  const ref = block => block.getFieldValue('REF') === '__none__' ? null : block.getFieldValue('REF');
  for (const block of blocks) {
    if (virtual.has(block)) continue;
    const type = graphType(block), id = ids.get(block), position = block.getRelativeToSurfaceXY();
    const previous = oldById.get(id);
    result.push({ id, type, x:Math.round(position.x), y:Math.round(position.y),
      variable:['variableChanged','toggleBoolean','readVariable','setVariable'].includes(type) ? ref(block) : null,
      pin:transferredWrite(block) ? current.pins.find(item=>item.direction==='output' && item.gpio===Number(block.getInputTargetBlock('PIN').getFieldValue('NUM')))?.name || null : ['buttonClicked','digitalWrite'].includes(type) ? ref(block) : null });
    const child = ['buttonClicked','variableChanged'].includes(type) ? block.getInputTargetBlock('DO') : block.getNextBlock();
    if (child) edges.push({ from:id, fromPort:'exec', to:ids.get(child), toPort:'exec' });
    const value = block.getInputTargetBlock('VALUE');
    if (value) edges.push({ from:virtual.get(value) || ids.get(value), fromPort:'value', to:id, toPort:'value' });
  }
  // Event dispatch order is part of the program semantics; moving a block must not reorder it.
  const rank = new Map(current.blocks.map((b, index) => [b.id, index]));
  result.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
  return { ...current, blocks:result, connections:edges };
}
