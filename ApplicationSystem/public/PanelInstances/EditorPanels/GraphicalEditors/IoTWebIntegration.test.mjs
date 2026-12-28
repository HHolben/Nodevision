import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insertArduinoWebpage, recognizeArduinoWebpages, writeArduinoWebpage, inspectArduinoWebController } from './ArduinoWebResources.mjs';
import { writeIoTDocument, readIoTDocument } from './IoTDocument.mjs';
import { prepareIoTWebGeneration } from './IoTWebIntegration.mjs';
import { createIoTSimulator } from './IoTLogic.mjs';
import { generateIoTWebController } from './IoTWebGenerate.mjs';
import { assertIoTFirmwareCurrent, synchronizeIoTFirmware } from './IoTFirmwareConsistency.mjs';
import { migrateLegacyArduinoEvents } from './ArduinoProgram.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { reconcileArduinoVariableEdits } from './ArduinoVariableEdits.mjs';

const digest = async bytes => createHash('sha256').update(bytes).digest('hex');
const credentials = { username:'test-user', password:'test-password' };
const model = (pin=5, name='ledState') => ({ version:2, board:'esp32-dev-module', pins:[{ name:'LED', gpio:pin, direction:'output' }],
  variables:[{ id:'v1', name, initial:false, access:'read' }, { id:'secret', name:'internalFlag', initial:false, access:'private' }],
  widgets:[{ id:'button1', type:'button', label:'Toggle LED', variable:null }, { id:'display1', type:'display', label:'LED Status', variable:'v1' }, { id:'display2', type:'display', label:'Copy', variable:'v1' }],
  blocks:[{ id:'event',type:'buttonClicked',x:0,y:0,variable:null,pin:'button1' }, { id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'v1',pin:null }, { id:'changed',type:'variableChanged',x:0,y:0,variable:'v1',pin:null }, { id:'write',type:'digitalWrite',x:0,y:0,variable:null,pin:'LED' }],
  connections:[{ from:'event',fromPort:'exec',to:'toggle',toPort:'exec' },{ from:'changed',fromPort:'exec',to:'write',toPort:'exec' },{ from:'changed',fromPort:'value',to:'write',toPort:'value' }] });
function fixture() {
  const input = readFileSync(new URL('../../../../../scripts/fixtures/arduino-acceptance/WiFiConnection/WiFiConnection.ino', import.meta.url), 'utf8');
  let source = insertArduinoWebpage(input, { name:'ledPage', route:'/led', title:'LED Controller' });
  const page = recognizeArduinoWebpages(source).resources[0];
  source = writeArduinoWebpage(source, page.name, page.html.replace('</body>', '<button id="toggleButton" data-nv-iot-widget="button1">Toggle LED</button><p>LED Status: <span data-nv-iot-widget="display1" data-nv-iot-true="ON" data-nv-iot-false="OFF" data-nv-iot-interval="500">OFF</span></p><p>Copy: <span data-nv-iot-widget="display2" data-nv-iot-interval="750">OFF</span></p></body>'));
  return writeIoTDocument(source, model());
}
function resolveConflict(source) {
  const conflicts = inspectArduinoWebController(source, model(), 'server').conflicts;
  assert.equal(conflicts.length, 1); assert.equal(conflicts[0].text, 'digitalWrite(5, HIGH);'); assert.equal(conflicts[0].removable, true);
  const conflict = conflicts[0]; return source.slice(0, conflict.start) + source.slice(conflict.end);
}

