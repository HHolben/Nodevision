// A non-evaluating, typed Arduino expression subset shared by Blockly and the
// cooperative simulator. Unknown names or C++ syntax remain source-only.
export function parseArduinoExpression(source, offset = 0, variables = []) {
  const tokens=[], symbols=new Map(variables.map(variable=>[variable.name,variable])); let at=0;
  while (at<source.length) {
    const whitespace=source.slice(at).match(/^\s+/); if (whitespace) { at+=whitespace[0].length; continue; }
    const match=source.slice(at).match(/^(?:WiFi\s*\.\s*status\s*\(\s*\)|(?:millis|micros)\s*\(\s*\)|(?:0|[1-9]\d*)(?:[uU][lL])?\b|[A-Za-z_]\w*|&&|\|\||==|!=|<=|>=|[!<>()+\-*/%])/);
    if (!match) return null;
    tokens.push({text:match[0].replace(/\s/g,''),start:offset+at,end:offset+at+match[0].length}); at+=match[0].length;
  }
  let pos=0;
  const precedence={'||':1,'&&':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
  function primary() {
    const token=tokens[pos++]; if (!token) return null;
    if (token.text==='!') { const operand=primary(); return operand?.valueType==='Boolean' ? {type:'not',valueType:'Boolean',operand,start:token.start,end:operand.end} : null; }
    if (token.text==='(') { const node=expression(1); if (!node || tokens[pos++]?.text!==')') return null; return node; }
    if (['true','false','HIGH','LOW'].includes(token.text)) return {type:'boolean',valueType:'Boolean',value:token.text==='true'||token.text==='HIGH',start:token.start,end:token.end};
    if (/^\d+(?:[uU][lL])?$/.test(token.text)) {
      const unsigned=/[uU][lL]$/.test(token.text), value=Number(token.text.replace(/[uU][lL]$/,''));
      if (!Number.isInteger(value) || value>(unsigned?0xffffffff:0x7fffffff)) return null;
      return {type:'number',valueType:'Number',numericType:unsigned?'uint32':'int32',value,start:token.start,end:token.end};
    }
    if (token.text==='millis()'||token.text==='micros()') return {type:token.text.slice(0,-2),valueType:'Number',numericType:'uint32',start:token.start,end:token.end};
    if (token.text==='WiFi.status()') return {type:'wifiStatus',valueType:'WiFiStatus',start:token.start,end:token.end};
    if (['WL_CONNECTED','WL_DISCONNECTED'].includes(token.text)) return {type:'wifiConstant',valueType:'WiFiStatus',value:token.text,start:token.start,end:token.end};
    const variable=symbols.get(token.text);
    if (variable && ['bool','uint32'].includes(variable.type || 'bool')) return {type:variable.sourceOnly?'sourceVariable':'variable',valueType:variable.type==='uint32'?'Number':'Boolean',...(variable.type==='uint32'?{numericType:'uint32'}:{}),id:variable.id,name:variable.name,start:token.start,end:token.end};
    return null;
  }
  function expression(min) {
    let left=primary(); if (!left) return null;
    while (precedence[tokens[pos]?.text]>=min) {
      const op=tokens[pos++].text, right=expression(precedence[op]+1); if (!right) return null;
      const arithmetic=['+','-','*','/','%'].includes(op), logical=['&&','||'].includes(op);
      if (arithmetic ? left.valueType!=='Number'||right.valueType!=='Number' : logical ? left.valueType!=='Boolean'||right.valueType!=='Boolean' : left.valueType!==right.valueType) return null;
      if (['<','>','<=','>='].includes(op) && left.valueType!=='Number') return null;
      left={type:'binary',valueType:arithmetic?'Number':'Boolean',...(arithmetic?{numericType:left.numericType==='uint32'||right.numericType==='uint32'?'uint32':'int32'}:{}),op,left,right,start:left.start,end:right.end};
    }
    return left;
  }
  const result=expression(1); return result && pos===tokens.length ? result : null;
}

export function renderArduinoExpression(node) {
  switch (node.type) {
    case 'boolean': return node.value?'true':'false';
    case 'number': return String(node.value)+(node.numericType==='uint32'?'UL':'');
    case 'variable': return node.name;
    case 'sourceVariable': return node.name;
    case 'millis': return 'millis()';
    case 'micros': return 'micros()';
    case 'wifiStatus': return 'WiFi.status()';
    case 'wifiConstant': return node.value;
    case 'not': return `!(${renderArduinoExpression(node.operand)})`;
    case 'binary': return `(${renderArduinoExpression(node.left)} ${node.op} ${renderArduinoExpression(node.right)})`;
    default: throw Error('Unsupported Arduino expression.');
  }
}

// ESP32's int and unsigned long are 32-bit. Signed overflow is undefined in
// C++, so diagnose it rather than inventing a simulated result.
export function evaluateArduinoExpression(node, context) {
  const evaluate=child=>evaluateArduinoExpression(child,context);
  switch(node.type) {
    case 'boolean': case 'number': case 'wifiConstant': return node.value;
    case 'variable': { const value=context.variable(node.id); if (value===undefined) throw Error(`Variable ${node.name} is unavailable in simulation.`); return value; }
    case 'millis': return Math.floor(context.time)>>>0;
    case 'micros': return Math.floor(context.time*1000)>>>0;
    case 'wifiStatus': return context.wifi;
    case 'not': return !evaluate(node.operand);
    case 'binary': {
      const left=evaluate(node.left);
      if (node.op==='&&') return Boolean(left && evaluate(node.right));
      if (node.op==='||') return Boolean(left || evaluate(node.right));
      const right=evaluate(node.right), numeric=node.left.valueType==='Number' && node.right.valueType==='Number';
      const unsigned=numeric && (node.left.numericType==='uint32'||node.right.numericType==='uint32');
      const a=unsigned?left>>>0:left, b=unsigned?right>>>0:right;
      switch(node.op) {
        case '==': return a===b; case '!=': return a!==b; case '<': return a<b; case '<=': return a<=b; case '>': return a>b; case '>=': return a>=b;
      }
      if ((node.op==='/' || node.op==='%') && b===0) throw Error('Division by zero cannot be simulated.');
      let result; switch(node.op) {case '+':result=a+b;break;case '-':result=a-b;break;case '*':result=unsigned?Math.imul(a,b):a*b;break;case '/':result=Math.trunc(a/b);break;case '%':result=a%b;break;default:throw Error('Unsupported arithmetic operation.');}
      if (unsigned) return result>>>0;
      if (!Number.isSafeInteger(result)||result< -2147483648||result>2147483647) throw Error('Signed integer overflow cannot be simulated safely.');
      return result;
    }
    default: throw Error('Unsupported simulated expression.');
  }
}
