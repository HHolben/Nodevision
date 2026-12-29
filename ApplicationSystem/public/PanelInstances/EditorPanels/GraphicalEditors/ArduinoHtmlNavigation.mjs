import { literalOffsets } from './ArduinoLiteralMapping.mjs';

// Return only a uniquely mapped character inside a recognized C++ literal.
export function sourceOffsetToVirtualHtml(source, fragments, sourceOffset) {
  const matches=[];
  for(const fragment of fragments || []) {
    if(!Number.isInteger(fragment.start) || !Number.isInteger(fragment.end) || !Number.isInteger(fragment.virtualStart) || sourceOffset<fragment.start || sourceOffset>=fragment.end || source.slice(fragment.start,fragment.end)!==fragment.raw)continue;
    const offsets=literalOffsets(fragment);if(!offsets)continue;
    for(let index=0;index<offsets.length-1;index++) {
      if(sourceOffset>=fragment.start+offsets[index] && sourceOffset<fragment.start+offsets[index+1])matches.push(fragment.virtualStart+index);
    }
  }
  if(matches.length!==1)throw Error('This source position does not map to one unique webpage character.');
  return matches[0];
}
