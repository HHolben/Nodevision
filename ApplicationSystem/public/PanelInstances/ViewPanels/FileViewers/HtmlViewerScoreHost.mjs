// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerScoreHost.mjs
// Host verified score components outside an opaque document frame using layout-only messages.

import { installHtmlMidiScores } from '../../EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScores.mjs';
import { createHtmlViewerScoreResources } from './HtmlViewerScoreResources.mjs';
import { observeInspectableScoreLayout } from './HtmlViewerScoreFrameLayout.mjs';

export function mountHtmlViewerScores(panel, frame, sourcePath, scores, { install = installHtmlMidiScores, createResources = createHtmlViewerScoreResources, inspectable = false } = {}) {
  if (!scores.length) return () => {};
  const oldPosition=panel.style.position;
  if (getComputedStyle(panel).position==='static') panel.style.position='relative';
  const layer=document.createElement('div');
  layer.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2';
  const entries=new Map(), cleanups=[];let disposed=false;
  for (const score of scores) {
    const host=document.createElement('div');host.style.cssText='position:absolute;display:none;pointer-events:auto;overflow:hidden';
    const widget=document.createElement('div');widget.setAttribute('data-nv-midi-score',score.reference);
    if (score.config) widget.setAttribute('data-nv-midi-config',score.config);
    host.append(widget);layer.append(host);entries.set(score.id,host);
  }
  panel.append(layer);
  const resources=createResources(sourcePath,scores);
  for (const score of scores) void resources.acquire(score).then(url=>{
    if (disposed) return;
    const host=entries.get(score.id);cleanups.push(install(host,{sourcePath,assetUrl:()=>url}));
  }).catch(()=>{if(!disposed)entries.get(score.id).textContent='Score resource is unavailable.';});
  let lastItems = null;
  function apply(items) {
    if (!Array.isArray(items) || items.length>scores.length) return;
    lastItems = items;
    const bounds=frame.getBoundingClientRect(), owner=panel.getBoundingClientRect(), scaleX=frame.clientWidth ? bounds.width/frame.clientWidth : 1, scaleY=frame.clientHeight ? bounds.height/frame.clientHeight : 1;
    for (const host of entries.values()) host.style.display='none';
    for (const item of items) {
      const host=entries.get(item?.id), values=[item?.x,item?.y,item?.width,item?.height];
      if (!host || !values.every(Number.isFinite) || item.width<1 || item.height<1 || item.width>100000 || item.height>100000) continue;
      const left=bounds.left-owner.left+item.x*scaleX, top=bounds.top-owner.top+item.y*scaleY;
      if (left+item.width*scaleX<0 || top+item.height*scaleY<0 || left>owner.width || top>owner.height) {host.style.display='none';continue;}
      Object.assign(host.style,{display:'block',left:`${left}px`,top:`${top}px`,width:`${Math.min(item.width*scaleX,owner.width)}px`,maxHeight:`${Math.min(item.height*scaleY,owner.height)}px`});
    }
  }
  function message(event) { if (event.source===frame.contentWindow && event.data?.kind==='nodevision-score-layout') apply(event.data.items); }
  function cameraChanged(event) { if ((event.detail?.panel === panel || event.detail?.panel?.contains?.(panel)) && lastItems) apply(lastItems); }
  window.addEventListener('nv-panel-zoom-pan-updated', cameraChanged);
  if (!inspectable) window.addEventListener('message',message);
  const releaseLayout = inspectable ? observeInspectableScoreLayout(frame, scores, apply) : () => window.removeEventListener('message',message);
  return () => { if(disposed)return;disposed=true;window.removeEventListener('nv-panel-zoom-pan-updated', cameraChanged);releaseLayout();for(const cleanup of cleanups)cleanup();resources.dispose();layer.remove();panel.style.position=oldPosition; };
}
