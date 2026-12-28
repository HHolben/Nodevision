import test from 'node:test';
import assert from 'node:assert/strict';
import { readIoTDocument, validateIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { createArduinoDocumentModel } from './ArduinoDocumentModel.mjs';
import { createIoTSimulator, upgradeIoTDocument } from './IoTLogic.mjs';
import { migrateLegacyArduinoEvents, projectArduinoEvents } from './ArduinoProgram.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { renderArduinoStatement, stepArduinoFrames, hasArduinoFrameWork } from './ArduinoStatements.mjs';
import { assertIoTFirmwareCurrent } from './IoTFirmwareConsistency.mjs';
import { prepareIoTWebGeneration } from './IoTWebIntegration.mjs';

const source='// handwritten code remains authoritative\nWebServer server(80);\nvoid setup() { server.begin(); }\nvoid loop() { server.handleClient(); }\n';
const provenance={kind:'generated'};
const reference=(id,name,type='bool')=>({type:'variable',valueType:type==='bool'?'Boolean':'Number',...(type==='uint32'?{numericType:'uint32'}:{}),id,name});
const boolean=value=>({type:'boolean',valueType:'Boolean',value});
const assign=(id,target,valueExpression)=>({id,type:'setVariable',provenance,target,valueExpression});
function fixture() {
  const blink={id:'v1',name:'blinkEnabled',type:'bool'}, previous={id:'v2',name:'previousMillis',type:'uint32'}, led={id:'v3',name:'ledState',type:'bool'};
  return {version:4,board:'esp32-dev-module',pins:[{name:'LED',gpio:5,direction:'output'}],variables:[{...blink,initial:false,access:'read'},{...previous,initial:0,access:'private'},{...led,initial:true,access:'read'}],widgets:[{id:'button',type:'button',label:'Toggle',variable:null}],
    entryPoints:[{id:'event1',kind:'buttonClicked',bindingId:'button',provenance,body:[
      assign('s1',blink,{type:'not',valueType:'Boolean',operand:reference('v1','blinkEnabled')}),
      {id:'s2',type:'if',provenance,expression:reference('v1','blinkEnabled'),body:[assign('s3',previous,{type:'millis',valueType:'Number',numericType:'uint32'}),{id:'s4',type:'serialPrintln',provenance,args:[{text:'"Blink enabled"'}]}],elseBody:[assign('s5',led,boolean(false)),{id:'s6',type:'digitalWrite',provenance,pinName:'LED',args:[{text:'5'}],valueExpression:boolean(false)},{id:'s7',type:'serialPrintln',provenance,args:[{text:'"Blink disabled"'}]}]},
    ]}],workspace:{positions:[{id:'event1',x:20,y:30}]}};
}

test('recursive v4 event metadata survives production source serialization and document history',()=>{
  const model=fixture(), written=writeIoTDocument(source,model), document=createArduinoDocumentModel(source);
  document.change(written,0,null); document.saved(document.snapshot().text);
  const reopened=createArduinoDocumentModel(document.snapshot().text), result=readIoTDocument(reopened.snapshot().text).model;
  assert.deepEqual(result,model); assert.equal(writeIoTDocument(written,result),written);
  assert.ok(written.startsWith(source)); assert.match(written,/\/\/ @nodevision-iot-v4 /);
  assert.equal(upgradeIoTDocument(result),result);
  const body=result.entryPoints[0].body, cpp=body.map(node=>renderArduinoStatement(node)).join('\n');
  assert.match(cpp,/previousMillis = millis\(\)/); assert.match(cpp,/digitalWrite\(5, LOW\)/);
  const values={v1:false,v2:0,v3:true}, effects=[];
  const context={time:123,getVariable:id=>values[id],setVariable:(id,value)=>{values[id]=value;effects.push([id,value]);},digitalWrite:(pin,value)=>effects.push([pin,value]),serialWrite:(value,newline)=>effects.push([value,newline]),warning:message=>{throw Error(message);},unsupported:node=>{throw Error(node.type);}};
  function click(){const frames=[{nodes:body,index:0}];while(hasArduinoFrameWork(frames))stepArduinoFrames(frames,context);}
  click(); click();
  assert.deepEqual(effects,[['v1',true],['v2',123],['Blink enabled',true],['v1',false],['v3',false],[5,false],['Blink disabled',true]]);
});

test('recursive event validation rejects damaged identity, binding, type, scope and layout',()=>{
  const cases=[
    model=>{model.entryPoints[0].body[1].body[0].id='s1';},
    model=>{model.entryPoints[0].bindingId='missing';},
    model=>{model.entryPoints[0].body[0].valueExpression.operand.name='other';},
    model=>{model.entryPoints[0].body[1].elseBody[1].pinName='missing';},
    model=>{model.entryPoints[0].body.push({id:'extra',type:'break',provenance});},
    model=>{model.workspace.positions.push({...model.workspace.positions[0]});},
    model=>{model.entryPoints[0].body[1].body[0].extra='ignored';},
  ];
  for (const mutate of cases) {const model=fixture();mutate(model);assert.throws(()=>validateIoTDocument(model));}
});

test('recursive metadata survives the production document session save and reopen',async()=>{
  const {mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os'); const {join}=await import('node:path');
  const {createHash}=await import('node:crypto');
  const dir=await mkdtemp(join(tmpdir(),'nv-events-')), path=join(dir,'sketch.ino');
  const savedFetch=globalThis.fetch, savedWindow=globalThis.window;
  try {
    await writeFile(path,source);
    globalThis.window={NodevisionState:{},activePanel:'GraphicalEditor'};
    globalThis.fetch=async (url,options)=>{
      assert.equal(url,'/api/save'); const request=JSON.parse(options.body), original=await readFile(path);
      assert.equal(request.expectedSha256,createHash('sha256').update(original).digest('hex'));
      await writeFile(path,request.content); return new Response(JSON.stringify({success:true}),{status:200});
    };
    const {register}=await import('node:module');
    register(new URL('../../../../../scripts/arduino-session-test-loader.mjs',import.meta.url));
    const {createArduinoDocumentSession}=await import('./ArduinoDocumentSession.mjs');
    const host=()=>({isConnected:true,dataset:{},closest:()=>null});
    const textarea=text=>Object.assign(new EventTarget(),{value:text,selectionStart:0,selectionEnd:0,scrollTop:0,setSelectionRange(){}});
    const bytes=await readFile(path), field=textarea(source), session=await createArduinoDocumentSession({filePath:'sketch.ino',host:host(),textarea:field,bytes});
    field.value=writeIoTDocument(source,fixture()); field.dispatchEvent(new Event('input'));
    assert.equal(await session.save(),true); session.destroy();
    const stored=await readFile(path), field2=textarea(stored.toString()), reopened=await createArduinoDocumentSession({filePath:'sketch.ino',host:host(),textarea:field2,bytes:stored});
    const reopenedModel=readIoTDocument(reopened.getContent()).model;
    assert.deepEqual(reopenedModel,fixture());
    const procedures=recognizeArduinoProcedures(reopened.getContent(),{variables:reopenedModel.variables});
    const sim=createIoTSimulator(reopenedModel,()=>{},{procedures,autoSchedule:false});
    sim.start(); sim.advance(25); sim.click('button'); sim.advance(0);
    assert.equal(sim.snapshot().values.v2,25); sim.click('button'); sim.advance(0);
    assert.equal(sim.snapshot().values.v3,false); assert.equal(sim.snapshot().pins.LED,false); sim.dispose();
    if (process.env.NODEVISION_EVENT_COMPILE_DIR) {
      // This isolated compile fixture exercises the reopened statement emitter;
      // it is not yet the generated webpage dispatcher or an editor-produced sketch.
      const {mkdir}=await import('node:fs/promises');
      const sketchDir=join(process.env.NODEVISION_EVENT_COMPILE_DIR,'NestedEvent');
      await mkdir(sketchDir,{recursive:true});
      const body=reopenedModel.entryPoints[0].body.map(node=>`  ${renderArduinoStatement(node)}`).join('\n');
      await writeFile(join(sketchDir,'NestedEvent.ino'),`#include <Arduino.h>\nbool blinkEnabled = false;\nunsigned long previousMillis = 0;\nbool ledState = false;\nvoid onToggleButtonClicked() {\n${body}\n}\nvoid setup() { Serial.begin(115200); onToggleButtonClicked(); }\nvoid loop() {}\n`);
    }
    assert.equal(await reopened.save(),true); assert.equal(await readFile(path,'utf8'),stored.toString()); reopened.destroy();
  } finally {globalThis.fetch=savedFetch;globalThis.window=savedWindow;await rm(dir,{recursive:true,force:true});}
});

test('a reopened recursive event executes through the production simulator without a legacy graph',()=>{
  const model=readIoTDocument(writeIoTDocument(source,fixture())).model;
  const code='WebServer server(80); void setup(){server.begin();} void loop(){server.handleClient();}';
  const procedures=recognizeArduinoProcedures(code,{variables:model.variables});
  const sim=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});
  sim.start(); sim.advance(25); sim.click('button'); sim.advance(0);
  assert.equal(sim.snapshot().values.v1,true); assert.equal(sim.snapshot().values.v2,25);
  sim.click('button'); sim.advance(0);
  assert.equal(sim.snapshot().values.v1,false); assert.equal(sim.snapshot().values.v3,false); assert.equal(sim.snapshot().pins.LED,false);
  sim.dispose();
});

