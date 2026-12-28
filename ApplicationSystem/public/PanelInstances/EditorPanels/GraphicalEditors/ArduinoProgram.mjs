// Program projection and explicit legacy migration candidates. Source-backed
// procedures, recursive event metadata and legacy event chains share the same
// statement vocabulary. Merely projecting a document never rewrites it.
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { validateLogicShape, logicDiagnostics } from './IoTLogic.mjs';
import { graphActionStatement } from './ArduinoStatements.mjs';
import { validateArduinoEventDocument } from './ArduinoEventDocument.mjs';

// Read legacy event metadata once at the boundary. The result contains ordered
// executable statement sequences, independent of Blockly's graph connections.
export function projectArduinoEvents(model) {
  if (model.version===4) {
    validateArduinoEventDocument(model);
    return model.entryPoints.map(entry=>({id:entry.id,type:entry.kind,
      variable:entry.kind==='variableChanged'?entry.bindingId:null,
      widget:entry.kind==='buttonClicked'?entry.bindingId:null,statements:entry.body}));
  }
  validateLogicShape(model);
  const issues=logicDiagnostics(model);
  if (issues.length) throw Error(issues.join(' '));
  const blocks=new Map(model.blocks.map(block=>[block.id,block]));
  const next=new Map(model.connections.filter(edge=>edge.fromPort==='exec').map(edge=>[edge.from,edge.to]));
  return model.blocks.filter(block=>['buttonClicked','variableChanged'].includes(block.type)).map(event=>{
    const statements=[], visited=new Set([event.id]);
    let id=next.get(event.id);
    while (id) {
      if (visited.has(id)) throw Error('Execution connections must not form a cycle.');
      visited.add(id);
      const block=blocks.get(id), statement=graphActionStatement(model,block);
      if (!statement) throw Error('This event contains an unsupported action.');
      statements.push(statement); id=next.get(id);
    }
    return {id:event.id, type:event.type, variable:event.variable, widget:event.pin, statements};
  });
}

// Build an explicit migration candidate; opening the source never invokes it.
// Callers must not commit the candidate until the generated firmware and the
// graphical editor can both handle v4. Never discard an unattached value block.
export function migrateLegacyArduinoEvents(model) {
  if (![2,3].includes(model?.version)) throw Error('A legacy event graph is required for migration.');
  const events=projectArduinoEvents(model);
  if (model.blocks.some(block=>block.type==='readVariable' && !model.connections.some(edge=>edge.from===block.id && edge.fromPort==='value')))
    throw Error('An unattached value block cannot be migrated safely. Original metadata is preserved.');
  const candidate={version:4,board:model.board,pins:structuredClone(model.pins),
    variables:model.variables.map(variable=>({...variable,type:variable.type||'bool'})),widgets:structuredClone(model.widgets),
    entryPoints:events.map(event=>({id:event.id,kind:event.type,bindingId:event.type==='buttonClicked'?event.widget:event.variable,
      provenance:{kind:'legacy',id:event.id},body:event.statements.map(statement=>{
        const {graphId,...node}=statement;
        return {...node,id:graphId,provenance:{kind:'legacy',id:graphId}};
      })})),workspace:{positions:model.blocks.map(({id,x,y})=>({id,x,y}))}};
  validateArduinoEventDocument(candidate);
  return candidate;
}

export function composeArduinoProgram(model, procedures) {
  const events=projectArduinoEvents(model);
  if (procedures.errors?.length) throw Error(procedures.errors.join(' '));
  const setup=procedures.functions.setup?.statements || [], loop=procedures.functions.loop?.statements || [];
  const entryPoints=[{id:'setup',kind:'setup',body:setup},{id:'loop',kind:'loop',body:loop},
    ...events.map(event=>({id:event.id,kind:event.type,variableId:event.variable,buttonId:event.widget,body:event.statements}))];
  return {variables:model.variables,hardware:model.pins,bindings:model.widgets,entryPoints,setup,loop,functions:[],events,procedures};
}

export function projectArduinoProgram(source, model) {
  return composeArduinoProgram(model,recognizeArduinoProcedures(source,{variables:model.variables}));
}
