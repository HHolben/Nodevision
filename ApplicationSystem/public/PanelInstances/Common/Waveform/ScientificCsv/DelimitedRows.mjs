// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/DelimitedRows.mjs
// This module streams validated delimited records for scientific waveform adapters without retaining a complete nested table of strings.
export function* delimitedRows(text, delimiter = ',') {
  if (typeof text !== 'string' || ![',', ';', '\t'].includes(delimiter)) throw new TypeError('Invalid CSV text or delimiter');
  let row = [], field = '', quoted = false, closed = false, line = 1, rowLine = 1, started = false;
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]; started = true;
    if (quoted) { if (c === '"') { if (source[i + 1] === '"') { field += '"'; i++; } else { quoted = false; closed = true; } } else { field += c; if (c === '\n') line++; } continue; }
    if (closed && c !== delimiter && c !== '\r' && c !== '\n') throw new Error(`Row ${rowLine}: unexpected character after quoted field`);
    if (c === '"') { if (field || closed) throw new Error(`Row ${rowLine}: unexpected quotation mark`); quoted = true; continue; }
    if (c === delimiter) { row.push(field); field = ''; closed = false; continue; }
    if (c === '\r' || c === '\n') { if (c === '\r' && source[i + 1] === '\n') i++; row.push(field); yield { row, line: rowLine }; row = []; field = ''; closed = false; line++; rowLine = line; started = false; continue; }
    field += c;
  }
  if (quoted) throw new Error(`Row ${rowLine}: unterminated quoted field`);
  if (started || row.length || field || closed) { row.push(field); yield { row, line: rowLine }; }
}
