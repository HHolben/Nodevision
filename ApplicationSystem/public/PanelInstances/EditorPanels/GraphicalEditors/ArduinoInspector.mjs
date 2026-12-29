// Document-owned Layers and Properties projections for Arduino configuration.
import { readIoTDocument } from './IoTDocument.mjs';
import { iotVariableType, upgradeIoTDocument, upgradeIoTTypedDocument } from './IoTLogic.mjs';
import { recognizeArduinoProcedures } from './ArduinoProcedural.mjs';
import { recognizeArduinoWebpages, inspectArduinoWebController } from './ArduinoWebResources.mjs';
import { analyzeArduinoProceduralReferences } from './ArduinoProceduralReferences.mjs';
import { reconcileArduinoVariableEdits } from './ArduinoVariableEdits.mjs';
import { recognizeArduinoDeclarations, editableArduinoDeclarationType, editArduinoDeclaration } from './ArduinoDeclarations.mjs';
import { recognizeDynamicArduinoPages } from './ArduinoDynamicWebpage.mjs';

const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const button=(label,fn)=>{const node=el('button',label);node.type='button';node.addEventListener('click',fn);return node;};
const input=(value,label)=>{const node=el('input');node.value=value;node.setAttribute('aria-label',label);return node;};
const select=(choices,value,label)=>{const node=el('select');node.setAttribute('aria-label',label);for(const [v,text] of choices){const o=el('option',text);o.value=v;node.append(o);}node.value=value;return node;};
const row=(label,node)=>{const wrapper=el('label',label+' ');wrapper.style.cssText='display:block;margin:5px 0';wrapper.append(node);return wrapper;};
const pins=[5,16,17,18,19,21,22,23,25,26,27,32,33,34,35,36,39];

