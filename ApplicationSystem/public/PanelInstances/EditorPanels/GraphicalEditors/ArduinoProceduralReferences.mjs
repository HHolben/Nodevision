// Identify only source ranges understood by the procedural interpreter. These
// ranges do not authorize overwriting arbitrary handwritten C++.
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';

export function analyzeArduinoProceduralReferences(source,model,{rejectEventAssignments=true}={}) {
  const program=recognizeArduinoProcedures(source,{variables:model.variables || []});
  if (program.errors.length) throw Error(`Cannot safely integrate procedural source: ${program.errors.join(' ')}`);
  const references=[], writes=[], assignments=new Set();
  function expression(node) {
    if (!node) return;
    if (node.type==='variable') references.push({id:node.id,name:node.name,start:node.start,end:node.end});
    if (node.operand) expression(node.operand);
    if (node.left) expression(node.left);
    if (node.right) expression(node.right);
  }
  function statements(nodes) {
    for (const node of nodes || []) {
      if (['setVariable','compoundAssignment'].includes(node.type)) { references.push(node.target); assignments.add(node.target.id); }
      if (node.type==='digitalWrite') writes.push({start:node.start,end:node.end,pin:Number(node.args[0].text)});
      expression(node.expression); expression(node.valueExpression);
      if (node.type!=='opaque') { statements(node.body); statements(node.elseBody); }
    }
  }
  for (const fn of Object.values(program.functions)) statements(fn.statements);
  if (rejectEventAssignments) for (const block of model.blocks || []) if (block.type==='variableChanged' && assignments.has(block.variable)) throw Error('A procedural assignment and a Variable Changed event for the same variable are not yet supported together.');
  if (rejectEventAssignments && model.version===4) for (const event of model.entryPoints) if (event.kind==='variableChanged' && assignments.has(event.bindingId)) throw Error('A procedural assignment and a Variable Changed event for the same variable are not yet supported together.');
  if (rejectEventAssignments) for (const widget of model.widgets || []) if (['numberInput','slider'].includes(widget.type) && assignments.has(widget.variable)) throw Error('A numeric webpage control and procedural assignments to the same variable are not yet supported together.');
  return {references,writes,assignments:[...assignments]};
}
