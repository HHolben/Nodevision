import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectArduinoProgram } from './ArduinoProgram.mjs';
import { executeSharedStatement, renderSharedDigitalWrite } from './ArduinoStatements.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';

test('source and legacy event actions project to shared typed statements without rewriting the document', () => {
  const model={version:3,board:'esp32-dev-module',pins:[{name:'LED',gpio:5,direction:'output'}],
    variables:[{id:'v',name:'ledState',type:'bool',initial:false,access:'read'}],
    widgets:[{id:'button',type:'button',label:'Toggle',variable:null}],
    blocks:[{id:'event',type:'buttonClicked',x:0,y:0,variable:null,pin:'button'},
      {id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'v',pin:null},
      {id:'write',type:'digitalWrite',x:0,y:0,variable:null,pin:'LED'},
      {id:'read',type:'readVariable',x:0,y:0,variable:'v',pin:null}],
    connections:[{from:'event',fromPort:'exec',to:'toggle',toPort:'exec'},
      {from:'toggle',fromPort:'exec',to:'write',toPort:'exec'},
      {from:'read',fromPort:'value',to:'write',toPort:'value'}]};
  const source=writeIoTDocument('void setup() {}\nvoid loop() { digitalWrite(5, ledState); }\n',model);
  const before=structuredClone(model), projected=projectArduinoProgram(source,model);
  assert.deepEqual(model,before);
  assert.equal(writeIoTDocument(source,readIoTDocument(source).model),source);
  assert.equal(projected.events[0].id,'event');
  assert.deepEqual(projected.entryPoints.map(entry=>entry.kind),['setup','loop','buttonClicked']);
  assert.equal(projected.entryPoints[1].body,projected.loop);
  assert.equal(projected.entryPoints[2].body,projected.events[0].statements);
  assert.equal(projected.entryPoints[2].buttonId,'button');
  assert.deepEqual(projected.events[0].statements.map(node=>node.type),['setVariable','digitalWrite']);
  const loop=projected.loop[0], event=projected.events[0].statements[1];
  assert.equal(loop.type,event.type); assert.equal(loop.args[0].text,event.args[0].text);
  assert.equal(loop.valueExpression.id,event.valueExpression.id);
  assert.equal(renderSharedDigitalWrite(loop),'digitalWrite(5, ledState);');
  assert.equal(renderSharedDigitalWrite(event),'digitalWrite(5, ledState);');
  let value=false, pin;
  const context={getVariable:()=>value,setVariable:(_id,next)=>{value=next;},digitalWrite:(number,next)=>{pin=[number,next];}};
  executeSharedStatement(projected.events[0].statements[0],context);
  executeSharedStatement(event,context);assert.deepEqual(pin,[5,true]);
  value=false;executeSharedStatement(loop,context);assert.deepEqual(pin,[5,false]);
});

test('existing D, E and F event graphs project without changing their source or order', () => {
  for (const path of ['../../../../../artifacts/blockly/project-d.ino','../../../../../artifacts/project-e/project-e.ino','../../../../../artifacts/project-f/project-f.ino']) {
    const source=readFileSync(new URL(path,import.meta.url),'utf8'), model=readIoTDocument(source).model;
    const program=projectArduinoProgram(source,model);
    assert.equal(writeIoTDocument(source,model),source);
    assert.deepEqual(program.events.map(entry=>entry.id),model.blocks.filter(block=>['buttonClicked','variableChanged'].includes(block.type)).map(block=>block.id));
    for (const event of program.events) {
      let parent=event.id;
      for (const statement of event.statements) {
        assert.equal(model.connections.find(edge=>edge.from===parent && edge.fromPort==='exec')?.to,statement.graphId);
        parent=statement.graphId;
      }
      assert.equal(model.connections.some(edge=>edge.from===parent && edge.fromPort==='exec'),false);
    }
  }
});
