// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryProvenanceControls.mjs
// This module edits source date, attribution, notes and historical confidence for a World Map imagery layer.

export function createImageryTextInput(label) {
  const element = document.createElement('input');
  element.placeholder = label;
  element.setAttribute('aria-label', label);
  return element;
}

export function createImageryProvenanceControls() {
  const input = createImageryTextInput;
  const date = input('Acquisition date (YYYY or YYYY-MM-DD)');
  const attribution = input('Source attribution');
  const notes = input('Notes');
  const confidence = document.createElement('select');
  confidence.setAttribute('aria-label', 'Historical confidence');
  for (const value of ['unknown', 'estimated', 'documented']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    confidence.append(option);
  }
  return {
    elements: [date, attribution, notes, confidence],
    read() {
      return {acquisitionDate:date.value.trim(), attribution:attribution.value.trim(), notes:notes.value.trim(), confidence:confidence.value};
    },
    write(layer) {
      date.value = layer.acquisitionDate;
      attribution.value = layer.attribution;
      notes.value = layer.notes;
      confidence.value = layer.confidence;
    }
  };
}
