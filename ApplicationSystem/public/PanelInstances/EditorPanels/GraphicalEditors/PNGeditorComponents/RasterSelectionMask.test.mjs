// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionMask.test.mjs
// Checks image-space mapping, shape masks, concavity, boolean selection modes and masked extraction.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientToPixel, pixelBounds, createShapeMask, combineMasks, invertMask, maskBounds, extractMasked } from './RasterSelectionMask.mjs';
test('client coordinates use rendered canvas dimensions regardless of zoom or scroll', () => {
  for (const scale of [.25, 1, 2, 1.37]) {
    const canvas = { width: 100, height: 80, getBoundingClientRect: () => ({ left: -32, top: 19, width: 100 * scale, height: 80 * scale }) };
    const p = clientToPixel(canvas, -32 + 17 * scale, 19 + 27 * scale);
    assert.ok(Math.abs(p.x - 17) < 1e-9); assert.ok(Math.abs(p.y - 27) < 1e-9);
    assert.deepEqual(clientToPixel(canvas, -1000, 1000), { x: 0, y: 79 });
  }
});
test('rectangles handle all directions and ellipses exclude their corners', () => {
  for (const [a,b] of [[{x:1,y:1},{x:4,y:4}],[{x:4,y:1},{x:1,y:4}],[{x:1,y:4},{x:4,y:1}],[{x:4,y:4},{x:1,y:1}]]) {
    assert.deepEqual(pixelBounds(a,b,6,6), {x:1,y:1,width:4,height:4});
    const ellipse=createShapeMask(6,6,'ellipseselect',[a,b]); assert.equal(ellipse[7],0); assert.equal(ellipse[2*6+2],1);
  }
});
test('concave lasso and mask set operations preserve actual selected pixels', () => {
  const poly=[{x:0,y:0},{x:5,y:0},{x:5,y:2},{x:2,y:2},{x:2,y:5},{x:0,y:5}];
  const mask=createShapeMask(5,5,'lassoselect',poly); assert.equal(mask[4*5+4],0); assert.equal(mask[4*5+1],1);
  const square=createShapeMask(5,5,'rectselect',[{x:1,y:1},{x:3,y:3}]);
  assert.equal(combineMasks(mask,square,'add')[3*5+3],1); assert.equal(combineMasks(mask,square,'subtract')[1*5+1],0);
  assert.equal(combineMasks(mask,square,'intersect')[4*5+1],0); assert.equal(invertMask(mask)[4*5+4],1);
  assert.deepEqual(maskBounds(mask,5,5),{x:0,y:0,width:5,height:5});
  const image=new Uint8ClampedArray(5*5*4).fill(200), clipped=extractMasked(image,mask,5,{x:0,y:0,width:5,height:5});
  assert.equal(clipped.data[(4*5+4)*4+3],0); assert.equal(clipped.data[(4*5+1)*4+3],200);
});
