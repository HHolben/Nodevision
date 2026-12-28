import test from 'node:test';
import assert from 'node:assert/strict';
import {parseArduinoDeclaration,recognizeArduinoDeclarations} from './ArduinoDeclarations.mjs';
import {recognizeArduinoProcedures} from './ArduinoProcedural.mjs';

test('inventories source declarations by lexical scope without evaluating initializers',()=>{
  const source=`const char* title = "Status\\n";
String message = "ready";
char marker = '\\t';
bool active = false;
int signedValue = -1;
unsigned count = 2;
long elapsed = 3;
unsigned long total = 4;
Widget display(1, 2);
void setup() { String message = buildMessage(); if (true) { bool active = true; } }
void loop() {}`;
  const declarations=recognizeArduinoDeclarations(source);
  assert.deepEqual(declarations.map(d=>d.name),['title','message','marker','active','signedValue','count','elapsed','total','display','message','active']);
  assert.equal(declarations[0].type,'const char*');assert.equal(declarations[0].initializer,'"Status\\n"');
  assert.equal(declarations[8].initializerKind,'opaque');assert.equal(declarations[9].initializerKind,'opaque');
  assert.notEqual(declarations[1].id,declarations[9].id);assert.notEqual(declarations[3].id,declarations[10].id);
  for(const item of declarations)assert.equal(source.slice(item.start,item.end),item.raw);
  const shifted=recognizeArduinoDeclarations('// unrelated comment\n'+source);
  assert.deepEqual(shifted.map(item=>item.id),declarations.map(item=>item.id));
  const proc=recognizeArduinoProcedures(source);assert.deepEqual(proc.functions.setup.statements.map(item=>item.type),['declaration','if']);
  assert.equal(proc.functions.setup.statements[1].body[0].type,'declaration');
});
test('rejects ambiguous constructs instead of projecting them as declarations',()=>{
  for(const raw of ['return value;','foo.bar();','int a, b;','String name = ;','unsigned long values[2];'])assert.equal(parseArduinoDeclaration(raw),null,raw);
});
test('omits generated firmware infrastructure from the handwritten declaration inventory',()=>{
  const source=`bool userState;\n// @nodevision-iot-generated-v1 begin ${'a'.repeat(64)}\nbool nv_internal;\n// @nodevision-iot-generated-v1 end\nvoid setup(){} void loop(){}`;
  assert.deepEqual(recognizeArduinoDeclarations(source).map(item=>item.name),['userState']);
});
