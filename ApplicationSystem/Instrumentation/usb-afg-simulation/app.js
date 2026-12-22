'use strict';
const proposal = document.querySelector('#proposal'), status = document.querySelector('#status');
const buttons = Object.fromEntries(['upload','configure','enable','disable','cancel'].map(name => [name, document.getElementById(name)]));
let busy = false, terminal = false;
async function api(action, keepalive = false) {
  const response = await fetch('api', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action}), cache:'no-store', keepalive });
  if (!response.ok) throw Error('The simulated output review is unavailable.'); return response.json();
}
function update(result) {
  const state = result.state;
  for (const name of ['upload','configure','enable','disable']) buttons[name].disabled = busy || terminal || !(name === 'upload' && state === 'awaiting-upload' || name === 'configure' && state === 'uploaded' || name === 'enable' && ['configured','disabled'].includes(state) || name === 'disable' && state === 'enabled');
  const messages = { 'awaiting-upload':'Review the waveform, then approve upload. Simulated output remains disabled.', uploaded:'Upload verified. Review and approve the electrical configuration.', configured:'Configuration verified. Approve simulated output to start.', enabled:'Simulated output is enabled. Disable it before closing.', disabled:'Simulated output is disabled and verified.', failed:'Simulated operation failed.' };
  status.textContent = `${messages[state] || state}${result.error ? ` ${result.error}` : ''}`;
}
function direct(event) { return event.isTrusted && document.visibilityState === 'visible' && document.hasFocus(); }
api('describe').then(info => { proposal.textContent = `Simulated AFG3102 ${info.channel} · ${info.documentId}, revision ${info.documentRevision} (workspace-reported) · ${info.samples} samples · ${info.amplitude} Vpp · offset ${info.offset} V · ${info.frequency} Hz · load ${info.load} · waveform SHA-256 ${info.digest}.`; update(info); }).catch(error => { status.textContent = error.message; });
for (const name of ['upload','configure','enable','disable']) buttons[name].addEventListener('click', async event => {
  if (!direct(event) || busy || terminal) return; busy = true; for (const b of Object.values(buttons)) if (b !== buttons.cancel) b.disabled = true; status.textContent = `Running simulated ${name}…`;
  try { const result = await api(name); busy = false; update(result); }
  catch (error) { busy = false; status.textContent = error.message; }
});
buttons.cancel.addEventListener('click', event => { if (!direct(event) || terminal) return; terminal = true; void api('cancel').catch(() => {}); status.textContent = 'Closing simulated output review…'; });
window.addEventListener('pagehide', () => { if (!terminal) void api('cancel',true).catch(() => {}); });
