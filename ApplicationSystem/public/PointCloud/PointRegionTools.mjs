// Nodevision/ApplicationSystem/public/PointCloud/PointRegionTools.mjs
// This module provides an explicit source-coordinate bounding-box selection and sampled-plane fitting controls without owning source data or geometry.

export function mountPointRegionTools(host, actions) {
  const section = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Sampled-point region and plane';
  section.appendChild(legend);
  const note = document.createElement('p');
  note.textContent = 'Select a source-coordinate XYZ box from the loaded sample. Points omitted by sampling cannot be selected.';
  section.appendChild(note);
  const inputs = [];
  for (const label of ['Minimum X', 'Minimum Y', 'Minimum Z', 'Maximum X', 'Maximum Y', 'Maximum Z']) {
    const row = document.createElement('label');
    row.textContent = `${label} `;
    const input = document.createElement('input');
    input.type = 'number'; input.step = 'any'; input.setAttribute('aria-label', label);
    row.appendChild(input); section.appendChild(row); inputs.push(input);
  }
  const button = label => { const element = document.createElement('button'); element.type = 'button'; element.textContent = label; section.appendChild(element); return element; };
  const select = button('Select sampled region'), clear = button('Clear region'), fit = button('Fit plane'), reject = button('Clear fitted plane'), download = button('Download plane OBJ');
  fit.disabled = reject.disabled = download.disabled = true;
  const status = document.createElement('p');
  status.setAttribute('aria-live', 'polite');
  section.appendChild(status);
  const voxelSize = document.createElement('input');
  voxelSize.type = 'number'; voxelSize.step = 'any'; voxelSize.setAttribute('aria-label', 'Voxel size in source units');
  const voxelLabel = document.createElement('label'); voxelLabel.textContent = 'Voxel size in source units '; voxelLabel.appendChild(voxelSize); section.appendChild(voxelLabel);
  const downsample = button('Downsample selected sample'); downsample.disabled = true;
  let selected = false, fitted = null;
  const invalidateFit = () => { fitted = null; reject.disabled = download.disabled = true; actions.clearPlane(); };
  const selectRegion = () => {
    try {
      if (inputs.some(input => input.value.trim() === '')) throw Error('Enter all six source-coordinate bounds.');
      const bounds = inputs.map(input => Number(input.value));
      const selection = actions.select(bounds);
      invalidateFit(); selected = true; fit.disabled = false; downsample.disabled = false;
      status.textContent = `${selection.count.toLocaleString()} loaded sampled points selected (including any hidden by density). Selected XYZ bounds: ${selection.min.map((value, axis) => `${value} to ${selection.max[axis]}`).join('; ')}.`;
    } catch (error) { status.textContent = error.message; }
  };
  const clearRegion = () => {
    actions.clearRegion(); invalidateFit(); selected = false; fit.disabled = true; downsample.disabled = true;
    status.textContent = 'Region cleared; the loaded sample is unchanged.';
  };
  const downsampleRegion = () => {
    try {
      if (!voxelSize.value.trim()) throw Error('Enter a positive voxel size.');
      const count = actions.downsample(Number(voxelSize.value));
      invalidateFit();
      status.textContent = `${count.toLocaleString()} representative sampled points remain; one original measurement per occupied voxel. The source and loaded sample are unchanged.`;
    } catch (error) { status.textContent = error.message; }
  };
  const fitPlane = () => {
    if (!selected) return;
    try {
      fitted = actions.fit(); reject.disabled = download.disabled = false;
      status.textContent = `${fitted.count.toLocaleString()} sampled points; normal ${fitted.normal.map(value => value.toPrecision(5)).join(', ')}; mean absolute ${fitted.meanAbsolute.toPrecision(5)}, RMS ${fitted.rms.toPrecision(5)}, maximum ${fitted.maximum.toPrecision(5)} source units. The fitted rectangle can cover gaps or openings.`;
    } catch (error) { invalidateFit(); status.textContent = error.message; }
  };
  const clearPlane = () => { invalidateFit(); status.textContent = 'Fitted plane cleared; selected measurements are unchanged.'; };
  const downloadPlane = () => {
    try { if (fitted) actions.download(fitted); } catch (error) { status.textContent = error.message; }
  };
  downsample.addEventListener('click', downsampleRegion);
  select.addEventListener('click', selectRegion); clear.addEventListener('click', clearRegion);
  fit.addEventListener('click', fitPlane); reject.addEventListener('click', clearPlane); download.addEventListener('click', downloadPlane);
  host.appendChild(section);
  return {
    reset() { invalidateFit(); selected = false; fit.disabled = true; downsample.disabled = true; status.textContent = 'Selection cleared after changing the sample.'; },
    dispose() {
      downsample.removeEventListener('click', downsampleRegion);
      select.removeEventListener('click', selectRegion); clear.removeEventListener('click', clearRegion);
      fit.removeEventListener('click', fitPlane); reject.removeEventListener('click', clearPlane); download.removeEventListener('click', downloadPlane);
      invalidateFit(); section.remove();
    },
  };
}
