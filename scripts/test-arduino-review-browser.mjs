// Exercise the isolated approval UI with simulated hardware only.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createArduinoUploadReviews} from '../ApplicationSystem/Arduino/ArduinoUploadReview.mjs';
import {arduinoArtifactHashes} from '../ApplicationSystem/Arduino/ArduinoToolchain.mjs';
import {stopBrowser} from './r1/stop-browser.mjs';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'nv-review-browser-'));let browser,reviews,heartbeat;
const modern=process.argv.includes('--core-338'),version=modern?'3.3.8':'2.0.17';
try {
  const data=path.join(root,'data'),build=path.join(root,'build'),boot=path.join(data,'packages/esp32/hardware/esp32',version,'tools/partitions'),tool=path.join(data,'packages/esp32/tools/esptool_py',modern?'5.2.0':'4.5.1');
  await fs.mkdir(build,{recursive:true});await fs.mkdir(boot,{recursive:true});await fs.mkdir(tool,{recursive:true});
  for(const name of ['Sketch.ino.bin','Sketch.ino.bootloader.bin','Sketch.ino.partitions.bin'])await fs.writeFile(path.join(build,name),name);
  await fs.writeFile(path.join(boot,'boot_app0.bin'),'boot');await fs.writeFile(path.join(tool,modern?'esptool':'esptool.py'),'simulated');
  const job={id:'job',digest:'expected',board:{fqbn:'esp32:esp32:esp32',name:'ESP32 Dev Module',core:'esp32:esp32',coreVersion:version},build,sketch:path.join(root,'Sketch'),output:'Sketch uses 100 bytes.\nGlobal variables use 20 bytes.\n'};
  const toolchain={config:{data,cli:'fake-arduino'},completedJob:(id,owner)=>{if(id!=='job'||owner!=='owner')throw Error('not found');return job;}};job.artifactHashes=await arduinoArtifactHashes(job,toolchain.config);
  const calls=[];reviews=createArduinoUploadReviews({toolchain,listPorts:async()=>[{port:'/dev/ttyUSB0',vendorId:'10c4',productId:'ea60',manufacturer:'Silicon Labs',serialNumber:'0001'}],disconnectSerial:async()=>{},processRunner:async(cmd,args,{onData})=>{calls.push([cmd,...args]);if(cmd==='python3' || cmd.endsWith('/esptool'))return `${modern?'Chip type:':'Chip is'} ESP32-D0WDQ6\nMAC: aa:bb:cc:dd:ee:ff\nDetected flash size: 4MB\n`;onData('Writing at 0x00010000...\n');await new Promise(resolve=>setTimeout(resolve,200));return 'done';}});
  const review=await reviews.create({owner:'owner',credential:'session',jobId:'job',port:'/dev/ttyUSB0',fileName:'Heartbeat.ino',digest:'expected'});
  heartbeat=setInterval(()=>{try{reviews.heartbeat(review.id,'session','expected');}catch{}},300);
  browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-pipe',`--user-data-dir=${root}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});browser.stderr.resume();
  let buffer='',sequence=0;const pending=new Map();browser.stdio[4].setEncoding('utf8');browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))!==-1){const value=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!value)continue;const message=JSON.parse(value),item=pending.get(message.id);if(item){pending.delete(message.id);message.error?item.reject(Error(message.error.message)):item.resolve(message.result);}}});
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page'),{sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Runtime.enable',{},sessionId);await call('Page.enable',{},sessionId);await call('Page.navigate',{url:review.launchUrl},sessionId);
  const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true},sessionId)).result?.value;
  async function wait(expression,label){for(let i=0;i<300;i++){const value=await evaluate(expression);if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}throw Error(`Timed out waiting for ${label}`);}
  async function click(selector){const p=await wait(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled)return null;const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,selector);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1},sessionId);}
  await wait("document.querySelector('#details')?.textContent.includes('Heartbeat.ino')",'review details');
  if(!await evaluate("document.querySelector('#upload').disabled"))throw Error('Upload was enabled before identification.');
  await click('#identify');await wait("document.querySelector('#identity')?.textContent.includes('4 MB')",'simulated identification');
  await click('#upload');await wait("document.querySelector('#status')?.textContent.includes('upload completed')",'simulated upload');
  if(calls.filter(item=>modern?item[0].endsWith('/esptool'):item[0]==='python3').length!==2 || calls.filter(item=>item[0]==='fake-arduino').length!==1)throw Error('Unexpected adapter calls.');
  if(!calls.find(item=>item[0]==='fake-arduino').includes('UploadSpeed=115200'))throw Error('Upload speed was not fixed.');
  console.log('PASS: isolated trusted review, real browser identification and upload clicks, simulated chip recheck and upload; no physical device opened');
} finally {clearInterval(heartbeat);await reviews?.dispose();if(browser)await stopBrowser(browser);await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
