// Source-backed Arduino statements projected into Blockly; no independent program serialization.
import { recognizeArduinoProcedures, replaceArduinoRange } from './ArduinoProcedural.mjs';
import { lexArduinoSource } from './ArduinoWebResources.mjs';
import { renderArduinoExpression } from './ArduinoExpressions.mjs';
import { renderArduinoStatement } from './ArduinoStatements.mjs';
import { blockLayoutBounds, findAvailableBlockPosition } from './ArduinoWorkspaceLayout.mjs';
import { sourceStatementFingerprint } from './ArduinoSourceIdentity.mjs';

const specs={
  pinMode:{ type:'nv_proc_pin_mode', args:['PIN'], mode:'MODE' },
  digitalWrite:{ type:'nv_proc_digital_write', args:['PIN','VALUE'] },
  delay:{ type:'nv_proc_delay', args:['TIME'] }, delayMicroseconds:{ type:'nv_proc_delay_us', args:['TIME'] },
  serialBegin:{ type:'nv_proc_serial_begin', args:['VALUE'] }, serialPrint:{ type:'nv_proc_serial_print', args:['VALUE'] },
  serialPrintln:{ type:'nv_proc_serial_println', args:['VALUE'] }, wifiBegin:{ type:'nv_proc_wifi_begin', args:['SSID','PASSWORD','CHANNEL'] },
  while:{ type:'nv_proc_while', args:[] }, if:{ type:'nv_proc_if', args:[] }, setVariable:{type:'nv_proc_set_boolean',args:[]}, compoundAssignment:{type:'nv_proc_compound',args:[]}, repeat:{type:'nv_proc_repeat',args:['COUNT']}, break:{type:'nv_proc_break',args:[]}, continue:{type:'nv_proc_continue',args:[]}, webBegin:{type:'nv_proc_web_begin',args:[]}, webHandle:{type:'nv_proc_web_handle',args:[]}, opaque:{ type:'nv_proc_opaque', args:[] }, declaration:{type:'nv_proc_declaration',args:[]}, textAppend:{type:'nv_proc_source_text_append',args:[]}, textAssign:{type:'nv_proc_source_text_assign',args:[]}, diagnostic:{type:'nv_proc_diagnostic',args:[]},
};
export const proceduralTypes = new Set(['nv_proc_setup','nv_proc_loop','nv_proc_function','nv_proc_char','nv_proc_if_else','nv_proc_get_boolean','nv_proc_get_uint32','nv_proc_set_uint32','nv_proc_toggle_boolean','nv_proc_millis','nv_proc_micros','nv_wifi_status','nv_wifi_constant', ...Object.values(specs).map(s=>s.type), 'math_number','math_arithmetic','math_modulo','logic_boolean','logic_compare','logic_operation','logic_negate','text']);
let registered=false;
export function registerArduinoProceduralBlocks(Blockly) {
  if (registered) return;
  const def=(type,message0,args0,extra={})=>({ type,message0,args0,colour:210,...extra });
  const number=name=>({ type:'input_value',name,check:'Number' }), value=name=>({ type:'input_value',name,check:['Number','String','ArduinoChar'] });
  const statement={ previousStatement:'nv_procedure',nextStatement:'nv_procedure' };
  const defs=[
    def('nv_proc_setup','Setup %1',[{type:'input_statement',name:'DO',check:'nv_procedure'}],{colour:170}),
    def('nv_proc_loop','Loop %1',[{type:'input_statement',name:'DO',check:'nv_procedure'}],{colour:170}),
    def('nv_proc_function','Function %1 (source only) %2',[{type:'field_label_serializable',name:'NAME',text:'function'},{type:'input_statement',name:'DO',check:'nv_procedure'}],{colour:170}),
    def('nv_proc_source_boolean','Source Boolean %1',[{type:'field_label_serializable',name:'NAME',text:'variable'}],{output:'Boolean',colour:280}),
    def('nv_proc_source_text','Source text %1',[{type:'field_label_serializable',name:'NAME',text:'variable'}],{output:'String',colour:160}),
    def('nv_proc_source_text_join','Join text %1 and %2',[{type:'input_value',name:'A',check:'String'},{type:'input_value',name:'B',check:'String'}],{output:'String',colour:160}),
    def('nv_proc_source_text_assign','Set text %1 to %2',[{type:'field_label_serializable',name:'NAME',text:'variable'},{type:'input_value',name:'VALUE',check:'String'}],{...statement,colour:160}),
    def('nv_proc_source_text_append','Append text to %1 %2',[{type:'field_label_serializable',name:'NAME',text:'variable'},{type:'input_value',name:'VALUE',check:'String'}],{...statement,colour:160}),
    def('nv_proc_char','Character %1',[{type:'field_input',name:'CHAR',text:'x'}],{output:'ArduinoChar',colour:160}),
    def('nv_proc_pin_mode','Set pin %1 mode %2',[number('PIN'),{type:'field_dropdown',name:'MODE',options:[['OUTPUT','OUTPUT'],['INPUT','INPUT'],['INPUT_PULLUP','INPUT_PULLUP']]}],statement),
    def('nv_proc_digital_write','Digital write pin %1 value %2',[number('PIN'),{type:'input_value',name:'VALUE',check:'Boolean'}],{previousStatement:['nv_procedure','nv_event'],nextStatement:'nv_procedure'}),
    def('nv_proc_delay','Delay %1 milliseconds',[number('TIME')],{...statement,colour:60}),
    def('nv_proc_delay_us','Delay %1 microseconds',[number('TIME')],{...statement,colour:60}),
    def('nv_proc_serial_begin','Serial begin %1',[number('VALUE')],{...statement,colour:20}),
    def('nv_proc_serial_print','Serial print %1',[value('VALUE')],{...statement,colour:20}),
    def('nv_proc_serial_println','Serial println %1',[value('VALUE')],{...statement,colour:20}),
    def('nv_proc_wifi_begin','Connect Wi-Fi name %1 password %2 channel %3',[{type:'input_value',name:'SSID',check:'String'},{type:'input_value',name:'PASSWORD',check:'String'},number('CHANNEL')],{...statement,colour:300}),
    def('nv_proc_while','While %1 do %2',[{type:'input_value',name:'CONDITION',check:'Boolean'},{type:'input_statement',name:'DO',check:'nv_procedure'}],{...statement,colour:120}),
    def('nv_proc_if','If %1 do %2',[{type:'input_value',name:'CONDITION',check:'Boolean'},{type:'input_statement',name:'DO',check:'nv_procedure'}],{...statement,colour:120}),
    def('nv_proc_if_else','If %1 do %2 else %3',[{type:'input_value',name:'CONDITION',check:'Boolean'},{type:'input_statement',name:'DO',check:'nv_procedure'},{type:'input_statement',name:'ELSE',check:'nv_procedure'}],{...statement,colour:120}),
    def('nv_proc_repeat','Repeat %1 times do %2',[number('COUNT'),{type:'input_statement',name:'DO',check:'nv_procedure'}],{...statement,colour:120}),
    def('nv_proc_break','Break out of loop',[],{...statement,colour:120}),
    def('nv_proc_continue','Continue loop',[],{...statement,colour:120}),
    def('nv_wifi_status','Wi-Fi status',[],{output:'WiFiStatus',colour:300}),
    def('nv_wifi_constant','Wi-Fi %1',[{type:'field_dropdown',name:'STATUS',options:[['connected','WL_CONNECTED'],['disconnected','WL_DISCONNECTED']]}],{output:'WiFiStatus',colour:300}),
    def('nv_proc_web_begin','Start webpage server',[],{...statement,colour:300}),
    def('nv_proc_web_handle','Process webpage requests',[],{...statement,colour:300}),
    def('nv_proc_millis','Milliseconds since start',[],{output:'Number',colour:60}),
    def('nv_proc_micros','Microseconds since start',[],{output:'Number',colour:60}),
    def('nv_proc_opaque','C++ (source only) %1',[{type:'field_label_serializable',name:'CODE',text:'unsupported statement'}],{...statement,colour:0}),
    def('nv_proc_declaration','Declaration (source only) %1',[{type:'field_label_serializable',name:'CODE',text:'declaration'}],{...statement,colour:280}),
    def('nv_proc_diagnostic','Incomplete source %1',[{type:'field_label_serializable',name:'CODE',text:'open in source'}],{...statement,colour:0}),
  ];
  (Blockly.common?.defineBlocksWithJsonArray || Blockly.defineBlocksWithJsonArray)(defs);
  function variableDropdown(type) {
    return new Blockly.FieldDropdown(function() {
      const workspace=this.getSourceBlock()?.workspace, model=(workspace?.targetWorkspace || workspace)?.nvModelProvider?.();
      const values=(model?.variables || []).filter(variable=>(variable.type || 'bool')===type).map(variable=>[variable.name,variable.id]);
      const selected=this.nvRestoringValue || this.getValue();
      if (selected && selected!=='__none__' && !values.some(([,id])=>id===selected)) values.push([`Missing: ${selected}`,selected]);
      return [['Select…','__none__'],...values];
    });
  }
  for (const [type,suffix,check] of [['bool','boolean','Boolean'],['uint32','uint32','Number']]) {
    Blockly.Blocks[`nv_proc_get_${suffix}`]={init() { this.appendDummyInput().appendField('Read').appendField(variableDropdown(type),'REF');this.setOutput(true,check);this.setColour(280); }};
    Blockly.Blocks[`nv_proc_set_${suffix}`]={init() { this.appendDummyInput().appendField('Set').appendField(variableDropdown(type),'REF');this.appendValueInput('VALUE').setCheck(check).appendField('to');this.setPreviousStatement(true,'nv_procedure');this.setNextStatement(true,'nv_procedure');this.setColour(280); }};
  }
  Blockly.Blocks.nv_proc_toggle_boolean={init() { this.appendDummyInput().appendField('Toggle Boolean').appendField(variableDropdown('bool'),'REF');this.setPreviousStatement(true,'nv_procedure');this.setNextStatement(true,'nv_procedure');this.setColour(280); }};
  Blockly.Blocks.nv_proc_compound={init() {this.appendDummyInput().appendField('Update').appendField(variableDropdown('uint32'),'REF').appendField(new Blockly.FieldDropdown([['+=','+'],['-=','-'],['*=','*'],['/=','/'],['%=','%']]),'OP');this.appendValueInput('VALUE').setCheck('Number');this.setPreviousStatement(true,'nv_procedure');this.setNextStatement(true,'nv_procedure');this.setColour(280);}};
  const sourceContextMenu=function(options) {
    let data; try { data=JSON.parse(this.data || '{}').procedure; } catch { return; }
    if (data) options.push({ text:'Reveal in Source Editor',enabled:true,callback:()=>this.workspace.nvRevealSource?.(data.start,data.end) });
  };
  Blockly.Blocks.nv_proc_opaque.customContextMenu=sourceContextMenu;
  Blockly.Blocks.nv_proc_declaration.customContextMenu=sourceContextMenu;
  Blockly.Blocks.nv_proc_diagnostic.customContextMenu=sourceContextMenu;
  Blockly.Blocks.nv_proc_function.customContextMenu=sourceContextMenu;
  registered=true;
}
const argKind=(node,index)=> node.type==='digitalWrite' && index===1 ? 'boolean' : ['serialPrint','serialPrintln'].includes(node.type) && node.args[index].text.startsWith("'") ? 'char' : node.type==='wifiBegin' && index<2 || ['serialPrint','serialPrintln'].includes(node.type) && node.args[index].text.startsWith('"') ? 'string' : 'number';
function makeValue(workspace, Blockly, arg, kind, event=false) {
  const type=kind==='number'?'math_number':kind==='boolean'?'logic_boolean':kind==='char'?'nv_proc_char':'text';
  const block=workspace.newBlock(type); block.initSvg?.();
  if (kind==='number') block.setFieldValue(arg.text,'NUM');
  else if (kind==='boolean') block.setFieldValue(arg.text==='HIGH'?'TRUE':'FALSE','BOOL');
  else if (kind==='char') block.setFieldValue(lexArduinoSource(arg.text).tokens[0].value,'CHAR');
  else { let value; try { value=JSON.parse(arg.text); } catch { value=arg.text.slice(1,-1); } block.setFieldValue(value,'TEXT'); }
  if (!event) block.data=JSON.stringify({ procedureArgument:{...arg,kind} }); return block;
}
const comparisons={ '==':'EQ','!=':'NEQ','<':'LT','<=':'LTE','>':'GT','>=':'GTE' };
function restoreVariable(block, id) {
  const field=block.getField('REF');
  field.nvRestoringValue=id;
  field.getOptions(false);
  field.setValue(id);
  delete field.nvRestoringValue;
}
function loadExpression(workspace, node) {
  const type={boolean:'logic_boolean',number:'math_number',variable:node.valueType==='Boolean'?'nv_proc_get_boolean':'nv_proc_get_uint32',sourceVariable:'nv_proc_source_boolean',millis:'nv_proc_millis',micros:'nv_proc_micros',wifiStatus:'nv_wifi_status',wifiConstant:'nv_wifi_constant',not:'logic_negate'}[node.type] || (node.type==='binary' ? (['&&','||'].includes(node.op)?'logic_operation':['+','-','*','/'].includes(node.op)?'math_arithmetic':node.op==='%'?'math_modulo':'logic_compare') : null);
  if (!type) throw Error('Unsupported condition expression.');
  const block=workspace.newBlock(type); block.initSvg?.();
  if (node.type==='boolean') block.setFieldValue(node.value?'TRUE':'FALSE','BOOL');
  if (node.type==='number') { block.setFieldValue(String(node.value),'NUM'); block.data=JSON.stringify({expressionNumberType:node.numericType}); }
  if (node.type==='variable') restoreVariable(block,node.id);
  if (node.type==='sourceVariable') block.setFieldValue(node.name,'NAME');
  if (node.type==='wifiConstant') block.setFieldValue(node.value,'STATUS');
  if (node.type==='not') block.getInput('BOOL').connection.connect(loadExpression(workspace,node.operand).outputConnection);
  if (node.type==='binary') {
    if (type!=='math_modulo') block.setFieldValue(({ '&&':'AND','||':'OR','+':'ADD','-':'MINUS','*':'MULTIPLY','/':'DIVIDE',...comparisons })[node.op],'OP');
    block.getInput(type==='math_modulo'?'DIVIDEND':'A').connection.connect(loadExpression(workspace,node.left).outputConnection);
    block.getInput(type==='math_modulo'?'DIVISOR':'B').connection.connect(loadExpression(workspace,node.right).outputConnection);
  }
  return block;
}
function loadSourceText(workspace,parts) {
  const part=node=>{const block=workspace.newBlock(node.type==='text'?'text':'nv_proc_source_text');block.initSvg?.();block.setFieldValue(node.type==='text'?node.value:node.name,node.type==='text'?'TEXT':'NAME');if(node.range)block.data=JSON.stringify({procedureArgument:node.range});return block;};
  let result=part(parts[0]);
  for(const node of parts.slice(1)){const join=workspace.newBlock('nv_proc_source_text_join');join.initSvg?.();join.getInput('A').connection.connect(result.outputConnection);join.getInput('B').connection.connect(part(node).outputConnection);result=join;}
  return result;
}
export function loadArduinoStatementsIntoBlockly(workspace, Blockly, input, nodes, {event=false,sourceMappings=null,root='',prefix=''}={}) {
  let connector=input;
  for (const [index,node] of nodes.entries()) {
    const path=prefix?`${prefix}/${index}`:String(index), mapping=sourceMappings?.get(`${root}:${path}`);
    const spec=specs[node.type]; if (!spec) throw Error('Unsupported event statement.');
    const block=workspace.newBlock(node.type==='if' && node.elseBody!=null ? 'nv_proc_if_else' : node.type==='setVariable' && node.target.type==='uint32'?'nv_proc_set_uint32':spec.type,event?node.id:undefined); block.initSvg?.();
    block.data=event?JSON.stringify({eventStatement:{id:node.id,provenance:node.provenance}}):JSON.stringify({ procedure:node,...(mapping && mapping.fingerprint===sourceStatementFingerprint(node.raw)?{eventStatement:{id:mapping.id,provenance:mapping.provenance}}:{}) });
    if (node.type==='opaque' || node.type==='declaration') {
      const full=node.raw.replace(/\s+/g,' ').trim();
      block.setFieldValue(full.length>36 ? full.slice(0,35)+'…' : full,'CODE');
      block.setTooltip(full);
    }
    if (['textAppend','textAssign'].includes(node.type)) {block.setFieldValue(node.name,'NAME');block.getInput('VALUE').connection.connect(loadSourceText(workspace,node.parts).outputConnection);}
    if (node.type==='diagnostic') { block.setFieldValue(node.message,'CODE');block.setMovable(false);block.setDeletable(false); }
    for (let i=0; i<spec.args.length; i++) {
      const value=node.type==='digitalWrite' && i===1 && node.valueExpression ? loadExpression(workspace,node.valueExpression) : makeValue(workspace,Blockly,node.args[i],argKind(node,i),event);
      block.getInput(spec.args[i]).connection.connect(value.outputConnection);
    }
    if (node.type==='setVariable') { restoreVariable(block,node.target.id); block.getInput('VALUE').connection.connect(loadExpression(workspace,node.valueExpression).outputConnection); }
    if (node.type==='compoundAssignment') {restoreVariable(block,node.target.id);block.setFieldValue(node.operator,'OP');block.getInput('VALUE').connection.connect(loadExpression(workspace,node.valueExpression).outputConnection);}
    if (node.type==='pinMode') { block.setFieldValue(node.args[1].text,'MODE'); const meta=JSON.parse(block.data);meta.procedure={start:node.start,end:node.end,raw:node.raw,type:node.type,args:node.args,mode:node.args[1]};block.data=JSON.stringify(meta); }
    connector.connect(block.previousConnection); connector=block.nextConnection;
    if (['while','if','repeat'].includes(node.type)) {
      if (node.expression) block.getInput('CONDITION').connection.connect(loadExpression(workspace,node.expression).outputConnection);
      loadArduinoStatementsIntoBlockly(workspace,Blockly,block.getInput('DO').connection,node.body,{event,sourceMappings,root,prefix:`${path}/body`});
      if (node.elseBody!=null) loadArduinoStatementsIntoBlockly(workspace,Blockly,block.getInput('ELSE').connection,node.elseBody,{event,sourceMappings,root,prefix:`${path}/else`});
    }
  }
}
export function loadProceduresIntoBlockly(Blockly,workspace,source,priorPositions = null) {
  const program=recognizeArduinoProcedures(source,{variables:workspace.nvModelProvider?.().variables || []});
  const positions=new Map(priorPositions || []), placed=[];
  Blockly.Events.disable();
  try {
    for (const root of workspace.getTopBlocks(false).filter(b=>['nv_proc_setup','nv_proc_loop','nv_proc_function'].includes(b.type))) {
      if(root.type!=='nv_proc_function')positions.set(root.type,root.getRelativeToSurfaceXY()); root.dispose(false);
    }
    const occupied=workspace.getTopBlocks(false).map(blockLayoutBounds);
    const sourceMappings=new Map((workspace.nvModelProvider?.().workspace?.sourceMappings || []).map(mapping=>[`${mapping.root}:${mapping.path}`,mapping]));
    for (const name of ['setup','loop']) {
      const root=workspace.newBlock('nv_proc_'+name); root.initSvg(); root.setDeletable(false); root.data=JSON.stringify({procedureRoot:name});
      loadArduinoStatementsIntoBlockly(workspace,Blockly,root.getInput('DO').connection,program.functions[name]?.statements || [],{sourceMappings,root:name});
      for (const child of root.getDescendants(false).reverse()) child.render();
      const size=root.getHeightWidth();
      const saved=positions.get(root.type);
      const p=saved || findAvailableBlockPosition(size,occupied);
      root.moveBy(p.x,p.y); root.render();
      occupied.push(blockLayoutBounds(root));
      if (!saved) placed.push({root,position:p});
    }
    for(const helper of program.helpers || []) {
      const root=workspace.newBlock('nv_proc_function');root.initSvg();root.setFieldValue(helper.name,'NAME');root.data=JSON.stringify({procedure:{start:helper.start,end:helper.end}});
      loadArduinoStatementsIntoBlockly(workspace,Blockly,root.getInput('DO').connection,helper.statements);
      for(const child of root.getDescendants(false).reverse()){let textArgument=false;try{textArgument=child.type==='text'&&Boolean(JSON.parse(child.data || '{}').procedureArgument);}catch{}child.setEditable(textArgument);child.setMovable(false);child.setDeletable(false);child.render();}
      const p=findAvailableBlockPosition(root.getHeightWidth(),occupied);root.moveBy(p.x,p.y);root.render();occupied.push(blockLayoutBounds(root));placed.push({root,position:p});
    }
  } finally { Blockly.Events.enable(); }
  // Blockly may finish laying out nested descendants on the next frame, after
  // getHeightWidth() above. Resolve any remaining overlap using actual SVG bounds.
  if (typeof requestAnimationFrame==='function') requestAnimationFrame(() => {
    if (!workspace.getParentSvg()?.isConnected) return;
    const roots=workspace.getTopBlocks(false), attached=new Set(roots);
    const automatic=new Set(placed.map(item=>item.root));
    const occupied=roots.filter(block=>!automatic.has(block)).map(blockLayoutBounds);
    Blockly.Events.disable();
    try {
      for (const {root,position} of placed) {
        if (!attached.has(root)) continue;
        const current=root.getRelativeToSurfaceXY();
        // Do not overwrite a position the user changed before this frame.
        if (current.x===position.x && current.y===position.y) {
          const next=findAvailableBlockPosition(root.getHeightWidth(),occupied);
          root.moveBy(next.x-current.x,next.y-current.y);
        }
        occupied.push(blockLayoutBounds(root));
      }
    } finally { Blockly.Events.enable(); }
  });
  return program;
}
function data(block) { try { return JSON.parse(block?.data || '{}'); } catch { return {}; } }
export function isProceduralBlock(block) {
  if (!block) return false;
  const root=block.getRootBlock?.();
  return proceduralTypes.has(block.type) || Boolean(root && ['nv_proc_setup','nv_proc_loop','nv_proc_function'].includes(root.type));
}
export function detachUnrootedProcedureOrigins(workspace) {
  for (const top of workspace.getTopBlocks(false)) {
    if (!isProceduralBlock(top) || ['nv_proc_setup','nv_proc_loop','nv_proc_function'].includes(top.type)) continue;
    for (const block of top.getDescendants(false)) {
      const metadata=data(block);
      if (!metadata.procedure && !metadata.procedureArgument) continue;
      delete metadata.procedure; delete metadata.procedureArgument; block.data=JSON.stringify(metadata);
    }
  }
}
export function editProceduralField(source, block, event) {
  const meta=data(block);
  if (meta.procedureArgument) {
    const arg=meta.procedureArgument; let value;
    let parent=block.getParent(),owner;
    while(parent && !(owner=data(parent).procedure))parent=parent.getParent();
    if (!owner || arg.start<owner.start || arg.end>owner.end) throw Error('Reconnect this value before editing its source.');
    if (arg.kind==='number') { value=block.getFieldValue('NUM'); if (!/^(?:0|[1-9]\d{0,6})$/.test(String(value))) throw Error('Only non-negative integer literals up to seven digits are supported.'); }
    else if (arg.kind==='boolean') value=block.getFieldValue('BOOL')==='TRUE'?'HIGH':'LOW';
    else if (arg.kind==='char') value=renderCharacter(block.getFieldValue('CHAR'));
    else { const text=block.getFieldValue('TEXT'); if (/[^\x20-\x7e\n\r\t]/.test(text)) throw Error('Only ASCII text literals are supported.'); value=JSON.stringify(text); }
    return replaceArduinoRange(source,arg,String(value));
  }
  if (meta.procedure?.mode && event.name==='MODE') return replaceArduinoRange(source,meta.procedure.mode,block.getFieldValue('MODE'));
  return source;
}
export function writeProcedureValues(source,workspace) {
  const changes=[]; let needsWifiInclude=false;
  for (const block of workspace.getAllBlocks(false)) {
    if(block.getRootBlock?.()?.type==='nv_proc_function')continue;
    const original=data(block).procedure;
    if (original?.expression) {
      let value;
      try { value=expressionFromBlock(block.getInputTargetBlock('CONDITION')); }
      catch (error) {
        if (error.message.includes('missing Arduino value')) throw Error('Complete the condition before its source is updated.');
        throw error;
      }
      if (value.valueType!=='Boolean') throw Error('A Boolean condition is required.');
      const rendered=renderArduinoExpression(value);
      if (rendered.includes('WiFi.status()') || rendered.includes('WL_CONNECTED') || rendered.includes('WL_DISCONNECTED')) needsWifiInclude=true;
      if (rendered!==renderArduinoExpression(original.expression)) changes.push({start:original.conditionStart,end:original.conditionEnd,text:original.condition,replacement:rendered});
    }
    if (original?.type==='compoundAssignment') {
      const variable=variableForBlock(block,'uint32'),value=expressionFromBlock(block.getInputTargetBlock('VALUE')),operator=block.getFieldValue('OP');
      if(value.valueType!=='Number'||!['+','-','*','/','%'].includes(operator))throw Error('A supported numeric compound assignment is required.');
      if(variable.id!==original.target.id)changes.push({start:original.target.start,end:original.target.end,text:original.target.name,replacement:variable.name});
      if(operator!==original.operator)changes.push({start:original.operatorStart,end:original.operatorEnd,text:source.slice(original.operatorStart,original.operatorEnd),replacement:operator+'='});
      if(renderArduinoExpression(value)!==renderArduinoExpression(original.valueExpression))changes.push({start:original.valueStart,end:original.valueEnd,text:original.valueText,replacement:renderArduinoExpression(value)});
    } else if (original?.valueExpression) {
      let value;
      try { value=expressionFromBlock(block.getInputTargetBlock('VALUE')); }
      catch (error) { if (error.message.includes('missing Arduino value')) throw Error('Complete the expression before its source is updated.'); throw error; }
      const expected=original.type==='setVariable' && original.target.type==='uint32'?'Number':'Boolean';
      if (value.valueType!==expected) throw Error('This value is incompatible with its destination.');
      const range=original.type==='digitalWrite'?original.args[1]:{start:original.valueStart,end:original.valueEnd,text:original.valueText};
      if (renderArduinoExpression(value)!==renderArduinoExpression(original.valueExpression)) changes.push({...range,replacement:renderArduinoExpression(value)});
      if (original.type==='setVariable') {
        const variable=variableForBlock(block,original.target.type);
        if (variable.id!==original.target.id) changes.push({start:original.target.start,end:original.target.end,text:original.target.name,replacement:variable.name});
      }
    }
    if (!original?.args) continue;
    const spec=specs[original.type];
    for (let i=0;i<spec.args.length;i++) {
      if (original.type==='digitalWrite' && i===1 && original.valueExpression) continue;
      const child=block.getInputTargetBlock(spec.args[i]), prior=original.args[i];
      if (!child) throw Error('Reconnect or replace the missing Arduino value before changing source.');
      const current=data(child).procedureArgument;
      if (current?.start===prior.start && current?.end===prior.end) continue;
      const kind=argKind({type:original.type,args:original.args},i);
      changes.push({ ...prior, replacement:literal(block,spec.args[i],kind==='string'?'text':kind) });
    }
  }
  let result=source;
  for (const change of changes.sort((a,b)=>b.start-a.start)) result=replaceArduinoRange(result,change,change.replacement);
  if (changes.length && needsWifiInclude && !lexArduinoSource(source).directives.some(line=>/^\s*#\s*include\s*[<"]WiFi\.h[>"]/.test(line))) {
    const at=result.startsWith('\ufeff')?1:0, nl=result.includes('\r\n')?'\r\n':'\n';
    result=result.slice(0,at)+`#include <WiFi.h>${nl}`+result.slice(at);
  }
  return result;
}
export function variableForBlock(block,type) {
  const workspace=block?.workspace, model=(workspace?.targetWorkspace || workspace)?.nvModelProvider?.();
  const selected=model?.variables?.find(variable=>variable.id===block.getFieldValue('REF') && (variable.type || 'bool')===type);
  if (!selected) throw Error('Select an available variable of the correct type.');
  return selected;
}
export function expressionFromBlock(block) {
  if (!block) throw Error('Reconnect or replace the missing Arduino value before changing source.');
  if (block.type==='logic_boolean') return {type:'boolean',valueType:'Boolean',value:block.getFieldValue('BOOL')==='TRUE'};
  if (block.type==='math_number') { const text=String(block.getFieldValue('NUM')), value=Number(text); if (!/^(?:0|[1-9]\d{0,9})$/.test(text) || value>0xffffffff) throw Error('Use an integer between 0 and 4294967295.'); return {type:'number',valueType:'Number',numericType:data(block).expressionNumberType==='uint32'||value>0x7fffffff?'uint32':'int32',value}; }
  if (['nv_proc_get_boolean','nv_proc_get_uint32','nv_read_variable'].includes(block.type)) { const type=block.type==='nv_proc_get_uint32'?'uint32':'bool', variable=variableForBlock(block,type); return {type:'variable',valueType:type==='bool'?'Boolean':'Number',...(type==='uint32'?{numericType:'uint32'}:{}),id:variable.id,name:variable.name}; }
  if (['nv_proc_millis','nv_proc_micros'].includes(block.type)) return {type:block.type==='nv_proc_millis'?'millis':'micros',valueType:'Number',numericType:'uint32'};
  if (block.type==='nv_wifi_status') return {type:'wifiStatus',valueType:'WiFiStatus'};
  if (block.type==='nv_wifi_constant') return {type:'wifiConstant',valueType:'WiFiStatus',value:block.getFieldValue('STATUS')};
  if (block.type==='logic_negate') { const operand=expressionFromBlock(block.getInputTargetBlock('BOOL')); if (operand.valueType!=='Boolean') throw Error('NOT needs a Boolean value.'); return {type:'not',valueType:'Boolean',operand}; }
  if (['logic_compare','logic_operation','math_arithmetic','math_modulo'].includes(block.type)) {
    const left=expressionFromBlock(block.getInputTargetBlock(block.type==='math_modulo'?'DIVIDEND':'A')), right=expressionFromBlock(block.getInputTargetBlock(block.type==='math_modulo'?'DIVISOR':'B'));
    const op=block.type==='math_modulo'?'%':{EQ:'==',NEQ:'!=',LT:'<',LTE:'<=',GT:'>',GTE:'>=',AND:'&&',OR:'||',ADD:'+',MINUS:'-',MULTIPLY:'*',DIVIDE:'/'}[block.getFieldValue('OP')];
    const arithmetic=['+','-','*','/','%'].includes(op);
    if (!op || (arithmetic ? left.valueType!=='Number'||right.valueType!=='Number' : ['&&','||'].includes(op) ? left.valueType!=='Boolean'||right.valueType!=='Boolean' : left.valueType!==right.valueType) || (['<','>','<=','>='].includes(op) && left.valueType!=='Number')) throw Error('The expression values have incompatible types.');
    return {type:'binary',valueType:arithmetic?'Number':'Boolean',...(arithmetic?{numericType:left.numericType==='uint32'||right.numericType==='uint32'?'uint32':'int32'}:{}),op,left,right};
  }
  throw Error('This expression is not yet supported for Arduino source.');
}
export function literal(block, input, kind) {
  const child=block.getInputTargetBlock(input); if (!child) throw Error(`${block.type} needs a ${input.toLowerCase()} value.`);
  if (kind==='number' && child.type==='math_number') { const n=String(child.getFieldValue('NUM')); if (/^(?:0|[1-9]\d{0,6})$/.test(n)) return n; }
  if (kind==='boolean') { const value=expressionFromBlock(child); if (value.valueType!=='Boolean') throw Error('A Boolean value is required.'); return child.type==='logic_boolean'?(value.value?'HIGH':'LOW'):renderArduinoExpression(value); }
  if (kind==='text' && child.type==='text') return JSON.stringify(child.getFieldValue('TEXT'));
  if (kind==='char' && child.type==='nv_proc_char') return renderCharacter(child.getFieldValue('CHAR'));
  if (kind==='value' && child.type==='math_number') return literal(block,input,'number');
  if (kind==='value' && child.type==='text') return literal(block,input,'text');
  if (kind==='value' && child.type==='nv_proc_char') return renderCharacter(child.getFieldValue('CHAR'));
  throw Error('This value expression is not yet supported for Arduino source.');
}
function renderCharacter(value) {
  if(typeof value!=='string'||value.length!==1||!/[\x20-\x7e\n\r\t]/.test(value))throw Error('Enter one ASCII character.');
  const escaped={'\\':'\\\\',"'":"\\'",'\n':'\\n','\r':'\\r','\t':'\\t'}[value] ?? value;
  return `'${escaped}'`;
}
function renderStatement(block) {
  const original=data(block).procedure;
  if (original) return original.raw;
  const render=(type,...args)=>renderArduinoStatement({type,args:args.map(text=>({text}))});
  switch(block.type) {
    case 'nv_proc_pin_mode': return render('pinMode',literal(block,'PIN','number'),block.getFieldValue('MODE'));
    case 'nv_proc_digital_write': return renderArduinoStatement({type:'digitalWrite',args:[{text:literal(block,'PIN','number')}],valueExpression:expressionFromBlock(block.getInputTargetBlock('VALUE'))});
    case 'nv_digital_write': {
      const model=block.workspace.nvModelProvider?.(), pin=model?.pins.find(item=>item.name===block.getFieldValue('REF') && item.direction==='output');
      if (!pin) throw Error('Digital Write needs a named output pin.');
      return renderArduinoStatement({type:'digitalWrite',args:[{text:String(pin.gpio)}],valueExpression:expressionFromBlock(block.getInputTargetBlock('VALUE'))});
    }
    case 'nv_proc_delay': return render('delay',literal(block,'TIME','number'));
    case 'nv_proc_delay_us': return render('delayMicroseconds',literal(block,'TIME','number'));
    case 'nv_proc_serial_begin': return render('serialBegin',literal(block,'VALUE','number'));
    case 'nv_proc_serial_print': return render('serialPrint',literal(block,'VALUE','value'));
    case 'nv_proc_serial_println': return render('serialPrintln',literal(block,'VALUE','value'));
    case 'nv_proc_wifi_begin': return render('wifiBegin',literal(block,'SSID','text'),literal(block,'PASSWORD','text'),literal(block,'CHANNEL','number'));
    case 'nv_proc_set_boolean': case 'nv_proc_set_uint32': { const type=block.type==='nv_proc_set_uint32'?'uint32':'bool', variable=variableForBlock(block,type), value=expressionFromBlock(block.getInputTargetBlock('VALUE')); return renderArduinoStatement({type:'setVariable',target:{id:variable.id,name:variable.name,type},valueExpression:value}); }
    case 'nv_proc_compound': {const variable=variableForBlock(block,'uint32'),value=expressionFromBlock(block.getInputTargetBlock('VALUE')),operator=block.getFieldValue('OP');if(value.valueType!=='Number'||!['+','-','*','/','%'].includes(operator))throw Error('A supported numeric compound assignment is required.');return `${variable.name} ${operator}= ${renderArduinoExpression(value)};`;}
    case 'nv_proc_toggle_boolean': { const variable=variableForBlock(block,'bool'), reference={type:'variable',valueType:'Boolean',id:variable.id,name:variable.name}; return renderArduinoStatement({type:'setVariable',target:{id:variable.id,name:variable.name,type:'bool'},valueExpression:{type:'not',valueType:'Boolean',operand:reference}}); }
    case 'nv_proc_break': return 'break;';
    case 'nv_proc_continue': return 'continue;';
    default: throw Error('This statement cannot yet be inserted safely.');
  }
}
export function writeProcedureStructure(source,workspace) {
  const parsed=recognizeArduinoProcedures(source,{variables:workspace.nvModelProvider?.().variables || []}); if (parsed.errors.length) throw Error(parsed.errors.join(' '));
  const roots=workspace.getTopBlocks(false).filter(b=>['nv_proc_setup','nv_proc_loop'].includes(b.type));
  if (roots.length!==2 || new Set(roots.map(b=>b.type)).size!==2) throw Error('Exactly one Setup and one Loop block are required.');
  const changes=[], nl=source.includes('\r\n')?'\r\n':'\n', seen=new Set(); let needsWifiInclude=false;
  const range=n=>`${n.start}:${n.end}`;
  const chainOf=(block,input)=>{ const result=[]; for(let child=block.getInputTargetBlock(input);child;child=child.getNextBlock()) result.push(child); return result; };
  const containsComment=text=>/\/\*|\/\//.test(text);
  function body(nodes,start,end,chain,depth,loopDepth=0) {
    const old=nodes.map(range).join(','), now=chain.map(block=>{const node=data(block).procedure;return node?range(node):'new';}).join(',');
    const oldOpaque=nodes.filter(node=>['opaque','declaration','textAppend','textAssign'].includes(node.type)).map(range).join(',');
    const newOpaque=chain.map(block=>data(block).procedure).filter(node=>['opaque','declaration','textAppend','textAssign'].includes(node?.type)).map(range).join(',');
    if (oldOpaque!==newOpaque) throw Error('An unsupported C++ statement cannot be removed or moved graphically.');
    const rendered=chain.map(block=>statement(block,depth,loopDepth));
    if (old===now) {
      let result=source.slice(start,end);
      for (let i=nodes.length-1;i>=0;i--) result=result.slice(0,nodes[i].start-start)+rendered[i]+result.slice(nodes[i].end-start);
      return result;
    }
    // Pure insertions can keep every original gap, including adjacent comments.
    // Moves and deletions involving comments remain ambiguous and are refused.
    const oldKeys=new Set(nodes.map(range)), anchored=chain.filter(block=>oldKeys.has(range(data(block).procedure || {})));
    // Removing a statement must retain the protected generated setup hook.
    // Preserve every original gap in place, and continue to reject ambiguous
    // handwritten comments rather than guessing which statement owns them.
    const kept=new Set(anchored.map(block=>range(data(block).procedure)));
    const orderedSubset=anchored.length===chain.length && anchored.map(block=>range(data(block).procedure)).join(',')===nodes.filter(node=>kept.has(range(node))).map(range).join(',');
    const withoutHook=source.slice(start,end).replace(/^[ \t]*\/\/ @nv-fw-hook (?:begin|end)[ \t]*\r?$/gm,'');
    if (orderedSubset && anchored.length<nodes.length && !containsComment(withoutHook)) {
      let result=source.slice(start,end), index=new Map(chain.map((block,i)=>[range(data(block).procedure),i]));
      for (let i=nodes.length-1;i>=0;i--) {
        const node=nodes[i], mapped=index.get(range(node));
        result=result.slice(0,node.start-start)+(mapped===undefined?'':rendered[mapped])+result.slice(node.end-start);
      }
      return result;
    }
    if (nodes.length && anchored.map(block=>range(data(block).procedure)).join(',')===old &&
        chain.filter(block=>!oldKeys.has(range(data(block).procedure || {}))).every(block=>!data(block).procedure)) {
      let result='',cursor=start,pending=[];
      for (let i=0;i<chain.length;i++) {
        const node=data(chain[i]).procedure;
        if (!node) { pending.push(rendered[i]); continue; }
        const gap=source.slice(cursor,node.start); result+=gap;
        if (pending.length) {
          const prior=source.slice(source.lastIndexOf('\n',node.start-1)+1,node.start);
          const indent=/^\s*$/.test(prior)?prior:'  '.repeat(depth);
          if (!gap || !/\s$/.test(gap)) result+=nl+indent;
          result+=pending.join(nl+indent)+nl+indent; pending=[];
        }
        result+=rendered[i]; cursor=node.end;
      }
      const suffix=source.slice(cursor,end); result+=suffix;
      if (pending.length) {
        const trailing=suffix.match(/(?:\r?\n)([ \t]*)$/), indent='  '.repeat(depth);
        if (!trailing) result+=nl+indent;
        else result+=indent.startsWith(trailing[1])?indent.slice(trailing[1].length):indent;
        result+=pending.join(nl+indent)+nl+(trailing ? trailing[1] : '  '.repeat(Math.max(0,depth-1)));
      }
      return result;
    }
    let cursor=start;
    for (const node of nodes) { if (containsComment(source.slice(cursor,node.start))) throw Error('Comments between statements prevent this structural edit.'); cursor=node.end; }
    if (containsComment(source.slice(cursor,end))) throw Error('Comments between statements prevent this structural edit.');
    return rendered.length ? nl+rendered.map(text=>'  '.repeat(depth)+text).join(nl)+nl+'  '.repeat(Math.max(0,depth-1)) : '';
  }
  function statement(block,depth,loopDepth) {
    const original=data(block).procedure;
    if (original) {
      const key=range(original); if (seen.has(key) || source.slice(original.start,original.end)!==original.raw) throw Error('The source changed or a source-backed block was duplicated.'); seen.add(key);
    }
    if (block.type==='nv_proc_wifi_begin') needsWifiInclude=true;
    if (['nv_proc_break','nv_proc_continue'].includes(block.type) && !loopDepth) throw Error('Break and continue must be inside a loop.');
    if (!['nv_proc_while','nv_proc_if','nv_proc_if_else','nv_proc_repeat'].includes(block.type)) return renderStatement(block);
    const repeat=block.type==='nv_proc_repeat', condition=repeat?null:expressionFromBlock(block.getInputTargetBlock('CONDITION'));
    if (condition && condition.valueType!=='Boolean') throw Error('A Boolean condition is required.');
    const renderedCondition=repeat?'':renderArduinoExpression(condition), nestedLoop=loopDepth+(repeat || block.type==='nv_proc_while'?1:0);
    if (renderedCondition.includes('WiFi.status()') || renderedCondition.includes('WL_CONNECTED') || renderedCondition.includes('WL_DISCONNECTED')) needsWifiInclude=true;
    if (!original) {
      const primary=body([],0,0,chainOf(block,'DO'),depth+1,nestedLoop);
      const otherwise=block.type==='nv_proc_if_else' ? ` else {${body([],0,0,chainOf(block,'ELSE'),depth+1,nestedLoop)}}` : '';
      if (repeat) return `for (unsigned long nv_repeat = 0; nv_repeat < ${literal(block,'COUNT','number')}; nv_repeat++) {${primary}}`;
      return `${block.type==='nv_proc_while'?'while':'if'} (${renderedCondition}) {${primary}}${otherwise}`;
    }
    const edits=[];
    if (!repeat && renderedCondition!==renderArduinoExpression(original.expression)) edits.push({start:original.conditionStart,end:original.conditionEnd,text:renderedCondition});
    const primary=body(original.body,original.bodyOpen,original.bodyClose,chainOf(block,'DO'),depth+1,nestedLoop);
    if (primary!==source.slice(original.bodyOpen,original.bodyClose)) edits.push({start:original.bodyOpen,end:original.bodyClose,text:primary});
    if (original.elseBody!==null) {
      const alternative=chainOf(block,'ELSE');
      if (original.elseIf && (alternative.length!==1 || range(data(alternative[0]).procedure || {})!==range(original.elseBody[0]))) throw Error('Keep the existing else-if branch in place; edit its contents or use source to restructure it.');
      const otherwise=body(original.elseBody,original.elseOpen,original.elseClose,alternative,depth+1,nestedLoop);
      if (otherwise!==source.slice(original.elseOpen,original.elseClose)) edits.push({start:original.elseOpen,end:original.elseClose,text:otherwise});
    }
    let result=original.raw;
    for (const edit of edits.sort((a,b)=>b.start-a.start)) result=result.slice(0,edit.start-original.start)+edit.text+result.slice(edit.end-original.start);
    return result;
  }
  for (const root of roots) {
    const name=root.type==='nv_proc_setup'?'setup':'loop', fn=parsed.functions[name], chain=chainOf(root,'DO');
    const rendered=body(fn?.statements || [],fn?.open || 0,fn?.close || 0,chain,1);
    if (fn) { if (source.slice(fn.open,fn.close)!==rendered) changes.push({start:fn.open,end:fn.close,text:rendered}); }
    else if (chain.length) changes.push({start:source.length,end:source.length,text:`${source && !/[\r\n]$/.test(source)?nl:''}void ${name}() {${rendered}}${nl}`});
  }
  function checkOpaque(nodes) {
    for (const node of nodes) {
      if (['opaque','declaration','textAppend','textAssign'].includes(node.type) && !seen.has(range(node))) throw Error('An unsupported C++ statement cannot be removed graphically.');
      if (!['opaque','declaration','textAppend','textAssign'].includes(node.type)) { if (node.body) checkOpaque(node.body); if (node.elseBody) checkOpaque(node.elseBody); }
    }
  }
  for (const fn of Object.values(parsed.functions)) checkOpaque(fn.statements);
  if (changes.length) for (const name of ['setup','loop']) {
    if (!parsed.functions[name] && !changes.some(change => change.start===source.length && change.text.includes(`void ${name}()`))) {
      const nl=source.includes('\r\n')?'\r\n':'\n';
      changes.push({start:source.length,end:source.length,text:`${source && !/[\r\n]$/.test(source)?nl:''}void ${name}() {}${nl}`});
    }
  }
  if (changes.length && needsWifiInclude && !lexArduinoSource(source).directives.some(line=>/^\s*#\s*include\s*[<"]WiFi\.h[>"]/.test(line))) {
    const at=source.startsWith('\ufeff')?1:0, nl=source.includes('\r\n')?'\r\n':'\n';
    changes.push({start:at,end:at,text:`#include <WiFi.h>${nl}`});
  }
  changes.sort((a,b)=>b.start-a.start); let result=source;
  for (const c of changes) result=result.slice(0,c.start)+c.text+result.slice(c.end);
  return result;
}
