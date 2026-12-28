// Blockly projection of v4 event bodies. Source-backed Setup/Loop retain their
// own ranges; event metadata contains only the managed recursive bodies.
import { loadArduinoStatementsIntoBlockly, expressionFromBlock, literal, variableForBlock } from './ArduinoProceduralBlockly.mjs';
import { validateIoTDocument } from './IoTDocument.mjs';
import { maskArduinoStringLiterals } from './ArduinoWebResources.mjs';

const eventTypes={buttonClicked:'nv_button_clicked',variableChanged:'nv_variable_changed'};
const eventKinds=Object.fromEntries(Object.entries(eventTypes).map(([kind,type])=>[type,kind]));
const getData=block=>{try{return JSON.parse(block.data || '{}');}catch{return {};}};
const makeId=()=>`b${globalThis.crypto.randomUUID().replaceAll('-','')}`;
const position=block=>{const point=block.getRelativeToSurfaceXY();return {id:getData(block).eventEntry.id,x:Math.round(point.x),y:Math.round(point.y)};};

export function loadRecursiveEventsIntoBlockly(Blockly,workspace,model) {
  validateIoTDocument(model);
  if (model.version!==4) throw Error('Recursive Blockly projection requires v4 event metadata.');
  Blockly.Events.disable();
  try {
    workspace.clear();
    const positions=new Map(model.workspace.positions.map(item=>[item.id,item]));
    for (const event of model.entryPoints) {
      const root=workspace.newBlock(eventTypes[event.kind],event.id); root.initSvg?.();
      root.data=JSON.stringify({eventEntry:{id:event.id,provenance:event.provenance}});
      const field=root.getField('REF');field.nvRestoringValue=event.bindingId;field.getOptions(false);field.setValue(event.bindingId);delete field.nvRestoringValue;
      loadArduinoStatementsIntoBlockly(workspace,Blockly,root.getInput('DO').connection,event.body,{event:true});
      const saved=positions.get(event.id); if (saved) root.moveBy(saved.x,saved.y);
      for (const block of root.getDescendants(false).reverse()) block.render?.();
    }
  } finally {Blockly.Events.enable();}
}

export function recursiveEventsFromBlockly(workspace,current) {
  if (current.version!==4) throw Error('Recursive Blockly editing requires v4 event metadata.');
  const used=new Set();
  function metadata(block,key) {
    const data=getData(block), prior=data[key];let id=prior?.id;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || '') || used.has(id)) id=makeId();
    used.add(id); const provenance=id===prior?.id?prior.provenance:{kind:'generated'};
    data[key]={id,provenance};block.data=JSON.stringify(data);return data[key];
  }
  const chain=(parent,input)=>{const nodes=[];for(let block=parent.getInputTargetBlock(input);block;block=block.getNextBlock()) nodes.push(statement(block));return nodes;};
  function statement(block) {
    const source=getData(block).procedure?.raw;
    if (typeof source==='string' && /\/\*|\/\//.test(maskArduinoStringLiterals(source))) throw Error('Comments inside this source-backed statement prevent a safe move into an event.');
    const meta=metadata(block,'eventStatement'), base={id:meta.id,provenance:meta.provenance};
    const args=(name,kind)=>[{text:literal(block,name,kind)}];
    switch(block.type) {
      case 'nv_proc_set_boolean': case 'nv_proc_set_uint32': {
        const type=block.type==='nv_proc_set_uint32'?'uint32':'bool', variable=variableForBlock(block,type);
        return {...base,type:'setVariable',target:{id:variable.id,name:variable.name,type},valueExpression:expressionFromBlock(block.getInputTargetBlock('VALUE'))};
      }
      case 'nv_proc_toggle_boolean': {
        const variable=variableForBlock(block,'bool'), reference={type:'variable',valueType:'Boolean',id:variable.id,name:variable.name};
        return {...base,type:'setVariable',target:{id:variable.id,name:variable.name,type:'bool'},valueExpression:{type:'not',valueType:'Boolean',operand:reference}};
      }
      case 'nv_proc_digital_write': {
        const gpio=Number(literal(block,'PIN','number')), pin=current.pins.find(item=>item.gpio===gpio && item.direction==='output');
        if (!pin) throw Error('Digital Write needs a configured output GPIO.');
        return {...base,type:'digitalWrite',pinName:pin.name,args:[{text:String(gpio)}],valueExpression:expressionFromBlock(block.getInputTargetBlock('VALUE'))};
      }
      case 'nv_proc_if': case 'nv_proc_if_else': return {...base,type:'if',expression:expressionFromBlock(block.getInputTargetBlock('CONDITION')),body:chain(block,'DO'),elseBody:block.type==='nv_proc_if_else'?chain(block,'ELSE'):null};
      case 'nv_proc_while': return {...base,type:'while',expression:expressionFromBlock(block.getInputTargetBlock('CONDITION')),body:chain(block,'DO')};
      case 'nv_proc_repeat': return {...base,type:'repeat',args:args('COUNT','number'),body:chain(block,'DO')};
      case 'nv_proc_break': case 'nv_proc_continue': return {...base,type:block.type==='nv_proc_break'?'break':'continue'};
      case 'nv_proc_delay': case 'nv_proc_delay_us': return {...base,type:block.type==='nv_proc_delay'?'delay':'delayMicroseconds',args:args('TIME','number')};
      case 'nv_proc_serial_begin': return {...base,type:'serialBegin',args:args('VALUE','number')};
      case 'nv_proc_serial_print': case 'nv_proc_serial_println': return {...base,type:block.type==='nv_proc_serial_print'?'serialPrint':'serialPrintln',args:args('VALUE','value')};
      default: throw Error(`This statement cannot yet be placed in an event: ${block.type}.`);
    }
  }
  const roots=Array.from(workspace.getTopBlocks(false)).filter(block=>Object.hasOwn(eventKinds,block.type));
  const entries=roots.map(root=>{
    const meta=metadata(root,'eventEntry');
    return {id:meta.id,kind:eventKinds[root.type],bindingId:root.getFieldValue('REF'),body:chain(root,'DO'),provenance:meta.provenance};
  });
  const rank=new Map(current.entryPoints.map((event,index)=>[event.id,index]));
  entries.sort((a,b)=>(rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER));
  const rootPositions=new Map(roots.map(root=>{const item=position(root);return [item.id,item];}));
  const oldRoots=new Set(current.entryPoints.map(event=>event.id)), positions=[];
  for (const item of current.workspace.positions) {
    if (rootPositions.has(item.id)) {positions.push(rootPositions.get(item.id));rootPositions.delete(item.id);}
    else if (!oldRoots.has(item.id)) positions.push(item);
  }
  positions.push(...rootPositions.values());
  const sourceMappings=current.workspace.sourceMappings?.filter(mapping=>!used.has(mapping.id));
  const next={...current,entryPoints:entries,workspace:{...current.workspace,positions,...(sourceMappings?{sourceMappings}:{})}};validateIoTDocument(next);return next;
}
