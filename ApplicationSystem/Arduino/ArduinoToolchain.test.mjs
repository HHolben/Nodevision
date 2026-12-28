import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createArduinoToolchain, resolveArduinoToolchain } from './ArduinoToolchain.mjs';

function fakeCli() {
  const calls=[];let child;
  return { calls, get child() { return child; },
    execFile:async (_exe,args) => ({ stdout:args[0]==='version'?'Arduino CLI test':args[0]==='core'?'[]':JSON.stringify({boards:[{fqbn:'esp32:esp32:esp32',name:'ESP32 Dev Module',platform:{metadata:{id:'esp32:esp32'},release:{installed:true,version:'2.0.17'}}}]}) }),
    spawn:(exe,args,options)=>{ calls.push({exe,args,options});child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{child.emit('close',null);};return child; },
  };
}
async function setup(t) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-toolchain-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const ctx={runtimeRoot:root,applicationSystemRoot:root,userDataDir:path.join(root,'UserData')};
  const fake=fakeCli();return {root,ctx,fake,service:createArduinoToolchain(ctx,{environment:{ARDUINO_CLI:'test-cli',HOME:root},...fake})};
}
test('compiles the exact unsaved source in an isolated named sketch and limits access to its owner',async t=>{
  const {service,fake,ctx}=await setup(t), source='const char* password = "private-password";\nvoid setup() {}\nvoid loop() {}\n';
  const job=await service.compile({owner:'alice',fqbn:'esp32:esp32:esp32',source});
  assert.equal(job.status,'running');assert.equal(fake.calls.length,1);
  const args=fake.calls[0].args, sketch=args.at(-1);assert.equal(path.basename(sketch),'Sketch');assert.equal(await fs.readFile(path.join(sketch,'Sketch.ino'),'utf8'),source);
  assert.throws(()=>service.job(job.id,'bob'),/not found/);
  fake.child.stderr.emit('data',Buffer.from('error: private-'));fake.child.stderr.emit('data',Buffer.from('password\n  1 | Serial.println("private-password");\n'));
  assert.doesNotMatch(service.job(job.id,'alice').output,/private-password/);
  const build=args[args.indexOf('--build-path')+1],boot=path.join(ctx.userDataDir,'Arduino/data/packages/esp32/hardware/esp32/2.0.17/tools/partitions');await fs.mkdir(boot,{recursive:true});await fs.writeFile(path.join(boot,'boot_app0.bin'),'boot');
  for(const name of ['Sketch.ino.bin','Sketch.ino.bootloader.bin','Sketch.ino.partitions.bin'])await fs.writeFile(path.join(build,name),name);
  fake.child.emit('close',0);for(let i=0;i<100 && service.job(job.id,'alice').status==='running';i++)await new Promise(resolve=>setTimeout(resolve,5));assert.equal(service.job(job.id,'alice').status,'completed');assert.doesNotMatch(service.job(job.id,'alice').output,/private-password/);
});
test('rejects missing boards and invalid sources and cancels running work',async t=>{
  const {service,fake}=await setup(t);
  await assert.rejects(service.compile({owner:'alice',source:'void loop() {}',fqbn:'esp32:esp32:unknown'}),/not installed/);
  await assert.rejects(service.compile({owner:'alice',source:'',fqbn:'esp32:esp32:esp32'}),/sketch/);
  const job=await service.compile({owner:'alice',source:'void setup() {}\nvoid loop() {}',fqbn:'esp32:esp32:esp32'});
  assert.throws(()=>service.cancel(job.id,'bob'),/not found/);assert.equal(service.cancel(job.id,'alice').status,'cancelled');assert.equal(fake.child.listenerCount('close'),0);
});
test('selects a persistent package directory when no configured or cached installation exists',async t=>{
  const {ctx}=await setup(t);const config=resolveArduinoToolchain(ctx,{});
  assert.equal(config.data,path.join(ctx.userDataDir,'Arduino','data'));assert.equal(config.cli,'arduino-cli');
});
test('rejects stale generated firmware before invoking the compiler',async t=>{
  const {service,fake}=await setup(t),original=await fs.readFile(new URL('../../artifacts/blockly/project-d.ino',import.meta.url),'utf8');
  const stale=original.replace(/(@nodevision-iot-generated-v1 begin )([0-9a-f])/,(_all,prefix,digit)=>prefix+(digit==='0'?'1':'0'));
  assert.notEqual(stale,original);await assert.rejects(service.compile({owner:'alice',source:stale,fqbn:'esp32:esp32:esp32'}),/Cannot save this sketch safely/);assert.equal(fake.calls.length,0);
});

