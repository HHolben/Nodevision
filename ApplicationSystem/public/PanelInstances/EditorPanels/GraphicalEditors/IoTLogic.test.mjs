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
  sim.stop(); sim.dispose(); assert.throws(() => sim.start(), /disposed/); assert.ok(updates.length > 0);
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
