import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recognizeArduinoProcedures, replaceArduinoRange } from './ArduinoProcedural.mjs';
import { analyzeArduinoProceduralReferences } from './ArduinoProceduralReferences.mjs';
const fixture = name => readFileSync(`scripts/fixtures/arduino-acceptance/${name}/${name}.ino`,'utf8');
test('deployment rejects unbounded procedural assignments to webpage-controlled numeric variables',()=>{
  const model={variables:[{id:'v',name:'interval',type:'uint32'}],blocks:[],widgets:[{type:'slider',variable:'v'}]};
  assert.throws(()=>analyzeArduinoProceduralReferences('void setup(){} void loop(){interval = millis();}',model),/numeric webpage control/);
  assert.doesNotThrow(()=>analyzeArduinoProceduralReferences('void setup(){} void loop(){if (millis() >= interval) {}}',model));
});
test('reconstructs the handwritten Wi-Fi sketch and maps its literal ranges', () => {
  const source=fixture('WiFiConnection'), program=recognizeArduinoProcedures(source);
  assert.deepEqual(program.errors,[]);
  assert.deepEqual(program.functions.setup.statements.map(n=>n.type),['serialBegin','pinMode','serialPrint','wifiBegin','while','serialPrintln']);
  assert.deepEqual(program.functions.setup.statements[4].body.map(n=>n.type),['delay','serialPrint']);
  const delay=program.functions.loop.statements[1].args[0];
  const changed=replaceArduinoRange(source,delay,'750');
  assert.equal(changed,source.slice(0,delay.start)+'750'+source.slice(delay.end));
  assert.equal(recognizeArduinoProcedures(changed).functions.loop.statements[1].args[0].text,'750');
});
test('keeps opaque calls in order, including repeated calls and comments', () => {
  const source='void setup() {}\nvoid loop() {\n  digitalWrite(5, HIGH); // comment\n  proprietarySensor.update();\n  delay(500);\n  delay(500);\n}';
  const p=recognizeArduinoProcedures(source); assert.deepEqual(p.errors,[]);
  assert.deepEqual(p.functions.loop.statements.map(s=>s.type),['digitalWrite','opaque','delay','delay']);
  const d=p.functions.loop.statements[3].args[0];
  assert.ok(replaceArduinoRange(source,d,'750').includes('delay(500);\n  delay(750);'));
});
test('refuses unsafe conditional, duplicate and incomplete structures', () => {
  for (const source of ['#if X\nvoid setup() {}\n#endif', 'void setup(){} void setup(){}', 'void setup() { delay(100);']) assert.ok(recognizeArduinoProcedures(source).errors.length);
});
test('strings containing C++ syntax remain single opaque or recognized tokens', () => {
  const source='void setup() { Serial.print("{x; } // "); } void loop() { delay(1); }';
  const p=recognizeArduinoProcedures(source); assert.equal(p.functions.setup.statements[0].type,'serialPrint'); assert.equal(p.functions.loop.statements[0].type,'delay');
});

test('bounded cooperative simulation follows the Blink timing and Wi-Fi serial sequence', async () => {
  const { createProceduralMachine } = await import('./IoTLogic.mjs');
  const blink=createProceduralMachine(recognizeArduinoProcedures(fixture('Blink')));
  blink.advance(0); assert.equal(blink.snapshot().gpio[5],true);
  for (const [delta,expected] of [[499,true],[1,false],[499,false],[1,true],[500,false],[500,true]]) { blink.advance(delta); assert.equal(blink.snapshot().gpio[5],expected); }
  const wifi=createProceduralMachine(recognizeArduinoProcedures(fixture('WiFiConnection')));
  wifi.advance(0); assert.equal(wifi.snapshot().wifi,'disconnected'); assert.match(wifi.snapshot().serial,/Connecting to WiFi/);
  wifi.advance(300); assert.equal(wifi.snapshot().wifi,'connected'); assert.match(wifi.snapshot().serial,/ Connected!/); assert.equal(wifi.snapshot().gpio[5],true);
});
test('tight loops yield after a bounded instruction budget', async () => {
  const { createProceduralMachine }=await import('./IoTLogic.mjs');
  const sim=createProceduralMachine(recognizeArduinoProcedures('void setup() {} void loop() { digitalWrite(5, HIGH); }'));
  sim.advance(1,20); assert.equal(sim.snapshot().gpio[5],true); assert.equal(sim.snapshot().time,1);
});

