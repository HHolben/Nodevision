// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryBounds.mjs
// This module bounds registry input traversal before descriptor copying and validation without invoking object accessors.

export function assertBoundedData(input) {
  const pending = [input];
  const seen = new WeakSet();
  let nodes = 0;
  let chars = 0;
  while (pending.length) {
    const value = pending.pop();
    if (++nodes > 30000) throw new RangeError('registry input exceeds node limit');
    if (typeof value === 'string') chars += value.length;
    if (chars > 1048576) throw new RangeError('registry input exceeds text limit');
    if (!value || typeof value !== 'object') continue;
    if (seen.has(value)) continue;
    seen.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const [key, entry] of Object.entries(descriptors)) {
      chars += key.length;
      if (!('value' in entry)) throw new TypeError('registry input cannot contain accessors');
      pending.push(entry.value);
    }
  }
  if (chars > 1048576) throw new RangeError('registry input exceeds text limit');
}
