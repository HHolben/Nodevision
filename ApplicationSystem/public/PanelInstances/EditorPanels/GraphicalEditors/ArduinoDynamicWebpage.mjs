import { replaceLiteralRange } from './ArduinoLiteralMapping.mjs';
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
function statements(t,start,end,source,name,depth=0) {
  if(depth>64)return {nodes:[],complete:false};
  const nodes=[];let i=start,complete=true;
  while(i<end) {
    if(value(t,i)==='for' && value(t,i+1)==='(') {
      const conditionEnd=closing(t,i+1,end),open=conditionEnd+1,bodyEnd=value(t,open)==='{'?closing(t,open,end):-1;
      if(conditionEnd<0||bodyEnd<0){complete=false;break;}
      const header=source.slice(t[i+1].end,t[conditionEnd].start);
      const loop=header.match(/^\s*(?:int|unsigned(?:\s+int)?)\s+([A-Za-z_]\w*)\s*=\s*0\s*;\s*\1\s*<\s*(\d{1,2})\s*;\s*(?:\1\s*\+\+|\+\+\s*\1)\s*$/);
      if(!loop || Number(loop[2])>32 || t.slice(open+1,bodyEnd).some(token=>token.type==='id'&&token.value===loop?.[1])) {complete=false;i=bodyEnd+1;continue;}
      const body=statements(t,open+1,bodyEnd,source,name,depth+1);nodes.push({kind:'repeat',count:Number(loop[2]),body:body.nodes,start:t[i].start,end:t[bodyEnd].end});complete&&=body.complete;i=bodyEnd+1;continue;
    }
    if(value(t,i)==='if' && value(t,i+1)==='(') {
      const conditionEnd=closing(t,i+1,end),open=conditionEnd+1,bodyEnd=value(t,open)==='{'?closing(t,open,end):-1;
      if(conditionEnd<0 || bodyEnd<0) {complete=false;break;}
      const condition=t.slice(i+2,conditionEnd),negated=condition.length===2&&value(condition,0)==='!',test=condition[negated?1:0];
      if(condition.length!==(negated?2:1)||test?.type!=='id') {complete=false;i=bodyEnd+1;continue;}
      const yes=statements(t,open+1,bodyEnd,source,name,depth+1);let no={nodes:[],complete:true},next=bodyEnd+1;
      if(value(t,next)==='else' && value(t,next+1)==='{') {const finish=closing(t,next+1,end);if(finish<0){complete=false;break;}no=statements(t,next+2,finish,source,name,depth+1);next=finish+1;}
      else if(value(t,next)==='else'){complete=false;break;}
      nodes.push({kind:'conditional',name:test.value,negated,then:yes.nodes,otherwise:no.nodes,start:t[i].start,end:t[next-1].end});complete&&=yes.complete&&no.complete;i=next;continue;
    }
    let finish=i;while(finish<end && value(t,finish)!==';' && value(t,finish)!=='{') {if(['(','['].includes(value(t,finish))) {const close=closing(t,finish,end);if(close<0){finish=end;break;}finish=close;}finish++;}
    if(finish>=end){if(t.slice(i,end).some(token=>token.type==='id'&&token.value===name))complete=false;break;}
    if(value(t,finish)==='{') {const close=closing(t,finish,end);if(close<0){complete=false;break;}complete=false;i=close+1;continue;}
    if(value(t,i)==='return') {if(depth>0 || value(t,i+1)!==name || i+2!==finish)complete=false;break;}
    if(['break','continue','throw','goto','co_return'].includes(value(t,i))){complete=false;break;}
    if(value(t,i)===name && value(t,i+1)==='+' && value(t,i+2)==='=' && t[i+1].end===t[i+2].start) {
      const parts=expression(t,i+3,finish,source);if(!parts)complete=false;else nodes.push(...parts);
    } else if(value(t,i)===name && value(t,i+1)==='=' && value(t,i+2)===name && value(t,i+3)==='+') {
      const parts=expression(t,i+4,finish,source);if(!parts)complete=false;else nodes.push(...parts);
    } else if(value(t,i)===name && value(t,i+1)==='=') {
      // Reassignment after construction changes earlier output and is not an append.
      complete=false;
    } else if(t.slice(i,finish).some(token=>token.type==='id'&&token.value===name)) complete=false;
    i=finish+1;
  }
  return {nodes,complete};
}
export function recognizeDynamicArduinoPages(source) {
  if(typeof source!=='string'||source.length>1_000_000)return [];
  const {tokens:t,warnings,conditional}=lexArduinoSource(source),pages=[],stack=[];let candidates=0;
  if(t.length>50000)return [];
  for(let i=0;i<t.length;i++) {
    if(value(t,i)==='{')stack.push(i);else if(value(t,i)==='}')stack.pop();
    if(value(t,i)!=='String'||t[i+1]?.type!=='id'||value(t,i+2)!=='='||!stack.length)continue;
    if(++candidates>128)break;
    const name=value(t,i+1),end=closing(t,stack.at(-1));if(end<0)continue;
    let semicolon=i+3;while(semicolon<end&&value(t,semicolon)!==';')semicolon++;
    if(semicolon===end)continue;
    const initial=expression(t,i+3,semicolon,source);if(!initial)continue;
    const rest=statements(t,semicolon+1,end,source,name),nodes=[...initial,...rest.nodes];
    const literals=[];const collect=items=>{for(const node of items)if(node.kind==='static')literals.push(node.text);else if(node.kind==='conditional'){collect(node.then);collect(node.otherwise);}else if(node.kind==='repeat')collect(node.body);};collect(nodes);
    if(!/<(?:!doctype\s+html|html|head|body|h[1-6]|p|div)(?:\s|>)/i.test(literals.join('')))continue;
    pages.push({id:`${name}:${pages.filter(page=>page.name===name).length+1}`,name,nodes,complete:rest.complete&&!warnings.length&&!conditional});
    i=semicolon;
  }
  return pages;
}
export function renderDynamicArduinoPage(page,values={}) {
  let html='',steps=0;const fragments=[],variables=new Map();
  function visit(nodes,conditions=[]) {for(const node of nodes) {
    if(++steps>10000 || html.length>262144)throw Error('The assembled webpage exceeds the preview size limit.');
    if(node.kind==='static'){const start=html.length;html+=node.text;fragments.push({...node,virtualStart:start,virtualEnd:html.length,conditions});}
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
  if(typeof next!=='string'||next.length>10000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(next))throw Error('The replacement contains unsupported characters or is too long.');
  const page=recognizeDynamicArduinoPages(source).find(item=>item.id===pageId);
  if(!page?.complete)throw Error('This dynamic page contains unsupported or incomplete source and cannot be edited safely.');
  const view=renderDynamicArduinoPage(page,values);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||view.html.slice(start,end)!==previous)throw Error('The dynamic preview changed; select the source element again.');
  if(start===end && (!anchor||!view.html.startsWith(anchor,start)))throw Error('The insertion point changed; select the page again.');
  const fragment=view.fragments.find(item=>start>=item.virtualStart&&end<=item.virtualEnd&&(start!==end||start<item.virtualEnd));
  if(!fragment)throw Error('The selected text crosses dynamic fragments and cannot be edited safely.');
  if(view.fragments.filter(item=>item.start===fragment.start&&item.end===fragment.end).length!==1)throw Error('This source fragment is repeated; edit it in source to change every occurrence.');
  return replaceLiteralRange(source, fragment, start-fragment.virtualStart, end-fragment.virtualStart, next);
}
export function replaceDynamicArduinoText(source,pageId,values,previous,next) {
  const page=recognizeDynamicArduinoPages(source).find(item=>item.id===pageId);
  if(!page?.complete)throw Error('This dynamic page contains unsupported or incomplete source and cannot be edited safely.');
  const view=renderDynamicArduinoPage(page,values),old=htmlText(previous),at=view.html.indexOf(old);
  if(!old || at<0 || at!==view.html.lastIndexOf(old))throw Error('The selected text is missing or ambiguous in the source fragments. Edit it in source.');
  return replaceDynamicArduinoRange(source,pageId,values,at,at+old.length,old,htmlText(next));
}
