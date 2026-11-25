// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformTransformControls.mjs
// This module builds validated, committed transformation controls for one selected waveform layer and distinguishes effective signal values from display placement.
export function createTransformControls(layers, layer, channel) {
  const box = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = 'Selected layer transformations'; box.append(legend);
  const units = channel.calibration.unit || 'dimensionless';
  const fields = [['amplitudeScale', 'Signal amplitude scale'], ['signalOffset', `Signal offset (${units})`], ['timeScale', 'Time scale'], ['timeShift', 'Time shift (seconds)'], ['displayOffset', `Display-only offset (${units})`]];
  const feedback = document.createElement('div'); feedback.setAttribute('role', 'status');
  for (const [key, label] of fields) {
    const row = document.createElement('label'), input = document.createElement('input'); row.textContent = `${label} `; input.type = 'number'; input.step = 'any'; input.value = String(layer.transform[key]); input.dataset.waveformTransform = key; input.setAttribute('aria-label', label);
    input.onchange = () => {
      try { if (!input.value.trim() || !Number.isFinite(input.valueAsNumber)) throw new Error('Enter a finite number.'); layers.transform(layer.id, { [key]: input.valueAsNumber }); }
      catch (error) { feedback.textContent = error.message; input.setAttribute('aria-invalid', 'true'); }
    };
    row.append(input); box.append(row, document.createElement('br'));
  }
  const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Reset transformations'; reset.dataset.waveformTransformReset = ''; reset.onclick = () => layers.resetTransform(layer.id);
  box.append(reset, feedback); return box;
}
