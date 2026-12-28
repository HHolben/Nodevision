import test from 'node:test';
import assert from 'node:assert/strict';
import { createArduinoSerialReviews } from './ArduinoSerialReview.mjs';
function fixture(t){
  let companion,port={port:'/dev/ttyUSB0',vendorId:'10c4',productId:'ea60',serialNumber:'0001'},state=null,opens=0,closes=0;const writes=[],locks=new Set();let now=1000;
  const serialStore={get:()=>state,connect:async()=>{opens++;state={serial:{isOpen:true,write:(text,done)=>{writes.push(text);done();}},lines:[{text:'heartbeat',at:1000}]};return state;},disconnect:async()=>{closes++;state=null;}};
  const reviews=createArduinoSerialReviews({listPorts:async()=>port?[port]:[],serialStore,portLocks:locks,clock:()=>now,startOrigin:async options=>{companion=options.companion;return {launchUrl:'http://review.localhost',close:async()=>{}};}});t.after(()=>reviews.dispose());
  return {reviews,locks,writes,get companion(){return companion;},get opens(){return opens;},get closes(){return closes;},setPort:value=>port=value,advance:ms=>{now+=ms;}};
}
test('discovery and proposal do not open a port; isolated approval controls connect, write and disconnect',async t=>{
  const f=fixture(t),review=await f.reviews.create('session','/dev/ttyUSB0');assert.equal(f.opens,0);
  assert.throws(()=>f.reviews.heartbeat(review.id,'other'),/unavailable/);
  await assert.rejects(f.companion({action:'write',text:'test',ending:'lf'}),/Invalid/);
  await f.companion({action:'connect',baud:115200});assert.equal(f.opens,1);
  assert.equal((await f.companion({action:'poll'})).lines[0].text,'heartbeat');
  await f.companion({action:'write',text:'test',ending:'crlf'});assert.deepEqual(f.writes,['test\r\n']);
  await f.companion({action:'disconnect'});assert.equal(f.closes,1);
});
test('rejects a replaced device, expired lease and a port locked by upload',async t=>{
  const a=fixture(t);await a.reviews.create('session','/dev/ttyUSB0');a.setPort({port:'/dev/ttyUSB0',vendorId:'aaaa',productId:'ea60'});await assert.rejects(a.companion({action:'connect',baud:115200}),/changed/);assert.equal(a.opens,0);
  const b=fixture(t);await b.reviews.create('session','/dev/ttyUSB0');b.advance(3000);await assert.rejects(b.companion({action:'connect',baud:115200}),/expired/);assert.equal(b.opens,0);
  const c=fixture(t);await c.reviews.create('session','/dev/ttyUSB0');c.locks.add('/dev/ttyUSB0');await assert.rejects(c.companion({action:'connect',baud:115200}),/busy/);assert.equal(c.opens,0);
});
