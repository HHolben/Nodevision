import { replaceLiteralRange, replaceLiteralFragmentsRange } from './ArduinoLiteralMapping.mjs';
// A bounded, non-executing projection of a deliberately small C++ String
// assembly idiom. Unsupported mutations stop the projection; source stays
// authoritative and no networking, JavaScript, or arbitrary C++ is run.
import {lexArduinoSource} from './ArduinoWebResources.mjs';

const escapeHtml=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const value=(t,i)=>t[i]?.type==='punct'||t[i]?.type==='id'?t[i].value:undefined;
function closing(t,start,limit=t.length) {
  const pairs={'(':')','[':']','{':'}'},stack=[];
  for(let i=start;i<limit;i++)if(t[i].type==='punct') {
    const c=value(t,i);if(pairs[c])stack.push(pairs[c]);
    else if([')',']','}'].includes(c)){if(stack.pop()!==c)return -1;if(!stack.length)return i;}
  }
  return -1;
}
function expression(t,start,end,source) {
  const parts=[];let expectValue=true;
  for(let i=start;i<end;i++) {
    const token=t[i];
    if(token.type==='string' && token.supported && (expectValue || t[i-1]?.type==='string')) {parts.push({kind:'static',text:token.value,start:token.start,end:token.end,raw:source.slice(token.start,token.end),rawString:token.raw,delimiter:token.delimiter});expectValue=false;}
    else if(token.type==='id' && expectValue) {parts.push({kind:'dynamic',name:token.value,start:token.start,end:token.end});expectValue=false;}
    else if(value(t,i)==='+' && !expectValue) expectValue=true;
    else return null;
  }
  return parts.length&&!expectValue?parts:null;
}
// Retain independently recognizable pieces of an unsupported output expression.
// Only literal subranges can be changed; inferred expressions are never written back.
function partialExpression(t,start,end,source) {
  const parts=[]; let begin=start;
  for(let i=start;i<=end;i++) {
    if(i<end && ['(','[','{'].includes(value(t,i))) { const finish=closing(t,i,end); if(finish<0) return [{kind:'unknown'}]; i=finish; continue; }
    if(i===end || value(t,i)==='+') {
      parts.push(...(expression(t,begin,i,source) || [{kind:'unknown'}]));begin=i+1;
    }
  }
  return parts;
}
function statements(t,start,end,source,name,depth=0,output=false) {
  if(depth>64)return {nodes:[],complete:false,unsafeAll:true};
  const nodes=[];let i=start,complete=true,unsafeAll=false;
  while(i<end) {
    if(value(t,i)==='for' && value(t,i+1)==='(') {
      const conditionEnd=closing(t,i+1,end),open=conditionEnd+1,bodyEnd=value(t,open)==='{'?closing(t,open,end):-1;
      if(conditionEnd<0||bodyEnd<0){complete=false;unsafeAll=true;break;}
      const header=source.slice(t[i+1].end,t[conditionEnd].start);
      const loop=header.match(/^\s*(?:int|unsigned(?:\s+int)?)\s+([A-Za-z_]\w*)\s*=\s*0\s*;\s*\1\s*<\s*(\d{1,2})\s*;\s*(?:\1\s*\+\+|\+\+\s*\1)\s*$/);
      if(!loop || Number(loop[2])>32 || t.slice(open+1,bodyEnd).some(token=>token.type==='id'&&token.value===loop?.[1])) {complete=false;if(!output && t.slice(open+1,bodyEnd).some(token=>token.type==='id'&&token.value===name))unsafeAll=true;i=bodyEnd+1;continue;}
      const body=statements(t,open+1,bodyEnd,source,name,depth+1,output);nodes.push({kind:'repeat',count:Number(loop[2]),body:body.nodes,start:t[i].start,end:t[bodyEnd].end});complete&&=body.complete;unsafeAll||=body.unsafeAll;i=bodyEnd+1;continue;
    }
    if(value(t,i)==='if' && value(t,i+1)==='(') {
      const conditionEnd=closing(t,i+1,end),open=conditionEnd+1,bodyEnd=value(t,open)==='{'?closing(t,open,end):-1;
      if(conditionEnd<0 || bodyEnd<0) {complete=false;unsafeAll=true;break;}
      const condition=t.slice(i+2,conditionEnd),negated=condition.length===2&&value(condition,0)==='!',test=condition[negated?1:0];
      const simple=condition.length===(negated?2:1)&&test?.type==='id';
      if(!simple) complete=false;
      const yes=statements(t,open+1,bodyEnd,source,name,depth+1,output);let no={nodes:[],complete:true,unsafeAll:false},next=bodyEnd+1;
      if(value(t,next)==='else' && value(t,next+1)==='{') {const finish=closing(t,next+1,end);if(finish<0){complete=false;unsafeAll=true;break;}no=statements(t,next+2,finish,source,name,depth+1,output);next=finish+1;}
      else if(value(t,next)==='else'){complete=false;unsafeAll=true;break;}
      nodes.push({kind:'conditional',name:simple?test.value:`Condition at line ${source.slice(0,t[i].start).split('\n').length} (condition ${i})`,negated:simple&&negated,then:yes.nodes,otherwise:no.nodes,start:t[i].start,end:t[next-1].end});complete&&=yes.complete&&no.complete;unsafeAll||=yes.unsafeAll||no.unsafeAll;i=next;continue;
    }
    let finish=i;while(finish<end && value(t,finish)!==';' && value(t,finish)!=='{') {if(['(','['].includes(value(t,finish))) {const close=closing(t,finish,end);if(close<0){finish=end;break;}finish=close;}finish++;}
    if(finish>=end){if(t.slice(i,end).some(token=>token.type==='id'&&token.value===name)){complete=false;unsafeAll=true;}break;}
    if(value(t,finish)==='{') {const close=closing(t,finish,end);if(close<0){complete=false;unsafeAll=true;break;}complete=false;if(!output && t.slice(i,close).some(token=>token.type==='id'&&token.value===name))unsafeAll=true;i=close+1;continue;}
    if(value(t,i)==='return') {if (output) { if (depth>0 || i+1!==finish) complete=false; } else if(depth>0 || value(t,i+1)!==name || i+2!==finish)complete=false;break;}
    if(['break','continue','throw','goto','co_return'].includes(value(t,i))){complete=false;break;}
    if(output && value(t,i)===name && value(t,i+1)==='.' && ['print','println'].includes(value(t,i+2)) && value(t,i+3)==='(' && closing(t,i+3,end)===finish-1) {
      const parts=i+4===finish-1 && value(t,i+2)==='println' ? [] : expression(t,i+4,finish-1,source);
      if(parts) nodes.push(...parts); else { nodes.push(...partialExpression(t,i+4,finish-1,source)); complete=false;if(t.slice(i+4,finish-1).some(token=>token.type==='id'&&token.value===name))unsafeAll=true; }
      if(value(t,i+2)==='println') nodes.push({kind:'synthetic',text:'\n'});
    } else if(!output && value(t,i)===name && value(t,i+1)==='+' && value(t,i+2)==='=' && t[i+1].end===t[i+2].start) {
      const parts=expression(t,i+3,finish,source);if(!parts){complete=false;if(t.slice(i+3,finish).some(token=>token.type==='id'&&token.value===name))unsafeAll=true;nodes.push(...partialExpression(t,i+3,finish,source));}else nodes.push(...parts);
    } else if(!output && value(t,i)===name && value(t,i+1)==='=' && value(t,i+2)===name && value(t,i+3)==='+') {
      const parts=expression(t,i+4,finish,source);if(!parts){complete=false;if(t.slice(i+4,finish).some(token=>token.type==='id'&&token.value===name))unsafeAll=true;nodes.push(...partialExpression(t,i+4,finish,source));}else nodes.push(...parts);
    } else if(!output && value(t,i)===name && value(t,i+1)==='=') {
      // Reassignment after construction changes earlier output and is not an append.
      complete=false;unsafeAll=true;
    } else if(t.slice(i,finish).some(token=>token.type==='id'&&token.value===name)) {complete=false;unsafeAll=true;}
    i=finish+1;
  }
  return {nodes,complete,unsafeAll};
}
export function recognizeDynamicArduinoPages(source) {
  if(typeof source!=='string'||source.length>1_000_000)return [];
  const {tokens:t,warnings,conditional}=lexArduinoSource(source),pages=[],stack=[];let candidates=0;
  if(t.length>50000)return [];
  for(let i=0;i<t.length;i++) {
    if(value(t,i)==='{')stack.push(i);else if(value(t,i)==='}')stack.pop();
    if(value(t,i)!=='String'||t[i+1]?.type!=='id'||!['=',';'].includes(value(t,i+2))||!stack.length)continue;
    if(++candidates>128)break;
    const name=value(t,i+1),end=closing(t,stack.at(-1));if(end<0)continue;
    let semicolon=value(t,i+2)===';'?i+2:i+3;while(semicolon<end&&value(t,semicolon)!==';')semicolon++;
    if(semicolon===end)continue;
    const initial=value(t,i+2)===';'?[]:expression(t,i+3,semicolon,source);
    const rest=statements(t,semicolon+1,end,source,name),nodes=[...(initial || partialExpression(t,i+3,semicolon,source)),...rest.nodes];
    const literals=[];const collect=items=>{for(const node of items)if(node.kind==='static')literals.push(node.text);else if(node.kind==='conditional'){collect(node.then);collect(node.otherwise);}else if(node.kind==='repeat')collect(node.body);};collect(nodes);
    if(!/<(?:!doctype\s+html|html|head|body|h[1-6]|p|div)(?:\s|>)/i.test(literals.join('')))continue;
    pages.push({id:`${name}:${pages.filter(page=>page.name===name).length+1}`,name,nodes,complete:Boolean(initial)&&rest.complete&&!warnings.length&&!conditional, mappingSafe:!rest.unsafeAll&&!warnings.length&&!conditional});
    i=semicolon;
  }
  // Collect output calls within each function independently. The receiver is
  // only an association key; no server API or network behavior is assumed.
  let functionNumber=0;
  for(let i=0;i<t.length;i++) {
    if(value(t,i)!=='{' || value(t,i-1)!==')') continue;
    let start=i-1,depth=0;
    for(;start>=0;start--) { if(value(t,start)===')')depth++; else if(value(t,start)==='(' && --depth===0)break; }
    if(start<1 || t[start-1]?.type!=='id' || ['if','for','while','switch','catch'].includes(value(t,start-1)))continue;
    const end=closing(t,i);if(end<0)continue;
    const receivers=new Set();
    for(let j=i+1;j<end-3;j++) if(t[j].type==='id' && value(t,j+1)==='.' && ['print','println'].includes(value(t,j+2)) && value(t,j+3)==='(') receivers.add(value(t,j));
    const number=++functionNumber;
    for(const receiver of receivers) {
      const parsed=statements(t,i+1,end,source,receiver,0,true),literals=[];
      const collect=nodes=>{for(const node of nodes)if(node.kind==='static')literals.push(node.text);else if(node.kind==='conditional'){collect(node.then);collect(node.otherwise);}else if(node.kind==='repeat')collect(node.body);};collect(parsed.nodes);
      if(!/<(?:!doctype\s+html|html|head|body|h[1-6]|p|div)(?:\s|>)/i.test(literals.join('')))continue;
      pages.push({id:`print:${number}:${receiver}`,name:`${receiver} output`,nodes:parsed.nodes,complete:parsed.complete&&!warnings.length&&!conditional,mappingSafe:!parsed.unsafeAll&&!warnings.length&&!conditional});
    }
    i=end;
  }
  return pages;
}
export function renderDynamicArduinoPage(page,values={}) {
  let html='',steps=0;const fragments=[],variables=new Map();
  function visit(nodes,conditions=[]) {for(const node of nodes) {
    if(++steps>10000 || html.length>262144)throw Error('The assembled webpage exceeds the preview size limit.');
    if(node.kind==='static'){const start=html.length;html+=node.text;fragments.push({...node,virtualStart:start,virtualEnd:html.length,conditions});}
    else if(node.kind==='synthetic') html+=node.text;
    else if(node.kind==='unknown') html+='{{unsupported expression}}';
    else if(node.kind==='dynamic'){variables.set(node.name,variables.get(node.name)||'text');html+=escapeHtml(String(values[node.name]??`{{${node.name}}}`).slice(0,1024));}
    else if(node.kind==='repeat'){for(let i=0;i<node.count;i++)visit(node.body,conditions);}
    else {variables.set(node.name,'boolean');const state=Boolean(values[node.name]),take=node.negated?!state:state;visit(take?node.then:node.otherwise,[...conditions,{name:node.name,value:node.negated?!take:take}]);}
  }}
  // Expose controls in both branches, even when the branch is not visible.
  function collect(nodes){for(const n of nodes)if(n.kind==='dynamic')variables.set(n.name,variables.get(n.name)||'text');else if(n.kind==='conditional'){variables.set(n.name,'boolean');collect(n.then);collect(n.otherwise);}else if(n.kind==='repeat')collect(n.body);}
  collect(page.nodes);visit(page.nodes);
  if(html.length>262144)throw Error('The assembled webpage exceeds the preview size limit.');
  return {html,fragments,variables:[...variables].map(([name,type])=>({name,type}))};
}