test('moving recognized statements edits only setup and loop bodies and preserves other functions', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const source='int helper(){return 9;}\nvoid setup(){pinMode(5, OUTPUT);}\nvoid loop(){delay(500);}\n';
  const program=recognizeArduinoProcedures(source), p=program.functions.setup.statements[0], d=program.functions.loop.statements[0];
  const block=n=>({type:n.type==='pinMode'?'nv_proc_pin_mode':'nv_proc_delay',data:JSON.stringify({procedure:n}),getNextBlock(){return this.next || null;}});
  const pin=block(p),delay=block(d);delay.next=pin;
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>null}, loop={type:'nv_proc_loop',getInputTargetBlock:()=>delay};
  const updated=writeProcedureStructure(source,{getTopBlocks:()=>[setup,loop]});
  assert.ok(updated.startsWith('int helper(){return 9;}\n')); const next=recognizeArduinoProcedures(updated);
  assert.deepEqual(next.functions.setup.statements,[]); assert.deepEqual(next.functions.loop.statements.map(x=>x.type),['delay','pinMode']);
});
test('structural edits refuse loss of comments and opaque statements without changing source', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  for (const source of ['void setup(){} void loop(){delay(10); // keep\n delay(20);}', 'void setup(){} void loop(){foo(); delay(20);}']) {
    const setup={type:'nv_proc_setup',getInputTargetBlock:()=>null}, loop={type:'nv_proc_loop',getInputTargetBlock:()=>null};
    assert.throws(()=>writeProcedureStructure(source,{getTopBlocks:()=>[setup,loop]}),/Comments between statements|unsupported C\+\+ statement/);
  }
});
test('moving a supported setup statement preserves the managed firmware hook',async()=>{
  const {writeProcedureStructure}=await import('./ArduinoProceduralBlockly.mjs');
  const source='void setup(){\n  // @nv-fw-hook begin\n  nv_fw_begin();\n  // @nv-fw-hook end\n  Serial.print("hello");\n}\nvoid loop(){}';
  const parsed=recognizeArduinoProcedures(source), [serial]=parsed.functions.setup.statements;
  const block=(type,node)=>({type,data:JSON.stringify({procedure:node}),getNextBlock:()=>null,getInputTargetBlock:()=>null});
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>null},loop={type:'nv_proc_loop',getInputTargetBlock:()=>block('nv_proc_serial_print',serial)};
  const result=writeProcedureStructure(source,{getTopBlocks:()=>[setup,loop],nvModelProvider:()=>({variables:[]})});
  assert.match(result,/\/\/ @nv-fw-hook begin\n  nv_fw_begin\(\);\n  \/\/ @nv-fw-hook end/);
  const reopened=recognizeArduinoProcedures(result);assert.equal(reopened.functions.setup.statements.length,0);assert.equal(reopened.functions.loop.statements[0].type,'serialPrint');
});
test('macro redefinitions and conditional preprocessing are diagnosed', () => {
  assert.match(recognizeArduinoProcedures('#define delay(x) foo(x)\nvoid setup(){} void loop(){delay(10);}').errors.join(' '),/macro/);
  assert.equal(recognizeArduinoProcedures('void setup(){} void loop(){if (true) { delay(1); } delay(2);}').functions.loop.statements[0].type,'if');
});

