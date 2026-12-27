import test from 'node:test';
import assert from 'node:assert/strict';
import { graphProjectionProblem, graphFromBlockly } from './IoTBlocklyAdapter.mjs';

const item = (id, type, variable = null, pin = null) => ({ id, type, x:10, y:20, variable, pin });
const edge = (from, fromPort, to, toPort) => ({ from, fromPort, to, toPort });
const model = () => ({ version:2, board:'esp32-dev-module', pins:[{ name:'LED', gpio:5, direction:'output' }],
  variables:[{ id:'v', name:'ledState', initial:false, access:'read' }], widgets:[{ id:'button', type:'button', label:'Toggle', variable:null }],
  blocks:[item('event','buttonClicked',null,'button'), item('toggle','toggleBoolean','v'), item('changed','variableChanged','v'), item('write','digitalWrite',null,'LED')],
  connections:[edge('event','exec','toggle','exec'), edge('changed','exec','write','exec'), edge('changed','value','write','value')] });

function fake(type, id, ref, data = {}) {
  return { type, data:JSON.stringify({ id, ...data }), getFieldValue:() => ref || '__none__', getRelativeToSurfaceXY:() => ({ x:10, y:20 }),
    getNextBlock() { return this.next || null; }, getInputTargetBlock(name) { return this[name] || null; } };
}

test('graph projection rejects shared value blocks and execution cycles without changing input', () => {
  const input = model(); assert.equal(graphProjectionProblem(input), '');
  input.blocks.push(item('read','readVariable','v'), item('set','setVariable','v'));
  input.connections = [edge('read','value','write','value'), edge('read','value','set','value')];
  const before = structuredClone(input);
  assert.match(graphProjectionProblem(input), /shared value/); assert.deepEqual(input, before);
  input.connections = [edge('toggle','exec','set','exec'), edge('set','exec','toggle','exec')];
  assert.match(graphProjectionProblem(input), /cycle/);
});

test('Blockly projection preserves stable identities, event order and event-value references', () => {
  const current = model(), event = fake('nv_button_clicked','event','button'), toggle = fake('nv_toggle_boolean','toggle','v');
  const changed = fake('nv_variable_changed','changed','v'), write = fake('nv_digital_write','write','LED');
  const value = fake('nv_read_variable',null,'v',{ virtualEvent:'changed' });
  event.DO = toggle; changed.DO = write; write.VALUE = value;
  const result = graphFromBlockly({ getAllBlocks:() => [write, value, changed, toggle, event] }, current);
  assert.deepEqual(result.blocks, current.blocks);
  assert.deepEqual(new Set(result.connections.map(JSON.stringify)), new Set(current.connections.map(JSON.stringify)));
  assert.deepEqual(current, model());
});

test('changing a projected event value creates a new variable reader instead of altering the event', () => {
  const current = model(), changed = fake('nv_variable_changed','changed','v'), write = fake('nv_digital_write','write','LED');
  const value = fake('nv_read_variable',null,'other',{ virtualEvent:'changed' }); changed.DO = write; write.VALUE = value;
  const result = graphFromBlockly({ getAllBlocks:() => [changed, write, value] }, current);
  const read = result.blocks.find(b => b.type === 'readVariable');
  assert.equal(read.variable, 'other'); assert.ok(result.connections.some(e => e.from === read.id && e.to === 'write' && e.toPort === 'value'));
});

test('removing an event retains its projected value as an independent reader', () => {
  const current = model(), write = fake('nv_digital_write','write','LED');
  const value = fake('nv_read_variable',null,'v',{ virtualEvent:'changed' }); write.VALUE = value;
  const result = graphFromBlockly({ getAllBlocks:() => [write, value] }, current);
  const read = result.blocks.find(b => b.type === 'readVariable');
  assert.ok(read); assert.ok(result.connections.some(e => e.from === read.id && e.to === 'write'));
  assert.ok(!result.connections.some(e => e.from === 'changed'));
});
