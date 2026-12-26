import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionProblem, createIoTSimulator, logicDiagnostics, upgradeIoTDocument, validateLogicShape } from './IoTLogic.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';

const graph = () => ({ version:2, board:'esp32-dev-module', pins:[{ name:'statusLED', gpio:18, direction:'output' }],
  variables:[{ id:'v1', name:'ledEnabled', initial:false, access:'readwrite' }],
  widgets:[{ id:'w1', type:'toggle', label:'LED', variable:'v1' }, { id:'w2', type:'status', label:'Status', variable:'v1' }],
  blocks:[{ id:'b1', type:'variableChanged', x:15, y:35, variable:'v1', pin:null }, { id:'b2', type:'digitalWrite', x:300, y:35, variable:null, pin:'statusLED' }],
  connections:[{ from:'b1', fromPort:'exec', to:'b2', toPort:'exec' }, { from:'b1', fromPort:'value', to:'b2', toPort:'value' }] });

test('version 2 persists an incomplete or complete graph and preserves source', () => {
  const model = graph(); validateLogicShape(model);
  const source = writeIoTDocument('// handwritten\n', model);
  assert.ok(source.startsWith('// handwritten\n')); assert.deepEqual(readIoTDocument(source).model, model);
  const incomplete = graph(); incomplete.connections = []; assert.ok(logicDiagnostics(incomplete).length);
  assert.deepEqual(readIoTDocument(writeIoTDocument(source, incomplete)).model, incomplete);
  assert.equal(upgradeIoTDocument({ version:1, board:null, pins:[] }).version, 2);
});

test('typed connection validation rejects incompatible and duplicate ports', () => {
  const model = graph(); model.connections = [];
  assert.match(connectionProblem(model, { from:'b1', fromPort:'value', to:'b2', toPort:'exec' }), /incompatible/);
  assert.match(connectionProblem(model, { from:'b2', fromPort:'exec', to:'b1', toPort:'exec' }), /output port/);
  model.connections.push({ from:'b1', fromPort:'value', to:'b2', toPort:'value' });
  assert.match(connectionProblem(model, { from:'b1', fromPort:'value', to:'b2', toPort:'value' }), /already/);
});

test('simulated changes propagate without modifying configured initial values', () => {
  const model = graph(), updates = [];
  const sim = createIoTSimulator(model, state => updates.push(state)); sim.start();
  sim.set('v1', true); assert.equal(sim.snapshot().values.v1, true); assert.equal(sim.snapshot().pins.statusLED, true);
  sim.set('v1', false); assert.equal(sim.snapshot().pins.statusLED, false);
  assert.equal(model.variables[0].initial, false); sim.pause(); assert.throws(() => sim.set('v1', true), /Start/);
  sim.start(); sim.set('v1', true); sim.reset(); assert.equal(sim.snapshot().pins.statusLED, false);
  sim.set('v1', true); sim.stop(); assert.equal(sim.snapshot().values.v1, false); assert.equal(sim.snapshot().pins.statusLED, false);
  sim.dispose(); assert.throws(() => sim.start(), /disposed/); assert.ok(updates.length > 0);
});

test('variable names can change without invalidating stable references', () => {
  const model = graph(), id = model.variables[0].id;
  model.variables[0].name = 'ledPower';
  assert.equal(model.blocks[0].variable, id); assert.equal(model.widgets[0].variable, id);
  assert.deepEqual(logicDiagnostics(model), []);
  const sim = createIoTSimulator(model); sim.start(); sim.set(id, true); assert.equal(sim.snapshot().pins.statusLED, true);
});

test('separate simulator instances do not share state', () => {
  const one = createIoTSimulator(graph()), two = createIoTSimulator(graph());
  one.start(); two.start(); one.set('v1', true);
  assert.equal(one.snapshot().pins.statusLED, true);
  assert.equal(two.snapshot().pins.statusLED, false);
  one.dispose(); two.set('v1', true); assert.equal(two.snapshot().pins.statusLED, true);
  two.dispose();
});

test('undefined bindings, pins, missing edges, private access and identifiers are rejected', () => {
  const model = graph(); model.widgets[0].variable = 'missing'; model.blocks[1].pin = 'missing'; model.connections.pop();
  assert.ok(logicDiagnostics(model).length >= 3); assert.throws(() => createIoTSimulator(model));
  const other = graph(); other.variables[0].name = 'class'; assert.throws(() => validateLogicShape(other));
  other.variables[0].name = 'ledEnabled'; other.variables[0].access = 'private'; assert.ok(logicDiagnostics(other).length);
});

test('actual button events toggle a Boolean and update GPIO with a bounded runtime', () => {
  const model = graph(); model.widgets = [{ id:'button1', type:'button', label:'Toggle LED', variable:null }, { id:'display1', type:'display', label:'LED', variable:'v1' }];
  model.blocks.push({ id:'buttonBlock', type:'buttonClicked', x:0, y:0, variable:null, pin:'button1' }, { id:'toggleBlock', type:'toggleBoolean', x:200, y:0, variable:'v1', pin:null });
  model.connections.push({ from:'buttonBlock', fromPort:'exec', to:'toggleBlock', toPort:'exec' });
  assert.deepEqual(logicDiagnostics(model), []);
  const sim = createIoTSimulator(model); sim.start();
  sim.click('button1'); assert.equal(sim.snapshot().values.v1, true); assert.equal(sim.snapshot().pins.statusLED, true);
  sim.click('button1'); assert.equal(sim.snapshot().values.v1, false); assert.equal(sim.snapshot().pins.statusLED, false);
  assert.equal(model.variables[0].initial, false); assert.throws(() => sim.click('missing'), /missing/);
  sim.dispose();
});

test('read and set variable blocks propagate typed Boolean values', () => {
  const model = graph(); model.widgets = [{ id:'button1', type:'button', label:'Copy', variable:null }];
  model.variables.push({ id:'v2', name:'sourceValue', initial:true, access:'private' });
  model.blocks.push({ id:'click', type:'buttonClicked', x:0, y:0, variable:null, pin:'button1' }, { id:'read', type:'readVariable', x:0, y:0, variable:'v2', pin:null }, { id:'set', type:'setVariable', x:0, y:0, variable:'v1', pin:null });
  model.connections.push({ from:'click', fromPort:'exec', to:'set', toPort:'exec' }, { from:'read', fromPort:'value', to:'set', toPort:'value' });
  assert.deepEqual(logicDiagnostics(model), []);
  const sim = createIoTSimulator(model); sim.start(); sim.click('button1');
  assert.equal(sim.snapshot().values.v1, true); assert.equal(sim.snapshot().pins.statusLED, true); sim.dispose();
});

test('feedback through variable change is stopped by the event limit', () => {
  const model = graph(); model.widgets = [];
  model.blocks.push({ id:'toggle', type:'toggleBoolean', x:0, y:0, variable:'v1', pin:null });
  model.connections = [{ from:'b1', fromPort:'exec', to:'toggle', toPort:'exec' }, { from:'b1', fromPort:'value', to:'b2', toPort:'value' }, { from:'toggle', fromPort:'exec', to:'b2', toPort:'exec' }];
  const sim = createIoTSimulator(model); sim.start(); assert.throws(() => sim.set('v1', true), /event limit/); assert.equal(sim.snapshot().state, 'stopped'); sim.dispose();
});
