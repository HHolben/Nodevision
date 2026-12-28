import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createArduinoUploadReviews } from './ArduinoUploadReview.mjs';
import { arduinoArtifactHashes } from './ArduinoToolchain.mjs';

async function setup(t, version='2.0.17') {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-upload-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const build=path.join(root,'build'),boot=path.join(root,'data/packages/esp32/hardware/esp32',version,'tools/partitions');await fs.mkdir(build,{recursive:true});await fs.mkdir(boot,{recursive:true});
  for(const name of ['Sketch.ino.bin','Sketch.ino.bootloader.bin','Sketch.ino.partitions.bin'])await fs.writeFile(path.join(build,name),name);
  await fs.writeFile(path.join(boot,'boot_app0.bin'),'boot');
  const esptool=path.join(root,'data/packages/esp32/tools/esptool_py',version==='3.3.8'?'5.2.0':'4.5.1');await fs.mkdir(esptool,{recursive:true});await fs.writeFile(path.join(esptool,version==='3.3.8'?'esptool':'esptool.py'),'test');
  const job={id:'job',status:'completed',digest:'digest',board:{fqbn:'esp32:esp32:esp32',core:'esp32:esp32',coreVersion:version,name:'ESP32 Dev Module'},build,sketch:path.join(root,'Sketch'),output:'Sketch uses 20 bytes.\nGlobal variables use 10 bytes.\n'};
  let devices=[{port:'/dev/ttyUSB0',vendorId:'10c4',productId:'ea60',manufacturer:'Silicon Labs',serialNumber:'0001'}],companion,now=1000,chipMac='aa:bb:cc:dd:ee:ff',chip='ESP32-D0WDQ6',holdUpload=false;const calls=[],envs=[];
  const toolchain={config:{data:path.join(root,'data'),cli:'cli'},completedJob:(id,owner)=>{if(id!=='job'||owner!=='alice')throw Error('not found');return job;}};
  job.artifactHashes=await arduinoArtifactHashes(job,toolchain.config);
  const reviews=createArduinoUploadReviews({toolchain,listPorts:async()=>devices,disconnectSerial:async port=>{calls.push(['disconnect',port]);envs.push(undefined);},onUploadResult:(port,result)=>{calls.push(['upload-result',port,result]);envs.push(undefined);},clock:()=>now,
    startOrigin:async options=>{companion=options.companion;return {launchUrl:'http://review.localhost/launch',close:async()=>{}};},
    processRunner:async(cmd,args,{onData,signal,env})=>{calls.push([cmd,...args]);envs.push(env);if(cmd==='python3' || cmd.endsWith('/esptool'))return `${version==='3.3.8'?'Chip type:':'Chip is'} ${chip}\nMAC: ${chipMac}\nDetected flash size: 4MB\n`;onData('Writing at 0x00010000...\n');if(holdUpload)await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('Operation cancelled.')),{once:true}));return 'done';}});
  t.after(()=>reviews.dispose());return {reviews,job,calls,envs,config:toolchain.config,get companion(){return companion;},setDevices:value=>{devices=value;},setChipMac:value=>{chipMac=value;},setChip:value=>{chip=value;},holdUpload:()=>{holdUpload=true;},advance:ms=>{now+=ms;}};
}
const proposal={owner:'alice',credential:'cookie',jobId:'job',port:'/dev/ttyUSB0',fileName:'Heartbeat.ino',digest:'digest'};
test('isolated review requires identification before a one-use upload and uses only compiled artifacts',async t=>{
  const f=await setup(t),review=await f.reviews.create(proposal);assert.equal(f.calls.length,0);
  assert.throws(()=>f.reviews.status(review.id,'other'),/unavailable/);
  await assert.rejects(f.companion({action:'upload'}),/Identify/);
  assert.equal((await f.companion({action:'identify'})).chip,'ESP32-D0WDQ6');
  f.reviews.heartbeat(review.id,'cookie','digest');const result=await f.companion({action:'upload'});assert.equal(result.ok,true);
  const command=f.calls.find(item=>item[0]==='cli');assert.ok(command.includes('--build-path'));assert.ok(command.includes('UploadSpeed=115200'));
  assert.ok(f.calls.findIndex(item=>item[0]==='disconnect') < f.calls.findIndex(item=>item[0]==='python3'));
  assert.deepEqual(f.calls.at(-1),['upload-result','/dev/ttyUSB0','completed']);
  await assert.rejects(f.companion({action:'upload'}),/Identify/);
});
test('core 3.3.8 uses esptool 5.2 identification syntax and rechecks before simulated upload',async t=>{
  const f=await setup(t,'3.3.8');f.job.config={...f.config,cli:'selected-cli',downloads:'/chosen-downloads',user:'/chosen-sketchbook'};
  const review=await f.reviews.create(proposal);
  assert.equal((await f.companion({action:'identify'})).chip,'ESP32-D0WDQ6');
  f.reviews.heartbeat(review.id,'cookie','digest');assert.equal((await f.companion({action:'upload'})).ok,true);
  const ident=f.calls.filter(call=>call[0].endsWith('/5.2.0/esptool'));assert.equal(ident.length,2);
  assert.ok(ident[0].includes('flash-id'));assert.ok(ident[0].includes('default-reset'));assert.ok(ident[0].includes('no-reset'));
  const index=f.calls.findIndex(call=>call[0]==='selected-cli');assert.ok(index>=0 && f.calls[index].includes('UploadSpeed=115200'));
  assert.equal(f.envs[index].ARDUINO_DIRECTORIES_DATA,f.job.config.data);assert.equal(f.envs[index].ARDUINO_DIRECTORIES_USER,'/chosen-sketchbook');
});
test('rejects changed devices, stale documents, and modified artifacts without uploading',async t=>{
  const a=await setup(t),r=await a.reviews.create(proposal);a.setDevices([{port:'/dev/ttyUSB0',vendorId:'1234',productId:'ea60'}]);
  assert.equal((await a.companion({action:'identify'})).ok,false);assert.equal(a.calls.length,0);assert.throws(()=>a.reviews.heartbeat(r.id,'cookie','changed'),/changed/);
  const b=await setup(t);await b.reviews.create(proposal);await fs.writeFile(path.join(b.job.build,'Sketch.ino.bin'),'changed');assert.equal((await b.companion({action:'identify'})).ok,false);assert.equal(b.calls.length,0);
  const c=await setup(t);await c.reviews.create(proposal);c.advance(3000);assert.equal((await c.companion({action:'identify'})).ok,false);assert.equal(c.calls.length,0);
});
test('cancellation before approval performs no physical action',async t=>{
  const f=await setup(t),r=await f.reviews.create(proposal);f.reviews.cancel(r.id,'cookie');assert.equal(f.reviews.status(r.id,'cookie').state,'cancelled');assert.equal(f.calls.length,0);
});

