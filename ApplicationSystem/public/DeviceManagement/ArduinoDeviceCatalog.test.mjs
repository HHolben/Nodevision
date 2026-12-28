import test from 'node:test';
import assert from 'node:assert/strict';
import { createArduinoDeviceCatalog } from './ArduinoDeviceCatalog.mjs';
test('registers physical USB serial candidates without opening or authorizing them',async()=>{
  const original=globalThis.fetch;let requests=0;globalThis.fetch=async()=>{requests++;return {ok:true,json:async()=>({serialSupportAvailable:true,ports:[{port:'/dev/ttyUSB0',manufacturer:'Silicon Labs',vendorId:'10c4',productId:'ea60',serialNumber:'0001'},{port:'/dev/ttyS0'}]})};};
  try {const catalog=createArduinoDeviceCatalog({});assert.equal((await catalog.refresh()).status,'success');const devices=catalog.list();assert.equal(requests,1);assert.equal(devices.length,1);assert.equal(devices[0].port,'/dev/ttyUSB0');assert.equal(devices[0].authorization,'unknown');catalog.dispose();}
  finally {globalThis.fetch=original;}
});
