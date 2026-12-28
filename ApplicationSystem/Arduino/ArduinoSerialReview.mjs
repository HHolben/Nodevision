// Separate one-use approval for physical serial access. Discovery never opens a port.
import { randomBytes } from 'node:crypto';
import { startUsbIdentificationOrigin } from '../Instrumentation/UsbIdentificationOrigin.mjs';
const fingerprint=port=>JSON.stringify([port.port,port.vendorId?.toLowerCase(),port.productId?.toLowerCase(),port.serialNumber || '',port.raw?.pnpId || '']);
const bauds=new Set([9600,19200,38400,57600,115200]);
export function createArduinoSerialReviews({listPorts,serialStore,portLocks=new Set(),startOrigin=startUsbIdentificationOrigin,clock=Date.now}={}) {
  if(typeof listPorts!=='function' || !serialStore)throw TypeError('Serial review dependencies are required.');
  const reviews=new Map();
  function lookup(id,credential){const item=reviews.get(id);if(!item || item.credential!==credential || item.closed)throw Error('Serial review unavailable.');return item;}
  async function close(item){if(item.closed)return;item.closed=true;clearInterval(item.timer);clearTimeout(item.expiry);reviews.delete(item.id);if(item.connected && !portLocks.has(item.device.port) && serialStore.get(item.device.port)===item.serialState)await serialStore.disconnect(item.device.port);await item.origin?.close();}
  async function validate(item){if(item.closed || clock()-item.heartbeat>2500 || clock()-item.created>3600000)throw Error('The serial session expired.');const current=(await listPorts()).find(port=>port.port===item.device.port);if(!current || fingerprint(current)!==item.fingerprint)throw Error('The serial device changed or disconnected.');}
  return Object.freeze({
    async create(credential,port){
      if(!credential)throw Error('Authentication required.');const device=(await listPorts()).find(item=>item.port===port);
      if(!device || !/^[0-9a-f]{4}$/i.test(device.vendorId || '') || !/^[0-9a-f]{4}$/i.test(device.productId || ''))throw Error('Select a currently available USB serial device.');
      const item={id:randomBytes(24).toString('hex'),credential,device,fingerprint:fingerprint(device),created:clock(),heartbeat:clock(),connected:false,closed:false};reviews.set(item.id,item);
      item.timer=setInterval(()=>{if(clock()-item.heartbeat>2500)void close(item);},500);item.timer.unref?.();item.expiry=setTimeout(()=>{void close(item);},3600000);item.expiry.unref?.();
      const companion=async request=>{
        if(!request || typeof request.action!=='string' || item.closed)throw Error('Serial review unavailable.');
        if(request.action==='describe' && Object.keys(request).length===1){await validate(item);return {port:device.port,manufacturer:device.manufacturer,vendorId:device.vendorId,productId:device.productId};}
        if(request.action==='cancel' && Object.keys(request).length===1){await close(item);return {ok:true};}
        if(request.action==='poll' && Object.keys(request).length===1){const state=serialStore.get(device.port);if(item.connected && (state!==item.serialState || !state?.serial?.isOpen))item.connected=false;return {state:item.connected?'connected':'disconnected',lines:item.serialState?.lines || []};}
        if(request.action==='connect' && Object.keys(request).sort().join(',')==='action,baud'){
          if(!bauds.has(request.baud) || item.connected || portLocks.has(device.port) || serialStore.get(device.port))throw Error('Serial port is busy or the baud rate is unsupported.');
          portLocks.add(device.port);try{await validate(item);item.serialState=await serialStore.connect({port:device.port,baudRate:request.baud});if(item.closed){await serialStore.disconnect(device.port);throw Error('Serial session closed.');}item.connected=true;return {ok:true};}finally{portLocks.delete(device.port);}
        }
        if(request.action==='disconnect' && Object.keys(request).length===1){if(portLocks.has(device.port))throw Error('Serial port is busy.');if(item.connected && serialStore.get(device.port)===item.serialState)await serialStore.disconnect(device.port);item.connected=false;return {ok:true};}
        if(request.action==='write' && Object.keys(request).sort().join(',')==='action,ending,text'){
          if(!item.connected || typeof request.text!=='string' || request.text.length>512 || !['none','lf','cr','crlf'].includes(request.ending))throw Error('Invalid serial message.');
          if(portLocks.has(device.port))throw Error('Serial port is busy.');portLocks.add(device.port);
          try {await validate(item);const state=serialStore.get(device.port);if(state!==item.serialState || !state?.serial?.isOpen)throw Error('Serial port is not connected.');const suffix={none:'',lf:'\n',cr:'\r',crlf:'\r\n'}[request.ending];
            await new Promise((resolve,reject)=>state.serial.write(request.text+suffix,error=>error?reject(error):resolve()));return {ok:true};
          } finally {portLocks.delete(device.port);if(item.closed && item.connected && serialStore.get(device.port)===item.serialState)await serialStore.disconnect(device.port);}
        }
        throw Error('Unsupported serial action.');
      };
      try{item.origin=await startOrigin({companion,purpose:'arduino-serial',lifetimeMs:3600000});return {id:item.id,launchUrl:item.origin.launchUrl};}catch(error){await close(item);throw error;}
    },
    heartbeat(id,credential){const item=lookup(id,credential);item.heartbeat=clock();return {state:item.connected?'connected':'awaiting-approval'};},
    cancel(id,credential){const item=lookup(id,credential);void close(item);},
    async dispose(){await Promise.all([...reviews.values()].map(close));},
  });
}
