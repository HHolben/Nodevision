// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterModalTransform.test.mjs
// Verifies centered modal rotation, constrained movement and scaling without changing source data.
import assert from 'node:assert/strict';
import { modalPatch } from './RasterModalTransform.mjs';
const initial={x:10,y:20,width:8,height:4,rotation:0};
const session={initial,start:{x:18,y:22},kind:'rotate',axis:null};
assert.ok(Math.abs(modalPatch(session,{x:14,y:26}).rotation-90)<1e-9);
session.kind='grab';session.axis='x';assert.deepEqual(modalPatch(session,{x:21,y:30}),{x:13,y:20});
session.axis='y';assert.deepEqual(modalPatch(session,{x:21,y:30}),{x:10,y:28});
session.kind='scale';session.axis=null;assert.deepEqual(modalPatch(session,{x:22,y:22}),{x:6,y:18,width:16,height:8});
session.axis='x';assert.deepEqual(modalPatch(session,{x:22,y:22}),{x:6,y:20,width:16,height:4});
session.axis='y';assert.deepEqual(modalPatch(session,{x:22,y:22}),{x:10,y:18,width:8,height:8});
assert.deepEqual(initial,{x:10,y:20,width:8,height:4,rotation:0});