test('single stepping advances instructions without real timers', async () => {
  const { createProceduralMachine }=await import('./IoTLogic.mjs');
  const sim=createProceduralMachine(recognizeArduinoProcedures(fixture('Blink')));
  sim.step(); assert.equal(sim.snapshot().modes[5],'OUTPUT');
  sim.step(); assert.equal(sim.snapshot().gpio[5],true);
  sim.step(); assert.equal(sim.snapshot().time,0);
  sim.step(); assert.equal(sim.snapshot().time,500); assert.equal(sim.snapshot().gpio[5],false);
});

test('incomplete or nonstandard entry declarations cannot be mistaken for absent functions', () => {
  for (const source of ['void setup(', 'void setup(void) {}', 'auto setup() -> void {}']) assert.ok(recognizeArduinoProcedures(source).errors.length,source);
  assert.deepEqual(recognizeArduinoProcedures('void setup();\nvoid setup(){} void loop(){}').errors,[]);
});

test('first graphical statement adds both Arduino entry points without an IoT marker', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const number={type:'math_number',getFieldValue:()=>5};
  const pin={type:'nv_proc_pin_mode',data:'',getInputTargetBlock:()=>number,getFieldValue:()=> 'OUTPUT',getNextBlock:()=>null};
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>pin}, loop={type:'nv_proc_loop',getInputTargetBlock:()=>null};
  const output=writeProcedureStructure('',{getTopBlocks:()=>[setup,loop]});
  assert.match(output,/void setup\(\)\s*\{\s*pinMode\(5, OUTPUT\);/);assert.match(output,/void loop\(\)/);assert.ok(!output.includes('@nodevision-iot'));
});
test('a new Wi-Fi statement inserts the needed include', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const values={SSID:{type:'text',getFieldValue:()=> 'network'},PASSWORD:{type:'text',getFieldValue:()=> ''},CHANNEL:{type:'math_number',getFieldValue:()=>1}};
  const wifi={type:'nv_proc_wifi_begin',data:'',getInputTargetBlock:name=>values[name],getNextBlock:()=>null};
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>wifi}, loop={type:'nv_proc_loop',getInputTargetBlock:()=>null};
  assert.match(writeProcedureStructure('',{getTopBlocks:()=>[setup,loop]}),/#include <WiFi.h>/);
});

test('nested Wi-Fi loop can receive a new statement without rewriting neighboring source', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const source='void setup() { while (true) { delay(10); } }\nvoid loop() {}\n';
  const node=recognizeArduinoProcedures(source).functions.setup.statements[0];
  const original={type:'nv_proc_delay',data:JSON.stringify({procedure:node.body[0]}),getNextBlock(){return this.next||null;}};
  const value={type:'math_number',getFieldValue:()=>20};
  original.next={type:'nv_proc_delay',data:'',getInputTargetBlock:()=>value,getNextBlock:()=>null};
  const condition={type:'logic_boolean',getFieldValue:()=> 'TRUE'};
  const control={type:'nv_proc_while',data:JSON.stringify({procedure:node}),getInputTargetBlock:name=>name==='DO'?original:condition,getNextBlock:()=>null};
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>control},loop={type:'nv_proc_loop',getInputTargetBlock:()=>null};
  const output=writeProcedureStructure(source,{getTopBlocks:()=>[setup,loop]});
  assert.match(output,/delay\(10\);\s*delay\(20\);/); assert.ok(output.endsWith(' }\nvoid loop() {}\n'));
});

test('detached procedural blocks no longer retain source provenance', async () => {
  const { detachUnrootedProcedureOrigins }=await import('./ArduinoProceduralBlockly.mjs');
  const value={data:JSON.stringify({procedureArgument:{start:1,end:2},other:'keep'})};
  const statement={type:'nv_proc_delay',data:JSON.stringify({procedure:{start:0,end:3}}),getDescendants:()=>[statement,value]};
  detachUnrootedProcedureOrigins({getTopBlocks:()=>[statement]});
  assert.deepEqual(JSON.parse(statement.data),{});
  assert.deepEqual(JSON.parse(value.data),{other:'keep'});
});

