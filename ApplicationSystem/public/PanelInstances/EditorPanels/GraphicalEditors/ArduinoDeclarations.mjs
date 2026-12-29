// Read-only, conservative declaration inventory. This does not evaluate C++ or
// infer that an arbitrary type, initializer, or scope is safe to rewrite.
import {lexArduinoSource,maskArduinoStringLiterals} from './ArduinoWebResources.mjs';

const declaration=/^\s*((?:(?:static|const|volatile|constexpr|extern)\s+)*(?:(?:unsigned|signed)(?:\s+(?:long(?:\s+long)?|short|int|char)(?:\s+int)?)?|long(?:\s+long)?(?:\s+int)?|short(?:\s+int)?|int|char|bool|float|String|[A-Z][A-Za-z_0-9:]*)((?:\s*\*\s*(?:const\s*)?)|\s+))([A-Za-z_]\w*)\s*(?:(=)\s*([\s\S]*?)|\(([\s\S]+)\))?\s*;$/;
export function parseArduinoDeclaration(raw,start=0) {
  const match=raw.match(declaration);if(!match)return null;
  const [,type,,name,equal,assignment,constructor]=match;
  if (equal && !assignment.trim()) return null;
  const initializer=equal?assignment.trim():constructor?.trim() ?? null;
  const simple=initializer===null || /^(?:true|false|[-+]?(?:\d+[uUlL]*|\d+\.\d*(?:[eE][-+]?\d+)?[fF]?)|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)')$/.test(initializer);
  return {name,type:type.trim(),initializer,initializerKind:simple?'literal':'opaque',constant:/\b(?:const|constexpr)\b/.test(type),start,end:start+raw.length,raw};
}

export function recognizeArduinoDeclarations(source) {
  const generated=/^\/\/ @nodevision-iot-generated-v1 begin [a-f0-9]{64}\r?\n[\s\S]*?^\/\/ @nodevision-iot-generated-v1 end(?=\r?$)/gm;
  let projection=source;
  for(const match of [...maskArduinoStringLiterals(source).matchAll(generated)].reverse())projection=projection.slice(0,match.index)+projection.slice(match.index,match.index+match[0].length).replace(/[^\r\n]/g,' ')+projection.slice(match.index+match[0].length);
  const {tokens}=lexArduinoSource(projection), found=[], scopes=[{id:'global',label:'global',counts:new Map(),names:new Map()}];
  let begin=0,parens=0,brackets=0;
  for(let i=0;i<tokens.length;i++) {
    const token=tokens[i];if(token.type!=='punct')continue;
    const value=token.value;
    if(value==='(')parens++;else if(value===')')parens=Math.max(0,parens-1);
    else if(value==='[')brackets++;else if(value===']')brackets=Math.max(0,brackets-1);
    if(parens || brackets)continue;
    if(value==='{') {
      const prior=source.slice(tokens[begin]?.start ?? token.start,token.start);
      const match=prior.match(/\b([A-Za-z_]\w*)\s*\([^()]*\)\s*$/);
      const label=match && !['if','while','for','switch','catch'].includes(match[1])?match[1]:'block';
      const parent=scopes.at(-1),n=(parent.counts.get(label)||0)+1;parent.counts.set(label,n);
      scopes.push({id:`${parent.id}/${label}#${n}`,label,counts:new Map(),names:new Map()});begin=i+1;
    } else if(value==='}') {if(scopes.length>1)scopes.pop();begin=i+1;}
    else if(value===';') {
      const first=tokens[begin];
      if(first && first.start<token.end) {
        const item=parseArduinoDeclaration(source.slice(first.start,token.end),first.start);
        if(item) {const scope=scopes.at(-1),n=(scope.names.get(item.name)||0)+1;scope.names.set(item.name,n);found.push({...item,scope:scope.id,scopeLabel:scope.id==='global'?'global':scope.id.slice(7),id:`${scope.id}/${item.name}#${n}`});}
      }
      begin=i+1;
    }
  }
  return found;
}


