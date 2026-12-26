// Physical AFG3102 operations are available only through a fresh isolated
// review. Workspace requests can propose or stop a session, never approve it.
import { randomBytes } from 'node:crypto';
import { createTekAfg3102OutputAdapter, validateAfg3102Proposal } from './TekAfg3102OutputAdapter.mjs';
import { createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';
import { startUsbIdentificationOrigin } from './UsbIdentificationOrigin.mjs';
import { classifyAfg3102Identity } from '../public/Instrumentation/TekAfg3102Capabilities.mjs';
import { decodeAfg3102Waveform } from '../public/Instrumentation/TekAfg3102Waveform.mjs';

const token=()=>randomBytes(24).toString('hex');
const safe=text=>typeof text==='string' && text.length>0 && text.length<=160 && !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(text);
const unknown='Output state unknown — verify and disable the physical instrument manually.';
function preview(proposal) {
  const values=decodeAfg3102Waveform(proposal.block), bins=Math.min(values.length,1024), envelope=[];
  let min=Infinity,max=-Infinity;
  for(let bin=0;bin<bins;bin++) {
    let low=Infinity,high=-Infinity;
    for(let i=Math.floor(bin*values.length/bins);i<Math.floor((bin+1)*values.length/bins);i++) { const volts=proposal.offset+proposal.amplitude*values[i]/2; low=Math.min(low,volts);high=Math.max(high,volts); }
    min=Math.min(min,low);max=Math.max(max,high);envelope.push([low,high]);
  }
  return { samples:values.length, min, max, envelope };
}
export function createUsbAfgOutputSessions({ discovery, identification, activeDevices=new Set(), makeOpener=createLinuxUsbTmcEndpointOpener, startOrigin=startUsbIdentificationOrigin, lifetimeMs=1200000, timeoutMs=30000, leaseMs=3000 }={}) {
  if(typeof discovery?.resolve!=='function' || typeof identification?.binding!=='function' || !(activeDevices instanceof Set) || typeof makeOpener!=='function' || typeof startOrigin!=='function' || !Number.isSafeInteger(lifetimeMs) || lifetimeMs<1000 || !Number.isSafeInteger(timeoutMs) || timeoutMs<1 || timeoutMs>60000 || !Number.isSafeInteger(leaseMs) || leaseMs<1000 || leaseMs>10000) throw TypeError('Invalid protected AFG output dependencies.');
  const sessions=new Map(); let disposed=false;
  const lookup=(id,credential)=>{const item=sessions.get(id);if(!item || item.credential!==credential)throw Error('AFG output session unavailable.');return item;};
  const status=item=>({ state:item.state, error:item.error || '', digest:item.validated.digest, diagnostics:{ operation:item.operation || 'review', stage:item.stage || 'awaiting review', manufacturer:item.identity.manufacturer, model:item.identity.model, firmware:item.identity.firmware, channel:item.validated.channel, commandCategory:({upload:'edit-memory transfer and readback',configure:'output configuration and readback',enable:'output activation and readback',disable:'output shutdown and readback'})[item.operation] || 'review', waveformMemory:{kind:'edit memory',maximumPoints:131072,availability:'model profile; not queried from instrument'}, waveformBytes:item.validated.block.length, transferVerified:item.transferVerified===true, instrumentErrors:'not queried', timeoutMs, lastConfirmedOutput:item.lastConfirmedOutput || 'unknown', currentOutputState:item.outputMayBeOn ? item.state==='enabled' && !item.pending ? 'enabled' : 'unknown or enabled' : item.lastConfirmedOutput || 'unknown', requested:{amplitude:item.validated.amplitude,offset:item.validated.offset,frequency:item.validated.frequency,load:item.validated.load}, verified:item.verified || null, error:(item.error || '').split(item.identity.serialNumber).join('[redacted]'), recommendation:item.outputMayBeOn ? item.state==='enabled' ? 'Disable the output and confirm readback before releasing the instrument.' : unknown : 'Inspect the instrument and review the configuration before retrying.' } });
  async function current(item) { if(await discovery.resolve(item.endpointId)!==item.endpoint)throw Error('The selected instrument changed; identify it again.'); }
  async function close(item) {
    if(item.closePromise)return item.closePromise; item.closing=true; item.openAbort?.abort();
    item.closePromise=(async()=>{
      if(item.pending)await item.pending.catch(()=>{});
      if(item.outputMayBeOn && item.adapter) {
        item.shutdownInProgress=true;
        try { await item.adapter.disable(item.validated.channel); item.outputMayBeOn=false; item.lastConfirmedOutput='disabled'; }
        catch(error) { item.error=`${unknown} ${String(error?.message || '').slice(0,180)}`; item.state='failed'; }
        finally { item.shutdownInProgress=false; }
      }
      item.closed=true; let cleanup=!item.cleanupUnconfirmed;
      if(item.adapter)try { await item.adapter.close(); } catch { cleanup=false; item.error=`${item.error || ''} Device cleanup could not be confirmed.`.trim(); }
      if(cleanup && item.reserved)activeDevices.delete(item.endpoint.deviceNumber);
      await item.origin?.close().catch(()=>{});
      if(item.state!=='failed')item.state='closed';
      item.stage='closed';
      const retire=setTimeout(()=>sessions.delete(item.id),120000);retire.unref?.();
      return { shutdownConfirmed:!item.outputMayBeOn && item.lastConfirmedOutput==='disabled', outputUntouched:!item.adapter && !item.outputMayBeOn, cleanupConfirmed:cleanup, error:item.error || '' };
    })();return item.closePromise;
  }
  const timer=setInterval(()=>{for(const item of sessions.values())if(!item.closing && (Date.now()-item.created>lifetimeMs || Date.now()-item.lastHeartbeat>leaseMs)){item.error='The source document connection expired. Output shutdown was requested.';void close(item);}},500);timer.unref?.();
  return Object.freeze({
    async create(credential,input) {
      const keys='amplitude,block,channel,documentId,documentRevision,frequency,id,identificationId,instanceId,load,offset';
      if(disposed || typeof credential!=='string' || !credential || !input || Object.keys(input).sort().join(',')!==keys || !safe(input.documentId) || !Number.isSafeInteger(input.documentRevision) || input.documentRevision<0 || typeof input.block!=='string' || input.block.length>350000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.block))throw Error('Invalid AFG output proposal.');
      const validated=validateAfg3102Proposal({channel:input.channel,block:new Uint8Array(Buffer.from(input.block,'base64')),amplitude:input.amplitude,offset:input.offset,frequency:input.frequency,load:input.load});
      const binding=await identification.binding(input.identificationId,credential,input.id,input.instanceId);
      const {endpoint,endpointId,identity}=binding;
      if(disposed || !classifyAfg3102Identity(identity) || !safe(identity.serialNumber) || !safe(identity.firmware) || !endpoint.serial || endpoint.serial!==identity.serialNumber || endpoint.driver!=='usbtmc')throw Error('A freshly identified AFG3102 with matching USB and instrument serial numbers is required.');
      if(sessions.size>=16)throw Error('Too many AFG output sessions.');
      const item={id:token(),credential,endpoint,endpointId,identity,validated,documentId:input.documentId,documentRevision:input.documentRevision,state:'awaiting-upload',created:Date.now(),lastHeartbeat:Date.now(),closed:false,closing:false};sessions.set(item.id,item);
      const companion=async request=>{
        if(!request || Object.keys(request).length!==1 || typeof request.action!=='string' || item.closed || item.closing)throw Error('Invalid protected AFG request.');
        if(request.action==='describe')return {physical:true,manufacturer:identity.manufacturer,model:identity.model,serialNumber:identity.serialNumber,firmware:identity.firmware,documentId:item.documentId,documentRevision:item.documentRevision,channel:validated.channel,digest:validated.digest,amplitude:validated.amplitude,offset:validated.offset,frequency:validated.frequency,load:validated.load,preview:preview(validated),...status(item)};
        if(request.action==='status')return status(item);
        if(request.action==='cancel'){void close(item);return {ok:true};}
        if(item.pending)throw Error('An instrument operation is already running.');
        const run=async()=>{
          item.operation=request.action; item.stage='checking instrument connection';
          if(request.action!=='disable') { if(Date.now()-item.lastHeartbeat>leaseMs)throw Error('The source document connection expired.');await current(item); }
          if(request.action==='upload' && item.state==='awaiting-upload') {
            if(activeDevices.has(endpoint.deviceNumber))throw Error('Instrument is in use or cleanup is unconfirmed.');
            activeDevices.add(endpoint.deviceNumber);item.reserved=true;
            const authorize=()=>!disposed && !item.closed && item.reserved===true && (!item.closing || item.shutdownInProgress===true);
            const opener=makeOpener({discovery,endpointId,authorize,deploymentAccepted:authorize,allowAfgOutput:true});
            item.stage='opening identified USBTMC device'; let channel; const controller=new AbortController();item.openAbort=controller;
            const openTimer=setTimeout(()=>controller.abort(),timeoutMs);
            try {
              channel=await opener(endpoint,{signal:controller.signal});
              if(controller.signal.aborted || item.closing) {
                try { await channel.close(); } catch { item.cleanupUnconfirmed=true; }
                throw Error('Instrument opening was cancelled or timed out.');
              }
            } catch(error) { if(error?.cleanupFailed)item.cleanupUnconfirmed=true;throw error; }
            finally { clearTimeout(openTimer);item.openAbort=null; }
            item.adapter=createTekAfg3102OutputAdapter({channel,identity,authorize,timeoutMs});item.proposal=item.adapter.prepare(validated);
            if(channel.terminated)channel.terminated.then(()=>{if(!item.closing && !item.closed){item.state='failed';item.error=item.outputMayBeOn?unknown:'The instrument communication worker stopped; inspect before retrying.';}});
            item.stage='uploading and reading back edit memory';await item.adapter.upload(item.proposal);item.transferVerified=true;item.lastConfirmedOutput='disabled';item.state='uploaded';
          } else if(request.action==='configure' && item.state==='uploaded') {
            item.stage='configuring and checking readback';item.verified=await item.adapter.configure(item.proposal);item.lastConfirmedOutput='disabled';item.state='configured';
          } else if(request.action==='enable' && ['configured','disabled'].includes(item.state)) {
            item.stage='rechecking approved waveform and settings';item.outputMayBeOn=true;await item.adapter.enable(item.proposal);item.lastConfirmedOutput='enabled';item.state='enabled';
          } else if(request.action==='disable' && item.outputMayBeOn && ['enabled','failed'].includes(item.state)) {
            item.stage='disabling and checking output state';await item.adapter.disable(validated.channel);item.outputMayBeOn=false;item.lastConfirmedOutput='disabled';item.state='disabled';
          } else throw Error('Operation unavailable in the current state.');
          item.error='';item.stage='verified';return {ok:true,...status(item)};
        };
        item.pending=run();
        try{return await item.pending;}
        catch(error){item.error=String(error?.message || error).slice(0,400);if(item.outputMayBeOn)item.error=`${unknown} ${item.error}`;item.state='failed';return {ok:false,...status(item)};}
        finally{item.pending=null;}
      };
      try{const origin=await startOrigin({companion,purpose:'afg-output',lifetimeMs});if(disposed || item.closed || item.closing){await origin.close();await close(item);throw Error('AFG output session unavailable.');}item.origin=origin;return {id:item.id,launchUrl:origin.launchUrl,digest:validated.digest};}
      catch(error){await close(item);throw error;}
    },
    status(id,credential){return status(lookup(id,credential));},
    heartbeat(id,credential,input){const item=lookup(id,credential);if(item.closed || item.closing || Date.now()-item.lastHeartbeat>leaseMs || !input || Object.keys(input).sort().join(',')!=='digest,documentId,documentRevision' || input.documentId!==item.documentId || input.documentRevision!==item.documentRevision || input.digest!==item.validated.digest){item.error='The source document or waveform changed. Output shutdown was requested.';void close(item);throw Error('Source document lease is stale.');}item.lastHeartbeat=Date.now();return {ok:true};},
    async cancel(id,credential){return close(lookup(id,credential));},
    async dispose(){if(disposed)return;for(const item of [...sessions.values()])await close(item);disposed=true;clearInterval(timer);sessions.clear();}
  });
}
