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
