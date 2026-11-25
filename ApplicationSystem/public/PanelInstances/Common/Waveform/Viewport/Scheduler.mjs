// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Scheduler.mjs
// This module coalesces viewport invalidations into one animation frame and cancels pending work when the viewport is disposed.
export function createScheduler(render, request = requestAnimationFrame, cancel = cancelAnimationFrame) {
  let id = null, disposed = false;
  return { schedule() { if (!disposed && id === null) id = request(() => { id = null; if (!disposed) render(); }); },
    dispose() { disposed = true; if (id !== null) cancel(id); id = null; } };
}
