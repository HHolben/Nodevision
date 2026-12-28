// Common typed statements for source-backed procedures, recursive events and
// projected legacy graph actions. Loading never rewrites the document.
import { evaluateArduinoExpression, renderArduinoExpression } from './ArduinoExpressions.mjs';
import { lexArduinoSource } from './ArduinoWebResources.mjs';

export function graphActionStatement(model, block) {
  if (!block || !['toggleBoolean', 'setVariable', 'digitalWrite'].includes(block.type)) return null;
  const variableExpression = id => {
    const variable = model.variables.find(item => item.id === id && (item.type || 'bool') === 'bool');
    if (!variable) throw Error('A compatible Boolean variable is required.');
    return { type:'variable', valueType:'Boolean', id:variable.id, name:variable.name };
  };
  const inputExpression = () => {
    const edge = model.connections.find(item => item.to === block.id && item.toPort === 'value');
    const producer = model.blocks.find(item => item.id === edge?.from);
    if (!producer || !['readVariable', 'variableChanged'].includes(producer.type)) throw Error('A supported Boolean value connection is required.');
    return variableExpression(producer.variable);
  };
  if (block.type === 'digitalWrite') {
    const pin = model.pins.find(item => item.name === block.pin && item.direction === 'output');
    if (!pin) throw Error('Digital Write needs a named output pin.');
    return { type:'digitalWrite', args:[{text:String(pin.gpio)}], valueExpression:inputExpression(), graphId:block.id, pinName:pin.name };
  }
  const reference = variableExpression(block.variable);
  return { type:'setVariable', target:{id:reference.id,name:reference.name,type:'bool'},
    valueExpression:block.type === 'toggleBoolean' ? {type:'not',valueType:'Boolean',operand:reference} : inputExpression(), graphId:block.id };
}

// The same evaluator is used for either kind of entry point. The caller owns
// event scheduling, GPIO observation and the lifetime of the variable store.
export function executeSharedStatement(statement, context) {
  if (!statement) return false;
  const args=statement.args || [];
  switch (statement.type) {
    case 'compoundAssignment': {
      const current=context.getVariable(statement.target.id),right=evaluateArduinoExpression(statement.valueExpression,{time:context.time || 0,wifi:context.wifi,variable:context.getVariable});
      if(!Number.isInteger(current)||!Number.isInteger(right))throw Error('A numeric variable and value are required.');
      const a=current>>>0,b=right>>>0;if((statement.operator==='/'||statement.operator==='%')&&b===0)throw Error('Division by zero cannot be simulated.');
      const result=statement.operator==='+'?a+b:statement.operator==='-'?a-b:statement.operator==='*'?Math.imul(a,b):statement.operator==='/'?Math.trunc(a/b):statement.operator==='%'?a%b:NaN;
      if(!Number.isFinite(result))throw Error('Unsupported compound assignment.');context.setVariable(statement.target.id,result>>>0);return true;
    }
    case 'setVariable': case 'digitalWrite': {
      const value=evaluateArduinoExpression(statement.valueExpression, {
        time:context.time || 0, wifi:context.wifi, variable:context.getVariable,
      });
      if (statement.type==='setVariable') context.setVariable(statement.target.id,value);
      else context.digitalWrite(Number(args[0].text),Boolean(value));
      return true;
    }
    case 'pinMode': context.pinMode(Number(args[0].text),args[1].text); return true;
    case 'delay': context.delay(Number(args[0].text)); return true;
    case 'delayMicroseconds': context.delay(Number(args[0].text)/1000); return true;
    case 'serialBegin': context.serialBegin(Number(args[0].text)); return true;
    case 'serialPrint': case 'serialPrintln': {
      let value=args[0].text;
      if (value.startsWith('"')) { try { value=JSON.parse(value); } catch { context.warning('A serial string could not be simulated.'); return true; } }
      else if (value.startsWith("'")) {const parsed=lexArduinoSource(value),token=parsed.tokens[0];if(token?.type!=='character'||parsed.warnings.length){context.warning('A serial character could not be simulated.');return true;}value=token.value;}
      context.serialWrite(value,statement.type==='serialPrintln'); return true;
    }
    case 'wifiBegin': context.wifiBegin(); return true;
    case 'webBegin': context.webBegin(statement.server); return true;
    case 'webHandle': context.webHandle(statement.server); return true;
    default: return false;
  }
}

// Advance one instruction of a recursive statement sequence. Both event
// dispatch and Setup/Loop can schedule these frames; the caller supplies time,
// side effects and its own cooperative budget.
export function hasArduinoFrameWork(stack) {
  while (stack.length && stack.at(-1).index>=stack.at(-1).nodes.length) {
    const done=stack.at(-1);
    if (done.loopKind==='repeat' && done.remaining>1 && done.nodes.length) { done.remaining--; done.index=0; break; }
    stack.pop();
  }
  return stack.length>0;
}

