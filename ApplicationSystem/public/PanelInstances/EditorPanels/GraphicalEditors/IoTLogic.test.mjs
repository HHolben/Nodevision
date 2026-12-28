import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionProblem, createIoTSimulator, logicDiagnostics, upgradeIoTDocument, upgradeIoTTypedDocument, validateLogicShape } from './IoTLogic.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { evaluateArduinoExpression, parseArduinoExpression } from './ArduinoExpressions.mjs';
import { reconcileArduinoVariableEdits } from './ArduinoVariableEdits.mjs';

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

test('typed metadata upgrades explicitly and preserves legacy Boolean IDs', () => {
  const original=graph(), legacy=writeIoTDocument('// source\n',original);
  assert.equal(writeIoTDocument(legacy,original),legacy);
  const typed=upgradeIoTTypedDocument(original); typed.variables.push({id:'counter',name:'previousMillis',type:'uint32',initial:4294967295,access:'private'});
  const source=writeIoTDocument(legacy,typed);assert.match(source,/@nodevision-iot-v3/);
  assert.deepEqual(readIoTDocument(source).model,typed);assert.equal(typed.variables[0].id,original.variables[0].id);
  const invalid=structuredClone(typed);invalid.variables[1].initial=4294967296;assert.throws(()=>validateLogicShape(invalid));
  invalid.variables[1].initial=0;invalid.variables[1].access='readwrite';assert.doesNotThrow(()=>validateLogicShape(invalid));
  const mismatch=structuredClone(typed);mismatch.blocks[0].variable='counter';assert.match(logicDiagnostics(mismatch).join(' '),/Boolean/);
  const display=structuredClone(typed);display.variables[1].access='read';display.widgets.push({id:'numDisplay',type:'display',label:'Elapsed',variable:'counter'});assert.doesNotThrow(()=>validateLogicShape(display));assert.deepEqual(logicDiagnostics(display),[]);
});

test('numeric controls require explicit write access and enforce range and step', () => {
  const model=upgradeIoTTypedDocument(graph());
  model.variables.push({id:'interval',name:'blinkInterval',type:'uint32',initial:500,access:'readwrite'});
  model.widgets.push({id:'slider',type:'slider',label:'Interval',variable:'interval',min:50,max:2000,step:50,units:'ms'});
  const readOnly=structuredClone(model);readOnly.variables[1].access='read';assert.match(logicDiagnostics(readOnly).join(' '),/writable/);
  const sim=createIoTSimulator(model);sim.start();sim.setNumeric('slider',250);assert.equal(sim.snapshot().values.interval,250);
  for(const invalid of [-1,0,51,2001,1.5,NaN,4294967296]) assert.throws(()=>sim.setNumeric('slider',invalid),/range and step/);
  assert.throws(()=>sim.setNumeric('unknown',500),/range and step/);sim.stop();assert.equal(sim.snapshot().values.interval,500);sim.dispose();
});

test('variable renames patch only recognized references and refuse unsupported uses or deletion', () => {
  const model=upgradeIoTTypedDocument(graph());model.variables.push({id:'counter',name:'previousMillis',type:'uint32',initial:0,access:'private'});
  const source=writeIoTDocument('void setup(){}\nvoid loop(){ if (ledEnabled) { previousMillis = millis(); } }\n',model);
  const renamed=structuredClone(model);renamed.variables[1].name='lastTick';
  const output=reconcileArduinoVariableEdits(source,model,renamed);
  assert.match(output,/lastTick = millis\(\);/);assert.equal(readIoTDocument(output).model.variables[1].id,'counter');
  const removed=structuredClone(model);removed.variables.pop();assert.throws(()=>reconcileArduinoVariableEdits(source,model,removed),/Remove procedural references/);
  const opaque=source.replace('if (ledEnabled)', 'sensor(previousMillis); if (ledEnabled)');
  assert.throws(()=>reconcileArduinoVariableEdits(opaque,model,renamed),/unsupported source/);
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

test('feedback remains bounded when a procedural assignment starts event dispatch', () => {
  const model=graph();model.widgets=[];model.blocks=[{id:'change',type:'variableChanged',x:0,y:0,variable:'v1',pin:null},{id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'v1',pin:null}];
  model.connections=[{from:'change',fromPort:'exec',to:'toggle',toPort:'exec'}];
  const procedures=recognizeArduinoProcedures('void setup(){ledEnabled = true;} void loop(){}',{variables:model.variables});
  const sim=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});sim.start();
  assert.throws(()=>sim.advance(0),/event limit/);assert.equal(sim.snapshot().state,'stopped');sim.dispose();
});

