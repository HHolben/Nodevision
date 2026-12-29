import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectInsertedLogicBlock } from './ArduinoLogicInsertion.mjs';

function connection() {
  return { targetConnection:null, connected:null, targetBlock() { return this.targetConnection?.block || null; },
    connect(other) { this.connected=other; }, disconnect() { this.disconnected=true; } };
}
const workspace={connectionChecker:{doTypeChecks:(a,b)=>a.compatible!==false && b.compatible!==false}};

test('a terminating statement cannot displace an existing stack',()=>{
  const destination=connection(),remainder=connection();destination.targetConnection=remainder;
  const selected={type:'statement',nextConnection:destination},inserted={previousConnection:connection()};
  assert.equal(connectInsertedLogicBlock(workspace,inserted,selected),false);
  assert.equal(destination.disconnected,undefined);
});

test('an inserted statement preserves the remainder of a stack',()=>{
  const destination=connection(),remainder=connection();destination.targetConnection=remainder;
  const inserted={previousConnection:connection(),nextConnection:connection()};
  assert.equal(connectInsertedLogicBlock(workspace,inserted,{type:'statement',nextConnection:destination}),true);
  assert.equal(destination.connected,inserted.previousConnection);assert.equal(inserted.nextConnection.connected,remainder);
});

test('a value uses a compatible empty or shadow socket, leaving real values intact',()=>{
  const occupied=connection(),empty=connection();occupied.targetConnection={block:{isShadow:()=>false}};
  occupied.type=empty.type=1;
  const inserted={outputConnection:connection()},selected={inputList:[{connection:occupied},{connection:empty}]};
  assert.equal(connectInsertedLogicBlock(workspace,inserted,selected),true);
  assert.equal(occupied.connected,null);assert.equal(empty.connected,inserted.outputConnection);
});

test('an output block is not connected to a statement input',()=>{
  const statement=connection();statement.type=3;
  assert.equal(connectInsertedLogicBlock(workspace,{outputConnection:connection()},{inputList:[{connection:statement}]}),false);
  assert.equal(statement.connected,null);
});

test('a statement appends inside any selected Blockly statement container',()=>{
  const inner=connection(),tail=connection(),child={nextConnection:tail};
  inner.type=3;inner.targetConnection={block:child};
  const inserted={previousConnection:connection()};
  assert.equal(connectInsertedLogicBlock(workspace,inserted,{type:'nv_button_clicked',inputList:[{connection:inner}]}),true);
  assert.equal(tail.connected,inserted.previousConnection);
});
