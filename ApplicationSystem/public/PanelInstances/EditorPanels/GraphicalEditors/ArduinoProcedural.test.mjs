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
test('recovers complete entry points and a safe statement prefix without changing incomplete source', () => {
  const source='void setup() { Serial.begin(115200); }\nvoid loop() { delay(10); if (true) { delay(20);';
  const p=recognizeArduinoProcedures(source);
  assert.deepEqual(p.functions.setup.statements.map(n=>n.type),['serialBegin']);
  assert.deepEqual(p.functions.loop.statements.map(n=>n.type),['delay','diagnostic']);
  const diagnostic=p.functions.loop.statements[1];
  assert.equal(source.slice(diagnostic.start,diagnostic.end),'if (true) { delay(20);');
  assert.equal(p.diagnostics[0].start,diagnostic.start);
  assert.match(p.errors.join(' '),/Incomplete loop/);
  const repaired=recognizeArduinoProcedures(source+' } }');
  assert.deepEqual(repaired.errors,[]);
  assert.deepEqual(repaired.functions.loop.statements.map(n=>n.type),['delay','if']);
});
test('recovers a later entry point after an incomplete function and keeps invalid source unvalidated', () => {
  const source='void loop() { delay(10);\nvoid setup() { pinMode(5, OUTPUT); }';
  const p=recognizeArduinoProcedures(source);
  assert.equal(p.functions.loop.incomplete,true);
  assert.deepEqual(p.functions.loop.statements.map(n=>n.type),['delay','diagnostic']);
  assert.deepEqual(p.functions.setup.statements.map(n=>n.type),['pinMode']);
  assert.ok(p.errors.length);
});
test('projects complete helper functions independently and recovers entry points after an incomplete helper',()=>{
  const source='bool flag = true;\nString page(){ if (flag) { if (flag) { delay(1); } } return "ok"; }\nvoid setup(){delay(2);}\nvoid loop(){delay(3);}';
  const program=recognizeArduinoProcedures(source);assert.deepEqual(program.errors,[]);
  assert.equal(program.helpers[0].name,'page');assert.equal(program.helpers[0].statements[0].expression.type,'sourceVariable');
  assert.equal(program.helpers[0].statements[0].body[0].type,'if');assert.equal(program.functions.setup.statements[0].type,'delay');
  const broken='String page(){ delay(1);\nvoid setup(){delay(2);}\nvoid loop(){}';
  const partial=recognizeArduinoProcedures(broken);assert.match(partial.errors.join(' '),/Incomplete page/);assert.equal(partial.functions.setup.statements[0].type,'delay');
  const shadowed=recognizeArduinoProcedures('bool flag; String page(bool flag){if (flag) {delay(1);} return "x";} void setup(){} void loop(){}');
  assert.equal(shadowed.helpers[0].statements[0].type,'opaque');
});
test('projects safe handwritten String appends and literal joins as source-only helper statements',()=>{
  const source='String label = "caption"; String page(){ String result = "<h1>"; result += "Value: " + label + "</h1>"; return result; } void setup(){} void loop(){}';
  const helper=recognizeArduinoProcedures(source).helpers[0];
  assert.deepEqual(helper.statements.map(node=>node.type),['declaration','textAppend','opaque']);
  const parts=helper.statements[1].parts;assert.deepEqual(parts.map(({type,value,name})=>({type,...(value!==undefined?{value}:{name})})),[{type:'text',value:'Value: '},{type:'sourceText',name:'label'},{type:'text',value:'</h1>'}]);
  assert.equal(source.slice(parts[0].range.start,parts[0].range.end),'"Value: "');
});
test('retains a diagnostic range when a balanced body contains an incomplete statement', () => {
  const source='void setup() { delay(5); if (true) delay(10); }\nvoid loop() { delay(1); }';
  const p=recognizeArduinoProcedures(source);
  assert.deepEqual(p.functions.setup.statements.map(n=>n.type),['delay','diagnostic']);
  assert.equal(source.slice(p.diagnostics[0].start,p.diagnostics[0].end).trim(),'if (true) delay(10);');
  assert.equal(p.functions.loop.statements[0].type,'delay');
});
test('strings containing C++ syntax remain single opaque or recognized tokens', () => {
  const source='void setup() { Serial.print("{x; } // "); } void loop() { delay(1); }';
  const p=recognizeArduinoProcedures(source); assert.equal(p.functions.setup.statements[0].type,'serialPrint'); assert.equal(p.functions.loop.statements[0].type,'delay');
});
test('character literals retain C++ escaping through recognition, editing and simulation',async()=>{
  const {createProceduralMachine}=await import('./IoTLogic.mjs');
  const {editProceduralField}=await import('./ArduinoProceduralBlockly.mjs');
  const source=String.raw`void setup(){Serial.print('\n'); Serial.print('\''); Serial.print('\\');} void loop(){}`;
  const program=recognizeArduinoProcedures(source),nodes=program.functions.setup.statements;
  assert.deepEqual(nodes.map(node=>node.type),['serialPrint','serialPrint','serialPrint']);
  const machine=createProceduralMachine(program);machine.advance(0);assert.equal(machine.snapshot().serial,"\n'\\");
  const parent={data:JSON.stringify({procedure:nodes[0]})},arg=nodes[0].args[0];
  const child={data:JSON.stringify({procedureArgument:{...arg,kind:'char'}}),getParent:()=>parent,getFieldValue:()=>"'"};
  assert.equal(editProceduralField(source,child,{}),source.slice(0,arg.start)+String.raw`'\''`+source.slice(arg.end));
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
test('else-if chains remain nested, source-backed branches with correct simulation order', async () => {
  const {createProceduralMachine}=await import('./IoTLogic.mjs');
  const source='void setup(){if (false) { Serial.print("a"); } else if (true) { Serial.print("b"); } else { Serial.print("c"); }} void loop(){}';
  const program=recognizeArduinoProcedures(source);assert.deepEqual(program.errors,[]);
  const first=program.functions.setup.statements[0], second=first.elseBody[0];
  assert.equal(first.elseIf,true);assert.equal(second.type,'if');assert.equal(second.elseBody[0].type,'serialPrint');
  assert.equal(source.slice(first.elseOpen,first.elseClose),second.raw);
  const machine=createProceduralMachine(program);machine.advance(0);assert.equal(machine.snapshot().serial,'b');
});

test('repeat, break and continue execute cooperatively with nested conditions', async () => {
  const { createProceduralMachine }=await import('./IoTLogic.mjs');
  const source='void setup(){for (unsigned long nv_repeat = 0; nv_repeat < 3; nv_repeat++) { Serial.print("x"); if (true) { continue; } Serial.print("y"); } while (true) { Serial.print("z"); break; }} void loop(){}';
  const program=recognizeArduinoProcedures(source); assert.deepEqual(program.errors,[]);
  assert.equal(program.functions.setup.statements[0].type,'repeat');
  const machine=createProceduralMachine(program); machine.advance(0); assert.equal(machine.snapshot().serial,'xxxz');
});
test('unsigned compound assignments preserve operators and simulated wraparound',async()=>{
  const {createProceduralMachine}=await import('./IoTLogic.mjs');
  const {writeProcedureValues}=await import('./ArduinoProceduralBlockly.mjs');
  const variables=[{id:'counter',name:'counter',type:'uint32'}],source='void setup(){counter += 2; counter *= 3;} void loop(){}';
  const program=recognizeArduinoProcedures(source,{variables});assert.deepEqual(program.errors,[]);
  assert.deepEqual(program.functions.setup.statements.map(node=>node.type),['compoundAssignment','compoundAssignment']);
  let value=0xffffffff;const machine=createProceduralMachine(program,()=>{},{getVariable:()=>value,setVariable:(_id,next)=>{value=next;}});machine.advance(0);assert.equal(value,3);
  const node=program.functions.setup.statements[0],number={type:'math_number',getFieldValue:()=>3,data:''};
  const block={data:JSON.stringify({procedure:node}),workspace:{nvModelProvider:()=>({variables})},getInputTargetBlock:()=>number,getFieldValue:name=>name==='REF'?'counter':'-'};
  assert.equal(writeProcedureValues(source,{getAllBlocks:()=>[block]}),'void setup(){counter -= 3; counter *= 3;} void loop(){}');
  assert.equal(analyzeArduinoProceduralReferences(source,{variables,blocks:[],widgets:[]}).assignments[0],'counter');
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
test('recognizes source-backed String assignments and empty-string clears in helpers',()=>{
  const source='String make(){ String page = "one"; page = ""; page = page + " two"; return page; } void setup(){} void loop(){}';
  const helper=recognizeArduinoProcedures(source).helpers.find(item=>item.name==='make');
  assert.deepEqual(helper.statements.map(node=>node.type),['declaration','textAssign','textAssign','opaque']);
  assert.equal(helper.statements[1].parts[0].value,'');
  assert.deepEqual(helper.statements[2].parts.map(part=>part.type),['sourceText','text']);
});
