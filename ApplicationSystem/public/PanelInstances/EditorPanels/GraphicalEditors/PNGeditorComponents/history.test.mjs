// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/history.test.mjs
// Verifies transaction snapshots, redo and bounded history storage for raster documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History } from './history.mjs';
test('one history entry restores an edit, supports redo and evicts older large snapshots',()=>{
  let value=0;
  const ctx={getImageData:()=>({data:new Uint8ClampedArray([value,0,0,255])}),putImageData:image=>{value=image.data[0];}};
  const canvas={width:1,height:1,getContext:()=>ctx}, history=new History(ctx,30,8);
  history.push(canvas);value=1;history.push(canvas);value=2;history.push(canvas);value=3;
  assert.equal(history.undoStack.length,2);history.undo(canvas);assert.equal(value,2);history.undo(canvas);assert.equal(value,1);
  history.redo(canvas);assert.equal(value,2);history.push(canvas);assert.equal(history.canRedo(),false);
});
