// Source locations from the inert HTML parser connect graphical edits to a
// specific embedded literal. No browser parses or executes authored markup.
import { parse } from '../../../vendor/html-canonical-parser/parse5.mjs';

// The projection is created from the same parse tree, so child indices and tag
// names identify an element without changing authored markup. Reject placeholders
// and stale paths rather than falling back to a potentially ambiguous match.
export function htmlElementPath(root, element) {
  const path = [];
  let node = element;
  while (node && node !== root) {
    if (node.nodeType !== 1 || !node.parentNode) throw Error('The selected element is no longer in the webpage.');
    const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
    if (index < 0) throw Error('The selected element is no longer in the webpage.');
    path.unshift({ index, tag:node.localName });
    node = node.parentNode;
  }
  if (node !== root) throw Error('The selected element belongs to another webpage.');
  return { path };
}

export function findArduinoHtmlElement(html, identity = null) {
  const tree = parse(html, { sourceCodeLocationInfo:true, scriptingEnabled:false });
  const pending = [tree], matches = [];
  while (pending.length) {
    const node = pending.pop();
    pending.push(...(node.childNodes || []));
    if (identity === null || typeof identity === 'object' ? node.tagName === 'body' : node.attrs?.some(attr => attr.name === 'id' && attr.value === identity)) matches.push(node);
  }
  if (matches.length !== 1) throw Error('The selected HTML element has no unique source mapping. Edit it in source.');
  let node = matches[0];
  if (identity && typeof identity === 'object') {
    if (!Array.isArray(identity.path)) throw Error('The selection has an invalid source mapping.');
    for (const step of identity.path) {
      node = node.childNodes?.[step.index];
      if (!node || node.tagName !== step.tag) throw Error('The selected element changed or is inactive content; select it again or edit in source.');
    }
  }
  if (!node.sourceCodeLocation) throw Error('The selected HTML element has no explicit source location. Edit it in source.');
  return node;
}

export function resolveHtmlElementPath(root, identity) {
  let node = root;
  for (const step of identity?.path || []) {
    node = node.childNodes?.[step.index];
    if (!node || node.nodeType !== 1 || node.localName !== step.tag) return null;
  }
  return node === root ? null : node;
}

// Choose the most specific explicit body element containing a virtual HTML
// offset. Parser-reconstructed or equally specific elements are ambiguous.
export function htmlElementPathAtOffset(html, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= html.length) throw Error('The source position is outside the webpage.');
  const tree=parse(html,{sourceCodeLocationInfo:true,scriptingEnabled:false}), pending=[tree], bodies=[];
  while(pending.length){const node=pending.pop();pending.push(...(node.childNodes || []));if(node.tagName==='body')bodies.push(node);}
  if(bodies.length!==1)throw Error('The webpage does not have a unique body.');
  const candidates=[];
  function visit(parent,path) {
    for(const [index,node] of (parent.childNodes || []).entries()) {
      if(!node.tagName)continue;
      const next=[...path,{index,tag:node.tagName}], location=node.sourceCodeLocation;
      if(location && location.startOffset<=offset && offset<location.endOffset) candidates.push({path:next,span:location.endOffset-location.startOffset});
      visit(node,next);
    }
  }
  visit(bodies[0],[]);candidates.sort((a,b)=>a.span-b.span);
  if(!candidates.length || candidates[1]?.span===candidates[0].span)throw Error('No unique visible webpage element maps to this source position.');
  return {path:candidates[0].path};
}

export function htmlElementPathsForAttribute(html, name, value) {
  const tree=parse(html,{sourceCodeLocationInfo:true,scriptingEnabled:false}),pending=[tree],bodies=[];
  while(pending.length){const node=pending.pop();pending.push(...(node.childNodes || []));if(node.tagName==='body')bodies.push(node);}
  if(bodies.length!==1)return [];
  const matches=[];
  function visit(parent,path){for(const [index,node] of (parent.childNodes || []).entries()){
    if(!node.tagName)continue;const next=[...path,{index,tag:node.tagName}];
    if(node.sourceCodeLocation && node.attrs?.some(attr=>attr.name===name && attr.value===value))matches.push({path:next});
    visit(node,next);
  }}
  visit(bodies[0],[]);return matches;
}

