// Separate one-use approval for physical serial access. Discovery never opens a port.
import { randomBytes } from 'node:crypto';
import { startUsbIdentificationOrigin } from '../Instrumentation/UsbIdentificationOrigin.mjs';
import {serialError,classifySerialError} from './ArduinoSerialErrors.mjs';
const fingerprint=port=>JSON.stringify([port.port,port.vendorId?.toLowerCase(),port.productId?.toLowerCase(),port.serialNumber || '',port.raw?.pnpId || '']);
const bauds=new Set([9600,19200,38400,57600,115200]);
const LEASE=15000;
export function createArduinoSerialReviews({listPorts,serialStore,portLocks=new Set(),startOrigin=startUsbIdentificationOrigin,clock=Date.now}={}) {
  if(typeof listPorts!=='function' || !serialStore)throw TypeError('Serial review dependencies are required.');
  const reviews=new Map();
  function lookup(id,credential){const item=reviews.get(id);if(!item || item.credential!==credential || item.closed)throw Error('Serial review unavailable.');if((!item.leases.size && clock()-item.heartbeat>LEASE) || clock()-item.created>3600000){void close(item);throw Error('Serial review expired.');}return item;}
  async function close(item){if(item.closed)return;item.closed=true;item.controller.abort();clearInterval(item.timer);clearTimeout(item.expiry);reviews.delete(item.id);for(const revoke of [...item.leases])revoke();item.leases.clear();if(item.connected && !portLocks.has(item.device.port) && serialStore.get(item.device.port)===item.serialState)await serialStore.disconnect(item.device.port);await item.origin?.close();}
  async function validate(item){if(item.closed || (!item.leases.size && clock()-item.heartbeat>LEASE) || clock()-item.created>3600000)throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');const current=(await listPorts()).find(port=>port.port===item.device.port);if(!current)throw serialError('PORT_UNAVAILABLE','The selected serial port is unavailable. Reconnect the device and refresh the device list.');if(fingerprint(current)!==item.fingerprint)throw serialError('DEVICE_CHANGED','The selected USB device changed. Return to Nodevision and authorize the replacement.');}
  return Object.freeze({
    async create(credential,port,environmentId){
      if(!credential)throw Error('Authentication required.');const device=(await listPorts()).find(item=>item.port===port);
      if(!device || !/^[0-9a-f]{4}$/i.test(device.vendorId || '') || !/^[0-9a-f]{4}$/i.test(device.productId || ''))throw Error('Select a currently available USB serial device.');
      const item={id:randomBytes(24).toString('hex'),credential,device,environmentId,fingerprint:fingerprint(device),created:clock(),heartbeat:clock(),connected:false,closed:false,controller:new AbortController(),leases:new Set()};reviews.set(item.id,item);
      item.timer=setInterval(()=>{if(!item.leases.size && clock()-item.heartbeat>LEASE)void close(item);},500);item.timer.unref?.();item.expiry=setTimeout(()=>{void close(item);},3600000);item.expiry.unref?.();
      const companion=async request=>{
        if(!request || typeof request.action!=='string' || item.closed)throw Error('Serial review unavailable.');
        if(request.action==='describe' && Object.keys(request).length===1){await validate(item);return {port:device.port,manufacturer:device.manufacturer,vendorId:device.vendorId,productId:device.productId};}
        if(request.action==='cancel' && Object.keys(request).length===1){await close(item);return {ok:true};}
        if(request.action==='poll' && Object.keys(request).length===1){const state=serialStore.get(device.port);if(item.connected && (state!==item.serialState || !state?.serial?.isOpen))item.connected=false;const previous=item.serialState;
          if(!item.connected && previous?.reason==='backend-failed' && !previous.deviceChecked){previous.deviceChecked=true;try{const current=(await listPorts()).find(port=>port.port===device.port);if(!current){previous.reason='device-disconnected';previous.error='The serial device disconnected. Reconnect it and refresh devices.';}else if(fingerprint(current)!==item.fingerprint){previous.reason='device-disconnected';previous.error='The selected USB device changed. Return to Nodevision and authorize the replacement.';}}catch{/* Preserve the backend diagnostic when discovery itself fails. */}}
          return {state:item.connected?'connected':previous?.reason==='device-disconnected'?'device-disconnected':previous?.reason==='backend-failed'?'connection-failed':'disconnected',lines:previous?.snapshot?.() || previous?.lines || [],backend:previous?.backend || '',environmentLabel:previous?.environmentLabel || '',error:previous?.error || '',reason:previous?.reason || '',uploadResult:previous?.uploadResult || ''};}
        if(request.action==='connect' && Object.keys(request).sort().join(',')==='action,baud'){
          if(!bauds.has(request.baud))throw serialError('INVALID_BAUD','Select a supported baud rate.');
          if(item.connected || portLocks.has(device.port) || serialStore.get(device.port))throw serialError('PORT_BUSY','The serial port is busy. Disconnect the other monitor or wait for the upload to finish.');
          portLocks.add(device.port);try{await validate(item);item.serialState=await serialStore.connect({port:device.port,baudRate:request.baud,environmentId:item.environmentId,signal:item.controller.signal});if(item.closed){await serialStore.disconnect(device.port);throw serialError('AUTH_EXPIRED','Serial authorization expired. Return to Nodevision and start a new review.');}item.connected=true;return {ok:true,backend:item.serialState.backend || 'native',environmentLabel:item.serialState.environmentLabel || ''};}catch(error){throw classifySerialError(error);}finally{portLocks.delete(device.port);}
        }
        if(request.action==='disconnect' && Object.keys(request).length===1){if(portLocks.has(device.port))throw serialError('PORT_BUSY','The serial port is busy. Wait for the current operation.');if(item.connected && serialStore.get(device.port)===item.serialState)await serialStore.disconnect(device.port);item.connected=false;return {ok:true};}
        if(request.action==='write' && Object.keys(request).sort().join(',')==='action,ending,text'){
          if(!item.connected || typeof request.text!=='string' || request.text.length>512 || !['none','lf','cr','crlf'].includes(request.ending))throw serialError('INVALID_MESSAGE','The serial message is invalid or the monitor is disconnected.');
          if(portLocks.has(device.port))throw serialError('PORT_BUSY','The serial port is busy. Wait for the current operation.');portLocks.add(device.port);
          try {await validate(item);const state=serialStore.get(device.port);if(state!==item.serialState || !state?.serial?.isOpen)throw serialError('NOT_CONNECTED','The serial monitor is disconnected. Select Connect to retry.');const suffix={none:'',lf:'\n',cr:'\r',crlf:'\r\n'}[request.ending];
            await new Promise((resolve,reject)=>state.serial.write(request.text+suffix,error=>error?reject(classifySerialError(error)):resolve()));return {ok:true};
          } finally {portLocks.delete(device.port);if(item.closed && item.connected && serialStore.get(device.port)===item.serialState)await serialStore.disconnect(device.port);}
        }
        throw Error('Unsupported serial action.');
      };
      try{item.origin=await startOrigin({companion,purpose:'arduino-serial',lifetimeMs:3600000});return {id:item.id,launchUrl:item.origin.launchUrl};}catch(error){await close(item);throw error;}
    },
    heartbeat(id,credential){const item=lookup(id,credential);item.heartbeat=clock();return {state:item.connected?'connected':'awaiting-approval'};},
    attachLease(id,credential,revoke){const item=lookup(id,credential);if(typeof revoke!=='function')throw Error('Invalid serial lease.');item.leases.add(revoke);return ()=>{if(item.leases.delete(revoke))item.heartbeat=clock();};},
    cancel(id,credential){const item=lookup(id,credential);void close(item);},
    async dispose(){await Promise.all([...reviews.values()].map(close));},
  });
}
