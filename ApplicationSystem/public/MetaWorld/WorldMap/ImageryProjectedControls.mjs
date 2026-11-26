// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryProjectedControls.mjs
// This module collects an explicitly declared projected extent for a north-up World Map source image.

export function appendProjectedImageryControls(host, apply, onError) {
  const section = document.createElement('div');
  const note = document.createElement('p');
  note.textContent = 'Optional: for a north-up image with known projected outer bounds, enter its CRS and west, south, east, north in metres. The CRS must exactly match the terrain; no datum conversion is performed.';
  const crs = document.createElement('input');
  crs.placeholder = 'EPSG:26917 or EPSG:32634';
  crs.setAttribute('aria-label', 'Image projected CRS');
  const inputs = ['West', 'South', 'East', 'North'].map(name => {
    const input = document.createElement('input');
    input.type = 'number'; input.step = 'any'; input.placeholder = name;
    input.setAttribute('aria-label', `Image projected ${name}`);
    return input;
  });
  const button = document.createElement('button');
  button.textContent = 'Use projected image bounds';
  button.onclick = () => {
    try {
      if (inputs.some(input => !input.value.trim())) throw Error('Enter all four projected bounds.');
      apply(crs.value.trim().toUpperCase(), inputs.map(input => Number(input.value)));
    } catch (error) { onError(error.message); }
  };
  section.append(note, crs, ...inputs, button);
  host.append(section);
  return {dispose() { section.remove(); }};
}
