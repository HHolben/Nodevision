// Source statements remain authoritative in C++; this small fingerprint and
// structural path retain identity without storing a second copy of their text.
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { validateIoTDocument } from './IoTDocument.mjs';

export function sourceStatementFingerprint(raw) {
  let hash=2166136261;
  for (let i=0;i<raw.length;i++) hash=Math.imul(hash ^ raw.charCodeAt(i),16777619);
  return `${(hash>>>0).toString(16).padStart(8,'0')}:${raw.length}`;
}
const data=block=>{try{return JSON.parse(block.data || '{}');}catch{return {};}};
const makeId=()=>`b${globalThis.crypto.randomUUID().replaceAll('-','')}`;

export function mapArduinoSourceIdentities(workspace,source,model) {
  if (model.version!==4) return model;
  const parsed=recognizeArduinoProcedures(source,{variables:model.variables});
  if (parsed.errors.length) throw Error(parsed.errors.join(' '));
  const used=new Set();
  function eventIds(nodes){for(const node of nodes || []){used.add(node.id);eventIds(node.body);eventIds(node.elseBody);}}
  for (const event of model.entryPoints) {used.add(event.id);eventIds(event.body);}
  const mappings=[];
  function sequence(parent,input,nodes,root,prefix='') {
    let block=parent.getInputTargetBlock(input), index=0;
    while (block || index<nodes.length) {
      const node=nodes[index];if(!block || !node) throw Error('The source and Blockly statement order no longer match.');
      const path=prefix?`${prefix}/${index}`:String(index), meta=data(block), old=meta.eventStatement;
      let id=old?.id, provenance=old?.provenance;
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || '') || used.has(id)) {id=makeId();provenance={kind:'source'};}
      used.add(id);meta.eventStatement={id,provenance};block.data=JSON.stringify(meta);
      mappings.push({id,root,path,fingerprint:sourceStatementFingerprint(node.raw),provenance});
      if (node.body) sequence(block,'DO',node.body,root,`${path}/body`);
      if (node.elseBody!=null) sequence(block,'ELSE',node.elseBody,root,`${path}/else`);
      block=block.getNextBlock();index++;
    }
  }
  for (const root of ['setup','loop']) {
    const block=workspace.getTopBlocks(false).find(item=>item.type===`nv_proc_${root}`);
    if (!block) throw Error('Both Arduino procedure containers are required.');
    sequence(block,'DO',parsed.functions[root]?.statements || [],root);
  }
  const next={...model,workspace:{...model.workspace,sourceMappings:mappings}};
  validateIoTDocument(next);return next;
}