export function stepArduinoFrames(stack, context) {
  if (!hasArduinoFrameWork(stack)) return false;
  const frame=stack.at(-1), node=frame.nodes[frame.index], args=node.args || [];
  context.enter?.(node);
  const value=expression=>evaluateArduinoExpression(expression,{time:context.time || 0,wifi:context.wifi,variable:context.getVariable});
  if (node.type==='while') {
    if (value(node.expression)) stack.push({nodes:node.body,index:0,loopKind:'while',parent:frame}); else frame.index++;
    return true;
  }
  if (node.type==='if') {
    frame.index++; const selected=value(node.expression)?node.body:node.elseBody;
    if (selected) stack.push({nodes:selected,index:0}); return true;
  }
  if (node.type==='repeat') {
    frame.index++; const count=Number(args[0].text);
    if (count>0 && node.body.length) stack.push({nodes:node.body,index:0,loopKind:'repeat',remaining:count});
    return true;
  }
  frame.index++;
  if (node.type==='break' || node.type==='continue') {
    let index=stack.length-1; while (index>=0 && !stack[index].loopKind) index--;
    if (index<0) { context.warning(`${node.type} outside a loop was not simulated.`); return true; }
    const loopFrame=stack[index];
    if (node.type==='break') { stack.splice(index); if (loopFrame.loopKind==='while') loopFrame.parent.index++; }
    else if (loopFrame.loopKind==='while') stack.splice(index);
    else { stack.splice(index+1); loopFrame.index=loopFrame.nodes.length; }
    return true;
  }
  if (['setVariable','compoundAssignment'].includes(node.type) && context.skipAssignment?.(node)) return true;
  const typed=node.type==='digitalWrite' && !node.valueExpression
    ? {...node,valueExpression:{type:'boolean',valueType:'Boolean',value:args[1].text==='HIGH'}} : node;
  if (!executeSharedStatement(typed,context)) context.unsupported(node);
  return true;
}

// Both projections use this emitter; the legacy graph keeps its explicit
// HIGH/LOW spelling so existing generated-controller output remains stable.
export function renderSharedDigitalWrite(statement, { explicitLevels = false } = {}) {
  if (statement?.type !== 'digitalWrite' || statement.valueExpression?.valueType !== 'Boolean' || !/^(?:0|[1-9]\d*)$/.test(statement.args?.[0]?.text || '')) throw Error('A typed digital write is required.');
  const expression=statement.valueExpression;
  const value=expression.type === 'boolean' ? (expression.value ? 'HIGH' : 'LOW') : renderArduinoExpression(expression);
  return `digitalWrite(${statement.args[0].text}, ${explicitLevels && expression.type !== 'boolean' ? `${value} ? HIGH : LOW` : value});`;
}

// Render recognized executable statements. Source-backed edits can retain the
// original raw ranges; newly constructed instructions use this common emitter.
export function renderArduinoStatement(statement, {explicitLevels=false, depth=0, loopDepth=0} = {}) {
  const args=statement.args || [], arg=i=>args[i]?.text;
  const number=i=>{const value=arg(i);if (!/^(?:0|[1-9]\d{0,6})$/.test(value || '')) throw Error('A supported non-negative integer is required.');return value;};
  const text=i=>{const value=arg(i);if (!/^"(?:[^"\\\r\n]|\\["\\nrt])*"$/.test(value || '')) throw Error('A supported text literal is required.');return value;};
  const serialValue=i=>/^(?:0|[1-9]\d{0,6})$/.test(arg(i) || '') ? number(i) : /^'(?:[\x20-\x26\x28-\x5b\x5d-\x7e]|\\['"\\nrt])'$/.test(arg(i) || '') ? arg(i) : text(i);
  const identifier=value=>{if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value || '')) throw Error('A valid Arduino identifier is required.');return value;};
  const body=(nodes,nestedLoop)=>nodes.length ? '\n'+nodes.map(node=>'  '.repeat(depth+1)+renderArduinoStatement(node,{explicitLevels,depth:depth+1,loopDepth:nestedLoop})).join('\n')+'\n'+'  '.repeat(depth) : '';
  switch(statement.type) {
    case 'digitalWrite': return renderSharedDigitalWrite(statement,{explicitLevels});
    case 'setVariable': {
      const target=statement.target, expected=target?.type==='uint32'?'Number':'Boolean';
      if (statement.valueExpression?.valueType!==expected) throw Error('This value is incompatible with its destination.');
      return `${identifier(target?.name)} = ${renderArduinoExpression(statement.valueExpression)};`;
    }
    case 'pinMode': if (!['INPUT','OUTPUT','INPUT_PULLUP'].includes(arg(1))) throw Error('An Arduino pin mode is required.'); return `pinMode(${number(0)}, ${arg(1)});`;
    case 'delay': return `delay(${number(0)});`;
    case 'delayMicroseconds': return `delayMicroseconds(${number(0)});`;
    case 'serialBegin': return `Serial.begin(${number(0)});`;
    case 'serialPrint': return `Serial.print(${serialValue(0)});`;
    case 'serialPrintln': return `Serial.println(${serialValue(0)});`;
    case 'wifiBegin': return `WiFi.begin(${text(0)}, ${text(1)}, ${number(2)});`;
    case 'webBegin': return `${identifier(statement.server)}.begin();`;
    case 'webHandle': return `${identifier(statement.server)}.handleClient();`;
    case 'if': case 'while': {
      if (statement.expression?.valueType!=='Boolean' || !Array.isArray(statement.body)) throw Error('A Boolean condition and statement body are required.');
      const nestedLoop=loopDepth+(statement.type==='while'?1:0);
      const primary=body(statement.body,nestedLoop);
      if (statement.type==='while') return `while (${renderArduinoExpression(statement.expression)}) {${primary}}`;
      if (statement.elseBody!==null && statement.elseBody!==undefined && !Array.isArray(statement.elseBody)) throw Error('An else body must be a statement sequence.');
      return `if (${renderArduinoExpression(statement.expression)}) {${primary}}`+(statement.elseBody==null?'':` else {${body(statement.elseBody,loopDepth)}}`);
    }
    case 'repeat': if (!Array.isArray(statement.body)) throw Error('A repeat body is required.'); return `for (unsigned long nv_repeat = 0; nv_repeat < ${number(0)}; nv_repeat++) {${body(statement.body,loopDepth+1)}}`;
    case 'break': case 'continue': if (!loopDepth) throw Error('Break and continue must be inside a loop.'); return `${statement.type};`;
    default: throw Error('This statement cannot yet be generated safely.');
  }
}
