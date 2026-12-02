// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/saveFile/RasterSave.test.mjs
// Ensures raster saves use the requested encoding, JPEG background and pending-transform commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveRasterCanvas } from './utils.mjs';
test('PNG and JPEG saves use the matching MIME type and flatten JPEG onto the configured color', async t => {
  const previous={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,HTMLCanvasElement:globalThis.HTMLCanvasElement};
  t.after(()=>Object.assign(globalThis,previous));
  const operations=[], writes=[];
  class Canvas { constructor(){this.width=4;this.height=3;} getContext(){return {set fillStyle(value){operations.push(['background',value]);},fillRect(...args){operations.push(['fill',...args]);},drawImage(source){operations.push(['draw',source]);}};} toDataURL(mime){operations.push(['encode',mime]);return `data:${mime};base64,YWJj`;} }
  globalThis.HTMLCanvasElement=Canvas;const original=new Canvas();
  globalThis.window={rasterCanvas:original,__nvRasterEditorApi:{prepareSave:()=>operations.push(['commit']),getJpegBackground:()=> '#12ab34'}};
  globalThis.document={createElement:name=>{assert.equal(name,'canvas');return new Canvas();}};
  globalThis.fetch=async(_url,request)=>{writes.push(JSON.parse(request.body));return {ok:true,json:async()=>({success:true})};};
  assert.equal(await saveRasterCanvas('photo.JPG'),true);assert.equal(writes[0].mimeType,'image/jpeg');assert.equal(writes[0].content,'YWJj');
  assert.deepEqual(operations.slice(0,4),[['commit'],['background','#12ab34'],['fill',0,0,4,3],['draw',original]]);
  assert.equal(await saveRasterCanvas('art.png'),true);assert.equal(writes[1].mimeType,'image/png');
});
