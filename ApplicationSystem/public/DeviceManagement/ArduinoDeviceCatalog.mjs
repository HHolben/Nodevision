// Passive serial candidates are scoped through the existing Device Management
// registry. Discovering a bridge does not identify or authorize a board.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createDiscoveryReconciler } from './DiscoveryReconcile.mjs';
import { apiJson } from '../ArduinoFlash/ArduinoFlashApi.mjs';

export function createArduinoDeviceCatalog(environment=globalThis) {
  const service=createApplicationDeviceService(environment),admin=service.trusted.permissionAdmin,providerId='native.arduino-serial',adapterId='serial-bridges';
  const handle=service.trusted.registryAdmin.registerProvider({id:providerId,name:'Arduino USB serial candidates',interfaceVersion:'1.0',origins:['physical'],transports:['serial.usb'],implementationTypes:[],operations:[],discovery:'manual'});
  handle.registerAdapter({id:adapterId,name:'Passive USB serial enumeration',interfaceVersion:'1.0'});
  const reconciler=createDiscoveryReconciler(handle,adapterId);
  let disposed=false,lastError='';
  const provider={info:{id:providerId,name:'Arduino USB serial candidates',modes:['passive'],origins:['physical'],transports:['serial.usb'],requirements:['local authenticated workspace'],interaction:'none',permission:'discovery only',limitations:['A USB bridge does not identify the connected chip.'],deviceChange:false},
    availability:()=>disposed?'unavailable':'available',
    async enumerate(){
      try {const result=await apiJson('/api/arduino-flash/ports');if(!result.serialSupportAvailable)throw Error(result.error || 'Serial support unavailable.');
        const observations=result.ports.filter(item=>item.port && /^[0-9a-f]{4}$/i.test(item.vendorId || '') && /^[0-9a-f]{4}$/i.test(item.productId || '')).map(item=>{
          const localId=JSON.stringify([item.port,item.vendorId,item.productId,item.serialNumber || '',item.raw?.pnpId || '']);
          return {localId,descriptor:{schemaVersion:'1.0',identity:{providerId,runtimeId:'observation',providerDeviceId:localId},origin:'physical',name:`${item.port} — ${item.manufacturer || 'USB serial'}`,classifications:['device.serial.usb'],transports:['serial.usb'],
            capabilities:['identification.chip','programming.firmware','monitoring.serial','transmission.serial','actuation.reset'].map(id=>({id,support:'potential'})),channels:[],metadata:{port:item.port,manufacturer:item.manufacturer || '',vendorId:item.vendorId,productId:item.productId,serialNumber:item.serialNumber || ''}}};
        });
        return {status:observations.length?'success':'empty',observations,complete:true,visibilityComplete:false};
      } catch(error){lastError=error.message || 'Serial discovery failed.';return {status:'provider-failure',observations:[],complete:false};}
    },dispose(){handle.deregister();}
  };
  service.trusted.discovery.register(provider,reconciler);
  const owner=admin.createSession('Arduino device discovery'),principal=admin.createPrincipal(owner,'Arduino firmware tools'),consumer=service.trusted.createBoundConsumer(principal,providerId);
  admin.decide(consumer.requestDiscovery(),'granted');admin.decide(consumer.requestInventory(),'granted');
  return Object.freeze({
    async refresh(){if(disposed)throw Error('Device discovery is closed.');lastError='';const result=await consumer.refresh();if(!['success','empty','incomplete'].includes(result.status))throw Error(lastError || 'USB serial discovery failed. Check Nodevision server logs and the serial discovery dependencies.');return result;},
    list(){if(disposed)return [];return consumer.list().filter(item=>item.state.availability==='available').map(item=>{const [port,vendorId,productId,serialNumber]=JSON.parse(reconciler.localIdentity(item.descriptor.identity.runtimeId));return {port,vendorId,productId,serialNumber,manufacturer:item.descriptor.name.split(' — ').slice(1).join(' — '),id:item.descriptor.identity.runtimeId,authorization:'unknown'};});},
    dispose(){if(disposed)return;disposed=true;service.dispose();},
  });
}
