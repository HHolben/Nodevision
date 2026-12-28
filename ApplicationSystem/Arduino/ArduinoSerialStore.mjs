import {spawn} from 'node:child_process';
import {StringDecoder} from 'node:string_decoder';
import {loadSerialDependencies} from '../routes/api/serialDependencies.mjs';
import {serialError,classifySerialError} from './ArduinoSerialErrors.mjs';

const MAX_LINES=2000, MAX_PARTIAL=8192;
const bauds=new Set([9600,19200,38400,57600,115200]);
export function createArduinoSerialStore({resolveConfig,loadNative=loadSerialDependencies,spawnProcess=spawn,startupGraceMs=1000}={}) {
  if(typeof resolveConfig!=='function')throw TypeError('Arduino serial configuration resolver is required.');
  const connections=new Map(),recent=new Map();let disposed=false;
  function append(state,chunk){
    let value=state.decoder.write(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));
    if(!value)return;
    const parts=(state.partial+value).split('\n');state.partial=parts.pop().slice(-MAX_PARTIAL);
    for(const text of parts){state.lines.push({text:text.replace(/\r$/,''),at:state.partialAt || Date.now()});state.partialAt=0;}
    if(state.partial && !state.partialAt)state.partialAt=Date.now();
    if(state.lines.length>MAX_LINES)state.lines.splice(0,state.lines.length-MAX_LINES);
  }
  function markEnded(state,reason,error){
    if(state.ended)return;state.ended=true;state.serialOpen=false;
    if(connections.get(state.port)===state)connections.delete(state.port);
    state.reason=reason;state.error=error?.publicSerialMessage || '';recent.set(state.port,state);
  }
  function makeState(port,baudRate){const state={port,baudRate,lines:[],partial:'',partialAt:0,decoder:new StringDecoder('utf8'),ended:false,serialOpen:false,reason:'',error:'',backend:'',child:null,closing:false};
    state.snapshot=()=>state.partial?[...state.lines,{text:state.partial,at:state.partialAt || Date.now(),partial:true}]:state.lines;
    return state;
  }
  const checkCancelled=signal=>{if(signal?.aborted)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');};
  const checkActive=(state,signal)=>{checkCancelled(signal);if(state.ended || disposed)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');};
  async function nativeConnect(state,Native,signal) {
    checkActive(state,signal);
    state.backend='native';const serial=new Native({path:state.port,baudRate:state.baudRate,autoOpen:false});state.serial=serial;
    serial.on('data',chunk=>append(state,chunk));
    serial.on('error',error=>{if(state.serialOpen){const diagnostic=classifySerialError(error,'The native serial connection failed. Reconnect or check the device.');if(serial.isOpen)serial.close(()=>markEnded(state,'backend-failed',diagnostic));else markEnded(state,'backend-failed',diagnostic);}});
    serial.on('close',()=>markEnded(state,state.closing?state.reason || 'disconnected':'device-disconnected',state.closing?null:serialError('DEVICE_DISCONNECTED','The serial device disconnected. Refresh devices before reconnecting.')));
    await new Promise((resolve,reject)=>serial.open(error=>error?reject(classifySerialError(error)):resolve()));
    if(signal?.aborted || state.ended || disposed){await new Promise(resolve=>serial.close(()=>resolve()));checkActive(state,signal);}
    state.serialOpen=true;return state;
  }
  async function cliConnect(state,config,signal) {
    state.backend='arduino-cli';state.environmentLabel=config.label || '';checkActive(state,signal);
    const env=config.env || {...process.env,...(config.data?{ARDUINO_DIRECTORIES_DATA:config.data,ARDUINO_DIRECTORIES_DOWNLOADS:config.downloads,ARDUINO_DIRECTORIES_USER:config.user}:{})};
    const args=['monitor','--port',state.port,'--protocol','serial','--config',`baudrate=${state.baudRate}`,'--quiet'];
    let child;try{child=spawnProcess(config.cli,args,{env,detached:process.platform!=='win32',stdio:['pipe','pipe','pipe']});}catch(error){throw classifySerialError(error);}
    state.child=child;let diagnostic='',abortTimer;
    const kill=signalName=>{try{if(process.platform!=='win32' && child.pid)process.kill(-child.pid,signalName);else child.kill(signalName);}catch{try{child.kill(signalName);}catch{}}};
    const abort=()=>{state.closing=true;state.reason='disconnected';kill('SIGTERM');abortTimer=setTimeout(()=>kill('SIGKILL'),2000);abortTimer.unref?.();};
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    child.stdout?.on('data',chunk=>append(state,chunk));child.stderr?.on('data',chunk=>{diagnostic=(diagnostic+String(chunk)).slice(-4096);});
    child.stdin?.on('error',()=>{});
    let startupError;
    child.once('error',error=>{startupError=error?.code==='ENOENT'?serialError('CLI_MISSING','Native serial support is unavailable and Arduino CLI could not be found. Check the Arduino CLI installation in Board Manager.'):classifySerialError(error);markEnded(state,'backend-failed',startupError);});
    child.once('close',(code,exitSignal)=>{clearTimeout(abortTimer);signal?.removeEventListener('abort',abort);const err=classifySerialError(diagnostic || `exit ${code ?? exitSignal}`,'Arduino CLI monitor stopped unexpectedly. Check the USB connection and retry.');markEnded(state,state.closing?state.reason || 'disconnected':'backend-failed',state.closing?null:err);});
    state.serial={get isOpen(){return state.serialOpen && !state.ended;},write(text,callback){if(!this.isOpen || !child.stdin?.writable)return callback(serialError('NOT_CONNECTED','The serial monitor is disconnected.'));child.stdin.write(text,callback);}};
    await new Promise(resolve=>{const timer=setTimeout(resolve,startupGraceMs);const finish=()=>{clearTimeout(timer);resolve();};child.once('close',finish);child.once('error',finish);});
    checkCancelled(signal);if(disposed)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');
    if(state.ended)throw startupError || classifySerialError(diagnostic || 'Monitor exited before connecting.');
    state.serialOpen=true;return state;
  }
  async function connect({port,baudRate,environmentId,signal}) {
    if(disposed)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');
    if(typeof port!=='string' || !port || !bauds.has(baudRate))throw serialError('INVALID_SELECTION','Select an available serial port and a supported baud rate.');
    if(connections.has(port))throw serialError('PORT_BUSY','The serial port is already in use. Disconnect the other monitor first.');
    const state=makeState(port,baudRate);connections.set(port,state);recent.set(port,state);
    try {let native;try{native=await loadNative();}catch(error){if(error?.code!=='SERIALPORT_UNAVAILABLE')throw classifySerialError(error);}
      checkActive(state,signal);
      if(native?.SerialPort)return await nativeConnect(state,native.SerialPort,signal);
      const resolved=await resolveConfig(environmentId),configs=Array.isArray(resolved)?resolved:[resolved];
      for(let i=0;i<configs.length;i++){
        try{return await cliConnect(state,configs[i],signal);}catch(error){
          if(error?.code!=='MONITOR_UNAVAILABLE' || i===configs.length-1)throw error;
          checkCancelled(signal);if(disposed)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');state.ended=false;state.reason='';state.error='';state.serialOpen=false;connections.set(port,state);
        }
      }
      throw serialError('MONITOR_UNAVAILABLE','Arduino CLI serial monitoring is unavailable. Check Board Manager.');
    } catch(error){markEnded(state,'backend-failed',classifySerialError(error));throw classifySerialError(error);}
  }
  async function disconnect(port,reason='disconnected') {
    const state=connections.get(port);if(!state)return false;state.closing=true;state.reason=reason;
    if(state.backend==='native' && state.serial?.isOpen)await new Promise(resolve=>state.serial.close(()=>resolve()));
    if(state.backend==='arduino-cli' && state.child && !state.ended){const child=state.child;const kill=signal=>{try{if(process.platform!=='win32' && child.pid)process.kill(-child.pid,signal);else child.kill(signal);}catch{try{child.kill(signal);}catch{}}};
      await new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);resolve();};child.once('close',finish);const timer=setTimeout(()=>{kill('SIGKILL');finish();},2000);kill('SIGTERM');});}
    markEnded(state,reason);return true;
  }
  function notifyUploadResult(port,result){const state=recent.get(port);if(state && state.reason==='released-for-upload')state.uploadResult=result;}
  async function dispose(){disposed=true;await Promise.all([...connections.keys()].map(port=>disconnect(port)));recent.clear();}
  return Object.freeze({get:port=>connections.get(port),connect,disconnect,notifyUploadResult,dispose});
}
