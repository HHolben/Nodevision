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
  workspace.dispose();restored.dispose();Blockly.Events.enable();
});
