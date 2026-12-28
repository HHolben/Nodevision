import { lexArduinoSource } from './ArduinoWebResources.mjs';
import { analyzeArduinoProceduralReferences } from './ArduinoProceduralReferences.mjs';
import { validateIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { maskIoTGenerated } from './IoTGenerate.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { sourceStatementFingerprint } from './ArduinoSourceIdentity.mjs';

// Apply registry changes and any safe source-backed renames as one revision.
// Unknown uses are never guessed at or discarded.
export function reconcileArduinoVariableEdits(source,before,after) {
  if (after.version===4) {
    after=structuredClone(after);
    const variables=new Map(after.variables.map(variable=>[variable.id,variable]));
    function expression(node) {
      if (!node) return;
      if (node.type==='variable' && variables.has(node.id)) node.name=variables.get(node.id).name;
      expression(node.operand);expression(node.left);expression(node.right);
    }
    function statements(nodes) {
      for (const node of nodes || []) {
        if (node.type==='setVariable' && variables.has(node.target.id)) node.target.name=variables.get(node.target.id).name;
        expression(node.valueExpression);expression(node.expression);statements(node.body);statements(node.elseBody);
      }
    }
    for (const event of after.entryPoints) statements(event.body);
  }
  validateIoTDocument(after);
  const previous=before.variables || [], next=after.variables || [];
  const changed=previous.map(variable=>({old:variable,current:next.find(item=>item.id===variable.id)})).filter(item=>!item.current || item.current.name!==item.old.name);
  if (!changed.length) return writeIoTDocument(source,after);
  if (source.includes('@nv-fw-hook') && after.version!==4) throw Error('Remove or regenerate the existing firmware before renaming or deleting variables.');
  const analysis=analyzeArduinoProceduralReferences(source,before,{rejectEventAssignments:false}), tokens=lexArduinoSource(after.version===4?maskIoTGenerated(source):source).tokens, edits=[];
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
  if (after.version===4 && after.workspace.sourceMappings) {
    const oldProgram=recognizeArduinoProcedures(source,{variables:before.variables}), newProgram=recognizeArduinoProcedures(result,{variables:after.variables});
    const at=(program,mapping)=>{
      const path=mapping.path.split('/');let node=program.functions[mapping.root]?.statements?.[Number(path[0])];
      for(let i=1;node && i<path.length;i+=2) node=(path[i]==='body'?node.body:node.elseBody)?.[Number(path[i+1])];
      return node;
    };
    after.workspace.sourceMappings=after.workspace.sourceMappings.flatMap(mapping=>{
      const old=at(oldProgram,mapping), current=at(newProgram,mapping);
      return old && current && sourceStatementFingerprint(old.raw)===mapping.fingerprint ? [{...mapping,fingerprint:sourceStatementFingerprint(current.raw)}] : [];
    });
  }
  return writeIoTDocument(result,after);
}