test('refuses absent USB devices and non-classic ESP32 families',async t=>{
  const missing=await setup(t);missing.setDevices([]);
  await assert.rejects(missing.reviews.create(proposal),/currently available USB/);assert.equal(missing.calls.length,0);
  for(const chip of ['ESP32-S3','ESP32-C3','ESP32-H2','ESP32-P4']) {
    const f=await setup(t);f.setChip(chip);await f.reviews.create(proposal);
    assert.equal((await f.companion({action:'identify'})).ok,false);assert.equal(f.calls.some(item=>item[0]==='cli'),false);
  }
});

test('re-identifies the chip immediately before upload and rejects replacement',async t=>{
  const f=await setup(t);await f.reviews.create(proposal);assert.equal((await f.companion({action:'identify'})).ok,true);
  f.setChipMac('11:22:33:44:55:66');const result=await f.companion({action:'upload'});
  assert.equal(result.ok,false);assert.match(result.error,/changed/);assert.equal(f.calls.some(item=>item[0]==='cli'),false);
});

test('cancels an in-progress simulated upload and reports progress',async t=>{
  const f=await setup(t),r=await f.reviews.create(proposal);assert.equal((await f.companion({action:'identify'})).ok,true);f.holdUpload();
  const pending=f.companion({action:'upload'});for(let i=0;i<100 && !f.calls.some(item=>item[0]==='cli');i++)await new Promise(resolve=>setTimeout(resolve,2));
  assert.match(f.reviews.status(r.id,'cookie').output,/Writing/);f.reviews.cancel(r.id,'cookie');const result=await pending;
  assert.equal(result.ok,false);assert.equal(f.reviews.status(r.id,'cookie').state,'cancelled');
});
