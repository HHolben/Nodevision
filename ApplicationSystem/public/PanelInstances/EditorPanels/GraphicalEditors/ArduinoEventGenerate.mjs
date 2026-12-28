// Compile validated recursive event bodies to a bounded FIFO machine. Queue
// instructions are allocated from event/statement IDs, never graph indexes.
import { renderArduinoExpression } from './ArduinoExpressions.mjs';
import { renderArduinoStatement } from './ArduinoStatements.mjs';

export function generateRecursiveEventDispatcher(events, variables) {
  const instructions=[null], entries=new Map(), endings=[];
  const add=instruction=>{instructions.push(instruction);return instructions.length-1;};
  function sequence(nodes, next, loop=null) {
    for (let i=nodes.length-1;i>=0;i--) {
      const node=nodes[i], pc=add({node,next});
      if (node.type==='if') {
        instructions[pc].yes=sequence(node.body,next,loop);
        instructions[pc].no=sequence(node.elseBody||[],next,loop);
      } else if (node.type==='while') {
        instructions[pc].yes=sequence(node.body,pc,{kind:'while',break:next,continue:pc});
      } else if (node.type==='repeat') {
        const end=add({kind:'repeatEnd',node,next}); endings.push(end);
        instructions[pc].end=end;
        instructions[pc].yes=sequence(node.body,end,{kind:'repeat',break:next,continue:end});
      } else if (node.type==='break' || node.type==='continue') {
        if (!loop) throw Error('Loop control requires a containing loop.');
        instructions[pc].destination=loop[node.type];
        instructions[pc].pop=node.type==='break' && loop.kind==='repeat';
      }
      next=pc;
    }
    return next;
  }
  for (const event of events) {
    const first=sequence(event.statements,0), pc=add({kind:'event',event,next:first}); entries.set(event.id,pc);
  }
  const dependencies=new Map(variables.map(variable=>[variable.id,new Set()]));
  function visitAssignments(nodes, targets) {
    for (const node of nodes) {
      if (node.type==='setVariable') targets.add(node.target.id);
      if (node.body) visitAssignments(node.body,targets);
      if (node.elseBody) visitAssignments(node.elseBody,targets);
    }
  }
  for (const event of events.filter(event=>event.type==='variableChanged')) visitAssignments(event.statements,dependencies.get(event.variable));
  const active=new Set(),visited=new Set();
  function feedback(id) {
    if (active.has(id)) return true; if (visited.has(id)) return false;
    active.add(id); for (const next of dependencies.get(id)||[]) if (feedback(next)) return true;
    active.delete(id);visited.add(id);return false;
  }
  if ([...dependencies.keys()].some(feedback)) throw Error('Variable-change feedback cannot be deployed safely.');
  const quote=value=>JSON.stringify(String(value));
  const enqueue=(pc,frame='frame')=>pc?`if (!nv_fw_push(tail, ${pc}, ${frame})) return false;`:'';
  const changed=id=>events.filter(event=>event.type==='variableChanged' && event.variable===id).map(event=>enqueue(entries.get(event.id),'0'));
  const lines=[
    'struct nv_fw_task { uint16_t pc; uint16_t frame; };',
    'struct nv_fw_repeat { uint16_t parent; uint32_t remaining; };',
    'static nv_fw_task nv_fw_queue[4096];',
    'static nv_fw_repeat nv_fw_repeats[4096];', '',
    'static bool nv_fw_push(unsigned &tail, uint16_t pc, uint16_t frame) {',
    '  while (pc) {', '    switch (pc) {',
  ];
  for (const end of endings) {
    const item=instructions[end], repeat=instructions.find(candidate=>candidate?.end===end);
    lines.push(`    case ${end}:`, '      if (!frame) return false;',
      `      if (nv_fw_repeats[frame].remaining > 1) { --nv_fw_repeats[frame].remaining; pc = ${repeat.yes}; }`,
      `      else { frame = nv_fw_repeats[frame].parent; pc = ${item.next}; }`, '      break;');
  }
  lines.push('    default:', '      if (tail >= 4096) return false;', '      nv_fw_queue[tail++] = {pc, frame}; return true;',
    '    }', '  }', '  return true;', '}', '',
    'static bool nv_fw_run(const String &binding, bool variable_event) {',
    '  unsigned head = 0, tail = 0, repeat_count = 0; (void)repeat_count; (void)nv_fw_repeats; (void)binding; (void)variable_event;',
  );
  for (const event of events) {
    const binding=event.type==='buttonClicked'?event.widget:event.variable;
    lines.push(`  if (variable_event == ${event.type==='variableChanged'?'true':'false'} && binding == ${quote(binding)}) { ${enqueue(entries.get(event.id),'0')} } // event ${event.id}`);
  }
  lines.push('  unsigned steps = 0;', '  while (head < tail) {', '    if (++steps > 4096) return false;',
    '    nv_fw_task task = nv_fw_queue[head++]; uint16_t frame = task.frame; (void)frame;', '    switch (task.pc) {');
  for (let pc=1;pc<instructions.length;pc++) {
    const item=instructions[pc], node=item.node;
    if (item.kind==='repeatEnd') continue;
    lines.push(`    case ${pc}: { // ${node?`statement ${node.id}`:`event ${item.event.id}`}`);
    if (item.kind==='event') lines.push(`      ${enqueue(item.next)}`);
    else if (node.type==='setVariable') {
      const type=node.target.type==='uint32'?'unsigned long':'bool';
      lines.push(`      ${type} next = ${renderArduinoExpression(node.valueExpression)};`, `      if (${node.target.name} != next) {`, `        ${node.target.name} = next;`, ...changed(node.target.id).map(line=>`        ${line}`), '      }', `      ${enqueue(item.next)}`);
    } else if (node.type==='if' || node.type==='while') {
      lines.push(`      if (${renderArduinoExpression(node.expression)}) { ${enqueue(item.yes)} } else { ${enqueue(node.type==='if'?item.no:item.next)} }`);
    } else if (node.type==='repeat') {
      if (!node.body.length || Number(node.args[0].text)===0) lines.push(`      ${enqueue(item.next)}`);
      else lines.push(`      if (++repeat_count >= 4096) return false; nv_fw_repeats[repeat_count] = {frame, ${node.args[0].text}}; frame = repeat_count;`, `      ${enqueue(item.yes)}`);
    } else if (node.type==='break' || node.type==='continue') {
      if (item.pop) lines.push('      if (!frame) return false; frame = nv_fw_repeats[frame].parent;');
      lines.push(`      ${enqueue(item.destination)}`);
    } else {
      lines.push(`      ${renderArduinoStatement(node,{explicitLevels:true})}`, `      ${enqueue(item.next)}`);
    }
    lines.push('      break;', '    }');
  }
  lines.push('    default: return false;', '    }', '  }', '  return true;', '}',
    'static bool __attribute__((unused)) nv_fw_dispatch(const String &action) { return nv_fw_run(action, false); }',
    'static bool __attribute__((unused)) nv_fw_dispatch_variable(const String &id) { return nv_fw_run(id, true); }', '');
  return lines;
}
