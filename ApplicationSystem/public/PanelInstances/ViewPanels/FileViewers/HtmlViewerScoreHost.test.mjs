// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerScoreHost.test.mjs
// Verify untrusted frame messages can only position already-authorized score components.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mountHtmlViewerScores } from './HtmlViewerScoreHost.mjs';

test('score host accepts only bounded layouts from its own frame and disposes once', async () => {
  const old={document:globalThis.document,window:globalThis.window,getComputedStyle:globalThis.getComputedStyle};
  const listeners=new Map();let cleanup=0, installs=0;
  function element(){return {style:{},children:[],attrs:{},append(...nodes){this.children.push(...nodes);},setAttribute(k,v){this.attrs[k]=v;},remove(){this.removed=true;}};}
  globalThis.document={createElement:element};
  globalThis.window={addEventListener:(name,handler)=>listeners.set(name,handler),removeEventListener:(name,handler)=>{if(listeners.get(name)===handler)listeners.delete(name);}};
  globalThis.getComputedStyle=()=>({position:'static'});
  try {
    const panel=element();panel.getBoundingClientRect=()=>({left:10,top:20,width:500,height:300});
    let scale=1;
    const frame={contentWindow:{},clientWidth:500,clientHeight:300,getBoundingClientRect:()=>({left:10,top:20,width:500*scale,height:300*scale})};
    const release=mountHtmlViewerScores(panel,frame,'notes/page.html',[{id:'owned',reference:'song.mid',config:''}],{
      createResources:()=>({acquire:async()=> 'blob:test',dispose(){}}),
      install:(root,options)=>{installs++;assert.equal(options.sourcePath,'notes/page.html');assert.equal(root.children[0].attrs['data-nv-midi-score'],'song.mid');return()=>cleanup++;}});
    await Promise.resolve();
    const layer=panel.children[0], host=layer.children[0], send=listeners.get('message');
    send({source:{},data:{kind:'nodevision-score-layout',items:[{id:'owned',x:1,y:2,width:100,height:100}]}});assert.equal(host.style.display,undefined);
    send({source:frame.contentWindow,data:{kind:'nodevision-score-layout',items:[{id:'other',x:1,y:2,width:100,height:100,reference:'secret.mid'}]}});assert.equal(host.style.display,'none');
    send({source:frame.contentWindow,data:{kind:'nodevision-score-layout',items:[{id:'owned',x:2,y:3,width:120,height:180,reference:'secret.mid'}]}});
    assert.equal(host.style.display,'block');assert.equal(host.children[0].attrs['data-nv-midi-score'],'song.mid');
    scale=2;listeners.get('nv-panel-zoom-pan-updated')({detail:{panel}});assert.equal(host.style.left,'4px');assert.equal(host.style.width,'240px');
    send({source:frame.contentWindow,data:{kind:'nodevision-score-layout',items:[{id:'owned',x:2,y:3,width:Infinity,height:180}]}});assert.equal(host.style.display,'none');
    release();release();assert.equal(installs,1);assert.equal(cleanup,1);assert.equal(listeners.size,0);assert.ok(layer.removed);
  } finally {globalThis.document=old.document;globalThis.window=old.window;globalThis.getComputedStyle=old.getComputedStyle;}
});
