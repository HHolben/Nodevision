'use strict';
const device = document.getElementById('device'), status = document.getElementById('status');
const approve = document.getElementById('approve'), cancel = document.getElementById('cancel');
let terminal = false, busy = false;
async function api(action, keepalive = false) {
  const r = await fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }), cache: 'no-store', keepalive });
  if (!r.ok) throw Error('Inspection session is unavailable. Return to Nodevision and retry.');
  return r.json();
}
function direct(event) { return event.isTrusted && document.visibilityState === 'visible' && document.hasFocus(); }
api('describe').then(info => { device.textContent = `Selected device: ${info.name}. USB ${info.vendor}:${info.product}. USB-reported serial (not independently verified): ${info.serial || 'unavailable'}.`; approve.disabled = false; }).catch(error => { status.textContent = error.message; });
approve.addEventListener('click', async event => {
  if (!direct(event) || busy || terminal) return;
  busy = true; approve.disabled = true; status.textContent = 'Inspecting AFG3102 configuration…';
  try { const result = await api('approve'); if (terminal) return; terminal = true; status.textContent = result.ok ? 'Configuration inspection complete. Return to the WAV editor.' : result.error; }
  catch (error) { if (terminal) return; terminal = true; status.textContent = error.message; }
});
cancel.addEventListener('click', event => { if (!direct(event) || terminal) return; terminal = true; approve.disabled = true; status.textContent = 'Inspection cancelled. Device cleanup may still be in progress; the device is unavailable until it finishes.'; void api('cancel').catch(() => {}); });
window.addEventListener('pagehide', () => { if (!terminal) void api('cancel', true).catch(() => {}); });
