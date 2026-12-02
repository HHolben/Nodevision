// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterTransformGeometry.test.mjs
// Checks anchored resize math across rotation, skew, flips and proportional corner gestures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resizeFloating, transformBasis } from './RasterTransformGeometry.mjs';
const world=(f,lx,ly)=>{const {a,b,c,d,cos,sin}=transformBasis(f),x=a*lx*f.width/2+c*ly*f.height/2,y=b*lx*f.width/2+d*ly*f.height/2;return [f.x+f.width/2+x*cos-y*sin,f.y+f.height/2+x*sin+y*cos];};
test('resizing preserves the opposite corner after rotation, skew and flipping',()=>{
 for(const props of [{rotation:0,skewX:0,skewY:0,flipX:false,flipY:false},{rotation:47,skewX:20,skewY:-15,flipX:true,flipY:false}]){
  const f={x:15,y:25,width:20,height:10,...props}, before=world(f,-1,-1), change=resizeFloating(f,'se',12,8,true), after=world({...f,...change},-1,-1);
  assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1])<1e-9);assert.ok(Math.abs(change.width/change.height-2)<1e-9);
 }
});
test('edge handles scale only their own axis and singular transforms are rejected',()=>{
 const f={x:0,y:0,width:20,height:10,rotation:0,skewX:0,skewY:0,flipX:false,flipY:false};
 assert.equal(resizeFloating(f,'e',7,5).height,10);assert.equal(resizeFloating(f,'s',7,5).width,20);
 assert.equal(resizeFloating({...f,skewX:45,skewY:45},'e',1,0),null);
});
