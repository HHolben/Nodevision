// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ManifestStructure.mjs
// Bound user-selected JSON structure before retaining it for later export.
export function validateManifestStructure(value, { maxDepth = 32, maxNodes = 20000 } = {}) {
  const pending = [[value, 0]]; let count = 0;
  while (pending.length) {
    const [item, depth] = pending.pop();
    if (++count > maxNodes || depth > maxDepth) throw RangeError('Manifest structure is too complex.');
    if (item && typeof item === 'object') for (const child of Object.values(item)) pending.push([child, depth + 1]);
  }
}