export function createArduinoInspector({source, replace, isCurrent=()=>true}) {
  const changes=new EventTarget(), mounts=new Set(); let selected={kind:'board'}, disposed=false;
  const model=()=>upgradeIoTDocument(readIoTDocument(source.value).model);
  function notify(){changes.dispatchEvent(new Event('change'));}
  async function mutate(fn) {
    if(disposed || !isCurrent()) throw Error('Select the owning Arduino document first.');
    const before=model(),next=structuredClone(before); fn(next); await replace(reconcileArduinoVariableEdits(source.value,before,next));
  }
  function choose(kind,id){selected={kind,id};notify();}
  const onInput=()=>notify(); source.addEventListener('input',onInput);
  function attach(render,host) {
    if(disposed)return ()=>{};
    const redraw=()=>{if(host.isConnected!==false)render(host);}; changes.addEventListener('change',redraw);mounts.add(redraw);redraw();
    return ()=>{changes.removeEventListener('change',redraw);mounts.delete(redraw);};
  }
  function layers(host) {
    host.replaceChildren(); let current;
    try {current=model();}catch(error){host.append(el('p',error.message));return;}
    const group=(title,kind)=>{const details=el('details');details.open=true;const summary=el('summary');summary.append(button(title,()=>choose(kind)));details.append(summary);host.append(details);return details;};
    const add=(parent,label,kind,id)=>{const item=el('div');item.style.paddingLeft='16px';item.append(button(label,()=>choose(kind,id)));parent.append(item);};
    const board=group('Board','board');add(board,current.board==='esp32-dev-module'?'ESP32 Dev Module':'No board selected','board');
    const gpio=group('GPIO','gpioGroup');for(const pin of current.pins)add(gpio,`${pin.name} — GPIO ${pin.gpio}`,'pin',pin.name);
    const variables=group('Variables','variableGroup');for(const variable of current.variables)add(variables,variable.name,'variable',variable.id);
    for(const variable of recognizeArduinoDeclarations(source.value))add(variables,`${variable.name} (${variable.scopeLabel}, source)`,'sourceVariable',variable.id);
    const functions=group('Functions','functions');const program=recognizeArduinoProcedures(source.value);for(const name of ['setup','loop'])if(program.functions[name])add(functions,name,'function',name);for(const helper of program.helpers || [])add(functions,`${helper.name} (source only)`,'function',helper.name);
    const events=group('Events','events');for(const block of current.version===4?current.entryPoints:(current.blocks || []).filter(b=>['buttonClicked','variableChanged'].includes(b.type)))add(events,(block.kind || block.type)==='buttonClicked'?'Button clicked':'Variable changed','event',block.id);
    const pages=group('Webpages','pages');for(const page of recognizeArduinoWebpages(source.value).resources)add(pages,page.name,'page',page.name);
    for(const page of recognizeDynamicArduinoPages(source.value))add(pages,`${page.name} (dynamic preview)`,'page',page.id);
    for(const widget of current.widgets)add(pages,widget.label || widget.id,'widget',widget.id);
    group('Network','network');
  }
  function properties(host) {
    host.replaceChildren(); let current;
    try {current=model();}catch(error){host.append(el('p',error.message));return;}
    const status=el('div');status.setAttribute('role','status');
    const run=async fn=>{try{await fn();status.textContent='Updated. Save the Arduino document to keep this change.';}catch(error){status.textContent=error.message;}};
    const pinFields=(item={name:'',gpio:5,direction:'output'})=>({
      name:input(item.name,'GPIO name'),gpio:select(pins.map(n=>[String(n),`GPIO ${n}${n>=34?' (input only)':''}`]),String(item.gpio),'Physical GPIO number'),
      direction:select([['input','Input'],['output','Output']],item.direction,'GPIO direction'),
    });
    const showPinFields=f=>host.append(row('Name',f.name),row('Physical GPIO',f.gpio),row('Direction',f.direction));
    if(selected.kind==='board'){
      host.append(el('h3','Board'));
      const board=select([['','No board selected'],['esp32-dev-module','ESP32 Dev Module']],current.board || '','Board model');
      host.append(row('Board model',board),el('p','Family: ESP32 · FQBN: esp32:esp32:esp32'),el('p','GPIO 34–39 in this profile are input-only.'),button('Apply board',()=>run(()=>mutate(m=>{m.board=board.value || null;}))),button('Compiler and device settings',async()=>{try{const {openArduinoRunPanel}=await import('/ArduinoFlash/ArduinoRunPanel.mjs');await openArduinoRunPanel('settings');}catch(error){status.textContent=error.message;}}));
    }else if(selected.kind==='gpioGroup'){
      host.append(el('h3','Add GPIO assignment'));const f=pinFields();showPinFields(f);
      host.append(button('Add GPIO',()=>run(async()=>{const name=f.name.value.trim();await mutate(m=>m.pins.push({name,gpio:Number(f.gpio.value),direction:f.direction.value}));choose('pin',name);})));
    }else if(selected.kind==='pin'){
      const item=current.pins.find(p=>p.name===selected.id);if(!item){host.append(el('p','GPIO assignment no longer exists.'));return;}
      host.append(el('h3','GPIO assignment'));const f=pinFields(item);showPinFields(f);
      host.append(button('Apply GPIO',()=>run(async()=>{const name=f.name.value.trim();await mutate(m=>{const pin=m.pins.find(p=>p.name===item.name);pin.name=name;pin.gpio=Number(f.gpio.value);pin.direction=f.direction.value;for(const block of m.blocks || [])if(block.type==='digitalWrite' && block.pin===item.name)block.pin=name;
        if(m.version===4 && pin.gpio!==item.gpio) {
          const program=recognizeArduinoProcedures(source.value,{variables:m.variables});
          function uses(nodes){return (nodes || []).some(node=>(['digitalWrite','pinMode'].includes(node.type) && Number(node.args?.[0]?.text)===item.gpio) || uses(node.body) || uses(node.elseBody));}
          if (program.errors.length || Object.values(program.functions).some(fn=>uses(fn.statements))) throw Error('Update the handwritten GPIO references before changing this pin.');
        }
        function update(nodes){for(const node of nodes || []){if(node.type==='digitalWrite' && node.pinName===item.name){node.pinName=name;node.args[0].text=String(pin.gpio);}update(node.body);update(node.elseBody);}}
        if(m.version===4)for(const event of m.entryPoints)update(event.body);
      });choose('pin',name);})),
        button('Delete GPIO',()=>run(async()=>{await mutate(m=>{if((m.blocks || []).some(b=>b.type==='digitalWrite'&&b.pin===item.name))throw Error('Remove the GPIO block references first.');m.pins=m.pins.filter(p=>p.name!==item.name);});choose('gpioGroup');})));
      try {
        const server=recognizeArduinoWebpages(source.value).resources.flatMap(page=>page.routes)[0]?.server;
        if (server && !source.value.includes('@nv-fw-hook')) for (const conflict of inspectArduinoWebController(source.value,current,server,analyzeArduinoProceduralReferences(source.value,current)).conflicts.filter(c=>c.pin===item.gpio)) {
          host.append(el('p',`Handwritten GPIO conflict: ${conflict.text}`));
          if (conflict.removable) host.append(button('Remove handwritten GPIO write',()=>run(()=>{
            if (!isCurrent()) throw Error('Select the owning Arduino document first.');
            if (source.value.slice(conflict.start,conflict.end)!==conflict.text) throw Error('Source changed; review this conflict again.');
            return replace(source.value.slice(0,conflict.start)+source.value.slice(conflict.end));
          })));
        }
      } catch { /* Firmware generation reports source it cannot inspect. */ }
    }else if(selected.kind==='sourceVariable'){
      const item=recognizeArduinoDeclarations(source.value).find(variable=>variable.id===selected.id);
      if(!item){host.append(el('p','Source declaration no longer exists.'));return;}
      const editableType=editableArduinoDeclarationType(item);
      host.append(el('h3','Source declaration'),el('p',`Scope: ${item.scopeLabel} (change scope in source)`));
      if (!editableType || item.initializerKind==='opaque') {
        host.append(el('p',`Name: ${item.name}`),el('p',`Type: ${item.type}`),el('p',`Initializer: ${item.initializer ?? '(none)'}`),el('p','This declaration uses unsupported syntax. Edit it in the Source Editor.'));
      } else {
        const name=input(item.name,'Source declaration name'), initial=input(item.initializer ?? '','Source declaration initializer');
        const type=select(['bool','char','int','unsigned int','long','unsigned long','float','String','char*'].map(value=>[value,value]),editableType,'Source declaration type');
        const constant=el('input');constant.type='checkbox';constant.checked=item.constant;constant.setAttribute('aria-label','Source declaration const');
        host.append(row('Name',name),row('Type',type),row('Initial value (C++ literal)',initial),row('Const',constant),el('p','Renaming is available only for unused local declarations; referenced names require source editing.'));
        host.append(button('Apply source declaration',()=>run(async()=>{
          if (!isCurrent()) throw Error('Select the owning Arduino document first.');
          const snapshot=source.value;
          const next=editArduinoDeclaration(snapshot,item.id,{name:name.value,type:type.value,initializer:initial.value,constant:constant.checked});
          if (source.value!==snapshot) throw Error('The source changed; select the declaration again.');
          await replace(next);
          const replacement=recognizeArduinoDeclarations(source.value).find(variable=>variable.scope===item.scope && variable.name===name.value.trim());
          if(replacement) choose('sourceVariable',replacement.id);
        })));
      }
    }else if(selected.kind==='variableGroup'||selected.kind==='variable'){
      const item=selected.kind==='variable'?current.variables.find(v=>v.id===selected.id):null;
      if(selected.kind==='variable'&&!item){host.append(el('p','Variable no longer exists.'));return;}
      host.append(el('h3',item?(iotVariableType(item)==='bool'?'Boolean variable':'Unsigned long variable'):'Add variable'));
      const name=input(item?.name || '','Variable name'), initial=el('input');initial.setAttribute('aria-label','Variable initial value');
      const type=select([['bool','Boolean'],['uint32','Unsigned long']],iotVariableType(item),'Variable type');type.disabled=Boolean(item);
      const access=select([['private','Private'],['read','Read only'],['readwrite','Read/write']],item?.access || 'private','Variable web access');
      const setType=()=>{const numeric=type.value==='uint32';initial.type=numeric?'number':'checkbox';if(numeric){initial.min='0';initial.max='4294967295';initial.step='1';initial.value=String(item?.initial ?? 0);}else initial.checked=Boolean(item?.initial);};
      type.addEventListener('change',setType);setType();
      host.append(row('Name',name),row('Data type',type),el('p','Scope: global'),row('Initial value',initial),row('Web access',access));
      host.append(button(item?'Apply variable':'Add variable',()=>run(async()=>{const id=item?.id || 'i'+crypto.randomUUID().replaceAll('-','');await mutate(m=>{
        if(type.value==='uint32' && m.version<3) Object.assign(m,upgradeIoTTypedDocument(m));
        const value=type.value==='uint32'?Number(initial.value):initial.checked;
        if(item){const v=m.variables.find(v=>v.id===id);v.name=name.value.trim();v.initial=value;v.access=access.value;}
        else m.variables.push({id,name:name.value.trim(),initial:value,access:access.value,...(m.version>=3?{type:type.value}:{})});
      });choose('variable',id);}))); 
      if(item)host.append(button('Delete variable',()=>run(async()=>{await mutate(m=>{if((m.blocks || []).some(b=>b.variable===item.id)||m.widgets.some(w=>w.variable===item.id))throw Error('Remove the variable references first.');m.variables=m.variables.filter(v=>v.id!==item.id);});choose('variableGroup');})));
    }else if(selected.kind==='event'){
      const item=(current.version===4?current.entryPoints:current.blocks).find(b=>b.id===selected.id);host.append(el('h3','Event'),el('p',item ? `${item.kind || item.type} — configure its binding in Blockly.` : 'Event no longer exists.'));
    }else if(selected.kind==='widget'){
      const item=current.widgets.find(w=>w.id===selected.id);host.append(el('h3','Webpage element'),el('p',item?`${item.label || item.id} (${item.type}); edit its binding and appearance in the webpage editor.`:'Element no longer exists.'));
    }else if(selected.kind==='block') host.append(el('h3','Blockly block'),el('p',selected.id || 'Select a block.'));
    else host.append(el('p',`Select a ${selected.kind==='gpioGroup'?'GPIO assignment':selected.kind==='variableGroup'?'variable':'document item'} to inspect it.`));
    host.append(status);
  }
  return {
    layers:{id:'arduino',title:'Arduino Layers',attachHost:host=>attach(layers,host)},
    properties:{title:'Arduino Properties',attachHost:host=>attach(properties,host)},
    selectBlock(label){choose('block',label);},
    destroy(){disposed=true;source.removeEventListener('input',onInput);for(const redraw of mounts)changes.removeEventListener('change',redraw);mounts.clear();},
  };
}
