import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createArduinoSerialStore} from './ArduinoSerialStore.mjs';

// Uses the actual Arduino CLI and a fake pluggable monitor. The fake monitor
// connects to a loopback socket and refuses every port except its fake name.
test('bundled Arduino CLI streams both directions through a simulated pluggable monitor',async t=>{
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const cache=path.join(root,'node_modules/.cache/nv-arduino/data'),cli=path.join(root,'ApplicationSystem/bin/arduino-cli');
  const homeBuiltin=path.join(os.homedir(),'.arduino15/packages/builtin/tools');
  try{await Promise.all([fs.access(cli),fs.access(path.join(cache,'packages/esp32')),fs.access(path.join(cache,'package_index.json')),fs.access(homeBuiltin)]);}catch{t.skip('Bundled CLI and existing ESP32 test package/indexes are required.');return;}
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'nv-real-cli-monitor-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));const data=path.join(temp,'data'),tools=path.join(data,'packages/builtin/tools');
  await fs.mkdir(path.join(tools,'serial-monitor/0.15.0'),{recursive:true});
  for(const name of await fs.readdir(homeBuiltin))if(name!=='serial-monitor')await fs.symlink(path.join(homeBuiltin,name),path.join(tools,name));
  await fs.copyFile(path.join(root,'scripts/fixtures/arduino-serial/fake-pluggable-monitor.mjs'),path.join(tools,'serial-monitor/0.15.0/serial-monitor'));await fs.chmod(path.join(tools,'serial-monitor/0.15.0/serial-monitor'),0o755);
  for(const name of ['esp32','arduino'])await fs.symlink(path.join(cache,'packages',name),path.join(data,'packages',name));
  for(const name of ['package_index.json','package_esp32_index.json','library_index.json'])await fs.symlink(path.join(cache,name),path.join(data,name));
  const env={...process.env,ARDUINO_DIRECTORIES_DATA:data,ARDUINO_DIRECTORIES_DOWNLOADS:path.join(temp,'downloads'),ARDUINO_DIRECTORIES_USER:path.join(temp,'sketchbook')};
  const store=createArduinoSerialStore({loadNative:async()=>{const error=Error('native serial missing');error.code='SERIALPORT_UNAVAILABLE';throw error;},resolveConfig:async()=>({cli,env,label:'isolated test'}),startupGraceMs:2000});t.after(()=>store.dispose());
  const state=await store.connect({port:'/dev/nv-simulated',baudRate:115200});assert.equal(state.backend,'arduino-cli');
  const wait=async predicate=>{for(let i=0;i<120;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,50));}throw Error(`Timed out; received ${JSON.stringify(state.snapshot())}; status ${state.error}`);};
  await wait(()=>state.snapshot().some(item=>item.text==='Nodevision heartbeat'));
  await new Promise((resolve,reject)=>state.serial.write('hello\r\n',error=>error?reject(error):resolve()));
  await wait(()=>state.snapshot().some(item=>item.text==='received:hello'));
  const pid=state.child.pid;await store.disconnect('/dev/nv-simulated');assert.equal(store.get('/dev/nv-simulated'),undefined);assert.throws(()=>process.kill(pid,0));
});
