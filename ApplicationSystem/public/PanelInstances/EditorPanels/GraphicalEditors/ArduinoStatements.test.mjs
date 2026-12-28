import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { hasArduinoFrameWork, renderArduinoStatement, stepArduinoFrames } from './ArduinoStatements.mjs';
import { createProceduralMachine } from './IoTLogic.mjs';

test('a recursive statement body has the same effects in a scheduled frame and Setup', () => {
  const variables=[{id:'enabled',name:'enabled',type:'bool'},{id:'led',name:'ledState',type:'bool'}];
  const source='void setup(){ if (enabled) { for (unsigned long nv_repeat = 0; nv_repeat < 2; nv_repeat++) { ledState = !ledState; Serial.println("changed"); } } else { ledState = false; } digitalWrite(5, ledState); } void loop(){}';
  const parsed=recognizeArduinoProcedures(source,{variables});assert.deepEqual(parsed.errors,[]);
  function state() { return {values:{enabled:true,led:false},serial:'',pins:{}}; }
  const event=state(),frames=[{nodes:parsed.functions.setup.statements,index:0}];
  const context={time:0,wifi:'WL_DISCONNECTED',getVariable:id=>event.values[id],setVariable:(id,value)=>{event.values[id]=value;},
    serialWrite(value,newline){event.serial+=value+(newline?'\n':'');},digitalWrite(pin,value){event.pins[pin]=value;},
    warning(message){throw Error(message);},unsupported(node){throw Error(node.type);}};
  let steps=0;while(hasArduinoFrameWork(frames)) { assert.ok(++steps<100);stepArduinoFrames(frames,context); }
  const setup=state(),machine=createProceduralMachine(parsed,(pin,value)=>{setup.pins[pin]=value;},
    {getVariable:id=>setup.values[id],setVariable:(id,value)=>{setup.values[id]=value;}});
  machine.advance(0);setup.serial=machine.snapshot().serial;
  assert.deepEqual(event,setup);assert.equal(event.serial,'changed\nchanged\n');assert.equal(event.pins[5],false);
});

test('recursive statement generation round trips control flow and typed expressions', () => {
  const variables=[{id:'enabled',name:'enabled',type:'bool'},{id:'led',name:'ledState',type:'bool'}];
  const input='void setup(){ if (enabled) { for (unsigned long nv_repeat = 0; nv_repeat < 2; nv_repeat++) { ledState = !ledState; Serial.println("changed"); } } else { ledState = false; } digitalWrite(5, ledState); } void loop(){}';
  const parsed=recognizeArduinoProcedures(input,{variables});
  const rendered=parsed.functions.setup.statements.map(node=>renderArduinoStatement(node)).join('\n');
  const again=recognizeArduinoProcedures(`void setup(){${rendered}} void loop(){}`,{variables});
  assert.deepEqual(again.errors,[]);
  assert.deepEqual(again.functions.setup.statements.map(node=>node.type),['if','digitalWrite']);
  assert.equal(again.functions.setup.statements[0].body[0].type,'repeat');
  assert.deepEqual(again.functions.setup.statements[0].body[0].body.map(node=>node.type),['setVariable','serialPrintln']);
  assert.equal(again.functions.setup.statements[0].elseBody[0].target.id,'led');
  assert.equal(again.functions.setup.statements[1].valueExpression.id,'led');
  assert.throws(()=>renderArduinoStatement({type:'break'}),/inside a loop/);
});

test('scheduled recursive statements share the procedural clock and block during delay', () => {
  const variables=[{id:'enabled',name:'enabled',type:'bool'}], values={enabled:true}, gpio={};
  const main=recognizeArduinoProcedures('WebServer server(80); void setup(){server.begin();} void loop(){server.handleClient();}',{variables});
  const body=recognizeArduinoProcedures('void setup(){if (enabled) { Serial.println("start"); delay(100); digitalWrite(5, HIGH); } else { digitalWrite(5, LOW); }}',{variables}).functions.setup.statements;
  const queue=[];let injected=false;
  const machine=createProceduralMachine(main,(pin,value)=>{gpio[pin]=value;},{getVariable:id=>values[id],
    onWebRequest() { if (!injected) {injected=true;queue.push([{nodes:body,index:0}]);} },
    beforeStep(context) { if (!queue.length) return false;const stack=queue.shift();stepArduinoFrames(stack,context);if (hasArduinoFrameWork(stack)) queue.push(stack);return true; }});
  machine.advance(0);assert.equal(machine.snapshot().serial,'start\n');assert.equal(gpio[5],undefined);
  machine.advance(99);assert.equal(gpio[5],undefined);
  machine.advance(1);assert.equal(gpio[5],true);assert.equal(machine.snapshot().time,100);
});
