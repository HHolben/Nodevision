// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Navigation.mjs
// This module installs local waveform navigation controls and pointer gestures without changing waveform samples or audio playback.
export function mountNavigation(host, canvas, state, cache, update, fitVisible = null) {
  const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin:4px 0';
  const add = (name, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.title = title; b.dataset.waveformAction = title; b.onclick = () => { fn(); update(); }; bar.append(b); };
  add('−T', 'Zoom time out', () => state.zoomTime(2)); add('+T', 'Zoom time in', () => state.zoomTime(0.5));
  add('←', 'Pan left', () => state.panTime(-state.get().duration * 0.25)); add('→', 'Pan right', () => state.panTime(state.get().duration * 0.25));
  add('Fit time', 'Fit time', () => state.fitTime()); add('+Y', 'Zoom amplitude in', () => state.zoomAmplitude(0.5)); add('−Y', 'Zoom amplitude out', () => state.zoomAmplitude(2));
  add('↑Y', 'Pan amplitude up', () => state.panAmplitude((state.get().max - state.get().min) * 0.2)); add('↓Y', 'Pan amplitude down', () => state.panAmplitude(-(state.get().max - state.get().min) * 0.2));
  add('Fit Y', 'Fit amplitude', () => { if (fitVisible) { fitVisible(); return; } const d = cache.get(state.source()); if (d.count) { let min = Infinity, max = -Infinity; for (let i = 0; i < d.count; i++) { min = Math.min(min, d.minimum[i]); max = Math.max(max, d.maximum[i]); } state.fitAmplitude(min, max); } });
  add('Reset', 'Reset view', () => state.reset()); host.insertBefore(bar, canvas.nextSibling);
  let drag = null;
  const down = e => { if (e.button !== 0) return; const rect = canvas.getBoundingClientRect(), v = state.get(); if (e.clientY - rect.top > v.height + 40) { state.centerTime(state.full().start + Math.max(0, Math.min(1, (e.clientX - rect.left - 64) / v.width)) * state.full().duration); update(); return; } drag = { x: e.clientX, start: v.start }; canvas.setPointerCapture?.(e.pointerId); };
  const move = e => { if (!drag) return; const v = state.get(); state.panTime(drag.start - v.start - (e.clientX - drag.x) * v.duration / v.width); update(); };
  const up = () => { drag = null; };
  const wheel = e => { if (!e.ctrlKey) return; e.preventDefault(); const r = canvas.getBoundingClientRect(), v = state.get(); state.zoomTime(e.deltaY < 0 ? 0.8 : 1.25, (e.clientX - r.left - 64) / v.width); update(); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('wheel', wheel, { passive: false });
  return () => { bar.remove(); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('wheel', wheel); };
}