test('a supported insertion beside opaque source preserves the unsupported statement', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const source='void setup(){}\nvoid loop(){\n  proprietarySensor.update(); // preserve this comment\n  delay(10);\n}\n';
  const nodes=recognizeArduinoProcedures(source).functions.loop.statements;
  const opaque={type:'nv_proc_opaque',data:JSON.stringify({procedure:nodes[0]}),getNextBlock(){return this.next;}};
  const oldDelay={type:'nv_proc_delay',data:JSON.stringify({procedure:nodes[1]}),getNextBlock(){return this.next;}};
  const number={type:'math_number',getFieldValue:()=>20};
  const fresh={type:'nv_proc_delay',data:'',getInputTargetBlock:()=>number,getNextBlock:()=>null};
  opaque.next=oldDelay; oldDelay.next=fresh;
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>null},loop={type:'nv_proc_loop',getInputTargetBlock:()=>opaque};
  const output=writeProcedureStructure(source,{getTopBlocks:()=>[setup,loop]});
  assert.match(output,/proprietarySensor\.update\(\); \/\/ preserve this comment\n  delay\(10\);\s*delay\(20\);/);
  opaque.next=fresh; assert.throws(()=>writeProcedureStructure(source,{getTopBlocks:()=>[setup,{...loop,getInputTargetBlock:()=>fresh}]}),/unsupported C\+\+ statement/);
});

test('nested Boolean conditions and if/else share source and simulator semantics', async () => {
  const { createProceduralMachine }=await import('./IoTLogic.mjs');
  const source='void setup(){if ((1 < 2) && !(false)) { if (true) { digitalWrite(5, HIGH); } } else { digitalWrite(5, LOW); }} void loop(){}';
  const program=recognizeArduinoProcedures(source); assert.deepEqual(program.errors,[]);
  assert.equal(program.functions.setup.statements[0].body[0].type,'if');
  const machine=createProceduralMachine(program); machine.advance(0); assert.equal(machine.snapshot().gpio[5],true);
});

test('repeat, break and continue execute cooperatively with nested conditions', async () => {
  const { createProceduralMachine }=await import('./IoTLogic.mjs');
  const source='void setup(){for (unsigned long nv_repeat = 0; nv_repeat < 3; nv_repeat++) { Serial.print("x"); if (true) { continue; } Serial.print("y"); } while (true) { Serial.print("z"); break; }} void loop(){}';
  const program=recognizeArduinoProcedures(source); assert.deepEqual(program.errors,[]);
  assert.equal(program.functions.setup.statements[0].type,'repeat');
  const machine=createProceduralMachine(program); machine.advance(0); assert.equal(machine.snapshot().serial,'xxxz');
});

test('repeat blocks generate recognizable source and reject break outside loops', async () => {
  const { writeProcedureStructure }=await import('./ArduinoProceduralBlockly.mjs');
  const count={type:'math_number',getFieldValue:()=>3};
  const stop={type:'nv_proc_break',data:'',getNextBlock:()=>null};
  const repeat={type:'nv_proc_repeat',data:'',getInputTargetBlock:name=>name==='COUNT'?count:stop,getNextBlock:()=>null};
  const setup={type:'nv_proc_setup',getInputTargetBlock:()=>repeat},loop={type:'nv_proc_loop',getInputTargetBlock:()=>null};
  const result=writeProcedureStructure('',{getTopBlocks:()=>[setup,loop]});
  assert.equal(recognizeArduinoProcedures(result).functions.setup.statements[0].body[0].type,'break');
  assert.throws(()=>writeProcedureStructure('',{getTopBlocks:()=>[{...setup,getInputTargetBlock:()=>stop},loop]}),/must be inside a loop/);
});
