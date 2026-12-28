// One-use physical upload review on an isolated, application-owned origin.
// Creating a review performs discovery only; the isolated review must explicitly
// authorize identification and then the physical upload as separate operations.
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { arduinoArtifactHashes } from './ArduinoToolchain.mjs';
import { spawn } from 'node:child_process';
import { startUsbIdentificationOrigin } from '../Instrumentation/UsbIdentificationOrigin.mjs';

const LIFETIME=120000, LEASE=2500;
function fingerprint(port) {return JSON.stringify([port.port,port.vendorId?.toLowerCase(),port.productId?.toLowerCase(),port.serialNumber || '',port.raw?.pnpId || '']);}
function runProcess(command,args,{signal,onData=()=>{},spawnProcess=spawn,timeout=120000,env=process.env}={}) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(Error('Operation cancelled.'));
    const child=spawnProcess(command,args,{detached:process.platform!=='win32',stdio:['ignore','pipe','pipe'],env});let output='',finished=false,killTimer;
    const kill=signalName=>{try {if(process.platform!=='win32' && child.pid)process.kill(-child.pid,signalName);else child.kill(signalName);} catch {try{child.kill(signalName);}catch{}}};
    const stop=()=>{kill('SIGTERM');if(!killTimer){killTimer=setTimeout(()=>kill('SIGKILL'),2000);killTimer.unref?.();}};
    const timer=setTimeout(stop,timeout),abort=()=>stop();signal?.addEventListener('abort',abort,{once:true});
    const append=chunk=>{output=(output+String(chunk)).slice(-256*1024);onData(output);};child.stdout?.on('data',append);child.stderr?.on('data',append);
    child.once('error',error=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);reject(error);});
    child.once('close',code=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);if(signal?.aborted)return reject(Error('Operation cancelled.'));if(code!==0)return reject(Error(output || `Tool exited with code ${code}.`));resolve(output);});
  });
}
export function createArduinoUploadReviews({ toolchain, listPorts, disconnectSerial, onUploadResult=()=>{}, startOrigin=startUsbIdentificationOrigin, processRunner=runProcess, clock=Date.now, portLocks=new Set() }={}) {
  if (!toolchain || typeof listPorts!=='function' || typeof disconnectSerial!=='function') throw TypeError('Upload review dependencies are required.');
  const reviews=new Map(), busyPorts=portLocks;
  function lookup(id,credential){const item=reviews.get(id);if(!item || item.credential!==credential || item.closed)throw Error('Upload review unavailable.');return item;}
  async function close(item){if(item.closed)return;item.closed=true;item.controller.abort();clearTimeout(item.expiry);reviews.delete(item.id);await item.origin?.close();}
  async function validate(item) {
    if(item.closed || item.controller.signal.aborted || clock()-item.created>LIFETIME || clock()-item.heartbeat>LEASE)throw Error('The document connection or review expired.');
    if(toolchain.completedJob(item.job.id,item.owner)!==item.job)throw Error('The compilation is no longer available.');
    const device=(await listPorts()).find(port=>port.port===item.device.port);
    if(!device || fingerprint(device)!==item.fingerprint)throw Error('The selected USB device changed or disconnected.');
    if(JSON.stringify(await arduinoArtifactHashes(item.job,item.job.config || toolchain.config))!==JSON.stringify(item.hashes))throw Error('Compiled firmware artifacts changed. Compile again.');
  }
  async function identifyDevice(item) {
    const config=item.job.config || toolchain.config, modern=item.job.board.coreVersion==='3.3.8';
    const tool=path.join(config.data,'packages','esp32','tools','esptool_py',modern?'5.2.0':'4.5.1',modern?(process.platform==='win32'?'esptool.exe':'esptool'):'esptool.py');
    await fs.access(tool);
    const args=['--chip','auto','--port',item.device.port,'--baud','115200','--before',modern?'default-reset':'default_reset','--after',modern?'no-reset':'no_reset',modern?'flash-id':'flash_id'];
    const out=(await processRunner(modern?tool:'python3',modern?args:[tool,...args],{signal:item.controller.signal,timeout:30000})).replace(/\x1b\[[0-9;]*m/g,'');
    const chip=out.match(/(?:Chip is|Chip type:)\s+(ESP32(?!-[SCHP]\d)[^\r\n]*)/i)?.[1], size=out.match(/Detected flash size:\s*(\d+)\s*MB/i)?.[1], mac=out.match(/MAC:\s*((?:[0-9a-f]{2}:){5}[0-9a-f]{2})/i)?.[1]?.toLowerCase();
    if(!chip || !size || Number(size)<4 || !mac)throw Error('The device did not identify as a classic ESP32 with at least 4 MB flash and a readable chip identity.');
    return {chip,flash:`${size} MB`,mac};
  }
  async function withDevice(item,work) {
    if(busyPorts.has(item.device.port))throw Error('The selected serial port is busy.');
    busyPorts.add(item.device.port);
    const monitor=setInterval(()=>{if(item.closed || clock()-item.created>LIFETIME || clock()-item.heartbeat>LEASE)item.controller.abort();},500);monitor.unref?.();
    try {await validate(item);await disconnectSerial(item.device.port);await validate(item);return await work();} finally {clearInterval(monitor);busyPorts.delete(item.device.port);}
  }
  return Object.freeze({
    async create({owner,credential,jobId,port,fileName,digest}) {
      if(!owner || !credential || typeof fileName!=='string' || !/^[^/\\\x00-\x1f]{1,160}$/.test(fileName))throw Error('Invalid upload proposal.');
      const job=toolchain.completedJob(jobId,owner);
      if(job.board.fqbn!=='esp32:esp32:esp32' || !['2.0.17','3.3.8'].includes(job.board.coreVersion))throw Error('Physical upload supports the classic ESP32 board with core 2.0.17 or 3.3.8 only.');
      if(digest!==job.digest)throw Error('The document changed after compilation. Compile again.');
      if(!job.artifactHashes || JSON.stringify(await arduinoArtifactHashes(job,job.config || toolchain.config))!==JSON.stringify(job.artifactHashes))throw Error('Compiled firmware artifacts changed. Compile again.');
      const device=(await listPorts()).find(item=>item.port===port);
      if(!device || !/^[0-9a-f]{4}$/i.test(device.vendorId || '') || !/^[0-9a-f]{4}$/i.test(device.productId || ''))throw Error('Select a currently available USB serial device.');
      const item={id:randomBytes(24).toString('hex'),owner,credential,job,device,fingerprint:fingerprint(device),hashes:job.artifactHashes,fileName,created:clock(),heartbeat:clock(),state:'awaiting-identification',output:'',controller:new AbortController(),closed:false};
      reviews.set(item.id,item);
      item.expiry=setTimeout(()=>{void close(item);},LIFETIME);item.expiry.unref?.();
      const companion=async request=>{
        if(!request || Object.keys(request).join(',')!=='action' || typeof request.action!=='string' || item.closed)throw Error('Invalid review request.');
        if(request.action==='describe') {await validate(item);return {fileName:item.fileName,board:item.job.board.name,port:item.device.port,manufacturer:item.device.manufacturer,vendorId:item.device.vendorId,productId:item.device.productId,core:`${item.job.board.core} ${item.job.board.coreVersion}`,uploadSpeed:item.job.uploadSpeed || 115200,usage:(item.job.output.match(/Sketch uses[^\n]*|Global variables use[^\n]*/g)||[]).join(' ')};}
        if(request.action==='status')return {state:item.state,output:item.output};
        if(request.action==='cancel'){item.controller.abort();item.state='cancelled';return {ok:true};}
        if(request.action==='identify') {
          if(item.state!=='awaiting-identification')throw Error('Identification is unavailable.');item.state='identifying';
          try {const identified=await withDevice(item,()=>identifyDevice(item));
          await validate(item);item.identity=identified;item.state='ready';return {ok:true,...identified};
          } catch(error){item.state='failed';return {ok:false,error:String(error.message || 'Identification failed.').slice(0,500)};}
        }
        if(request.action==='upload') {
          if(item.state!=='ready')throw Error('Identify the board first.');item.state='uploading';
          try {await withDevice(item,async()=>{
            item.output='Rechecking the physical chip before upload...\n';
            const verified=await identifyDevice(item);
            if(JSON.stringify(verified)!==JSON.stringify(item.identity))throw Error('The identified chip or flash capacity changed. Start a new review.');
            await validate(item);
            const config=item.job.config || toolchain.config;
            await processRunner(config.cli,['upload','--fqbn',item.job.board.fqbn,'--board-options',`UploadSpeed=${item.job.uploadSpeed || 115200}`,'--port',item.device.port,'--build-path',item.job.build,item.job.sketch],{signal:item.controller.signal,onData:text=>{item.output=text;},env:{...process.env,ARDUINO_DIRECTORIES_DATA:config.data,ARDUINO_DIRECTORIES_DOWNLOADS:config.downloads,ARDUINO_DIRECTORIES_USER:config.user}});
          });item.state='completed';onUploadResult(item.device.port,'completed');return {ok:true,output:item.output};}
          catch(error){item.state=item.controller.signal.aborted?'cancelled':'failed';onUploadResult(item.device.port,item.state);return {ok:false,error:String(error.message || 'Upload failed.').slice(0,500),output:item.output};}
        }
        throw Error('Review action unavailable.');
      };
      try {item.origin=await startOrigin({companion,purpose:'arduino-flash',lifetimeMs:LIFETIME});return {id:item.id,launchUrl:item.origin.launchUrl};}
      catch(error){await close(item);throw error;}
    },
    heartbeat(id,credential,digest) {const item=lookup(id,credential);if(digest!==item.job.digest || clock()-item.created>LIFETIME || item.controller.signal.aborted){item.controller.abort();item.state='cancelled';throw Error('The document changed or review expired.');}item.heartbeat=clock();return {state:item.state};},
    status(id,credential){const item=lookup(id,credential);return {state:item.state,output:item.output};},
    cancel(id,credential){const item=lookup(id,credential);item.controller.abort();item.state='cancelled';},
    async dispose(){await Promise.all([...reviews.values()].map(close));},
  });
}
