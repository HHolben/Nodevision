// Only operation-specific diagnostic fields may leave the editor. In particular,
// never export session identifiers, authorization material, document data, or
// the instrument serial number, even when a response includes an IDN string.
const keys = new Set(['operation', 'stage', 'command', 'query', 'expected', 'actual', 'parsed', 'requested', 'verified', 'completed', 'unknown', 'original', 'proposed', 'changes', 'setting', 'from', 'to', 'source', 'encoding', 'resolution', 'start', 'stop', 'bytesPerPoint', 'availableRecordLength', 'available', 'instrumentErrors', 'recommendation', 'timeoutMs', 'bytesExpected', 'bytesReceived', 'expectedBytes', 'expectedPoints', 'restoration', 'outcome', 'failure', 'model', 'firmware', 'manufacturer', 'message']);
const redact = (value, serial) => {
  let text = value.slice(0, 2000).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
  if (serial) text = text.split(serial).join('[redacted]');
  text = text.replace(/(TEKTRONIX\s*,\s*[^,\r\n]+\s*,\s*)[^,\r\n]+(\s*,)/gi, '$1[redacted]$2');
  text = text.replace(/(serial(?:\s+number)?\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]');
  return text.replace(/\b[a-f\d]{24,}\b/gi, '[redacted]');
};

export function instrumentDiagnostics({ operation, message, diagnostics, identity } = {}) {
  const serial = typeof identity?.serialNumber === 'string' && identity.serialNumber ? identity.serialNumber : null;
  function clean(value, depth = 0) {
    if (depth > 5) return undefined;
    if (typeof value === 'string') return redact(value, serial);
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'boolean' || value === null) return value;
    if (Array.isArray(value)) return value.slice(0, 32).map(item => clean(item, depth + 1)).filter(item => item !== undefined);
    if (!value || typeof value !== 'object') return undefined;
    return Object.fromEntries(Object.entries(value).filter(([key]) => keys.has(key)).map(([key, item]) => [key, clean(item, depth + 1)]).filter(([, item]) => item !== undefined));
  }
  return clean({ operation, message, model: identity?.model, firmware: identity?.firmware, ...clean(diagnostics) });
}