// Map decoded C++ literal offsets back into that exact literal. Refuse obscure
// escapes rather than changing the spelling of unrelated source.
const htmlText=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function replaceDynamicArduinoRange(source,pageId,values,start,end,previous,next,anchor='') {
  if(typeof next!=='string'||next.length>262144||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(next))throw Error('The replacement contains unsupported characters or is too long.');
  if(source.length + next.length - Math.max(0,end-start) > 1_000_000)throw Error('This edit would exceed the supported dynamic source size.');
  const page=recognizeDynamicArduinoPages(source).find(item=>item.id===pageId);
  if(!page?.mappingSafe)throw Error('This page has an ambiguous source mutation or preprocessing; edit it in source.');
  const view=renderDynamicArduinoPage(page,values);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||view.html.slice(start,end)!==previous)throw Error('The dynamic preview changed; select the source element again.');
  if(start===end && (!anchor||!view.html.startsWith(anchor,start)))throw Error('The insertion point changed; select the page again.');
  if (start !== end) return replaceLiteralFragmentsRange(source, view.fragments, start, end, next);
  const fragment=view.fragments.find(item=>start>=item.virtualStart&&end<=item.virtualEnd&&(start!==end||start<item.virtualEnd));
  if(!fragment)throw Error('The selected text crosses dynamic fragments and cannot be edited safely.');
  if(view.fragments.filter(item=>item.start===fragment.start&&item.end===fragment.end).length!==1)throw Error('This source fragment is repeated; edit it in source to change every occurrence.');
  return replaceLiteralRange(source, fragment, start-fragment.virtualStart, end-fragment.virtualStart, next);
}
export function replaceDynamicArduinoText(source,pageId,values,previous,next) {
  const page=recognizeDynamicArduinoPages(source).find(item=>item.id===pageId);
  if(!page?.mappingSafe)throw Error('This page has an ambiguous source mutation or preprocessing; edit it in source.');
  const view=renderDynamicArduinoPage(page,values),old=htmlText(previous),at=view.html.indexOf(old);
  if(!old || at<0 || at!==view.html.lastIndexOf(old))throw Error('The selected text is missing or ambiguous in the source fragments. Edit it in source.');
  const edit=minimizeDynamicArduinoEdit({start:at,end:at+old.length,previous:old,next:htmlText(next)});
  return edit ? replaceDynamicArduinoRange(source,pageId,values,edit.start,edit.end,edit.previous,edit.next,edit.previous ? '' : view.html.slice(edit.start,edit.start+16)) : source;
}

// Keep unchanged simulated values and other unmapped material out of a text
// replacement. The remaining range is still checked against literal fragments.
export function minimizeDynamicArduinoEdit(edit) {
  if (!edit || edit.previous === edit.next) return null;
  let prefix=0, suffix=0;
  while(prefix<edit.previous.length && prefix<edit.next.length && edit.previous[prefix]===edit.next[prefix]) prefix++;
  while(suffix<edit.previous.length-prefix && suffix<edit.next.length-prefix && edit.previous[edit.previous.length-1-suffix]===edit.next[edit.next.length-1-suffix]) suffix++;
  const start=edit.start+prefix, previous=edit.previous.slice(prefix,edit.previous.length-suffix), next=edit.next.slice(prefix,edit.next.length-suffix);
  return {...edit,start,end:start+previous.length,previous,next,anchor:previous ? '' : edit.previous.slice(prefix)};
}
