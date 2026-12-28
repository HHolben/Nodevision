// Conservative, non-evaluating projection of ordinary Arduino entry points.
// Source ranges refer to the shared source buffer, not generated Blockly serialization.
import { lexArduinoSource, maskArduinoStringLiterals } from './ArduinoWebResources.mjs';
import { parseArduinoExpression } from './ArduinoExpressions.mjs';

const v = (t, i) => t[i]?.value;
function close(t, start, limit = t.length) {
  const pairs = { '(':')', '[':']', '{':'}' }, stack = [];
  for (let i=start; i<limit; i++) {
    if (t[i].type !== 'punct') continue;
    const value=v(t,i);
    if (pairs[value]) stack.push(pairs[value]);
    else if ([')',']','}'].includes(value)) { if (stack.pop() !== value) return -1; if (!stack.length) return i; }
  }
  return -1;
}
function argumentsOf(t, start, end, source) {
  const ranges=[]; let begin=start;
  for (let i=start; i<end; i++) {
    if (['(','[','{'].includes(v(t,i))) { i=close(t,i,end); if (i<0) return null; }
    else if (v(t,i)===',') { if (begin===i) return null; ranges.push({ start:t[begin].start,end:t[i-1].end }); begin=i+1; }
  }
  if (begin<end) ranges.push({ start:t[begin].start,end:t[end-1].end });
  return ranges.map(range => ({ ...range, text:source.slice(range.start,range.end) }));
}
const integer = s => /^(?:0|[1-9]\d{0,6})$/.test(s);
const stringLiteral = s => /^"(?:[^"\\\r\n]|\\["\\nrt])*"$/.test(s);
function statement(t, i, limit, source, variables) {
  const start=i;
  // Compound statements other than the explicitly supported while form are
  // source-only until their complete boundaries can be identified reliably.
  if (['switch','do','try'].includes(v(t,i))) return null;
  if (v(t,i)==='for' && v(t,i+1)==='(') {
    const endCond=close(t,i+1,limit), open=endCond+1;
    if (endCond<0 || v(t,open)!=='{') return null;
    const endBody=close(t,open,limit); if (endBody<0) return null;
    const header=source.slice(t[i+1].end,t[endCond].start);
    const repeat=header.match(/^\s*unsigned\s+long\s+nv_repeat\s*=\s*0\s*;\s*nv_repeat\s*<\s*(0|[1-9]\d{0,6})\s*;\s*nv_repeat\s*\+\+\s*$/);
    if (!repeat) return {node:{type:'opaque',start:t[start].start,end:t[endBody].end,raw:source.slice(t[start].start,t[endBody].end)},next:endBody+1};
    const body=parseStatements(t,open+1,endBody,source,variables); if (!body) return null;
    const position=t[i+1].end+header.lastIndexOf(repeat[1]);
    return {node:{type:'repeat',start:t[start].start,end:t[endBody].end,raw:source.slice(t[start].start,t[endBody].end),args:[{start:position,end:position+repeat[1].length,text:repeat[1]}],body,bodyOpen:t[open].end,bodyClose:t[endBody].start,elseBody:null},next:endBody+1};
  }
  if (['while','if'].includes(v(t,i)) && v(t,i+1)==='(') {
    const keyword=v(t,i);
    const endCond=close(t,i+1,limit), open=endCond+1;
    if (endCond<0 || v(t,open)!=='{') return null;
    const endBody=close(t,open,limit); if (endBody<0) return null;
    const conditionStart=t[i+1].end, conditionEnd=t[endCond].start;
    const condition=source.slice(conditionStart,conditionEnd), expression=parseArduinoExpression(condition,conditionStart,variables);
    const body=parseStatements(t,open+1,endBody,source,variables);
    if (!body) return null;
    let next=endBody+1, final=endBody, elseBody=null, elseOpen=null, elseClose=null;
    if (keyword==='if' && v(t,next)==='else') {
      if (v(t,next+1)!=='{') return null;
      const endElse=close(t,next+1,limit); if (endElse<0) return null;
      elseBody=parseStatements(t,next+2,endElse,source,variables); if (!elseBody) return null;
      elseOpen=t[next+1].end; elseClose=t[endElse].start; final=endElse; next=endElse+1;
    }
    const type=expression?.valueType==='Boolean' ? (keyword==='while' ? 'while' : 'if') : 'opaque';
    return { node:{ type,start:t[start].start,end:t[final].end,raw:source.slice(t[start].start,t[final].end),body,
      bodyOpen:t[open].end,bodyClose:t[endBody].start,elseBody,elseOpen,elseClose,
      condition,conditionStart,conditionEnd,expression },next };
  }
  let end=i;
  while (end<limit && v(t,end)!==';') {
    if (v(t,end)==='{') return null;
    if (['(','[','{'].includes(v(t,end))) { const n=close(t,end,limit); if (n<0) return null; end=n; }
    else if ([')',']','}'].includes(v(t,end))) return null;
    end++;
  }
  if (end>=limit) return null;
  const node={ type:'opaque',start:t[start].start,end:t[end].end,raw:source.slice(t[start].start,t[end].end) };
  if (end===start+1 && ['break','continue'].includes(v(t,start))) { node.type=v(t,start); node.args=[]; return {node,next:end+1}; }
  const target=variables.find(variable=>variable.name===v(t,start));
  if (target && v(t,start+1)==='=' && t[start+2] && start+2<end) {
    const valueStart=t[start+2].start,valueEnd=t[end].start,valueText=source.slice(valueStart,valueEnd);
    const expression=parseArduinoExpression(valueText,valueStart,variables), expected=target.type==='uint32'?'Number':'Boolean';
    if (expression?.valueType===expected) {
      node.type='setVariable';node.target={id:target.id,name:target.name,type:target.type || 'bool',start:t[start].start,end:t[start].end};
      node.valueExpression=expression;node.valueStart=valueStart;node.valueEnd=valueEnd;node.valueText=valueText;node.args=[];
      return {node,next:end+1};
    }
  }
  let name, open;
  if (t[i]?.type==='id' && v(t,i+1)==='(') { name=v(t,i); open=i+1; }
  else if (t[i]?.type==='id' && v(t,i+1)==='.' && t[i+2]?.type==='id' && v(t,i+3)==='(') { name=v(t,i)+'.'+v(t,i+2); open=i+3; }
  if (open!==undefined && close(t,open,end)===end-1) {
    const args=argumentsOf(t,open+1,end-1,source);
    if (args) {
      const a=args.map(x=>x.text);
      if (name==='pinMode' && a.length===2 && integer(a[0]) && ['INPUT','OUTPUT','INPUT_PULLUP'].includes(a[1])) node.type='pinMode';
      else if (name==='digitalWrite' && a.length===2 && integer(a[0])) {
        const expression=parseArduinoExpression(a[1],args[1].start,variables);
        if (expression?.valueType==='Boolean') { node.type='digitalWrite'; node.valueExpression=expression; }
      }
      else if (name==='delay' && a.length===1 && integer(a[0])) node.type='delay';
      else if (name==='delayMicroseconds' && a.length===1 && integer(a[0])) node.type='delayMicroseconds';
      else if (name==='Serial.begin' && a.length===1 && integer(a[0])) node.type='serialBegin';
      else if (['Serial.print','Serial.println'].includes(name) && a.length===1 && (integer(a[0]) || stringLiteral(a[0]))) node.type=name==='Serial.print' ? 'serialPrint' : 'serialPrintln';
      else if (name==='WiFi.begin' && a.length===3 && stringLiteral(a[0]) && stringLiteral(a[1]) && integer(a[2])) node.type='wifiBegin';
      if (node.type!=='opaque') node.args=args;
    }
  }
  return {node,next:end+1};
}
function parseStatements(t, start, end, source, variables) {
  const result=[];
  for (let i=start; i<end;) { const parsed=statement(t,i,end,source,variables); if (!parsed) return null; result.push(parsed.node); i=parsed.next; }
  return result;
}
export function recognizeArduinoProcedures(source, {variables=[]} = {}) {
  // The protected setup hook is deployment infrastructure, not a movable
  // handwritten statement. Mask it at equal length so source ranges remain
  // valid and ordinary statement stacks cannot accidentally drag the hook.
  const hook=/^[ \t]*\/\/ @nv-fw-hook begin\r?\n[ \t]*nv_fw_begin\(\);\r?\n[ \t]*\/\/ @nv-fw-hook end(?=\r?$)/gm;
  let projection=source;
  for (const match of [...maskArduinoStringLiterals(source).matchAll(hook)].reverse()) projection=projection.slice(0,match.index)+projection.slice(match.index,match.index+match[0].length).replace(/[^\r\n]/g,' ')+projection.slice(match.index+match[0].length);
  const {tokens:t,warnings,conditional,directives}=lexArduinoSource(projection), functions={}, errors=[...warnings], servers=new Set();
  if (conditional) errors.push('Conditional preprocessing prevents safe graphical editing of setup and loop.');
  if (directives.some(line => /^\s*#\s*(?:define|undef)\s+(?:setup|loop|pinMode|digitalWrite|delay|delayMicroseconds|millis|micros|Serial|WiFi|WebServer|WL_CONNECTED|WL_DISCONNECTED|nv_repeat|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|true|false)\b/.test(line) || variables.some(variable=>new RegExp(`^\\s*#\\s*(?:define|undef)\\s+${variable.name}\\b`).test(line)))) errors.push('A macro changes a recognized Arduino name; graphical editing is disabled.');
  let depth=0;
  for (let i=0;i<t.length;i++) {
    if (depth===0 && v(t,i)==='WebServer' && t[i+1]?.type==='id' && ['(',';'].includes(v(t,i+2))) servers.add(v(t,i+1));
    if (depth===0 && v(t,i)==='void' && ['setup','loop'].includes(v(t,i+1)) && !(v(t,i+2)==='(' && v(t,i+3)===')' && (v(t,i+4)==='{' || v(t,i+4)===';'))) {
      errors.push(`Cannot safely identify the ${v(t,i+1)} declaration.`);
    }
    if (depth===0 && ['setup','loop'].includes(v(t,i)) && v(t,i+1)==='(' && v(t,i-1)!=='void' && v(t,i-1)!=='.') errors.push(`Unsupported ${v(t,i)} declaration or call at global scope.`);
    if (depth===0 && v(t,i)==='void' && ['setup','loop'].includes(v(t,i+1)) && v(t,i+2)==='(' && v(t,i+3)===')' && v(t,i+4)==='{') {
      const name=v(t,i+1), end=close(t,i+4); if (end<0) { errors.push(`Incomplete ${name} function.`); break; }
      if (functions[name]) errors.push(`More than one ${name} function is present.`);
      const statements=parseStatements(t,i+5,end,source,variables);
      if (!statements) errors.push(`The ${name} body cannot be safely divided into statements.`);
      for (let j=i+5;j<end;j++) if (variables.some(variable=>variable.name===v(t,j)) && t[j-1]?.type==='id' && !['return'].includes(v(t,j-1))) errors.push(`A local declaration may shadow a document variable in ${name}.`);
      functions[name]={ name,start:t[i].start,open:t[i+4].end,close:t[end].start,end:t[end].end,statements:statements || [] };
      i=end; continue;
    }
    if (v(t,i)==='{') depth++;
    else if (v(t,i)==='}') { depth--; if (depth<0) { errors.push('Unbalanced C++ braces.'); break; } }
  }
  if (depth!==0) errors.push('Unbalanced C++ braces.');
  function markWebCalls(nodes) {
    for (const node of nodes) {
      if (node.type==='opaque') {
        const call=node.raw.match(/^([A-Za-z_]\w*)\s*\.\s*(begin|handleClient)\s*\(\s*\)\s*;$/);
        if (call && servers.has(call[1])) { node.type=call[2]==='begin'?'webBegin':'webHandle'; node.server=call[1]; node.args=[]; }
      } else { if (node.body) markWebCalls(node.body); if (node.elseBody) markWebCalls(node.elseBody); }
    }
  }
  for (const fn of Object.values(functions)) markWebCalls(fn.statements);
  return { functions, webServers:[...servers], errors:[...new Set(errors)] };
}
export function replaceArduinoRange(source, range, text) {
  if (!range || source.slice(range.start,range.end)!==range.text) throw Error('The source changed; reopen the block edit.');
  return source.slice(0,range.start)+text+source.slice(range.end);
}