test('generation requires explicit conflict resolution and is deterministic', async () => {
  const source = fixture();
  await assert.rejects(() => prepareIoTWebGeneration(source, model(), credentials, digest), /handwritten digitalWrite/);
  const clean = resolveConflict(source), generated = await prepareIoTWebGeneration(clean, model(), credentials, digest);
  assert.equal(await prepareIoTWebGeneration(generated, model(), credentials, digest), generated);
  assert.deepEqual(readIoTDocument(generated).model, model());
  assert.ok(generated.includes('Serial.println(" Connected!");'));
  assert.ok(generated.includes('WiFi.begin("Wokwi-GUEST", "", 6);'));
  assert.equal((generated.match(/pinMode\(5, OUTPUT\)/g) || []).length, 1);
  assert.ok(generated.includes('data-nv-iot-interval="500"'));
  assert.ok(generated.includes("request('/__nodevision/action'"));
  const renamed = structuredClone(model()); renamed.variables[0].name = 'ledPower';
  const changed = await prepareIoTWebGeneration(writeIoTDocument(generated, renamed), renamed, credentials, digest);
  assert.match(changed, /bool ledPower = false/);
  assert.match(changed, /digitalWrite\(5, ledPower \? HIGH : LOW\)/);
  assert.equal(await prepareIoTWebGeneration(changed, renamed, credentials, digest), changed);
  await assert.rejects(() => prepareIoTWebGeneration(generated.replace('tail >= 4096', 'tail >= 4000'), model(), credentials, digest), /edited by hand/);
  await assert.rejects(() => prepareIoTWebGeneration(generated.replace('Device connection or sign-in failed.', 'Oops.'), model(), credentials, digest), /webpage script was edited/);
});

test('save consistency detects stale and hand-edited generated firmware without changing the source', async () => {
  const source = await prepareIoTWebGeneration(resolveConflict(fixture()), model(), credentials, digest);
  await assertIoTFirmwareCurrent(source, digest);
  const moved=structuredClone(model()); moved.blocks[0].x=234;
  await assertIoTFirmwareCurrent(writeIoTDocument(source,moved),digest);
  const changed=structuredClone(model()); changed.variables[0].initial=true;
  const stale=writeIoTDocument(source,changed), before=stale;
  await assert.rejects(()=>assertIoTFirmwareCurrent(stale,digest),/Cannot save.*changed.*Regenerate firmware/);
  assert.equal(stale,before);
  const edited=source.replace('tail >= 4096','tail >= 4000');
  await assert.rejects(()=>assertIoTFirmwareCurrent(edited,digest),/edited by hand/);
  const regenerated=await prepareIoTWebGeneration(stale,changed,credentials,digest);
  await assertIoTFirmwareCurrent(regenerated,digest);
  const escaped=await prepareIoTWebGeneration(resolveConflict(fixture()),model(),{username:'user"\\name',password:'secret"\\pass123'},digest);
  await assertIoTFirmwareCurrent(escaped,digest);
  await assertIoTFirmwareCurrent('void setup() {}\nvoid loop() {}\n',digest);
});

test('recursive graphical transactions synchronize protected firmware atomically and reject conflicts',async()=>{
  const legacy=await prepareIoTWebGeneration(resolveConflict(fixture()),model(),credentials,digest);
  const recursive=migrateLegacyArduinoEvents(model());
  const migrated=await synchronizeIoTFirmware(legacy,writeIoTDocument(legacy,recursive),digest);
  await assertIoTFirmwareCurrent(migrated,digest);
  const edited=structuredClone(recursive);
  edited.entryPoints.find(event=>event.kind==='buttonClicked').body[0].valueExpression={type:'boolean',valueType:'Boolean',value:true};
  const result=await synchronizeIoTFirmware(migrated,writeIoTDocument(migrated,edited),digest);
  await assertIoTFirmwareCurrent(result,digest);assert.match(result,/bool next = true;/);
  const renamed=structuredClone(edited);renamed.variables[0].name='ledPower';
  const renamedSource=reconcileArduinoVariableEdits(result,edited,renamed);
  const renamedResult=await synchronizeIoTFirmware(result,renamedSource,digest);
  await assertIoTFirmwareCurrent(renamedResult,digest);
  assert.equal(readIoTDocument(renamedResult).model.entryPoints[1].body[0].valueExpression.name,'ledPower');
  const conflict=migrated.replace('tail >= 4096','tail >= 4000');
  await assert.rejects(()=>synchronizeIoTFirmware(conflict,writeIoTDocument(conflict,edited),digest),/edited by hand/);
  assert.equal(conflict.includes('tail >= 4000'),true);
});