export function insertionPoint(html, id = null) {
  const node = findArduinoHtmlElement(html, id), location = node.sourceCodeLocation?.endTag;
  if (!location) throw Error('The selected element has no explicit closing tag; select a container.');
  return { start:location.startOffset, anchor:html.slice(location.startOffset, location.endOffset) };
}

const escapeAttribute = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
export function attributeEdit(html, id, name, value) {
  if (!/^(?:id|name|title|aria-label|placeholder|value|min|max|step|width|height|disabled|required|style|src|alt|href)$/.test(name)) throw Error('This property is not supported for embedded HTML.');
  const node = findArduinoHtmlElement(html, id), location = node.sourceCodeLocation, attr = location.attrs?.[name];
  const replacement = value === null ? '' : ` ${name}="${escapeAttribute(value)}"`;
  if (attr) {
    // Include the preceding separator only when it is a single space.
    const start = html[attr.startOffset-1] === ' ' ? attr.startOffset-1 : attr.startOffset;
    return {start,end:attr.endOffset,previous:html.slice(start,attr.endOffset),next:replacement};
  }
  if (value === null) return null;
  const start = location.startTag.endOffset - (html[location.startTag.endOffset-2] === '/' ? 2 : 1);
  return {start,end:start,previous:'',next:replacement,anchor:html.slice(start,location.startTag.endOffset)};
}

export function labelEdit(html, id, value) {
  let node = findArduinoHtmlElement(html, id);
  if (node.tagName === 'input' && node.parentNode?.tagName === 'label') node = node.parentNode;
  const texts = (node.childNodes || []).filter(child => child.nodeName === '#text' && child.value.trim());
  if (texts.length !== 1 || !texts[0].sourceCodeLocation) throw Error('The label has no unique literal text. Edit it in source.');
  const {startOffset:start,endOffset:end} = texts[0].sourceCodeLocation;
  const old = html.slice(start,end), whitespace = old.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return {start,end,previous:old,next:whitespace[1]+String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+whitespace[3]};
}

// Map UTF-16 caret positions in a projected text node to authored HTML. Entity
// boundaries are atomic: an edit cannot split an entity or a surrogate pair.
function htmlTextOffsets(raw, expected) {
  let decoded='', offsets=[0], i=0;
  function append(text, end, atomic=false) {
    decoded+=text;
    for(let n=1;n<=text.length;n++) offsets.push(atomic && n<text.length ? null : end-text.length+n);
    if(atomic && text.length) offsets[offsets.length-1]=end;
  }
  while(i<raw.length) {
    const entity=raw.slice(i).match(/^&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+);/)?.[0];
    if(entity) {
      const tree=parse('<body>'+entity+'</body>',{scriptingEnabled:false}), pending=[tree];let body;
      while(pending.length){const n=pending.pop();if(n.tagName==='body'){body=n;break;}pending.push(...(n.childNodes||[]));}
      const value=(body?.childNodes || []).map(node=>node.nodeName==='#text'?node.value:'').join('');
      if(value!==entity) { i+=entity.length;append(value,i,true);continue; }
    }
    if(raw[i]==='\r') {i+=raw[i+1]==='\n'?2:1;append('\n',i,true);continue;}
    const point=raw.codePointAt(i), char=String.fromCodePoint(point);i+=char.length;append(char,i,char.length>1);
  }
  if(decoded!==expected)throw Error('This text uses HTML syntax that cannot be mapped safely. Edit it in source.');
  return offsets;
}

export function arduinoHtmlTextRange(html, identity, childIndex, expected, start, end) {
  const parent=findArduinoHtmlElement(html,identity), text=parent.childNodes?.[childIndex], loc=text?.sourceCodeLocation;
  if(text?.nodeName!=='#text' || !loc || text.value!==expected) throw Error('The selected text no longer has a unique source mapping.');
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>expected.length) throw Error('The text selection is invalid.');
  const offsets=htmlTextOffsets(html.slice(loc.startOffset,loc.endOffset),expected), from=offsets[start],to=offsets[end];
  if(from===null||to===null)throw Error('The selection splits an encoded character.');
  const a=loc.startOffset+from,b=loc.startOffset+to;
  return {start:a,end:b,previous:html.slice(a,b),anchor:html.slice(a,a+32)};
}
