// Nodevision/ApplicationSystem/Instrumentation/client/VirtualSettingsUi.mjs
// Explicit settings import changes controls only and never grants or invokes device operations.

import { validateVirtualLaboratoryConfiguration } from '../VirtualLaboratoryConfiguration.mjs';
const mappings = Object.freeze({ generator: { waveform: 'generator-waveform', frequencyHz: 'generator-frequency', amplitude: 'generator-amplitude', amplitudeRepresentation: 'generator-amplitude-kind', offsetVolts: 'generator-offset', phaseDegrees: 'generator-phase', dutyPercent: 'generator-duty' },
  scope: { instrument: 'scope-instrument', channel: 'scope-channel', sampleRate: 'scope-rate', frames: 'scope-length', trigger: 'scope-trigger', thresholdVolts: 'scope-threshold', pretriggerPercent: 'scope-pretrigger', voltsPerDivision: 'scope-voltage-scale' } });
const textFields = new Set(['waveform', 'amplitudeRepresentation', 'instrument', 'channel', 'trigger']);
export function createVirtualSettingsUi(document) {
  const el = id => document.getElementById(id);
  function readControls() {
    const data = { version: 1 };
    for (const [section, fields] of Object.entries(mappings)) {
      data[section] = {};
      for (const [field, id] of Object.entries(fields)) data[section][field] = textFields.has(field) ? el(id).value : Number(el(id).value);
    }
    return validateVirtualLaboratoryConfiguration(data);
  }
  function status(message) { el('settings-status').textContent = message; }
  el('settings-export').addEventListener('click', event => {
    try {
      if (!event.isTrusted) throw Error('Export requires a direct user action.');
      const value = readControls();
      if (!window.confirm('Export these virtual instrument settings to a file?')) return;
      const url = URL.createObjectURL(new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'nodevision-virtual-settings.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      status('Settings exported; permissions and signal data are not included.');
    } catch (error) { status(error.message || 'Settings export failed.'); }
  });
  el('settings-import').addEventListener('change', async event => {
    const input = event.target, file = input.files?.[0]; input.value = '';
    try {
      if (!event.isTrusted || !file) throw Error('Select a settings file directly.');
      if (file.size > 65536) throw Error('Settings file exceeds 64 KiB.');
      const value = validateVirtualLaboratoryConfiguration(JSON.parse(await file.text()));
      for (const [section, fields] of Object.entries(mappings)) for (const [field, id] of Object.entries(fields)) { el(id).value = String(value[section][field]); el(id).dispatchEvent(new Event('input')); }
      status('Settings loaded into controls only; active sessions and permissions are unchanged.');
    } catch (error) { status(error.message || 'Settings import failed.'); }
  });
}
