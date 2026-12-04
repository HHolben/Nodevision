// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterModalTransform.mjs
// Drives modal raster translation, rotation and scaling using the existing floating selection preview.
import { clientToPixel } from './RasterSelectionMask.mjs';
import { isShortcutTextTarget } from '../../../../Commands/CommandShortcuts.mjs';
export function modalPatch(session, point) {
  const f=session.initial, dx=point.x-session.start.x, dy=point.y-session.start.y;
  if(session.kind==='grab') return {x:f.x+(session.axis==='y'?0:dx),y:f.y+(session.axis==='x'?0:dy)};
  const cx=f.x+f.width/2, cy=f.y+f.height/2;
  if(session.kind==='rotate') {
    const a=Math.atan2(session.start.y-cy,session.start.x-cx), b=Math.atan2(point.y-cy,point.x-cx);
    return {rotation:f.rotation+(b-a)*180/Math.PI};
  }
  const distance=(p)=>Math.hypot(p.x-cx,p.y-cy);
  const factor=Math.max(.01,Math.min(100,distance(point)/Math.max(.001,distance(session.start))));
  const width=session.axis==='y'?f.width:Math.max(1,Math.min(32768,f.width*factor));
  const height=session.axis==='x'?f.height:Math.max(1,Math.min(32768,f.height*factor));
  return {x:cx-width/2,y:cy-height/2,width,height};
}
export function createRasterModalTransform({ canvas, active, getFloating, beginFloating, updateFloating, cancelFloating, report }) {
  let session=null, lastPoint=null;
  const point=event=>clientToPixel(canvas,event.clientX,event.clientY,false);
  function start(kind) {
    if(session || !active() || !['grab','rotate','scale'].includes(kind) || !beginFloating())return false;
    const initial={...getFloating()}, center={x:initial.x+initial.width/2,y:initial.y+initial.height/2};
    let start=lastPoint;
    if(!start || Math.hypot(start.x-center.x,start.y-center.y)<.001) start={x:center.x+Math.max(initial.width/2,1),y:center.y};
    session={kind,initial,start,point:start,axis:null};
    report(`${kind==='grab'?'Grab':kind==='rotate'?'Rotate':'Scale'}: move pointer${kind==='rotate'?'':' · X/Y constrain'} · Enter confirms · Escape cancels`);
    return true;
  }
  function axis(name) {
    if(!session || session.kind==='rotate' || !['x','y'].includes(name))return false;
    session.axis=session.axis===name?null:name;updateFloating(modalPatch(session,session.point));return true;
  }
  const move=event=>{
    if(!active()||isShortcutTextTarget(document.activeElement))return;
    const p=point(event);if(!p)return;lastPoint=p;
    if(session){session.point=p;updateFloating(modalPatch(session,p));}
  };
  const activation=()=>{if(session&&!active())cancelFloating();};
  window.addEventListener('pointermove',move);window.addEventListener('activePanelChanged',activation);
  return {start,axis,get kind(){return session?.kind||null;},end(){session=null;},dispose(){session=null;window.removeEventListener('pointermove',move);window.removeEventListener('activePanelChanged',activation);}};
}
