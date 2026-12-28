// Read-only, conservative declaration inventory. This does not evaluate C++ or
// infer that an arbitrary type, initializer, or scope is safe to rewrite.
import {lexArduinoSource,maskArduinoStringLiterals} from './ArduinoWebResources.mjs';

const declaration=/^\s*((?:(?:static|const|volatile|constexpr|extern)\s+)*(?:(?:unsigned|signed)(?:\s+(?:long(?:\s+long)?|short|int|char)(?:\s+int)?)?|long(?:\s+long)?(?:\s+int)?|short(?:\s+int)?|int|char|bool|String|[A-Z][A-Za-z_0-9:]*)((?:\s*\*\s*(?:const\s*)?)|\s+))([A-Za-z_]\w*)\s*(?:(=)\s*([\s\S]*?)|\(([\s\S]+)\))?\s*;$/;
export function parseArduinoDeclaration(raw,start=0) {
  const match=raw.match(declaration);if(!match)return null;
  const [,type,,name,equal,assignment,constructor]=match;
  if (equal && !assignment.trim()) return null;
  const initializer=equal?assignment.trim():constructor?.trim() ?? null;
  const simple=initializer===null || /^(?:true|false|[-+]?\d+[uUlL]*|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)')$/.test(initializer);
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
