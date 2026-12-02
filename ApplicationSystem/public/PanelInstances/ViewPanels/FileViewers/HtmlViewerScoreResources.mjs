// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerScoreResources.mjs
// Acquire bounded MIDI bytes in the trusted parent and dispose all temporary representations.

import { createDocumentMediaResources } from '../../../Resources/DocumentMediaResources.mjs';
import { readBoundedResource } from '../../../Resources/ReadBoundedResource.mjs';

export function createHtmlViewerScoreResources(path, scores) {
  const media=createDocumentMediaResources(path), controller=new AbortController(), blobs=new Set();let disposed=false;
  const ready=media.prepare(scores.map(score=>({kind:'midi',value:score.reference})));
  async function acquire(score) {
    await ready;if(disposed)throw Error('Score resources are disposed.');
    const url=media.display(score.reference,'midi');
    if(!url.startsWith(`${location.origin}/api/document-media-content/`))throw Error('Score resource is not authorized.');
    const response=await fetch(url,{credentials:'same-origin',signal:controller.signal});
    if(!response.ok)throw Error('Score resource is unavailable.');
    const bytes=await readBoundedResource(response,32*1024*1024);
    if(disposed)throw Error('Score resources are disposed.');
    const blob=URL.createObjectURL(new Blob([bytes],{type:'audio/midi'}));blobs.add(blob);return blob;
  }
  return { acquire, dispose(){if(disposed)return;disposed=true;controller.abort();media.dispose();for(const blob of blobs)URL.revokeObjectURL(blob);blobs.clear();} };
}
