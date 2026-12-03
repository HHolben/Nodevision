// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs
// Resolves raster commands against the active panel and releases each editor's registration on disposal.
import { updateToolbarState } from '../../../../panels/createToolbar.mjs';
import { getActivePanelElement } from '../../../../panels/panelZoomPanParts/ownership.mjs';
const contexts = new Map();
let listening = false;
function syncAvailability() {
  const available = Boolean(getActiveRasterSelection());
  if (Boolean(window.NodevisionState?.rasterTransformAvailable) !== available) updateToolbarState({ rasterTransformAvailable: available });
}
function bindActivation() { if (!listening) { listening=true; window.addEventListener('activePanelChanged', syncAvailability); } }
export function registerRasterSelection(host, context) {
  contexts.set(host, context); bindActivation(); syncAvailability(); notifyRasterSelection();
  return () => { if (contexts.get(host) === context) { contexts.delete(host); syncAvailability(); notifyRasterSelection(); } };
}
export function getActiveRasterSelection() {
  const active = getActivePanelElement();
  const connected = [...contexts].filter(([host]) => host.isConnected && !host.closest('[hidden],[aria-hidden="true"]'));
  if (active) return connected.find(([host]) => active === host || active.contains(host))?.[1] || null;
  const focused = connected.find(([host]) => host.contains(document.activeElement));
  return focused?.[1] || (connected.length === 1 ? connected[0][1] : null);
}
export function notifyRasterSelection() { window.dispatchEvent(new CustomEvent('nv-raster-selection-changed')); }