test('projected statement sequences retain FIFO ordering across variable-change events', () => {
  const model={version:2,board:'esp32-dev-module',pins:[],
    variables:[{id:'a',name:'first',initial:false,access:'private'},{id:'b',name:'second',initial:false,access:'private'},{id:'c',name:'copied',initial:false,access:'private'}],
    widgets:[{id:'button',type:'button',label:'Run',variable:null}],
    blocks:[{id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button'},
      {id:'toggleA',type:'toggleBoolean',x:0,y:0,variable:'a',pin:null},
      {id:'copy',type:'setVariable',x:0,y:0,variable:'c',pin:null},
      {id:'readB',type:'readVariable',x:0,y:0,variable:'b',pin:null},
      {id:'changedA',type:'variableChanged',x:0,y:0,variable:'a',pin:null},
      {id:'toggleB',type:'toggleBoolean',x:0,y:0,variable:'b',pin:null}],
    connections:[{from:'click',fromPort:'exec',to:'toggleA',toPort:'exec'},
      {from:'toggleA',fromPort:'exec',to:'copy',toPort:'exec'},
      {from:'readB',fromPort:'value',to:'copy',toPort:'value'},
      {from:'changedA',fromPort:'exec',to:'toggleB',toPort:'exec'}]};
  const sim=createIoTSimulator(model);sim.start();sim.click('button');
  assert.deepEqual(sim.snapshot().values,{a:true,b:true,c:false});sim.dispose();
});

test('webpage requests wait for the shared procedural runtime to service them', () => {
  const model=graph();
  model.widgets=[{id:'button1',type:'button',label:'Toggle',variable:null}];
  model.blocks.push({id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button1'},{id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'v1',pin:null});
  model.connections.push({from:'click',fromPort:'exec',to:'toggle',toPort:'exec'});
  const source='WebServer server(80); void setup(){ pinMode(18, OUTPUT); server.begin(); } void loop(){ delay(500); server.handleClient(); }';
  const sim=createIoTSimulator(model,()=>{},{procedures:recognizeArduinoProcedures(source),autoSchedule:false});
  sim.start(); sim.click('button1'); assert.equal(sim.snapshot().pendingRequests,1);
  sim.advance(499); assert.equal(sim.snapshot().values.v1,false); assert.equal(sim.snapshot().pendingRequests,1);
  sim.advance(1); assert.equal(sim.snapshot().values.v1,true); assert.equal(sim.snapshot().pins.statusLED,true);
  assert.equal(sim.snapshot().procedural.gpio[18],true); assert.equal(sim.snapshot().pendingRequests,0);
  sim.click('button1'); sim.advance(500); assert.equal(sim.snapshot().values.v1,false); assert.equal(sim.snapshot().pins.statusLED,false);
  assert.equal(model.variables[0].initial,false); sim.dispose();
});

test('a blocking loop leaves webpage requests visibly pending', () => {
  const model=graph(); model.widgets=[{id:'button1',type:'button',label:'Toggle',variable:null}];
  model.blocks.push({id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button1'});
  const source='WebServer server(80); void setup(){server.begin();} void loop(){while (true) {} server.handleClient();}';
  const sim=createIoTSimulator(model,()=>{},{procedures:recognizeArduinoProcedures(source),autoSchedule:false});
  sim.start(); sim.click('button1'); sim.advance(1000); assert.equal(sim.snapshot().pendingRequests,1); sim.dispose();
});

test('unsigned millis arithmetic follows ESP32 rollover and reports invalid division', () => {
  const variables=[{id:'p',name:'previousMillis',type:'uint32'}];
  const expression=parseArduinoExpression('(millis() - previousMillis) >= 32',0,variables);
  const context={time:4294967312,variable:()=>4294967280,wifi:'WL_CONNECTED'};
  assert.equal(evaluateArduinoExpression(expression,context),true);
  assert.equal(evaluateArduinoExpression(parseArduinoExpression('millis() - previousMillis',0,variables),context),32);
  assert.equal(evaluateArduinoExpression(parseArduinoExpression('4294967295UL * 4294967295UL'),context),1);
  assert.throws(()=>evaluateArduinoExpression(parseArduinoExpression('7 / 0'),context),/Division by zero/);
});

test('procedural Boolean and unsigned globals share event state and nonblocking timing', () => {
  const model=upgradeIoTTypedDocument(graph());model.pins=[{name:'statusLED',gpio:18,direction:'output'}];
  model.variables=[{id:'v1',name:'blinkEnabled',type:'bool',initial:false,access:'read'},
    {id:'led',name:'ledState',type:'bool',initial:false,access:'read'},
    {id:'was',name:'wasEnabled',type:'bool',initial:false,access:'private'},
    {id:'prev',name:'previousMillis',type:'uint32',initial:0,access:'private'},
    {id:'interval',name:'blinkInterval',type:'uint32',initial:500,access:'private'}];
  model.widgets=[{id:'button1',type:'button',label:'Toggle',variable:null},{id:'display',type:'display',label:'LED',variable:'led'}];
  model.blocks=[{id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button1'},{id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'v1',pin:null}];
  model.connections=[{from:'click',fromPort:'exec',to:'toggle',toPort:'exec'}];
  const source='WebServer server(80); void setup(){pinMode(18, OUTPUT); server.begin();} void loop(){server.handleClient(); if (blinkEnabled) { if (!wasEnabled) { previousMillis = millis(); wasEnabled = true; } if ((millis() - previousMillis) >= blinkInterval) { previousMillis = millis(); ledState = !ledState; digitalWrite(18, ledState); } } else { ledState = false; digitalWrite(18, LOW); previousMillis = millis(); wasEnabled = false; }}';
  const procedures=recognizeArduinoProcedures(source,{variables:model.variables});assert.deepEqual(procedures.errors,[]);
  assert.equal(procedures.functions.loop.statements[1].type,'if');
  const sim=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});
  sim.start();sim.advance(100);sim.click('button1');sim.advance(0);assert.equal(sim.snapshot().values.v1,true);assert.equal(sim.snapshot().pins.statusLED,false);
  sim.advance(499);assert.equal(sim.snapshot().pins.statusLED,false);sim.advance(1);assert.equal(sim.snapshot().pins.statusLED,true);sim.advance(500);assert.equal(sim.snapshot().pins.statusLED,false);sim.advance(500);assert.equal(sim.snapshot().pins.statusLED,true);
  sim.advance(150);sim.click('button1');sim.advance(0);assert.equal(sim.snapshot().pins.statusLED,false);assert.equal(sim.snapshot().values.led,false);
  sim.advance(750);sim.advance(500);sim.click('button1');sim.advance(0);assert.equal(sim.snapshot().pins.statusLED,false);sim.advance(499);assert.equal(sim.snapshot().pins.statusLED,false);sim.advance(1);assert.equal(sim.snapshot().pins.statusLED,true);
  sim.stop();assert.equal(sim.snapshot().values.v1,false);assert.equal(sim.snapshot().values.prev,0);sim.dispose();
});
