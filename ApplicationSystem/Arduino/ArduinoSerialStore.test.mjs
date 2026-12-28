import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {createArduinoSerialStore} from './ArduinoSerialStore.mjs';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const unavailable=async()=>{const error=Error('native modules missing');error.code='SERIALPORT_UNAVAILABLE';throw error;};
async function setup(t,extra={}) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-serial-store-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=path.join(root,'fake-cli');await fs.writeFile(cli,`#!/usr/bin/env node\nif(process.env.NV_FAIL || process.env.NV_NO_MONITOR){process.stderr.write(process.env.NV_FAIL?'permission denied opening port':'No monitor available for the port protocol serial',()=>process.exit(1))}else{\nprocess.stdout.write('Nodevi');setTimeout(()=>process.stdout.write('sion heartbeat\\r\\n'),350);\nprocess.stdin.on('data',chunk=>process.stdout.write('echo:'+chunk));\nif(process.env.NV_END)setTimeout(()=>process.exit(1),400);else setInterval(()=>process.stdout.write('Nodevision heartbeat\\n'),500);}\n`,{mode:0o755});
  const config={cli,env:{...process.env,...extra},label:'User installation'};
  const service=createArduinoSerialStore({loadNative:unavailable,resolveConfig:async()=>extra.NV_ALT?[{...config,label:'Selected installation',env:{...config.env,NV_NO_MONITOR:'1'}},config]:config,startupGraceMs:extra.NV_FAIL || extra.NV_ALT?1000:100});t.after(()=>service.dispose());return service;
}
test('CLI fallback streams partial lines, sends exact bytes, reconnects and terminates its child',async t=>{
  const store=await setup(t),state=await store.connect({port:'/dev/simulated',baudRate:115200});assert.equal(state.backend,'arduino-cli');assert.equal(state.serial.isOpen,true);
  for(let i=0;i<20 && !state.snapshot().length;i++)await pause(10);assert.equal(state.snapshot()[0].text,'Nodevi');await pause(400);assert.ok(state.snapshot().some(line=>line.text==='Nodevision heartbeat'));
  await new Promise((resolve,reject)=>state.serial.write('ping\r\n',error=>error?reject(error):resolve()));await pause(100);assert.ok(state.snapshot().some(line=>line.text==='echo:ping'));
  const pid=state.child.pid;await store.disconnect('/dev/simulated');assert.equal(store.get('/dev/simulated'),undefined);assert.equal(state.reason,'disconnected');assert.throws(()=>process.kill(pid,0));
  const again=await store.connect({port:'/dev/simulated',baudRate:9600});assert.equal(again.backend,'arduino-cli');assert.notEqual(again.child.pid,pid);await store.disconnect('/dev/simulated');
});
test('preserves a meaningful CLI startup error and permits retry',async t=>{
  const store=await setup(t,{NV_FAIL:'1'});await assert.rejects(store.connect({port:'/dev/simulated',baudRate:115200}),error=>error.code==='PERMISSION_DENIED');assert.equal(store.get('/dev/simulated'),undefined);
  await assert.rejects(store.connect({port:'/dev/simulated',baudRate:115200}),error=>error.code==='PERMISSION_DENIED');
});
test('uses the user CLI installation when the selected installation lacks its monitor tool',async t=>{
  const store=await setup(t,{NV_ALT:'1'});const state=await store.connect({port:'/dev/simulated',baudRate:115200});assert.equal(state.backend,'arduino-cli');assert.equal(state.environmentLabel,'User installation');assert.equal(state.serial.isOpen,true);await store.disconnect('/dev/simulated');
});
test('reports unexpected termination and releases the connection',async t=>{
  const store=await setup(t,{NV_END:'1'}),state=await store.connect({port:'/dev/simulated',baudRate:115200});await pause(550);assert.equal(state.ended,true);assert.equal(state.reason,'backend-failed');assert.match(state.error,/stopped unexpectedly/);assert.equal(store.get('/dev/simulated'),undefined);
});
test('reports missing CLI separately when native support is also missing',async t=>{
  const store=createArduinoSerialStore({loadNative:unavailable,resolveConfig:async()=>({cli:'/definitely/missing/nv-arduino-cli'}),startupGraceMs:50});t.after(()=>store.dispose());
  await assert.rejects(store.connect({port:'/dev/simulated',baudRate:115200}),error=>error.code==='CLI_MISSING');
});
test('native backend is selected when available and dispose releases it',async t=>{
  let opened=0,closed=0;class FakePort extends EventEmitter {constructor(){super();this.isOpen=false;}open(done){this.isOpen=true;opened++;done();}close(done){this.isOpen=false;closed++;this.emit('close');done();}write(_text,done){done();}}
  const store=createArduinoSerialStore({resolveConfig:async()=>{throw Error('unexpected CLI');},loadNative:async()=>({SerialPort:FakePort})});t.after(()=>store.dispose());
  const state=await store.connect({port:'/dev/fake',baudRate:115200});assert.equal(state.backend,'native');state.serial.emit('data',Buffer.from('one\ntw'));const euro=Buffer.from('€');state.serial.emit('data',euro.subarray(0,1));state.serial.emit('data',euro.subarray(1));assert.deepEqual(state.snapshot().map(x=>x.text),['one','tw€']);await store.dispose();assert.equal(opened,1);assert.equal(closed,1);
});

test('authorization cancellation during backend setup prevents a monitor process from starting',async t=>{
  let release,spawned=false;const controller=new AbortController();const store=createArduinoSerialStore({loadNative:unavailable,resolveConfig:()=>new Promise(resolve=>{release=resolve;}),spawnProcess:()=>{spawned=true;throw Error('must not spawn');}});t.after(()=>store.dispose());
  const pending=store.connect({port:'/dev/simulated',baudRate:115200,signal:controller.signal});while(!release)await pause(1);controller.abort();release({cli:'fake'});await assert.rejects(pending,error=>error.code==='AUTH_EXPIRED');assert.equal(spawned,false);
});
test('authorization cancellation terminates an active CLI monitor',async t=>{
  const store=await setup(t),controller=new AbortController();const state=await store.connect({port:'/dev/simulated',baudRate:115200,signal:controller.signal});const pid=state.child.pid;controller.abort();for(let i=0;i<100&&!state.ended;i++)await pause(10);assert.equal(state.ended,true);assert.throws(()=>process.kill(pid,0));
});

test('application disposal during backend selection prevents a late child process',async()=>{
  let release,spawned=false;const store=createArduinoSerialStore({loadNative:unavailable,resolveConfig:()=>new Promise(resolve=>{release=resolve;}),spawnProcess:()=>{spawned=true;throw Error('must not spawn');}});
  const pending=store.connect({port:'/dev/simulated',baudRate:115200});while(!release)await pause(1);await store.dispose();release({cli:'fake'});await assert.rejects(pending,error=>error.code==='AUTH_EXPIRED');assert.equal(spawned,false);
});
