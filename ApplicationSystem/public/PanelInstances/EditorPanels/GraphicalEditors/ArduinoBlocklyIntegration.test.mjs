import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { registerArduinoProceduralBlocks, writeProcedureStructure } from './ArduinoProceduralBlockly.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { insertArduinoWebpage, recognizeArduinoWebpages, writeArduinoWebpage } from './ArduinoWebResources.mjs';
import { writeIoTDocument } from './IoTDocument.mjs';
import { prepareIoTWebGeneration } from './IoTWebIntegration.mjs';
import { connectInsertedLogicBlock } from './ArduinoLogicInsertion.mjs';
import { registerIoTBlocklyBlocks } from './IoTBlocklyBlocks.mjs';
import { graphFromBlockly } from './IoTBlocklyAdapter.mjs';

test('real headless Blockly serializes, reconstructs and generates nested typed Arduino expressions', async () => {
  const context=vm.createContext({console,setTimeout,clearTimeout,TextEncoder,TextDecoder});
  for(const name of ['blockly_compressed.js','blocks_compressed.js','msg/en.js']) {
    vm.runInContext(readFileSync(new URL(`../../../vendor/blockly/${name}`,import.meta.url),'utf8'),context);
  }
  const Blockly=context.Blockly;registerArduinoProceduralBlocks(Blockly);Blockly.Events.disable();
  const model={variables:[{id:'enabled',name:'blinkEnabled',type:'bool'},
    {id:'current',name:'currentMillis',type:'uint32'},{id:'previous',name:'previousMillis',type:'uint32'},
    {id:'interval',name:'blinkInterval',type:'uint32'}]};
  const workspace=new Blockly.Workspace();workspace.nvModelProvider=()=>model;
  const make=type=>workspace.newBlock(type);
  const variable=(type,id)=>{const block=make(type),field=block.getField('REF');field.getOptions(false);field.setValue(id);assert.equal(field.getValue(),id);return block;};
  const value=(parent,input,child)=>parent.getInput(input).connection.connect(child.outputConnection);
  const statement=(parent,input,child)=>parent.getInput(input).connection.connect(child.previousConnection);
  make('nv_proc_setup');const loop=make('nv_proc_loop');
  const assign=variable('nv_proc_set_uint32','current');value(assign,'VALUE',make('nv_proc_millis'));statement(loop,'DO',assign);
  const outer=make('nv_proc_if');assign.nextConnection.connect(outer.previousConnection);value(outer,'CONDITION',variable('nv_proc_get_boolean','enabled'));
  const inner=make('nv_proc_if');statement(outer,'DO',inner);
  const compare=make('logic_compare');compare.setFieldValue('GTE','OP');value(inner,'CONDITION',compare);
  const subtract=make('math_arithmetic');subtract.setFieldValue('MINUS','OP');value(compare,'A',subtract);
  value(subtract,'A',variable('nv_proc_get_uint32','current'));value(subtract,'B',variable('nv_proc_get_uint32','previous'));
  value(compare,'B',variable('nv_proc_get_uint32','interval'));
  const previous=variable('nv_proc_set_uint32','previous');value(previous,'VALUE',variable('nv_proc_get_uint32','current'));statement(inner,'DO',previous);
  const serialized=Blockly.serialization.workspaces.save(workspace), restored=new Blockly.Workspace();restored.nvModelProvider=()=>model;
  Blockly.serialization.workspaces.load(serialized,restored);
  const source=writeProcedureStructure('void setup() {}\nvoid loop() {}\n',restored);
  assert.match(source,/currentMillis = millis\(\);/);
  assert.match(source,/currentMillis - previousMillis/);assert.match(source,/>= blinkInterval/);
  assert.match(source,/previousMillis = currentMillis;/);
  const parsed=recognizeArduinoProcedures(source,{variables:model.variables});assert.deepEqual(parsed.errors,[]);
  assert.equal(parsed.functions.loop.statements[1].body[0].expression.op,'>=');
  const graph={version:3,board:'esp32-dev-module',pins:[],variables:model.variables.map(variable=>({...variable,initial:variable.type==='bool'?false:0,access:variable.id==='enabled'?'read':'private'})),widgets:[{id:'button',type:'button',label:'Toggle',variable:null},{id:'display',type:'display',label:'Enabled',variable:'enabled'}],blocks:[{id:'event',type:'buttonClicked',x:0,y:0,variable:null,pin:'button'},{id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'enabled',pin:null}],connections:[{from:'event',fromPort:'exec',to:'toggle',toPort:'exec'}]};
  let hosted=insertArduinoWebpage(source,{network:'wokwi'});const page=recognizeArduinoWebpages(hosted).resources[0];
  hosted=writeArduinoWebpage(hosted,page.name,page.html.replace('</body>','<button data-nv-iot-widget="button">Toggle</button><span data-nv-iot-widget="display">OFF</span></body>'));
  hosted=writeIoTDocument(hosted,graph);const digest=async bytes=>createHash('sha256').update(bytes).digest('hex');
  const generated=await prepareIoTWebGeneration(hosted,graph,{username:'test',password:'password123'},digest);
  assert.match(generated,/unsigned long currentMillis = 0UL;/);assert.match(generated,/currentMillis - previousMillis/);assert.match(generated,/nv_fw_dispatch/);
  const restoredLoop=restored.getTopBlocks(false).find(block=>block.type==='nv_proc_loop');
  const first=restoredLoop.getInputTargetBlock('DO'), remainder=first.getNextBlock();
  assert.equal(connectInsertedLogicBlock(restored,restored.newBlock('nv_proc_delay'),first),true);
  assert.equal(first.getNextBlock().type,'nv_proc_delay');
  assert.equal(first.getNextBlock().getNextBlock(),remainder,'inserting after a statement keeps the remaining stack');
  const restoredSetup=restored.getTopBlocks(false).find(block=>block.type==='nv_proc_setup');
  assert.equal(connectInsertedLogicBlock(restored,restored.newBlock('nv_proc_wifi_begin'),restoredSetup),true);
  assert.equal(restoredSetup.getInputTargetBlock('DO').type,'nv_proc_wifi_begin');
  registerIoTBlocklyBlocks(Blockly);
  const transferGraph={version:3,board:'esp32-dev-module',pins:[{name:'LED',gpio:5,direction:'output'}],
    variables:[{id:'v',name:'ledState',type:'bool',initial:false,access:'read'}],widgets:[],
    blocks:[{id:'event',type:'variableChanged',x:10,y:10,variable:'v',pin:null},
      {id:'write',type:'digitalWrite',x:20,y:20,variable:null,pin:'LED'},
      {id:'read',type:'readVariable',x:30,y:30,variable:'v',pin:null}],
    connections:[{from:'event',fromPort:'exec',to:'write',toPort:'exec'}, {from:'read',fromPort:'value',to:'write',toPort:'value'}]};
  const transfer=new Blockly.Workspace();transfer.nvModelProvider=()=>transferGraph;
  const select=(block,id)=>{const field=block.getField('REF');field.getOptions(false);field.setValue(id);};
  transfer.newBlock('nv_proc_setup');const transferLoop=transfer.newBlock('nv_proc_loop');
  const event=transfer.newBlock('nv_variable_changed');event.data=JSON.stringify({id:'event'});select(event,'v');
  const graphWrite=transfer.newBlock('nv_digital_write');graphWrite.data=JSON.stringify({id:'write'});select(graphWrite,'LED');
  const graphRead=transfer.newBlock('nv_read_variable');graphRead.data=JSON.stringify({id:'read'});select(graphRead,'v');
  graphWrite.getInput('VALUE').connection.connect(graphRead.outputConnection);
  event.getInput('DO').connection.connect(graphWrite.previousConnection);
  graphWrite.previousConnection.disconnect();transferLoop.getInput('DO').connection.connect(graphWrite.previousConnection);
  const movedGraph=graphFromBlockly(transfer,transferGraph), originalSource='void setup() {}\nvoid loop() {}\n';
  const movedSource=writeProcedureStructure(originalSource,transfer);
  assert.match(movedSource,/digitalWrite\(5, ledState\);/);
  assert.deepEqual(movedGraph.blocks.map(item=>item.id),['event']);
  graphWrite.previousConnection.disconnect();
  const conditional=transfer.newBlock('nv_proc_if'), condition=transfer.newBlock('logic_boolean');condition.setFieldValue('FALSE','BOOL');
  conditional.getInput('CONDITION').connection.connect(condition.outputConnection);
  transferLoop.getInput('DO').connection.connect(conditional.previousConnection);
  conditional.getInput('DO').connection.connect(graphWrite.previousConnection);
  assert.match(writeProcedureStructure(originalSource,transfer),/if \(false\) \{[\s\S]*digitalWrite\(5, ledState\);/);
  conditional.dispose();
  const sourceWrite=transfer.newBlock('nv_proc_digital_write');
  sourceWrite.data=JSON.stringify({procedure:recognizeArduinoProcedures(movedSource,{variables:transferGraph.variables}).functions.loop.statements[0]});
  const pin=transfer.newBlock('math_number');pin.setFieldValue('5','NUM');sourceWrite.getInput('PIN').connection.connect(pin.outputConnection);
  const reader=transfer.newBlock('nv_proc_get_boolean');select(reader,'v');sourceWrite.getInput('VALUE').connection.connect(reader.outputConnection);
  transferLoop.getInput('DO').connection.connect(sourceWrite.previousConnection);
  sourceWrite.previousConnection.disconnect();event.getInput('DO').connection.connect(sourceWrite.previousConnection);
  pin.setFieldValue('16','NUM');
  assert.throws(()=>graphFromBlockly(transfer,movedGraph),/named output GPIO/);
  assert.match(movedSource,/digitalWrite\(5, ledState\);/,'invalid transfer leaves authoritative source untouched');
  pin.setFieldValue('5','NUM');
  const returnedGraph=graphFromBlockly(transfer,movedGraph), returnedSource=writeProcedureStructure(movedSource,transfer);
  assert.doesNotMatch(returnedSource,/digitalWrite\(5, ledState\);/);
  assert.equal(returnedGraph.blocks.find(item=>item.type==='digitalWrite').pin,'LED');
  assert.equal(returnedGraph.blocks.find(item=>item.type==='readVariable').variable,'v');
  assert.ok(returnedGraph.connections.some(edge=>edge.from==='event' && edge.toPort==='exec'));
  transfer.dispose();
  workspace.dispose();restored.dispose();Blockly.Events.enable();
});
