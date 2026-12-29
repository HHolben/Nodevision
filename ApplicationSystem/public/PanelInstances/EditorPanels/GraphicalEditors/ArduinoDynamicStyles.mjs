// Only literal, simple CSS is projected into the sandboxed preview. Stylesheet
// source locations come from the confined HTML parser, not a regex over C++.
import {parse} from '../../../vendor/html-canonical-parser/parse5.mjs';
import {indexCssSource} from '../../Common/HtmlProperties/CssSourceIndex.mjs';

export function safeDynamicCssValue(name,value) {
  const text=String(value).trim().toLowerCase();
  if(['color','background-color','background'].includes(name))return /^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{1,20})$/.test(text);
  if(name==='font-size') {const match=text.match(/^(\d{1,3}(?:\.\d{1,2})?)(px|em|rem|%)$/);return Boolean(match && Number(match[1])<=(match[2]==='em'||match[2]==='rem'?20:500));}
  if (['width','height','margin','margin-top','margin-right','margin-bottom','margin-left','padding','padding-top','padding-right','padding-bottom','padding-left','border-width','border-radius','gap','row-gap','column-gap'].includes(name)) return /^(?:0|(?:\d{1,4}(?:\.\d{1,2})?)(?:px|em|rem|%))(?:\s+(?:0|\d{1,4}(?:\.\d{1,2})?(?:px|em|rem|%))){0,3}$/.test(text);
  if (name === 'display') return /^(?:none|block|inline|inline-block|flex|inline-flex|grid|inline-grid)$/.test(text);
  if (name === 'flex-direction') return /^(?:row|row-reverse|column|column-reverse)$/.test(text);
  if (name === 'flex-wrap') return /^(?:nowrap|wrap|wrap-reverse)$/.test(text);
  if (name === 'align-items') return /^(?:normal|stretch|center|start|end|flex-start|flex-end|baseline)$/.test(text);
  if (name === 'justify-content') return /^(?:normal|start|end|center|left|right|flex-start|flex-end|space-between|space-around|space-evenly)$/.test(text);
  if (name === 'border') return /^(?:0|\d{1,3}px)\s+(?:none|solid|dashed|dotted|double)(?:\s+(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{1,20}))?$/.test(text);
  if (name === 'border-style') return /^(?:none|solid|dashed|dotted|double)$/.test(text);
  if (name === 'border-color') return /^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{1,20})$/.test(text);
  if (name === 'font-family') return /^[a-z0-9 ,"'-]{1,100}$/.test(text);
  if(name==='font-weight')return /^(?:normal|bold|[1-9]00)$/.test(text);
  if(name==='text-align')return /^(?:left|right|center|justify)$/.test(text);
  return false;
}
export function dynamicStyles(html) {
  const document=parse(html,{sourceCodeLocationInfo:true}),pending=[document],declarations=[],rules=[];
  while(pending.length) {
    const node=pending.pop();pending.push(...(node.childNodes||[]).slice().reverse());
    if(node.tagName!=='style'||node.childNodes?.length!==1||node.childNodes[0].nodeName!=='#text')continue;
    const text=node.childNodes[0],at=text.sourceCodeLocation?.startOffset;if(!Number.isInteger(at))continue;
    const index=indexCssSource(text.value);if(index.error)continue;
    for(const rule of index.rules) {
      if(rule.reason||rule.ancestry.length||!/^(?:[a-z][\w-]*|[.#][a-z_][\w-]*)(?:\s*,\s*(?:[a-z][\w-]*|[.#][a-z_][\w-]*))*$/i.test(rule.selector))continue;
      const accepted=[];
      for(const declaration of rule.declarations) {
        if(declaration.reason||!safeDynamicCssValue(declaration.name,declaration.value))continue;
        const item={selector:rule.selector,name:declaration.name,value:declaration.value,start:at+declaration.start,end:at+declaration.end,priority:declaration.priority};
        if (rule.declarations.filter(candidate=>candidate.name===declaration.name).length===1) declarations.push(item);
        accepted.push(`${item.name}:${item.value}${item.priority?' !important':''}`);
      }
      if(accepted.length)rules.push(`${rule.selector}{${accepted.join(';')}}`);
    }
  }
  return {declarations,css:rules.join('\n')};
}

export function safeArduinoInlineStyle(value) {
  if (!value) return '';
  const index = indexCssSource(`nv-projection {${value}}`), rule = index.rules[0];
  if (index.error || index.unsupported.length || index.rules.length !== 1 || rule?.reason) return '';
  return rule.declarations.filter(item => !item.reason && safeDynamicCssValue(item.name, item.value))
    .map(item => `${item.name}:${item.value}${item.priority ? ' !important' : ''}`).join(';');
}

// Keep unrelated declarations and comments in their original order and spelling.
export function patchArduinoInlineStyle(style, name, value) {
  if (!safeDynamicCssValue(name,value)) throw Error('Enter a supported literal CSS value.');
  const prefix='nv-projection {', source=prefix+String(style || '')+'}', index=indexCssSource(source), rule=index.rules[0];
  if (index.error || index.unsupported.length || index.rules.length!==1 || rule?.reason) throw Error('This inline style cannot be mapped safely; edit it in source.');
  const matches=rule.declarations.filter(item=>item.name===name);
  if (matches.length>1 || matches[0]?.reason) throw Error('This CSS property has ambiguous declarations; edit it in source.');
  if (matches.length===1) {
    const item=matches[0],start=item.start-prefix.length,end=item.end-prefix.length;
    return String(style).slice(0,start)+value+String(style).slice(end);
  }
  const previous=String(style || '');
  return previous+(previous.trim()&&!previous.trim().endsWith(';')?';':'')+`${name}:${value};`;
}
