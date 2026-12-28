// Versioned event bodies. Setup and Loop remain in the authoritative .ino;
// only generated event instructions and graphical positions are stored here.
import { renderArduinoStatement } from './ArduinoStatements.mjs';

const idPattern=/^[A-Za-z0-9_-]{1,64}$/;
const identifier=value=>typeof value==='string' && idPattern.test(value);
const keys=(value, required, optional=[])=>value && typeof value==='object' && !Array.isArray(value) &&
  required.every(key=>Object.hasOwn(value,key)) && Object.keys(value).every(key=>required.includes(key)||optional.includes(key));

export function validateArduinoEventDocument(model) {
  if (!keys(model,['version','board','pins','variables','widgets','entryPoints','workspace']) || model.version!==4 ||
      !Array.isArray(model.entryPoints) || model.entryPoints.length>128 ||
      !keys(model.workspace,['positions'],['sourceMappings']) || !Array.isArray(model.workspace.positions) || model.workspace.positions.length>1024 ||
      (model.workspace.sourceMappings!==undefined && (!Array.isArray(model.workspace.sourceMappings) || model.workspace.sourceMappings.length>1024)))
    throw Error('Unsupported or malformed recursive event metadata.');
  const variables=new Map(model.variables.map(item=>[item.id,item]));
  const widgets=new Map(model.widgets.map(item=>[item.id,item]));
  const pins=new Map(model.pins.map(item=>[item.name,item]));
  const identities=new Set(); let count=0;
  function identity(value) {
    if (!identifier(value) || identities.has(value)) throw Error('Invalid or duplicate event statement identifier.');
    identities.add(value);
  }
  function provenance(value) {
    if (!value || (['generated','source'].includes(value.kind) ? !keys(value,['kind']) : value.kind==='legacy' ? !keys(value,['kind','id']) || !identifier(value.id) : true))
      throw Error('Invalid event source provenance.');
  }
  function expression(node,depth=0) {
    if (depth>32 || !node || typeof node!=='object') throw Error('Invalid or deeply nested event expression.');
    const base=['type','valueType'];
    switch (node.type) {
      case 'boolean': if (!keys(node,[...base,'value']) || node.valueType!=='Boolean' || typeof node.value!=='boolean') break; return;
      case 'number': if (!keys(node,[...base,'numericType','value']) || node.valueType!=='Number' || !['int32','uint32'].includes(node.numericType) || !Number.isInteger(node.value) || node.value<0 || node.value>(node.numericType==='uint32'?0xffffffff:0x7fffffff)) break; return;
      case 'variable': {
        const variable=variables.get(node.id), numeric=variable?.type==='uint32';
        if (!variable || !keys(node,numeric?[...base,'numericType','id','name']:[...base,'id','name']) || node.name!==variable.name || node.valueType!==(numeric?'Number':'Boolean') || (numeric && node.numericType!=='uint32')) break;
        return;
      }
      case 'millis': case 'micros': if (!keys(node,[...base,'numericType']) || node.valueType!=='Number' || node.numericType!=='uint32') break; return;
      case 'wifiStatus': if (!keys(node,base) || node.valueType!=='WiFiStatus') break; return;
      case 'wifiConstant': if (!keys(node,[...base,'value']) || node.valueType!=='WiFiStatus' || !['WL_CONNECTED','WL_DISCONNECTED'].includes(node.value)) break; return;
      case 'not': if (!keys(node,[...base,'operand']) || node.valueType!=='Boolean') break; expression(node.operand,depth+1); if (node.operand.valueType!=='Boolean') break; return;
      case 'binary': {
        const arithmetic=['+','-','*','/','%'].includes(node.op), logical=['&&','||'].includes(node.op), comparison=['==','!=','<','>','<=','>='].includes(node.op);
        if ((!arithmetic&&!logical&&!comparison) || !keys(node,arithmetic?[...base,'numericType','op','left','right']:[...base,'op','left','right'])) break;
        expression(node.left,depth+1); expression(node.right,depth+1);
        if (node.left.valueType!==node.right.valueType || (arithmetic && (node.left.valueType!=='Number' || node.valueType!=='Number' || node.numericType!==(node.left.numericType==='uint32'||node.right.numericType==='uint32'?'uint32':'int32'))) ||
            (logical && (node.left.valueType!=='Boolean' || node.valueType!=='Boolean')) || (comparison && (node.valueType!=='Boolean' || (['<','>','<=','>='].includes(node.op) && node.left.valueType!=='Number')))) break;
        return;
      }
    }
    throw Error('Invalid typed event expression or binding.');
  }
  function body(nodes,depth=0,loopDepth=0) {
    if (!Array.isArray(nodes) || depth>32) throw Error('Invalid or deeply nested event body.');
    for (const node of nodes) {
      if (++count>1024 || !node || typeof node!=='object') throw Error('Event statement limit exceeded.');
      identity(node.id); provenance(node.provenance);
      const common=['id','type','provenance'];
      switch(node.type) {
        case 'setVariable': {
          if (!keys(node,[...common,'target','valueExpression']) || !keys(node.target,['id','name','type'])) throw Error('Invalid variable assignment.');
          const variable=variables.get(node.target.id);
          if (!variable || variable.name!==node.target.name || (variable.type||'bool')!==node.target.type) throw Error('Invalid event variable binding.');
          expression(node.valueExpression); if (node.valueExpression.valueType!==(node.target.type==='uint32'?'Number':'Boolean')) throw Error('Incompatible assignment expression.'); break;
        }
        case 'digitalWrite': {
          if (!keys(node,[...common,'pinName','args','valueExpression']) || !Array.isArray(node.args) || node.args.length!==1 || !keys(node.args[0],['text'])) throw Error('Invalid GPIO instruction.');
          const pin=pins.get(node.pinName); if (!pin || pin.direction!=='output' || node.args[0].text!==String(pin.gpio)) throw Error('Invalid event GPIO binding.');
          expression(node.valueExpression); if (node.valueExpression.valueType!=='Boolean') throw Error('Digital Write requires a Boolean expression.'); break;
        }
        case 'if': case 'while': {
          if (!keys(node,node.type==='if'?[...common,'expression','body','elseBody']:[...common,'expression','body'])) throw Error('Invalid control statement.');
          expression(node.expression); if (node.expression.valueType!=='Boolean') throw Error('Control conditions must be Boolean.');
          body(node.body,depth+1,loopDepth+(node.type==='while'?1:0));
          if (node.type==='if' && node.elseBody!==null) body(node.elseBody,depth+1,loopDepth); break;
        }
        case 'repeat': if (!keys(node,[...common,'args','body'])) throw Error('Invalid repeat statement.'); body(node.body,depth+1,loopDepth+1); break;
        case 'break': case 'continue': if (!keys(node,common) || !loopDepth) throw Error('Loop control requires a containing loop.'); break;
        case 'serialPrint': case 'serialPrintln': case 'delay': case 'delayMicroseconds': case 'serialBegin':
          if (!keys(node,[...common,'args'])) throw Error('Invalid event instruction.'); break;
        default: throw Error('Unsupported event statement.');
      }
      if (Object.hasOwn(node,'args') && (!Array.isArray(node.args) || node.args.length!==1 || !keys(node.args[0],['text']) || typeof node.args[0].text!=='string')) throw Error('Invalid instruction argument.');
      // The shared renderer enforces the supported literal and scope subset.
      renderArduinoStatement(node,{loopDepth});
    }
  }
  for (const event of model.entryPoints) {
    if (!keys(event,['id','kind','bindingId','body','provenance']) || !['buttonClicked','variableChanged'].includes(event.kind)) throw Error('Invalid event entry point.');
    identity(event.id); provenance(event.provenance);
    if (event.kind==='buttonClicked' ? widgets.get(event.bindingId)?.type!=='button' : !variables.has(event.bindingId)) throw Error('Invalid event binding.');
    body(event.body);
  }
  const positioned=new Set();
  for (const position of model.workspace.positions) {
    // Legacy value blocks have layout identities even after their values have
    // become expressions; positions do not themselves define executable code.
    if (!keys(position,['id','x','y']) || !identifier(position.id) || positioned.has(position.id) || !Number.isFinite(position.x) || !Number.isFinite(position.y) || Math.abs(position.x)>100000 || Math.abs(position.y)>100000) throw Error('Invalid event workspace position.');
    positioned.add(position.id);
  }
  const mappedPaths=new Set();
  for (const mapping of model.workspace.sourceMappings || []) {
    if (!keys(mapping,['id','root','path','fingerprint','provenance']) || !['setup','loop'].includes(mapping.root) || typeof mapping.path!=='string' ||
        !/^\d+(?:\/(?:body|else)\/\d+)*$/.test(mapping.path) || mapping.path.length>256 ||
        typeof mapping.fingerprint!=='string' || !/^[a-f0-9]{8}:\d+$/.test(mapping.fingerprint) || mappedPaths.has(`${mapping.root}:${mapping.path}`)) throw Error('Invalid source statement mapping.');
    identity(mapping.id); provenance(mapping.provenance); mappedPaths.add(`${mapping.root}:${mapping.path}`);
  }
  return model;
}
