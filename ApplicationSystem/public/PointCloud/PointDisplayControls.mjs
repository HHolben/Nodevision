// Nodevision/ApplicationSystem/public/PointCloud/PointDisplayControls.mjs
// This module builds point-preview density and classification selectors without owning point data or rendering resources.

export function setDensityOptions(select, count) {
  const options = [];
  for (const value of [...new Set([10000, 50000, count].filter(number => number <= count))]) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = `${value.toLocaleString()} displayed points`;
    options.push(option);
  }
  select.replaceChildren(...options);
  select.value = String(count);
}

export function createDensitySelector(count) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Displayed points');
  setDensityOptions(select, count);
  return select;
}

export function createClassificationSelector(points) {
  if (!points.classification) return null;
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Filter sampled classifications');
  for (const value of ['', ...new Set(points.classification)].sort((a, b) => a === '' ? -1 : b === '' ? 1 : a - b)) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = value === '' ? 'All sampled classifications' : `Classification ${value}`;
    select.appendChild(option);
  }
  select.value = '';
  return select;
}
