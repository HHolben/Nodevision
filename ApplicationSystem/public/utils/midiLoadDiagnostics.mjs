let nextId = 0;
// Opt-in records deliberately omit document names and file contents.
export function beginMidiLoad(kind) {
  const diagnostics = globalThis.window?.__nvMidiLoadingDiagnostics;
  if (!diagnostics?.enabled || !Array.isArray(diagnostics.records)) return null;
  const id = ++nextId;
  const start = performance.now();
  const record = (stage, extra = {}) => {
    const entry = { id, kind, stage, time: performance.now(), elapsed: performance.now() - start, ...extra };
    diagnostics.records.push(entry);
    performance.mark(`nv-midi-load-${id}-${stage}`);
  };
  record('start');
  return { id, record };
}