test('associates real CLI platform inventory with boards across independently selected installations',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-inventory-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const userData=path.join(root,'.arduino15'),cached=path.join(root,'node_modules/.cache/nv-arduino/data');
  await fs.mkdir(path.join(userData,'packages'),{recursive:true});await fs.mkdir(path.join(cached,'packages'),{recursive:true});
  const ctx={runtimeRoot:root,applicationSystemRoot:root,userDataDir:path.join(root,'UserData')},calls=[];
  const fake=async (_exe,args,options)=>{if(args[0]==='version')return {stdout:'arduino-cli 1.3.0'};if(args[0]==='config')return {stdout:'{"config":{}}'};
    const modern=options.env.ARDUINO_DIRECTORIES_DATA===userData;
    if(args[0]==='core')return {stdout:JSON.stringify({platforms:modern?[{id:'esp32:esp32',maintainer:'Espressif Systems',installed_version:'3.3.8'},{id:'arduino:avr',maintainer:'Arduino',installed_version:'1.8.8'}]:[{id:'esp32:esp32',installed_version:'2.0.17'}]})};
    return {stdout:JSON.stringify({boards:[{name:'ESP32 Dev Module',fqbn:'esp32:esp32:esp32',platform:{metadata:{id:'esp32:esp32'},release:{version:modern?'3.3.8':'2.0.17'}}},...(modern?[{name:'Arduino Uno',fqbn:'arduino:avr:uno'}]:[])]})};};
  const spawn=(exe,args,options)=>{calls.push(options.env);const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>child.emit('close',null);return child;};
  const service=createArduinoToolchain(ctx,{environment:{HOME:root,ARDUINO_CLI:'cli'},execFile:fake,spawn});t.after(()=>service.dispose());
  const inv=await service.inventory(),modern=inv.boards.find(b=>b.fqbn==='esp32:esp32:esp32' && b.coreVersion==='3.3.8'),old=inv.boards.find(b=>b.coreVersion==='2.0.17');
  assert.ok(modern && old && modern.environmentId!==old.environmentId);assert.equal(modern.uploadSupported,true);assert.equal(inv.boards.find(b=>b.fqbn==='arduino:avr:uno').coreVersion,'1.8.8');
  const job=await service.compile({owner:'alice',source:'void setup() {}\nvoid loop() {}',fqbn:modern.fqbn,environmentId:modern.environmentId});assert.equal(calls[0].ARDUINO_DIRECTORIES_DATA,userData);service.cancel(job.id,'alice');
});

test('allows successful compilation for an ESP32 core without a physical upload profile',async t=>{
  const {root,ctx}=await setup(t);let child;
  const service=createArduinoToolchain(ctx,{environment:{HOME:root,ARDUINO_CLI:'cli'},execFile:async(_exe,args)=>({stdout:args[0]==='version'?'cli':args[0]==='config'?'{"config":{}}':args[0]==='core'?JSON.stringify({platforms:[{id:'esp32:esp32',installed_version:'3.2.0'}]}):JSON.stringify({boards:[{name:'ESP32',fqbn:'esp32:esp32:esp32'}]})}),spawn:()=>{child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();return child;}});t.after(()=>service.dispose());
  const job=await service.compile({owner:'alice',source:'void setup(){}\nvoid loop(){}',fqbn:'esp32:esp32:esp32'});assert.equal(job.board.uploadSupported,false);
  child.emit('close',0);for(let i=0;i<100&&service.job(job.id,'alice').status==='running';i++)await new Promise(resolve=>setTimeout(resolve,5));assert.equal(service.job(job.id,'alice').status,'completed');
});

test('serial monitoring prefers a discovered user installation when the selected cache has no built-in monitor',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-serial-config-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const user=path.join(root,'.arduino15'),cache=path.join(root,'node_modules/.cache/nv-arduino/data');
  await fs.mkdir(path.join(user,'packages/builtin/tools/serial-monitor/0.15.0'),{recursive:true});await fs.mkdir(path.join(cache,'packages'),{recursive:true});
  const fake=fakeCli(),ctx={runtimeRoot:root,applicationSystemRoot:root,userDataDir:path.join(root,'UserData')};
  const service=createArduinoToolchain(ctx,{environment:{HOME:root,ARDUINO_CLI:'test-cli'},...fake});t.after(()=>service.dispose());
  const inv=await service.inventory(),cached=inv.environments.find(item=>item.label==='Nodevision development cache');const configs=await service.serialConfigs(cached.id);
  assert.equal(configs[0].data,user);assert.equal(configs[1].data,cache);assert.equal(configs[0].env.ARDUINO_DIRECTORIES_DATA,user);
});
