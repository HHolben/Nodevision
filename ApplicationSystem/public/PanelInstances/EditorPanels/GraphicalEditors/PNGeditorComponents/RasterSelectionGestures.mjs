// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionGestures.mjs
// Maps captured pointer gestures to selection paths and floating transform parameters.
import { clientToPixel } from './RasterSelectionMask.mjs';
import { resizeFloating } from './RasterTransformGeometry.mjs';
export function installSelectionGestures({ canvas, chrome, active, getFloating, getModal = () => null, begin, change, finish, updateFloating }) {
  let gesture = null, downPosition = null;
  const point = (event, clamp = true) => clientToPixel(canvas,event.clientX,event.clientY,clamp);
  const rememberDown = event => { if (event.target === canvas && active()) downPosition = point(event); };
  const selectionDown = event => {
    if (!active() || event.button !== 0 || getFloating()) return;
    event.preventDefault(); event.stopPropagation(); const p = downPosition || point(event); downPosition = null; if (!p) return;
    gesture = { kind:'select', pointer:event.pointerId, points:[p], shift:event.shiftKey };
    canvas.setPointerCapture?.(event.pointerId); begin(gesture);
  };
  const transformDown = event => {
    const floating = getFloating(); if (!active() || !floating || getModal() || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); const p=point(event); if (!p) return;
    gesture={kind:'transform',pointer:event.pointerId,handle:event.target.dataset.rasterHandle || 'move',start:p,initial:{...floating}};
    chrome.box.setPointerCapture?.(event.pointerId);
  };
  const move = event => {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    if (!active()) { const canceled=gesture; gesture=null; if(canceled.kind==='select')finish(canceled,true); return; }
    event.preventDefault(); const p=point(event, gesture.kind === 'select'); if (!p) return;
    if (gesture.kind === 'select') { if (gesture.points.length === 1 || active() === 'lassoselect') gesture.points.push(p); else gesture.points[1]=p; gesture.shift=event.shiftKey; change(gesture); return; }
    const {initial:f,start,handle} = gesture, dx=p.x-start.x,dy=p.y-start.y;
    if (handle==='move') { updateFloating({x:f.x+dx,y:f.y+dy}); return; }
    if (handle==='rotate') {
      const cx=f.x+f.width/2,cy=f.y+f.height/2;
      updateFloating({rotation:f.rotation+(Math.atan2(p.y-cy,p.x-cx)-Math.atan2(start.y-cy,start.x-cx))*180/Math.PI}); return;
    }
    const patch=resizeFloating(f,handle,dx,dy,event.shiftKey);if(patch)updateFloating(patch);
  };
  const up = event => { if (!gesture || event.pointerId!==gesture.pointer) return; const done=gesture;gesture=null; if(done.kind==='select')finish(done,event.type==='pointercancel'||!active()); };
  const cancelIfInactive = () => { if(gesture&&!active()){const canceled=gesture;gesture=null;if(canceled.kind==='select')finish(canceled,true);} };
  window.addEventListener('activePanelChanged',cancelIfInactive);
  window.addEventListener('pointerdown',rememberDown,true); canvas.addEventListener('pointerdown',selectionDown); chrome.box.addEventListener('pointerdown',transformDown);
  window.addEventListener('pointermove',move); window.addEventListener('pointerup',up); window.addEventListener('pointercancel',up);
  return () => { window.removeEventListener('activePanelChanged',cancelIfInactive);window.removeEventListener('pointerdown',rememberDown,true);canvas.removeEventListener('pointerdown',selectionDown);chrome.box.removeEventListener('pointerdown',transformDown);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up); };
}
