// Nodevision/ApplicationSystem/public/Resources/DocumentMediaResources.mjs
// Own temporary media capabilities for one isolated document presentation.

import { notebookDocumentReference } from './DocumentResourceReference.mjs';

export function createDocumentMediaResources(path, { request=fetch, origin=globalThis.location?.origin, baseUrl=null }={}) {
  const controller=new AbortController(), groups=new Set(), urls=new Map(); let disposed=false, timer;
  const target=value=>notebookDocumentReference(value,path,origin,baseUrl);
  const key=(kind,resource)=>`${kind}\n${resource}`;
  async function release(group) {try{await request(`/api/document-media-tickets/${encodeURIComponent(group)}`,{method:'DELETE',credentials:'same-origin',keepalive:true});}catch{}}
  function renewLater() {
    if(disposed||timer||!groups.size)return;
    timer=setTimeout(async()=>{timer=null;await Promise.all([...groups].map(group=>request(`/api/document-media-tickets/${encodeURIComponent(group)}/renew`,{method:'POST',credentials:'same-origin',signal:controller.signal}).catch(()=>{})));renewLater();},15*60*1000);
    timer?.unref?.();
  }
  async function prepare(references) {
    if(disposed)throw Error('Media resources are disposed.');
    const items=[], seen=new Set();
    for(const {value,kind} of references) {const resource=target(value);if(!resource)continue;const id=key(kind,resource.path);if(!seen.has(id)&&!urls.has(id)){seen.add(id);items.push({path:resource.path,kind});}}
    for(let i=0;i<items.length;i+=128){
      const chunk=items.slice(i,i+128), response=await request('/api/document-media-tickets',{method:'POST',credentials:'same-origin',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({resources:chunk})});
      if(!response.ok)throw Error(`Media authorization failed (HTTP ${response.status}).`);
      const result=await response.json();if(typeof result.group!=='string'||!Array.isArray(result.urls)||result.urls.length!==chunk.length)throw Error('Invalid media authorization response.');
      if(disposed){void release(result.group);throw Error('Media resources are disposed.');}
      groups.add(result.group);renewLater();chunk.forEach((item,index)=>urls.set(key(item.kind,item.path),typeof result.urls[index]==='string'&&/^\/api\/document-media-content\/[A-Za-z0-9_-]+$/.test(result.urls[index])?result.urls[index]:null));
    }
  }
  function display(value,kind){const resource=target(value);if(!resource)return value;const url=urls.get(key(kind,resource.path));return url?new URL(url,origin).href+resource.suffix:'data:,';}
  return Object.freeze({prepare,display,dispose(){if(disposed)return;disposed=true;clearTimeout(timer);controller.abort();urls.clear();for(const group of groups)void release(group);groups.clear();}});
}
