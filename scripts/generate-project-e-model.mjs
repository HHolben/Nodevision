// Independent model-level fixture; this is not a Blockly/browser acceptance sketch.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { insertArduinoWebpage, recognizeArduinoWebpages, writeArduinoWebpage } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/ArduinoWebResources.mjs';
import { writeIoTDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs';
import { prepareIoTWebGeneration } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTWebIntegration.mjs';
import { recognizeArduinoProcedures } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/ArduinoProcedural.mjs';
import { createIoTSimulator } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTLogic.mjs';

const model={version:3,board:'esp32-dev-module',pins:[{name:'LED',gpio:5,direction:'output'}],variables:[
  {id:'enabled',name:'blinkEnabled',type:'bool',initial:false,access:'read'},
  {id:'led',name:'ledState',type:'bool',initial:false,access:'read'},
  {id:'was',name:'wasEnabled',type:'bool',initial:false,access:'private'},
  {id:'previous',name:'previousMillis',type:'uint32',initial:0,access:'private'},
  {id:'current',name:'currentMillis',type:'uint32',initial:0,access:'private'},
  {id:'interval',name:'blinkInterval',type:'uint32',initial:500,access:'read'}
],widgets:[{id:'button',type:'button',label:'Enable/Disable Blink',variable:null},
  {id:'displayEnabled',type:'display',label:'Blink enabled',variable:'enabled'},
  {id:'displayLED',type:'display',label:'LED state',variable:'led'},
  {id:'displayInterval',type:'display',label:'Blink interval',variable:'interval'}],
blocks:[{id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button'},
  {id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'enabled',pin:null}],
connections:[{from:'click',fromPort:'exec',to:'toggle',toPort:'exec'}]};
const adjustable=process.argv.includes('--project-f');
if(adjustable) {
  model.variables.find(variable=>variable.id==='interval').access='readwrite';
  model.widgets.push({id:'slider',type:'slider',label:'Interval slider',variable:'interval',min:50,max:2000,step:50,units:'ms'},
    {id:'number',type:'numberInput',label:'Interval input',variable:'interval',min:50,max:2000,step:50,units:'ms'});
}
const program=`void setup() { pinMode(5, OUTPUT); }
void loop() {
  currentMillis = millis();
  if (blinkEnabled) {
    if (!wasEnabled) { previousMillis = currentMillis; wasEnabled = true; }
    if ((currentMillis - previousMillis) >= blinkInterval) {
      previousMillis = currentMillis;
      ledState = !ledState;
      digitalWrite(5, ledState);
    }
  } else { ledState = false; digitalWrite(5, LOW); wasEnabled = false; }
}
`;
let source=insertArduinoWebpage(program,{network:'wokwi',title:'Web-controlled Blink'});
const page=recognizeArduinoWebpages(source).resources[0];
source=writeArduinoWebpage(source,page.name,page.html.replace('</body>', '<p>Blink enabled: <span id="enabledDisplay" data-nv-iot-widget="displayEnabled">OFF</span></p><p>LED state: <span id="ledDisplay" data-nv-iot-widget="displayLED">OFF</span></p><p>Blink interval: <span id="intervalDisplay" data-nv-iot-widget="displayInterval">500</span></p><button id="toggleButton" data-nv-iot-widget="button">Enable/Disable Blink</button></body>'));
if(adjustable) { const current=recognizeArduinoWebpages(source).resources[0];source=writeArduinoWebpage(source,current.name,current.html.replace('</body>','<p>Interval slider (ms): <input id="blinkSlider" type="range" min="50" max="2000" step="50" value="500" data-nv-iot-widget="slider"></p><p>Interval input (ms): <input id="blinkInput" type="number" min="50" max="2000" step="50" value="500" data-nv-iot-widget="number"></p></body>')); }
source=writeIoTDocument(source,model);
const parsed=recognizeArduinoProcedures(source,{variables:model.variables});assert.deepEqual(parsed.errors,[]);
const sim=createIoTSimulator(model,()=>{},{procedures:parsed,autoSchedule:false});
sim.start();sim.advance(100);sim.click('button');sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);
sim.advance(499);assert.equal(sim.snapshot().pins.LED,false);sim.advance(1);assert.equal(sim.snapshot().pins.LED,true);
sim.advance(500);assert.equal(sim.snapshot().pins.LED,false);sim.advance(500);assert.equal(sim.snapshot().pins.LED,true);
sim.advance(150);sim.click('button');sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);
sim.advance(1250);sim.click('button');sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);
sim.advance(499);assert.equal(sim.snapshot().pins.LED,false);sim.advance(1);assert.equal(sim.snapshot().pins.LED,true);
sim.stop();assert.equal(sim.snapshot().values.current,0);sim.dispose();
if(adjustable) {
  for(const interval of [50,100,250,500,1000,2000]) {
    const run=createIoTSimulator(model,()=>{},{procedures:parsed,autoSchedule:false});run.start();run.advance(100);run.setNumeric('slider',interval);run.advance(0);run.click('button');run.advance(0);run.advance(interval-1);assert.equal(run.snapshot().pins.LED,false);run.advance(1);assert.equal(run.snapshot().pins.LED,true);run.dispose();
  }
  const run=createIoTSimulator(model,()=>{},{procedures:parsed,autoSchedule:false});run.start();run.advance(100);run.click('button');run.advance(0);run.advance(200);run.setNumeric('number',100);run.advance(0);assert.equal(run.snapshot().pins.LED,true);run.dispose();
}
const digest=async bytes=>createHash('sha256').update(bytes).digest('hex');
const credentials={username:'wokwi',password:'simulation-only'};
const generated=await prepareIoTWebGeneration(source,model,credentials,digest);
assert.match(generated,/String\(blinkInterval\)/);
assert.equal(await prepareIoTWebGeneration(generated,model,credentials,digest),generated);
const directory=`artifacts/project-${adjustable?'f':'e'}/model-generated`;
await mkdir(directory,{recursive:true});await writeFile(`${directory}/source.ino`,source);await writeFile(`${directory}/sketch.ino`,generated);
console.log(`PASS: model-generated Project ${adjustable?'F':'E'}; deterministic timing and regeneration`);