const editableTypes = new Set(['bool','char','int','unsigned int','long','unsigned long','float','String','char*']);
const reserved = new Set(('alignas alignof asm auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long namespace new operator private protected public register return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while').split(' '));
export function editableArduinoDeclarationType(item) {
  const normalized=item.type.replace(/\s+/g,' ').replace(/\s*\*\s*/g,'*').trim();
  const type=normalized.replace(/^const /,'');
  return editableTypes.has(type) && !/\b(?:static|volatile|constexpr|extern)\b/.test(normalized) ? type : null;
}
function validInitializer(type,value) {
  if (!value) return true;
  if (type === 'bool') return /^(?:true|false)$/.test(value);
  if (type === 'char' || type === 'String' || type === 'char*') {
    const parsed=lexArduinoSource(value), token=parsed.tokens[0];
    if (type === 'char') return /^'(?:[^'\\\r\n]|\\[nrt\\'"])'$/.test(value) && token?.type==='character' && token.value.length===1;
    return !parsed.warnings.length && parsed.tokens.length===1 && token?.start===0 && token.end===value.length && token.supported && token.type==='string';
  }
  if (type === 'float') return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fF]?$/.test(value);
  return /^[+-]?(?:0[xX][0-9a-fA-F]+|\d+)[uUlL]*$/.test(value) && (!type.startsWith('unsigned') || value[0] !== '-');
}

// Only rewrite declarations whose preimage and initializer are understood.
// Renaming is intentionally limited to unused local declarations: lexical
// tokens alone cannot establish bindings in arbitrary handwritten C++.
export function editArduinoDeclaration(source,id,{name,type,initializer,constant}) {
  const declarations=recognizeArduinoDeclarations(source),matches=declarations.filter(item=>item.id===id);
  const item=matches.length===1?matches[0]:null, oldType=item && editableArduinoDeclarationType(item);
  if (!item || !oldType || item.initializerKind==='opaque') throw Error('This declaration has an unsupported type or initializer; edit it in source.');
  if (!editableTypes.has(type)) throw Error('Choose a supported declaration type.');
  name=String(name || '').trim(); initializer=String(initializer ?? '').trim();
  if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(name) || reserved.has(name) || /^__|^_[A-Z]/.test(name)) throw Error('Enter a non-reserved C++ identifier.');
  if (!validInitializer(type,initializer)) throw Error('Enter a supported literal initializer for the selected type.');
  if (constant && !initializer) throw Error('A const declaration requires an initializer.');
  const parsed=lexArduinoSource(source), identifiers=parsed.tokens.filter(token=>token.type==='id');
  if (name!==item.name) {
    if (item.scope==='global' || identifiers.filter(token=>token.value===item.name).length!==1 || identifiers.some(token=>token.value===name) || parsed.directives.some(line=>!/^\s*#\s*(?:include|pragma)\b/.test(line))) throw Error('Rename is unsafe because references or preprocessor definitions may be present; edit the source manually.');
  }
  const local=lexArduinoSource(item.raw), nameToken=local.tokens.find(token=>token.type==='id' && token.value===item.name);
  if (!nameToken) throw Error('The declaration changed; select it again.');
  const tail=item.raw.slice(nameToken.end), assignment=tail.match(/^(\s*=\s*)([\s\S]*?)(\s*;)$/), noAssignment=tail.match(/^(\s*;)$/);
  if (!assignment && !noAssignment) throw Error('This initializer syntax must be edited in source.');
  const changes=[];
  if (name!==item.name) changes.push({start:nameToken.start,end:nameToken.end,text:name});
  if (type!==oldType || Boolean(constant)!==item.constant) {
    const prefix=item.raw.slice(0,nameToken.start), leading=prefix.match(/^\s*/)[0];
    changes.push({start:0,end:nameToken.start,text:leading+(constant?'const ':'')+type+' '});
  }
  if (initializer !== (item.initializer ?? '')) {
    if (assignment) {
      const start=nameToken.end, end=item.raw.length-assignment[3].length;
      changes.push({start,end,text:initializer?assignment[1]+initializer:''});
    } else if (initializer) changes.push({start:nameToken.end,end:nameToken.end,text:' = '+initializer});
  }
  let result=item.raw;
  for (const change of changes.sort((a,b)=>b.start-a.start)) result=result.slice(0,change.start)+change.text+result.slice(change.end);
  return source.slice(0,item.start)+result+source.slice(item.end);
}
