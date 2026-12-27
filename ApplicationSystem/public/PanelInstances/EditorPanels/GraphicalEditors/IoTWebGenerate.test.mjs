import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { generateIoTWebScript } from './IoTWebGenerate.mjs';

test('numeric webpage controls synchronize and ignore stale polling responses', async () => {
  const model={widgets:[{id:'display',type:'display',variable:'interval'},{id:'slider',type:'slider',variable:'interval'},{id:'number',type:'numberInput',variable:'interval'}]};
  class Element {
    constructor(){this.events={};this.attrs={};this.value='';this.textContent='';this.disabled=false;this.hidden=false;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(name,value){this.attrs[name]=String(value);}
    getAttribute(name){return this.attrs[name]??null;}
    append(...children){this.children=children;}
  }
  const elements=Object.fromEntries(['display','slider','number'].map(id=>[id,new Element()]));
  const forms=[],timers=[],state={interval:500};let delayPoll=false,resolvePoll;
  const document={activeElement:null,body:{append(){}},createElement(name){const element=new Element();if(name==='form')forms.push(element);return element;},querySelector(selector){const id=selector.match(/data-nv-iot-widget="([^"]+)"/)?.[1];return elements[id] || null;}};
  const response=body=>({status:200,ok:true,json:async()=>body});
  const fetch=async(path,options={})=>{
    if(path==='/__nodevision/state') {const snapshot={...state};if(delayPoll){delayPoll=false;return new Promise(resolve=>{resolvePoll=()=>resolve(response(snapshot));});}return response(snapshot);}
    assert.equal(path,'/__nodevision/value');assert.equal(options.headers['X-Nodevision-Action'],'1');
    const params=options.body;assert.ok(['slider','number'].includes(params.get('control')));state.interval=Number(params.get('value'));return response({ok:true});
  };
  const script=generateIoTWebScript(model).replace(/^<script[^>]*>\n/,'').replace(/\n<\/script>$/,'');
  vm.runInNewContext(script,{document,fetch,URLSearchParams,setInterval:fn=>timers.push(fn),btoa:s=>Buffer.from(s).toString('base64'),console});
  const form=forms[0];form.children[0].value='user';form.children[1].value='password';await form.events.submit({preventDefault(){}});
  assert.equal(elements.display.textContent,'500');assert.equal(elements.slider.value,'500');assert.equal(elements.number.value,'500');
  elements.slider.value='250';await elements.slider.events.change();assert.equal(state.interval,250);assert.equal(elements.number.value,'250');assert.equal(elements.display.textContent,'250');
  elements.number.value='500';await elements.number.events.change();assert.equal(state.interval,500);assert.equal(elements.slider.value,'500');assert.equal(elements.display.textContent,'500');
  delayPoll=true;const oldPoll=timers[0]();await Promise.resolve();assert.ok(resolvePoll);
  elements.slider.value='1000';await elements.slider.events.change();assert.equal(elements.number.value,'1000');
  resolvePoll();await oldPoll;assert.equal(elements.number.value,'1000');assert.equal(elements.slider.value,'1000');assert.equal(elements.display.textContent,'1000');
});
