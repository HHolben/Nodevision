// Map a decoded C++ literal back to its original spelling without rewriting neighboring source.
export function literalOffsets(fragment) {
  const raw=fragment.raw;
  if(fragment.rawString) {
    const prefix=`R"${fragment.delimiter}(`,suffix=`)${fragment.delimiter}"`;
    if(!raw.startsWith(prefix)||!raw.endsWith(suffix))return null;
    return Array.from({length:fragment.text.length+1},(_,i)=>prefix.length+i);
  }
  if(!raw.startsWith('"')||!raw.endsWith('"'))return null;
  let decoded='',offsets=[1];
  for(let i=1;i<raw.length-1;) {
    let character=raw[i++];
    if(character==='\\') {const code=raw[i++],escapes={n:'\n',r:'\r',t:'\t','\\':'\\','"':'"',"'":"'"};if(!Object.hasOwn(escapes,code))return null;character=escapes[code];}
    decoded+=character;offsets.push(i);
  }
  return decoded===fragment.text?offsets:null;
}

export function replaceLiteralRange(source, fragment, start, end, replacement) {
  const offsets = literalOffsets(fragment);
  if (!offsets || source.slice(fragment.start, fragment.end) !== fragment.raw) throw Error('The string literal uses unsupported escaping or has changed. Edit it in source.');
  if (fragment.rawString && (fragment.text.slice(0, start) + replacement + fragment.text.slice(end)).includes(`)${fragment.delimiter}"`)) throw Error('The new text conflicts with the raw string delimiter.');
  const encoded = fragment.rawString ? replacement : replacement.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r').replaceAll('\t','\\t');
  return source.slice(0, fragment.start + offsets[start]) + encoded + source.slice(fragment.start + offsets[end]);
}

// A range can span adjacent literal fragments only if every character maps to
// one source occurrence in source order. Dynamic values and repeated source
// fragments therefore cannot accidentally be flattened or edited indirectly.
export function replaceLiteralFragmentsRange(source, fragments, start, end, replacement) {
  const pieces = fragments.filter(item => item.virtualEnd > start && item.virtualStart < end);
  let at = start, previousSourceEnd = -1;
  for (const piece of pieces) {
    if (piece.virtualStart > at || piece.virtualStart < at && at !== start || piece.start < previousSourceEnd) throw Error('The selected HTML crosses an ambiguous or dynamic fragment. Edit it in source.');
    if (fragments.filter(item => item.start === piece.start && item.end === piece.end).length !== 1) throw Error('This source fragment is repeated; edit it in source to change every occurrence.');
    at = Math.min(end, piece.virtualEnd);
    previousSourceEnd = piece.end;
  }
  if (!pieces.length || at !== end) throw Error('The selected HTML crosses an ambiguous or dynamic fragment. Edit it in source.');
  let result = source;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i], from = Math.max(start, piece.virtualStart)-piece.virtualStart, to = Math.min(end,piece.virtualEnd)-piece.virtualStart;
    result = replaceLiteralRange(result, piece, from, to, i === 0 ? replacement : '');
  }
  return result;
}
