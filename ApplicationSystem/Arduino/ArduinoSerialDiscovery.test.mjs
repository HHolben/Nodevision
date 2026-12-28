import test from 'node:test';
import assert from 'node:assert/strict';
import {parseArduinoCliPorts,listSerialPorts} from '../routes/api/arduinoFlashRoutes.js';

test('parses CLI 1.3 detected_ports including an unknown CP210x USB bridge',()=>{
  const ports=parseArduinoCliPorts(JSON.stringify({detected_ports:[{port:{address:'/dev/ttyUSB0',label:'/dev/ttyUSB0',protocol:'serial',properties:{pid:'0xEA60',vid:'0x10C4',serialNumber:'0001'}},matching_boards:[]},{port:{address:'/dev/ttyS0',protocol:'serial'}}]}));
  assert.equal(ports[0].port,'/dev/ttyUSB0');assert.equal(ports[0].vendorId,'10c4');assert.equal(ports[0].productId,'ea60');assert.equal(ports[0].serialNumber,'0001');assert.equal(ports[1].vendorId,'');
});

test('falls back to CLI discovery when native serial bindings cannot load',async()=>{
  let args;
  const ports=await listSerialPorts(undefined,{
    loadSerialDependencies:async()=>{throw Error('native module missing');},
    execFile:async(_cli,received)=>{args=received;return {stdout:JSON.stringify({detected_ports:[{port:{address:'/dev/ttyUSB0',properties:{vid:'0x10C4',pid:'0xEA60'}}}]})};},
  });
  assert.deepEqual(args,['board','list','--format','json']);assert.equal(ports[0].vendorId,'10c4');assert.equal(ports[0].productId,'ea60');
});

test('reports both underlying errors when all discovery methods fail',async()=>{
  await assert.rejects(listSerialPorts(undefined,{loadSerialDependencies:async()=>{throw Error('native bindings missing');},execFile:async()=>{throw Error('CLI discovery plugin missing');}}),/native bindings missing.*CLI discovery plugin missing/);
});
