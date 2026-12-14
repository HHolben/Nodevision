// Standalone runner for HTML Viewer camera regressions.
import { checkHtmlViewerZoom } from './html-viewer-zoom-browser.mjs';
import { installPanelZoomShortcuts } from '/panels/panelZoomPan.mjs';
const result=document.querySelector('#result'), timings={};
const ok=(value,message)=>{if(!value)throw Error(message);};
const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const panel=()=>{const el=document.createElement('div');el.className='panel';el.style.cssText='position:relative;width:700px;height:450px;overflow:auto';document.body.append(el);return el;};
const wheel=(target,options={})=>{const event=new target.ownerDocument.defaultView.WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,altKey:true,deltaY:-100,...options});target.dispatchEvent(event);return event;};
try {window.NodevisionState={};installPanelZoomShortcuts();await checkHtmlViewerZoom({panel,wheel,tick,ok},timings);result.textContent='PASS: HTML Viewer camera '+JSON.stringify(timings);}catch(error){result.textContent='FAIL: '+error.stack;}
