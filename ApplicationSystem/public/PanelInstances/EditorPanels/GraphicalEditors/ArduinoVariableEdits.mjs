import { lexArduinoSource } from './ArduinoWebResources.mjs';
import { analyzeArduinoProceduralReferences } from './ArduinoProceduralReferences.mjs';
import { validateIoTDocument, writeIoTDocument } from './IoTDocument.mjs';

// Apply registry changes and any safe source-backed renames as one revision.
// Unknown uses are never guessed at or discarded.
export function reconcileArduinoVariableEdits(source,before,after) {
  validateIoTDocument(after);
  const previous=before.variables || [], next=after.variables || [];
  const changed=previous.map(variable=>({old:variable,current:next.find(item=>item.id===variable.id)})).filter(item=>!item.current || item.current.name!==item.old.name);
  if (!changed.length) return writeIoTDocument(source,after);
  if (source.includes('@nv-fw-hook')) throw Error('Remove or regenerate the existing firmware before renaming or deleting variables.');
  const analysis=analyzeArduinoProceduralReferences(source,before,{rejectEventAssignments:false}), tokens=lexArduinoSource(source).tokens, edits=[];
  for (const {old,current} of changed) {
    const refs=analysis.references.filter(ref=>ref.id===old.id);
    for (const token of tokens.filter(token=>token.type==='id' && token.value===old.name)) {
      if (!refs.some(ref=>ref.start===token.start && ref.end===token.end)) throw Error(`Cannot safely update ${old.name}: it is also used in unsupported source.`);
    }
    if (!current && refs.length) throw Error(`Remove procedural references to ${old.name} before deleting it.`);
    if (current) for (const ref of refs) edits.push({start:ref.start,end:ref.end,text:old.name,replacement:current.name});
  }
  let result=source;
  for (const edit of edits.sort((a,b)=>b.start-a.start)) {
    if (result.slice(edit.start,edit.end)!==edit.text) throw Error('The source changed; review the variable edit again.');
    result=result.slice(0,edit.start)+edit.replacement+result.slice(edit.end);
  }
  return writeIoTDocument(result,after);
}
