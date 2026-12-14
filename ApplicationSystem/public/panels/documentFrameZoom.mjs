// Nodevision/ApplicationSystem/public/panels/documentFrameZoom.mjs
// This module keeps document reflow and geometric magnification independent on an iframe without changing its authored DOM. Reflow changes the frame's CSS viewport and compensates its presentation scale, while geometric magnification transforms the resulting layout without changing that viewport.
import { registerPanelZoomCapabilities, getPanelZoomOwner } from './panelZoomCapabilities.mjs';
import { installPanelZoomIframe } from './panelZoomIframe.mjs';
import { getActivePanelElement, getPanelElementFromElement } from './panelZoomPanParts/ownership.mjs';

export function installDocumentFrameZoom(owner, iframe, { reflow = true, cameraPan = false, inputProfile = null } = {}) {
  let geometric = 1, reading = 1, disposed = false;
  let panX = 0, panY = 0, pointer = null;
  const rememberPointer = position => { pointer = { clientX: position.clientX, clientY: position.clientY }; };
  const paintCamera = () => { iframe.style.transform = `translate(${panX}px, ${panY}px) scale(${geometric})`; };
  const keys = ['width', 'height', 'zoom', 'transform', 'transformOrigin', 'boxSizing', 'flex'];
  const previous = Object.fromEntries(keys.map(key => [key, iframe.style[key]]));
  const previousOverflow = owner.style.overflow;
  if (cameraPan) owner.style.overflow = 'hidden';
  // Border-box owner measurements do not shrink when magnification creates scrollbars.
  const widthGap = owner.offsetWidth - iframe.offsetWidth;
  const heightGap = owner.offsetHeight - iframe.offsetHeight;
  const layout = () => {
    if (disposed || !owner.offsetWidth || !owner.offsetHeight) return;
    iframe.style.width = `${Math.max(1, owner.offsetWidth - widthGap) / reading}px`;
    iframe.style.height = `${Math.max(1, owner.offsetHeight - heightGap) / reading}px`;
    iframe.style.boxSizing = 'border-box';
    iframe.style.flex = 'none';
    iframe.style.zoom = String(reading);
    iframe.style.transformOrigin = '0 0';
    paintCamera();
  };
  function magnify(next, input) {
    if (input.action === 'reset') { geometric = next; panX = 0; panY = 0; paintCamera(); return; }
    const rect = iframe.getBoundingClientRect(), ownerRect = owner.getBoundingClientRect();
    if (!rect.width || !rect.height || !iframe.offsetWidth || !iframe.offsetHeight) return;
    const anchor = Number.isFinite(input.clientX) && Number.isFinite(input.clientY) ? input : pointer;
    const x = anchor?.clientX ?? ownerRect.left + ownerRect.width / 2;
    const y = anchor?.clientY ?? ownerRect.top + ownerRect.height / 2;
    const scaleX = rect.width / (iframe.offsetWidth * geometric) || 1;
    const scaleY = rect.height / (iframe.offsetHeight * geometric) || 1;
    const localX = (x - rect.left) / rect.width, localY = (y - rect.top) / rect.height;
    const ratio = next / geometric;
    panX += (x - rect.left) * (1 - ratio) / scaleX;
    panY += (y - rect.top) * (1 - ratio) / scaleY;
    geometric = next; paintCamera();
    // Native scrolling can clamp when transformed overflow shrinks. Compensate without reflow.
    const after = iframe.getBoundingClientRect();
    panX += (x - after.left - localX * after.width) / scaleX;
    panY += (y - after.top - localY * after.height) / scaleY;
    paintCamera();
  }
  function command(mode, input) {
    const current = mode === 'geometric' ? geometric : reading;
    let next;
    if (input.action === 'reset') next = 1;
    else if (input.action === 'set') next = input.zoom;
    else next = current * (input.factor ?? (input.action === 'out' ? 1 / 1.1 : input.action === 'in' ? 1.1 : NaN));
    if (!Number.isFinite(next) || next <= 0) return false;
    next = Math.max(mode === 'geometric' ? .1 : .5, Math.min(8, next));
    if (next === current && !(mode === 'geometric' && input.action === 'reset')) return true;
    if (mode === 'geometric') {
      // Measure the presentation rectangle for anchoring, never resize the document viewport.
      magnify(next, input);
    } else { reading = next; layout(); }
    return true;
  }
  function nestedCanScroll(event) {
    const doc = event.target?.ownerDocument;
    for (let node = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
      node && node !== doc?.body && node !== doc?.documentElement; node = node.parentElement) {
      const style = doc.defaultView.getComputedStyle(node);
      const movable = (delta, position, extent, viewport, overflow) =>
        delta && /^(auto|scroll|overlay)$/.test(overflow) && extent > viewport &&
        (delta < 0 ? position > 0 : position < extent - viewport - 1);
      if (movable(event.deltaX, node.scrollLeft, node.scrollWidth, node.clientWidth, style.overflowX) ||
          movable(event.deltaY, node.scrollTop, node.scrollHeight, node.clientHeight, style.overflowY)) return true;
    }
    return false;
  }
  function pan(event) {
    if (!cameraPan || disposed || geometric <= 1 || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const active = getActivePanelElement();
    if (!active?.isConnected || active.closest('[hidden], [aria-hidden="true"]') || !active.getClientRects().length ||
        getPanelElementFromElement(iframe) !== active || getPanelZoomOwner(active) !== owner || nestedCanScroll(event)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? owner.clientHeight : 1;
    const dx = event.deltaX * unit, dy = event.deltaY * unit;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return;
    const minX = Math.min(0, owner.clientWidth - iframe.offsetWidth * geometric);
    const minY = Math.min(0, owner.clientHeight - iframe.offsetHeight * geometric);
    const nextX = Math.max(minX, Math.min(0, panX - dx));
    const nextY = Math.max(minY, Math.min(0, panY - dy));
    // At a camera edge, allow the iframe's normal document scrolling so long
    // pages remain reachable after the enlarged viewport has been panned.
    if (nextX === panX && nextY === panY) return;
    panX = nextX; panY = nextY;
    paintCamera();
    window.dispatchEvent(new CustomEvent('nv-panel-zoom-pan-updated', { detail: { panel: owner, mode: 'geometric' } }));
    event.preventDefault(); event.stopImmediatePropagation();
  }
  layout();
  const resize = new ResizeObserver(layout);
  resize.observe(owner, { box: 'border-box' });
  const release = registerPanelZoomCapabilities(owner, {
    metadata: {
      geometric: { actions: ['zoom', 'set', 'reset'], unit: 'magnification', inputProfile },
      semantic: reflow ? { actions: ['zoom', 'set', 'reset'], unit: 'reflow scale', continuous: true } : null
    },
    geometric: input => command('geometric', input),
    semantic: reflow ? input => command('semantic', input) : false,
    fisheye: false,
    getState: mode => mode === 'geometric' ? { zoom: geometric, pan: { x: panX, y: panY } } : mode === 'semantic' && reflow ? { zoom: reading } : null
  });
  owner.addEventListener('pointermove', rememberPointer, { passive: true });
  if (cameraPan) owner.addEventListener('wheel', pan, { capture: true, passive: false });
  const unbridge = installPanelZoomIframe(iframe, { onPointer: rememberPointer, onWheel: pan });
  return () => {
    if (disposed) return;
    disposed = true; resize.disconnect(); unbridge(); release();
    owner.removeEventListener('pointermove', rememberPointer); pointer = null;
    if (cameraPan) { owner.removeEventListener('wheel', pan, true); owner.style.overflow = previousOverflow; }
    for (const key of keys) iframe.style[key] = previous[key];
  };
}