test('actual Projects D, E and F can be checked without migration or rewriting', async () => {
  for (const path of ['../../../../../artifacts/blockly/project-d.ino','../../../../../artifacts/project-e/project-e.ino','../../../../../artifacts/project-f/project-f.ino']) {
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    await assertIoTFirmwareCurrent(source,digest);
  }
});

test('generated firmware matches simulation and rejects unauthorized or invalid requests on a host stub', async t => {
  if (spawnSync('g++',['--version']).error?.code === 'ENOENT') return t.skip('g++ unavailable');
  const sim = createIoTSimulator(model()); sim.start();
  assert.equal(sim.snapshot().pins.LED, false);
  for (let i=0; i<4; i++) { sim.click('button1'); assert.equal(sim.snapshot().pins.LED, i % 2 === 0); }
  const source = await prepareIoTWebGeneration(resolveConflict(fixture()), model(), credentials, digest);
  const dir = mkdtempSync(join(tmpdir(), 'nv-web-firmware-'));
  try {
    writeFileSync(join(dir, 'Arduino.h'), `#pragma once\n#include <string>\n#include <cstdint>\n#define OUTPUT 1\n#define HIGH 1\n#define LOW 0\n#define WL_CONNECTED 3\nstruct String:std::string { using std::string::string; String(const std::string& s):std::string(s){} };\ninline String operator+(const String& a,const String& b){ return String(static_cast<const std::string&>(a)+static_cast<const std::string&>(b)); }\nextern int pinValue; inline void pinMode(int,int) {} inline void digitalWrite(int,int v){pinValue=v;} inline void delay(int){}\nstruct S { void begin(int){} void print(const char*){} void println(const char*){} }; extern S Serial;\n`);
    writeFileSync(join(dir, 'WiFi.h'), '#pragma once\nstruct W { void begin(const char*,const char*,int){} int status(){return WL_CONNECTED;} }; extern W WiFi;\n');
    writeFileSync(join(dir, 'WebServer.h'), `#pragma once\n#define HTTP_GET 0\n#define HTTP_POST 1\nstruct WebServer { int status=0; bool auth=false, valid=true, read=false; String action="button1", reply=""; WebServer(int){} template<class F> void on(const char*,F){} template<class F> void on(const char*,int,F){} void begin(){} void handleClient(){} bool authenticate(const char*,const char*){return auth;} void requestAuthentication(){status=401;} int args(){return read?0:(valid?1:2);} bool hasArg(const char*){return true;} String arg(const char*){return action;} String header(const char*){return valid?"1":"bad";} void sendHeader(const char*,const char*){} void collectHeaders(const char**,int){} void send(int s,const char*,const String& r){status=s;reply=r;} };\n`);
    const main = `\nint pinValue=-1; S Serial; W WiFi;\nint main(){ setup(); if(pinValue!=0 || ledState) return 1; server.auth=false; server.read=true; nv_fw_state(); if(server.status!=403 || ledState || pinValue) return 2; server.read=false; nv_fw_action(); if(server.status!=403 || ledState || pinValue) return 2; server.auth=true; server.valid=false; nv_fw_action(); if(server.status!=400 || ledState || pinValue) return 3; server.valid=true; server.action="unknown"; nv_fw_action(); if(server.status!=404 || ledState || pinValue) return 4; server.action="button1"; for(int i=0;i<4;i++){nv_fw_action(); if(server.status!=200 || ledState!=(i%2==0) || pinValue!=(i%2==0)) return 5; server.read=true; nv_fw_state(); if(server.status!=200 || server.reply.find("v1")==String::npos || server.reply.find("secret")!=String::npos || server.reply.find(i%2==0?"true":"false")==String::npos) return 6; server.read=false;} return 0;}\n`;
    writeFileSync(join(dir,'test.cpp'), '#include "Arduino.h"\n' + source + main);
    const build = spawnSync('g++',['-std=c++17','-I',dir,join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr || build.error?.message);
    assert.equal(spawnSync(join(dir,'test')).status,0);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('generation supports other output pins and names', async () => {
  let source = fixture().replaceAll('pinMode(5, OUTPUT)', 'pinMode(18, OUTPUT)').replaceAll('digitalWrite(5, HIGH)', 'digitalWrite(18, HIGH)');
  const alternative = model(18, 'lampActive'); source = writeIoTDocument(source, alternative);
  const conflict = inspectArduinoWebController(source, alternative, 'server').conflicts[0]; source = source.slice(0,conflict.start) + source.slice(conflict.end);
  const generated = await prepareIoTWebGeneration(source, alternative, credentials, digest);
  assert.match(generated, /bool lampActive = false/); assert.match(generated, /digitalWrite\(18, lampActive \? HIGH : LOW\)/);
});

test('marker-like text inside HTML cannot impersonate a generated firmware region', async () => {
  let source = fixture();
  const page = recognizeArduinoWebpages(source).resources[0];
  const fake = `\n// @nodevision-iot-generated-v1 begin ${'a'.repeat(64)}\nnot firmware\n// @nodevision-iot-generated-v1 end\n`;
  source = writeArduinoWebpage(source, page.name, page.html.replace('</body>', `<pre>${fake}</pre></body>`));
  assert.equal(readIoTDocument(source).model.variables[0].name, 'ledState');
  const generated = await prepareIoTWebGeneration(resolveConflict(source), model(), credentials, digest);
  assert.ok(recognizeArduinoWebpages(generated).resources[0].html.includes(fake));
  assert.equal(await prepareIoTWebGeneration(generated, model(), credentials, digest), generated);
});

test('implicit variable-change feedback is rejected for deployment', async () => {
  const feedback = model();
  feedback.blocks.push({ id:'again', type:'toggleBoolean', x:0, y:0, variable:'v1', pin:null });
  feedback.connections = feedback.connections.filter(edge => !(edge.from === 'changed' && edge.fromPort === 'exec'));
  feedback.connections.push({ from:'changed', fromPort:'exec', to:'again', toPort:'exec' }, { from:'again', fromPort:'exec', to:'write', toPort:'exec' });
  const source = writeIoTDocument(resolveConflict(fixture()), feedback);
  await assert.rejects(() => prepareIoTWebGeneration(source, feedback, credentials, digest), /feedback/);
});

test('projected event sequences preserve FIFO order in simulator and generated firmware', t => {
  if (spawnSync('g++',['--version']).error?.code==='ENOENT') return t.skip('g++ unavailable');
  const program={version:2,board:'esp32-dev-module',pins:[],
    variables:[{id:'a',name:'first',initial:false,access:'private'},{id:'b',name:'second',initial:false,access:'private'},{id:'c',name:'copied',initial:false,access:'read'}],
    widgets:[{id:'button',type:'button',label:'Run',variable:null},{id:'display',type:'display',label:'Copy',variable:'c'}],
    blocks:[{id:'click',type:'buttonClicked',x:0,y:0,variable:null,pin:'button'},
      {id:'toggleA',type:'toggleBoolean',x:0,y:0,variable:'a',pin:null},{id:'copy',type:'setVariable',x:0,y:0,variable:'c',pin:null},
      {id:'readB',type:'readVariable',x:0,y:0,variable:'b',pin:null},{id:'changedA',type:'variableChanged',x:0,y:0,variable:'a',pin:null},
      {id:'toggleB',type:'toggleBoolean',x:0,y:0,variable:'b',pin:null}],
    connections:[{from:'click',fromPort:'exec',to:'toggleA',toPort:'exec'},{from:'toggleA',fromPort:'exec',to:'copy',toPort:'exec'},
      {from:'readB',fromPort:'value',to:'copy',toPort:'value'},{from:'changedA',fromPort:'exec',to:'toggleB',toPort:'exec'}]};
  const sim=createIoTSimulator(program);sim.start();sim.click('button');assert.deepEqual(sim.snapshot().values,{a:true,b:true,c:false});sim.dispose();
  const code=generateIoTWebController(program,{server:'server',...credentials});
  const directory=mkdtempSync(join(tmpdir(),'nv-fifo-firmware-'));
  try {
    const stub=`#include <string>\n#include <cstdint>\n#define HTTP_GET 0\n#define HTTP_POST 1\nstruct String:std::string {using std::string::string; String(const std::string&s):std::string(s){} };\ninline String operator+(const String&a,const String&b){return String(static_cast<const std::string&>(a)+static_cast<const std::string&>(b));}\nstruct Server { bool authenticate(const char*,const char*){return true;} int args(){return 0;} bool hasArg(const char*){return true;} String arg(const char*){return "button";} String header(const char*){return "1";} void sendHeader(const char*,const char*){} void send(int,const char*,const String&){} void collectHeaders(const char**,int){} template<class F> void on(const char*,int,F){} } server;\n`;
    writeFileSync(join(directory,'test.cpp'),stub+code+'\nint main(){return !nv_fw_dispatch("button") || !first || !second || copied;}\n');
    const build=spawnSync('g++',['-std=c++17',join(directory,'test.cpp'),'-o',join(directory,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);assert.equal(spawnSync(join(directory,'test')).status,0);
    const migrated=migrateLegacyArduinoEvents(program);
    const procedures=recognizeArduinoProcedures('WebServer server(80); void setup(){server.begin();} void loop(){server.handleClient();}',{variables:migrated.variables});
    const migratedSim=createIoTSimulator(migrated,()=>{},{procedures,autoSchedule:false});
    migratedSim.start();migratedSim.click('button');migratedSim.advance(0);
    assert.deepEqual(migratedSim.snapshot().values,{a:true,b:true,c:false});migratedSim.dispose();
    const migratedCode=generateIoTWebController(migrated,{server:'server',...credentials});
    writeFileSync(join(directory,'test.cpp'),stub+migratedCode+'\nint main(){return !nv_fw_dispatch("button") || !first || !second || copied;}\n');
    const migratedBuild=spawnSync('g++',['-std=c++17',join(directory,'test.cpp'),'-o',join(directory,'test')],{encoding:'utf8'});
    assert.equal(migratedBuild.status,0,migratedBuild.stderr);assert.equal(spawnSync(join(directory,'test')).status,0);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('v4 recursive dispatcher matches simulation for nested control, expressions and FIFO changes', t => {
  if (spawnSync('g++',['--version']).error?.code==='ENOENT') return t.skip('g++ unavailable');
  const program=migrateLegacyArduinoEvents(model());
  program.variables.push({id:'counter',name:'counter',type:'uint32',initial:0,access:'read'});
  const provenance={kind:'generated'}, variable=(id,name,type='Boolean')=>({type:'variable',valueType:type,...(type==='Number'?{numericType:'uint32'}:{}),id,name});
  const number=value=>({type:'number',valueType:'Number',numericType:'int32',value});
  const compare=(op,value)=>({type:'binary',valueType:'Boolean',op,left:variable('counter','counter','Number'),right:number(value)});
  const increment=id=>({id,type:'setVariable',provenance,target:{id:'counter',name:'counter',type:'uint32'},valueExpression:{type:'binary',valueType:'Number',numericType:'uint32',op:'+',left:variable('counter','counter','Number'),right:number(1)}});
  const print=(id,text)=>({id,type:'serialPrintln',provenance,args:[{text:JSON.stringify(text)}]});
  const event=program.entryPoints.find(item=>item.kind==='buttonClicked');
  event.body.push({id:'condition',type:'if',provenance,expression:variable('v1','ledState'),body:[
    {id:'repeat',type:'repeat',provenance,args:[{text:'2'}],body:[increment('increment'),{id:'skip',type:'if',provenance,expression:compare('==',1),body:[{id:'continue',type:'continue',provenance}],elseBody:null},print('tick','tick')]},
    {id:'while',type:'while',provenance,expression:compare('<',3),body:[increment('third')]},
    {id:'wait',type:'delay',provenance,args:[{text:'2'}]},print('done','done')],
    elseBody:[{id:'off',type:'digitalWrite',provenance,pinName:'LED',args:[{text:'5'}],valueExpression:{type:'boolean',valueType:'Boolean',value:false}},print('disabled','disabled')]});
  assert.equal('blocks' in program,false); assert.equal('connections' in program,false);
  const procedures=recognizeArduinoProcedures('WebServer server(80); void setup(){server.begin();} void loop(){server.handleClient();}',{variables:program.variables});
  const sim=createIoTSimulator(program,()=>{},{procedures,autoSchedule:false});sim.start();sim.click('button1');sim.advance(5);
  assert.equal(sim.snapshot().values.counter,3);assert.equal(sim.snapshot().pins.LED,true);assert.equal(sim.snapshot().procedural.serial,'tick\ndone\n');
  sim.click('button1');sim.advance(5);assert.equal(sim.snapshot().pins.LED,false);assert.equal(sim.snapshot().procedural.serial,'tick\ndone\ndisabled\n');sim.dispose();
  const code=generateIoTWebController(program,{server:'server',...credentials});
  const dir=mkdtempSync(join(tmpdir(),'nv-v4-dispatch-'));
  try {
    const stub=`#include <string>\n#include <cstdint>\n#define OUTPUT 1\n#define HIGH 1\n#define LOW 0\n#define HTTP_GET 0\n#define HTTP_POST 1\nstruct String:std::string {using std::string::string; String(const std::string&s):std::string(s){} String(unsigned long n):std::string(std::to_string(n)){} };\ninline String operator+(const String&a,const String&b){return String(static_cast<const std::string&>(a)+static_cast<const std::string&>(b));}\nint pin=0; void digitalWrite(int,int v){pin=v;} void pinMode(int,int){} void delay(int){}\nstruct SerialStub{std::string text;void println(const char*s){text+=s;text+='\\n';}} Serial;\nstruct Server {bool auth=false;int status=0;String action="button1";bool authenticate(const char*,const char*){return auth;} int args(){return 1;} bool hasArg(const char*){return true;} String arg(const char*){return action;} String header(const char*){return "1";} void sendHeader(const char*,const char*){} void send(int s,const char*,const String&){status=s;} void collectHeaders(const char**,int){} template<class F> void on(const char*,int,F){} } server;\n`;
    const main=`\nint main(){nv_fw_action();if(server.status!=403||ledState)return 3;server.auth=true;server.action="event";nv_fw_action();if(server.status!=404||ledState)return 4;server.action="button1";nv_fw_action();if(server.status!=200||counter!=3||!pin||Serial.text!="tick\\ndone\\n")return 1;nv_fw_action();if(server.status!=200||pin||Serial.text!="tick\\ndone\\ndisabled\\n")return 2;return 0;}\n`;
    writeFileSync(join(dir,'test.cpp'),stub+code+main);
    const build=spawnSync('g++',['-std=c++17','-Wall','-Wextra',join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);assert.equal(spawnSync(join(dir,'test')).status,0);
    const looping=structuredClone(program);
    looping.entryPoints.find(item=>item.kind==='buttonClicked').body=[{id:'forever',type:'while',provenance,expression:{type:'boolean',valueType:'Boolean',value:true},body:[]}];
    const bounded=createIoTSimulator(looping,()=>{},{procedures,autoSchedule:false});bounded.start();bounded.click('button1');
    let limited=false;for(let i=0;i<3 && !limited;i++)try{bounded.advance(0);}catch(error){if(!/event limit/.test(error.message))throw error;limited=true;}
    assert.equal(limited,true);assert.equal(bounded.snapshot().state,'stopped');bounded.dispose();
    const loopCode=generateIoTWebController(looping,{server:'server',...credentials});
    writeFileSync(join(dir,'test.cpp'),stub+loopCode+'\nint main(){return nv_fw_dispatch("button1") ? 1 : 0;}\n');
    const loopBuild=spawnSync('g++',['-std=c++17',join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(loopBuild.status,0,loopBuild.stderr);assert.equal(spawnSync(join(dir,'test')).status,0);
    const feedback=structuredClone(program), changed=feedback.entryPoints.find(item=>item.kind==='variableChanged');
    changed.body.push({id:'feedbackIf',type:'if',provenance,expression:{type:'boolean',valueType:'Boolean',value:true},body:[{id:'feedbackSet',type:'setVariable',provenance,target:{id:'v1',name:'ledState',type:'bool'},valueExpression:{type:'boolean',valueType:'Boolean',value:false}}],elseBody:null});
    assert.throws(()=>generateIoTWebController(feedback,{server:'server',...credentials}),/feedback/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('the standalone generator validates GPIO configuration before emitting C++', () => {
  const invalid = model(); invalid.pins[0].gpio = '5); unsafe()';
  assert.throws(() => generateIoTWebController(invalid, { server:'server', ...credentials }), /Invalid pin/);
});

test('numeric firmware endpoint enforces authorization, exact arguments, bounds and step', t => {
  if (spawnSync('g++',['--version']).error?.code==='ENOENT') return t.skip('g++ unavailable');
  const typed={...model(),version:3,variables:model().variables.map(v=>({...v,type:'bool'})),widgets:model().widgets.slice()};
  typed.variables.push({id:'interval',name:'blinkInterval',type:'uint32',initial:500,access:'readwrite'});
  typed.widgets.push({id:'slider',type:'slider',label:'Interval',variable:'interval',min:50,max:2000,step:50,units:'ms'});
  const code=generateIoTWebController(typed,{server:'server',...credentials});
  const dir=mkdtempSync(join(tmpdir(),'nv-numeric-fw-'));
  try {
    const stub=`#include <string>\n#include <map>\n#include <cstdint>\n#include <cstdio>\n#define OUTPUT 1\n#define HIGH 1\n#define LOW 0\n#define HTTP_GET 0\n#define HTTP_POST 1\nstruct String:std::string { using std::string::string; String(const std::string&s):std::string(s){} String(unsigned long n):std::string(std::to_string(n)){} };\ninline String operator+(const String&a,const String&b){return String(static_cast<const std::string&>(a)+static_cast<const std::string&>(b));}\nvoid digitalWrite(int,int){} void pinMode(int,int){}\nstruct Server { bool auth=true, headerOk=true; int status=0; String reply; std::map<std::string,String> params; bool authenticate(const char*,const char*){return auth;} int args(){return params.size();} bool hasArg(const char*n){return params.count(n);} String arg(const char*n){return params.at(n);} String header(const char*){return headerOk?"1":"bad";} void sendHeader(const char*,const char*){} void send(int s,const char*,const String&r){status=s;reply=r;} void collectHeaders(const char**,int){} template<class F> void on(const char*,int,F){} } server;\n`;
    const main=`\nint main(){server.params={{"control","slider"},{"value","500"}};server.auth=false;nv_fw_value();if(server.status!=403||blinkInterval!=500)return 1;server.auth=true;server.headerOk=false;nv_fw_value();if(server.status!=400)return 2;server.headerOk=true;for(auto s:{"-1","51","2001","4294967296","abc",""}){server.params["value"]=s;nv_fw_value();if(server.status!=400||blinkInterval!=500)return 3;}server.params["value"]="250";nv_fw_value();if(server.status!=200||blinkInterval!=250)return 4;server.params["control"]="unknown";nv_fw_value();if(server.status!=404||blinkInterval!=250)return 5;server.params.clear();nv_fw_state();if(server.status!=200||server.reply.find("\\\"interval\\\":250")==String::npos)return 6;return 0;}\n`;
    writeFileSync(join(dir,'test.cpp'),stub+code+main);
    const build=spawnSync('g++',['-std=c++17',join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);assert.equal(spawnSync(join(dir,'test')).status,0);
    const recursive=migrateLegacyArduinoEvents(typed), provenance={kind:'generated'};
    recursive.entryPoints.push({id:'numericEvent',kind:'variableChanged',bindingId:'interval',provenance,body:[{id:'numericAction',type:'setVariable',provenance,target:{id:'secret',name:'internalFlag',type:'bool'},valueExpression:{type:'boolean',valueType:'Boolean',value:true}}]});
    const recursiveCode=generateIoTWebController(recursive,{server:'server',...credentials});
    const recursiveMain=`\nint main(){server.params={{"control","slider"},{"value","250"}};server.auth=false;nv_fw_value();if(server.status!=403||internalFlag||blinkInterval!=500)return 1;server.auth=true;server.headerOk=false;nv_fw_value();if(server.status!=400||internalFlag)return 2;server.headerOk=true;nv_fw_value();if(server.status!=200||!internalFlag||blinkInterval!=250)return 3;return 0;}\n`;
    writeFileSync(join(dir,'test.cpp'),stub+recursiveCode+recursiveMain);
    const recursiveBuild=spawnSync('g++',['-std=c++17',join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(recursiveBuild.status,0,recursiveBuild.stderr);assert.equal(spawnSync(join(dir,'test')).status,0);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('typed procedural variables and conditional GPIO writes integrate without allowing ambiguous conflicts', async () => {
  const typed={...model(),version:3,
    variables:[{id:'enabled',name:'blinkEnabled',type:'bool',initial:false,access:'read'},
      {id:'led',name:'ledState',type:'bool',initial:false,access:'read'},
      {id:'prev',name:'previousMillis',type:'uint32',initial:0,access:'private'},
      {id:'interval',name:'blinkInterval',type:'uint32',initial:500,access:'private'}],
    widgets:[{id:'button1',type:'button',label:'Toggle LED',variable:null},{id:'display1',type:'display',label:'LED Status',variable:'led'},{id:'display2',type:'display',label:'Enabled',variable:'enabled'}],
    blocks:[{id:'event',type:'buttonClicked',x:0,y:0,variable:null,pin:'button1'},{id:'toggle',type:'toggleBoolean',x:0,y:0,variable:'enabled',pin:null}],
    connections:[{from:'event',fromPort:'exec',to:'toggle',toPort:'exec'}]};
  const condition='if (blinkEnabled) { if ((millis() - previousMillis) >= blinkInterval) { previousMillis = millis(); ledState = !ledState; digitalWrite(5, ledState); } } else { ledState = false; digitalWrite(5, LOW); previousMillis = millis(); }';
  let source=fixture().replace('digitalWrite(5, HIGH);',condition);const lastDelay=source.lastIndexOf('delay(100);');source=source.slice(0,lastDelay)+source.slice(lastDelay+'delay(100);'.length);
  source=writeIoTDocument(source,typed);
  const generated=await prepareIoTWebGeneration(source,typed,credentials,digest);
  assert.match(generated,/unsigned long previousMillis = 0UL;/);assert.match(generated,/unsigned long blinkInterval = 500UL;/);
  assert.ok(generated.includes(condition));assert.equal(await prepareIoTWebGeneration(generated,typed,credentials,digest),generated);
  await assert.rejects(()=>prepareIoTWebGeneration(source.replace('server.handleClient();','Serial.print(blinkEnabled); server.handleClient();'),typed,credentials,digest),/conflicts with handwritten source/);
  const changed=structuredClone(typed);changed.blocks.push({id:'change',type:'variableChanged',x:0,y:0,variable:'led',pin:null});
  await assert.rejects(()=>prepareIoTWebGeneration(writeIoTDocument(source,changed),changed,credentials,digest),/Variable Changed event/);
});
