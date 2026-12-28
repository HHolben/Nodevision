// Physical serial access requires a separate, app-owned review window.
import { apiJson } from './ArduinoFlashApi.mjs';
import { createArduinoDeviceCatalog } from '../DeviceManagement/ArduinoDeviceCatalog.mjs';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function openArduinoSerialPanel() {
  const previous=document.querySelector('[data-nv-arduino-serial]');
  if(previous?.__nvClose) previous.__nvClose(); else previous?.remove();
  const dialog=document.createElement('dialog');dialog.dataset.nvArduinoSerial='1';dialog.setAttribute('aria-label','Physical serial monitor');dialog.style.cssText='width:min(650px,90vw);background:#20252b;color:#eee;padding:18px;';
  const heading=document.createElement('h2');heading.textContent='Physical serial monitor';
  const note=document.createElement('p');note.textContent='Select a USB serial device. Connecting may reset the board and requires approval in a separate window.';
  const port=document.createElement('select');port.setAttribute('aria-label','Serial port');
  const refresh=document.createElement('button');refresh.textContent='Refresh devices';
  const open=document.createElement('button');open.textContent='Review serial access';open.disabled=true;
  const close=document.createElement('button');close.textContent='Close';
  const status=document.createElement('p');status.setAttribute('role','status');
  dialog.append(heading,note,port,refresh,open,close,status);document.body.append(dialog);dialog.show();
  const catalog=createArduinoDeviceCatalog();let closed=false,reviewId=null,lease=null;
  const cancelReview=()=>{lease?.close();lease=null;if(reviewId)void fetch(`/api/arduino-flash/serial-reviews/${encodeURIComponent(reviewId)}/cancel`,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});};
  const onPageHide=()=>cancelReview();window.addEventListener('pagehide',onPageHide);
  const closeDialog=()=>{closed=true;window.removeEventListener('pagehide',onPageHide);catalog.dispose();cancelReview();dialog.close();dialog.remove();};
  dialog.__nvClose=closeDialog;
  close.addEventListener('click',closeDialog);dialog.addEventListener('cancel',event=>{event.preventDefault();closeDialog();});
  async function discover(){port.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent='Select a USB serial device';port.append(empty);open.disabled=true;
    try{await catalog.refresh();for(const item of catalog.list()){const option=document.createElement('option');option.value=item.port;option.textContent=`${item.port} — ${item.manufacturer || 'USB serial'} (${item.vendorId}:${item.productId})`;port.append(option);}status.textContent=port.options.length>1?'Select a device.':'No USB serial devices found.';}catch(error){status.textContent=error.message;}}
  port.addEventListener('change',()=>{open.disabled=!port.value;});refresh.addEventListener('click',discover);
  open.addEventListener('click',async event=>{if(!event.isTrusted || !port.value || reviewId)return;const popup=window.open('about:blank','_blank');if(!popup){status.textContent='Allow pop-ups to review physical serial access.';return;}try{popup.opener=null;}catch{}
    try{const environmentId=localStorage.getItem('nodevision.arduino.environment');const result=await apiJson('/api/arduino-flash/serial-reviews',{method:'POST',body:JSON.stringify({port:port.value,...(environmentId?{environmentId}:{})})});reviewId=result.id;const url=new URL(result.launchUrl);if(url.protocol!=='http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash)throw Error('Invalid serial review address.');
      if(closed)throw Error('Serial review cancelled.');lease=new EventSource(`/api/arduino-flash/serial-reviews/${encodeURIComponent(reviewId)}/lease`);popup.location.replace(url.href);open.disabled=true;status.textContent='Connect or disconnect in the separate physical serial monitor.';
      while(!closed && reviewId===result.id){await apiJson(`/api/arduino-flash/serial-reviews/${encodeURIComponent(result.id)}/heartbeat`,{method:'POST',body:'{}'});await pause(500);}
    }catch(error){if(!closed)status.textContent=error.message || 'Serial review failed.';if(reviewId)void apiJson(`/api/arduino-flash/serial-reviews/${encodeURIComponent(reviewId)}/cancel`,{method:'POST',body:'{}'}).catch(()=>{});try{popup.close();}catch{}}
    finally{lease?.close();lease=null;reviewId=null;open.disabled=!port.value;}
  });
  await discover();
}