test('actual D, E and F graphs yield validated migration candidates without modifying source',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {createHash}=await import('node:crypto');
  const digest=async bytes=>createHash('sha256').update(bytes).digest('hex');
  for (const path of ['../../../../../artifacts/blockly/project-d.ino','../../../../../artifacts/project-e/project-e.ino','../../../../../artifacts/project-f/project-f.ino']) {
    const original=await readFile(new URL(path,import.meta.url),'utf8'), legacy=readIoTDocument(original).model, before=structuredClone(legacy);
    const candidate=migrateLegacyArduinoEvents(legacy);
    assert.deepEqual(legacy,before); assert.equal(writeIoTDocument(original,legacy),original);
    const reopened=readIoTDocument(writeIoTDocument(original,candidate)).model;
    assert.deepEqual(reopened,candidate);
    assert.deepEqual(reopened.widgets,legacy.widgets);
    assert.deepEqual(projectArduinoEvents(reopened).map(event=>[event.id,event.type,event.widget,event.variable,event.statements.map(node=>node.id)]),
      projectArduinoEvents(legacy).map(event=>[event.id,event.type,event.widget,event.variable,event.statements.map(node=>node.graphId)]));
    const beforeProcedures=recognizeArduinoProcedures(original,{variables:legacy.variables});
    const afterProcedures=recognizeArduinoProcedures(original,{variables:reopened.variables});
    const beforeSim=createIoTSimulator(legacy,()=>{},{procedures:beforeProcedures,autoSchedule:false});
    const afterSim=createIoTSimulator(reopened,()=>{},{procedures:afterProcedures,autoSchedule:false});
    beforeSim.start(); afterSim.start();
    const button=legacy.widgets.find(widget=>widget.type==='button'), snapshots=[];
    for (const time of [0,500,500]) {
      if (time===0) { beforeSim.click(button.id); afterSim.click(button.id); }
      beforeSim.advance(time); afterSim.advance(time);
      assert.deepEqual(afterSim.snapshot().values,beforeSim.snapshot().values);
      assert.deepEqual(afterSim.snapshot().pins,beforeSim.snapshot().pins);
      snapshots.push({values:beforeSim.snapshot().values,pins:beforeSim.snapshot().pins});
    }
    beforeSim.dispose(); afterSim.dispose();
    const stale=writeIoTDocument(original,candidate);
    await assert.rejects(assertIoTFirmwareCurrent(stale,digest),/Cannot save this sketch safely/);
    const credential=name=>JSON.parse(original.match(new RegExp(`static const char nv_fw_${name}\\[\\] = ("(?:[^"\\\\]|\\\\.)*");`))[1]);
    const credentials={username:credential('username'),password:credential('password')};
    const regenerated=await prepareIoTWebGeneration(stale,candidate,credentials,digest);
    await assertIoTFirmwareCurrent(regenerated,digest);
    assert.equal(await prepareIoTWebGeneration(regenerated,candidate,credentials,digest),regenerated);
    await assert.rejects(prepareIoTWebGeneration(stale.replace('tail >= 4096','tail >= 4000'),candidate,credentials,digest),/edited by hand/);

    const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
    const {tmpdir}=await import('node:os'); const {join}=await import('node:path');
    const directory=await mkdtemp(join(tmpdir(),'nv-migrate-')), disk=join(directory,'sketch.ino');
    const oldWindow=globalThis.window, oldFetch=globalThis.fetch;
    try {
      await writeFile(disk,original);
      globalThis.window={NodevisionState:{},activePanel:'GraphicalEditor'};
      globalThis.fetch=async (url,options)=>{
        assert.equal(url,'/api/save'); const request=JSON.parse(options.body), current=await readFile(disk);
        assert.equal(request.expectedSha256,await digest(current)); await writeFile(disk,request.content);
        return new Response(JSON.stringify({success:true}),{status:200});
      };
      const {register}=await import('node:module'); register(new URL('../../../../../scripts/arduino-session-test-loader.mjs',import.meta.url));
      const {createArduinoDocumentSession}=await import('./ArduinoDocumentSession.mjs');
      const host=()=>({isConnected:true,dataset:{},closest:()=>null});
      const textarea=text=>Object.assign(new EventTarget(),{value:text,selectionStart:0,selectionEnd:0,scrollTop:0,setSelectionRange(){}});
      const field=textarea(original), session=await createArduinoDocumentSession({filePath:'migration.ino',host:host(),textarea:field,bytes:await readFile(disk)});
      field.value=regenerated; field.dispatchEvent(new Event('input')); assert.equal(await session.save(),true); session.destroy();
      const saved=await readFile(disk), reopenedSession=await createArduinoDocumentSession({filePath:'migration.ino',host:host(),textarea:textarea(saved.toString()),bytes:saved});
      const reopenedModel=readIoTDocument(reopenedSession.getContent()).model;
      assert.deepEqual(reopenedModel,candidate);
      const reopenedProcedures=recognizeArduinoProcedures(reopenedSession.getContent(),{variables:reopenedModel.variables});
      const reopenedSim=createIoTSimulator(reopenedModel,()=>{},{procedures:reopenedProcedures,autoSchedule:false});
      reopenedSim.start();reopenedSim.click(button.id);
      for (const [index,time] of [0,500,500].entries()) {reopenedSim.advance(time);assert.deepEqual(reopenedSim.snapshot().values,snapshots[index].values);assert.deepEqual(reopenedSim.snapshot().pins,snapshots[index].pins);}
      reopenedSim.dispose();
      assert.equal(await reopenedSession.save(),true); reopenedSession.destroy();
      if (process.env.NODEVISION_MIGRATION_COMPILE_DIR) {
        const {mkdir}=await import('node:fs/promises');
        const name=path.includes('project-d')?'D':path.includes('project-e')?'E':'F';
        const sketch=join(process.env.NODEVISION_MIGRATION_COMPILE_DIR,name); await mkdir(sketch,{recursive:true}); await writeFile(join(sketch,`${name}.ino`),saved);
      }
    } finally {globalThis.window=oldWindow;globalThis.fetch=oldFetch;await rm(directory,{recursive:true,force:true});}
  }
});

test('an unattached legacy value block is preserved by refusing migration',()=>{
  const model={version:3,board:'esp32-dev-module',pins:[],variables:[{id:'v',name:'state',type:'bool',initial:false,access:'read'}],widgets:[],blocks:[{id:'orphan',type:'readVariable',x:0,y:0,variable:'v',pin:null}],connections:[]};
  const before=structuredClone(model); assert.throws(()=>migrateLegacyArduinoEvents(model),/unattached/); assert.deepEqual(model,before);
});
