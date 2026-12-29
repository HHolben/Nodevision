// Nodevision/scripts/test-raster-img1-browser.mjs
// This script runs disposable authenticated production PNG and JPEG selection checks in Chromium.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-raster-img1-'); process.env.NODEVISION_ROOT = temp;
let server, browser;
try {
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
for (const name of ['fixture.png','fixture.jpg','pixel.png']) {
  const result = spawnSync('convert', ['-size',name==='pixel.png'?'32x32':'80x60','xc:#ee2211','-fill','#1122ee','-draw','rectangle 8,8 11,11',path.join(temp,'Notebook',name)], {encoding:'utf8'});
  if (result.status !== 0) throw Error(result.stderr);
}
const gltf=Buffer.from(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}],scene:0}));const padded=Buffer.alloc(Math.ceil(gltf.length/4)*4,0x20);gltf.copy(padded);const glb=Buffer.alloc(20+padded.length);glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(padded.length,12);glb.writeUInt32LE(0x4e4f534a,16);padded.copy(glb,20);await fs.writeFile(path.join(temp,'Notebook','empty.glb'),glb);
const texture = await fs.readFile(path.join(temp, 'Notebook', 'fixture.png'));
const blocks = [], views = [];
let binOffset = 0;
function block(data) {
  const pad = (4 - binOffset % 4) % 4;
  if (pad) { blocks.push(Buffer.alloc(pad)); binOffset += pad; }
  const index = views.length;
  views.push({ buffer: 0, byteOffset: binOffset, byteLength: data.length });
  blocks.push(data); binOffset += data.length; return index;
}
function f32(values) { const data = Buffer.alloc(values.length * 4); values.forEach((n,i) => data.writeFloatLE(n, i * 4)); return data; }
const positionView = block(f32([-1,-1,0, 1,-1,0, 0,1,0]));
const uvView = block(f32([0,0, 1,0, .5,1]));
const timeView = block(f32([0,1]));
const motionView = block(f32([0,0,0, 0,1,0]));
const textureView = block(texture), bin = Buffer.concat(blocks), paddedBin = Buffer.alloc((bin.length + 3) & ~3); bin.copy(paddedBin);
const complex = { asset:{version:'2.0',generator:'mesh preservation test',extras:{owner:'keep'}}, extensionsUsed:['KHR_materials_unlit'], scene:0,
  scenes:[{name:'Original scene',nodes:[0,1,2],extras:{keep:'scene'}}],
  nodes:[{name:'Textured mesh',mesh:0},{name:'Second mesh',mesh:1,translation:[2,0,0]},{name:'Camera',camera:0}],
  meshes:[{name:'Textured',primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]},{name:'Colored',primitives:[{attributes:{POSITION:0},material:1}]}],
  materials:[{name:'Texture material',pbrMetallicRoughness:{baseColorTexture:{index:0}}},{name:'Unlit material',extensions:{KHR_materials_unlit:{}},pbrMetallicRoughness:{baseColorFactor:[1,0,0,1]}}],
  textures:[{source:0}],images:[{bufferView:textureView,mimeType:'image/png'}], cameras:[{type:'perspective',perspective:{yfov:1,znear:.1}}],
  animations:[{name:'Moving animation',samplers:[{input:2,output:3}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}],
  accessors:[{bufferView:positionView,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]},{bufferView:uvView,componentType:5126,count:3,type:'VEC2'},{bufferView:timeView,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:motionView,componentType:5126,count:2,type:'VEC3'}],
  bufferViews:views,buffers:[{byteLength:bin.length}] };
const complexJson = Buffer.from(JSON.stringify(complex)), complexPadded = Buffer.alloc((complexJson.length + 3) & ~3, 32); complexJson.copy(complexPadded);
const complexGlb = Buffer.alloc(28 + complexPadded.length + paddedBin.length);
complexGlb.writeUInt32LE(0x46546c67,0); complexGlb.writeUInt32LE(2,4); complexGlb.writeUInt32LE(complexGlb.length,8);
complexGlb.writeUInt32LE(complexPadded.length,12); complexGlb.writeUInt32LE(0x4e4f534a,16); complexPadded.copy(complexGlb,20);
complexGlb.writeUInt32LE(paddedBin.length,20+complexPadded.length); complexGlb.writeUInt32LE(0x004e4942,24+complexPadded.length); paddedBin.copy(complexGlb,28+complexPadded.length);
await fs.writeFile(path.join(temp,'Notebook','complex.glb'),complexGlb);
const originalObj = '# Preserve comment\nmtllib example.mtl\no Original\ng GroupA\nv -1 -1 0\nv 1 -1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\nvn 0 0 1\nusemtl MatA\ns 2\nf 1/1/1 2/2/1 3/3/1\nl 1 2\np 3\n# trailing metadata\n';
await fs.writeFile(path.join(temp, 'Notebook', 'triangle.obj'), originalObj);
await fs.writeFile(path.join(temp, 'Notebook', 'triangle.stl'), 'solid triangle\nfacet normal 0 0 1\nouter loop\nvertex -1 -1 0\nvertex 1 -1 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid triangle\n');
await fs.writeFile(path.join(temp, 'Notebook', 'transform.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect id="target" x="40" y="30" width="90" height="50" fill="red"/></svg>');
const { default: createApp } = await import('../ApplicationSystem/server.mjs');
const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
server = http.createServer(app);
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', ...(process.env.NV_RASTER_DEVICE_SCALE_FACTOR ? [`--force-device-scale-factor=${process.env.NV_RASTER_DEVICE_SCALE_FACTOR}`] : []), '--remote-debugging-pipe', `--user-data-dir=${path.join(temp, 'browser')}`, 'about:blank'], { detached:true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
browser.stderr.on('data', data => process.stderr.write(data));
  let sequence = 0, buffer = '', dialogCount = 0; const pending = new Map();
  browser.stdio[4].on('data', data => {
    buffer += data.toString(); let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      const entry = pending.get(message.id);
      if (!entry) { if (message.method === 'Page.javascriptDialogOpening') { dialogCount++; console.log('MESH_DIALOG', message.params.message); browser.stdio[3].write(JSON.stringify({id:++sequence,method:'Page.handleJavaScriptDialog',params:{accept:true},sessionId:message.sessionId})+'\0'); } if (message.method === 'Runtime.consoleAPICalled' && message.params?.args?.[0]?.value === 'RASTER_CHECK') console.log('RASTER_CHECK', message.params.args[1]?.value); continue; }
      pending.delete(message.id); message.error ? entry.reject(Error(message.error.message)) : entry.resolve(message.result);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out`)); }, params.awaitPromise ? 90000 : 20000);
    timer.unref(); pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    browser.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  console.log('RASTER_STAGE target', target?.targetId);
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Runtime.enable', {}, sessionId); await call('Page.enable', {}, sessionId);
  console.log('RASTER_STAGE attached');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const result = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (result.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }

  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  };
  await evaluate(`(async()=>{const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await new Promise(r=>setTimeout(r,50));if(document.querySelector('#app-shell')?.classList.contains('hidden'))throw Error('login failed');window.meshWorkspace=await import('/panels/workspace.mjs');})()`);
  const click = async selector => {
    const rect = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height};})()`);
    if (!rect.width || !rect.height) throw Error(`Not visible: ${selector}`);
    await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:rect.x, y:rect.y }, sessionId);
    await call('Input.dispatchMouseEvent', { type:'mousePressed', x:rect.x, y:rect.y, button:'left', clickCount:1 }, sessionId);
    await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:rect.x, y:rect.y, button:'left', clickCount:1 }, sessionId);
  };
  const expectedVertices={Vertex:1,Plane:4,Ellipse:33,Cube:8,Sphere:482,Cylinder:66};
  for (const name of (process.env.NV_MESH_FORMATS || 'triangle.stl,triangle.obj,empty.glb,complex.glb').split(',')) {
    let totalVertices = name==='empty.glb' ? 0 : 3;
    await evaluate(`(async()=>{await window.meshWorkspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:${JSON.stringify(name)}}); await new Promise(r=>setTimeout(r,600));})()`);
    console.log('MESH_STATE',name,await evaluate(`JSON.stringify({mode:window.NodevisionState.currentMode,path:window.NodevisionState.activeEditorFilePath,can:window.NodevisionState.meshCanInsert,handler:String(window.NodevisionState.activeActionHandler).slice(0,100),buttons:[...document.querySelectorAll('#sub-toolbar button')].map(b=>b.title)})`));
    await click('#global-toolbar [data-heading="Insert"] > button');
    await new Promise(r=>setTimeout(r,100));
    console.log('MESH_MENU', name, await evaluate(`JSON.stringify([...document.querySelectorAll('[data-heading="Mesh"]')].map(e=>({html:e.outerHTML.slice(0,500),rect:e.getBoundingClientRect().toJSON()})))`));
    await click('#global-toolbar [data-heading="Mesh"] > button');
    await new Promise(r=>setTimeout(r,100));
    await click('#global-toolbar [data-heading="Cube"] > button');
    await new Promise(r=>setTimeout(r,150));
    totalVertices += 8;
    if (!await evaluate('window.NodevisionState.fileIsDirty')) throw Error('Dropdown cube did not mark dirty: '+name);
    await click('#global-toolbar [data-heading="Edit"] > button');
    await click('#global-toolbar [data-heading="Undo Mesh Edit"] > button');
    await click('#global-toolbar [data-heading="Edit"] > button');
    await click('#global-toolbar [data-heading="Redo Mesh Edit"] > button');
    if (dialogCount) throw Error('Dropdown or history opened unexpected dialog: '+name);
    console.log('MESH_DROPDOWN_HISTORY',name,'cube, undo, redo clicked');
    if (name.endsWith('.glb')) {
      const { readGlbDocument } = await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/GLBAppendPrimitives.mjs');
      const position = async copy => {
        const copyPath = name.replace(/\.glb$/, '-') + copy;
        if (!await evaluate(`window.GLBEditorContext.saveAppendOnly(${JSON.stringify(copyPath)})`)) throw Error('Could not save history probe');
        const doc = readGlbDocument(await fs.readFile(path.join(temp, 'Notebook', copyPath))).json;
        return doc.nodes[doc.nodes.length - 1].translation;
      };
      const before = await position('before-move.glb');
      await call('Input.dispatchKeyEvent', {type:'keyDown', key:'ArrowRight', code:'ArrowRight', windowsVirtualKeyCode:39}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp', key:'ArrowRight', code:'ArrowRight', windowsVirtualKeyCode:39}, sessionId);
      const moved = await position('moved.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Undo Mesh Edit"] > button');
      const undone = await position('undone.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Redo Mesh Edit"] > button');
      const redone = await position('redone.glb');
      if (!(moved[0] > before[0]) || JSON.stringify(before) !== JSON.stringify(undone) || JSON.stringify(moved) !== JSON.stringify(redone)) throw Error('GLB move/undo/redo failed: '+JSON.stringify({before,moved,undone,redone}));
      console.log('MESH_GLB_TRANSFORM move, undo and redo preserve node transforms');
      const width = async copy => {
        const copyPath = name.replace(/\.glb$/, '-') + copy;
        if (!await evaluate(`window.GLBEditorContext.saveAppendOnly(${JSON.stringify(copyPath)})`)) throw Error('Could not save property probe');
        const doc = readGlbDocument(await fs.readFile(path.join(temp, 'Notebook', copyPath))).json;
        const accessor = doc.accessors[doc.meshes[doc.nodes.at(-1).mesh].primitives[0].attributes.POSITION];
        return accessor.max[0] - accessor.min[0];
      };
      const priorWidth = await width('width-before.glb');
      await click('[data-mesh-properties] [data-mesh-parameter="width"]');
      await call('Input.dispatchKeyEvent', {type:'keyDown',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65}, sessionId);
      await call('Input.insertText', {text:'2'}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}, sessionId);
      const changedWidth = await width('width-changed.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Undo Mesh Edit"] > button');
      const undoneWidth = await width('width-undone.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Redo Mesh Edit"] > button');
      const redoneWidth = await width('width-redone.glb');
      if (Math.abs(changedWidth - 2) > 1e-6 || Math.abs(undoneWidth - priorWidth) > 1e-6 || Math.abs(redoneWidth - 2) > 1e-6) throw Error('GLB property undo/redo failed: '+JSON.stringify({priorWidth,changedWidth,undoneWidth,redoneWidth}));
      console.log('MESH_GLB_PROPERTIES width, undo and redo verified');
      const nodeCount = async copy => {
        const copyPath = name.replace(/\.glb$/, '-') + copy;
        if (!await evaluate(`window.GLBEditorContext.saveAppendOnly(${JSON.stringify(copyPath)})`)) throw Error('Could not save deletion probe');
        return readGlbDocument(await fs.readFile(path.join(temp, 'Notebook', copyPath))).json.scenes[0].nodes.length;
      };
      const beforeDelete = await nodeCount('delete-before.glb');
      await evaluate(`document.querySelector('[data-nv-graphical-editor-root] canvas').parentElement.focus()`);
      await call('Input.dispatchKeyEvent', {type:'keyDown', key:'Delete', code:'Delete', windowsVirtualKeyCode:46}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp', key:'Delete', code:'Delete', windowsVirtualKeyCode:46}, sessionId);
      const deleted = await nodeCount('deleted.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Undo Mesh Edit"] > button');
      const restored = await nodeCount('delete-undone.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Redo Mesh Edit"] > button');
      const deletedAgain = await nodeCount('delete-redone.glb');
      await click('#global-toolbar [data-heading="Edit"] > button');
      await click('#global-toolbar [data-heading="Undo Mesh Edit"] > button');
      if (deleted !== beforeDelete - 1 || restored !== beforeDelete || deletedAgain !== deleted) throw Error('GLB deletion undo/redo failed: '+JSON.stringify({beforeDelete,deleted,restored,deletedAgain}));
      console.log('MESH_GLB_DELETE delete, undo and redo reflected in saved documents');
    }
    for (const primitive of ['Vertex','Plane','Ellipse','Cube','Sphere','Cylinder']) {
      await click(`#sub-toolbar button[data-nv-contextual-toolbar-instance^="Mesh::${primitive}::"]`);
      await new Promise(r=>setTimeout(r,200));
      const result = await evaluate(`({dirty:window.NodevisionState.fileIsDirty,buttons:[...document.querySelectorAll('#sub-toolbar button')].length})`); if (!result.dirty || result.buttons !== 6 || dialogCount) throw Error('Insertion failed: '+name+' '+primitive+' '+JSON.stringify(result));
      totalVertices += expectedVertices[primitive];
      if (name.endsWith('.stl')) {
        const topology = await evaluate(`(async()=>{window.confirm=()=>true;if(!await window.STLEditorContext.save('triangle.stl'))throw Error('STL save rejected');const text=await (await fetch('/Notebook/triangle.stl',{cache:'no-store'})).text();return JSON.parse(text.split('\\n').find(line=>line.includes('nodevision-topology:')).split('nodevision-topology: ')[1]);})()`);
        if (topology.vertices.length !== totalVertices) throw Error('STL vertex count '+primitive+': '+topology.vertices.length+' expected '+totalVertices);
      } else if (name.endsWith('.obj')) {
        const count=await evaluate(`document.querySelector('#markdown-editor').value.split('\\n').filter(line=>/^v\\s/.test(line)).length`);
        if (count !== totalVertices) throw Error('OBJ vertex count '+primitive+': '+count+' expected '+totalVertices);
      } else {
        const visible = await evaluate(`document.querySelector('[data-nv-graphical-editor-root]').textContent.includes(${JSON.stringify('Inserted '+primitive.toLowerCase()+'.')})`);
        if (!visible) throw Error('GLB insertion status missing '+primitive);
      }
      console.log('MESH_CLICK',name,primitive,JSON.stringify(result));
    }
    if (name.endsWith('.obj')) {
      await click('#sub-toolbar button[data-nv-contextual-toolbar-instance^="Mesh::Vertex::"]');
      await evaluate(`document.querySelector('[data-nv-graphical-editor-root] canvas').parentElement.focus()`);
      await call('Input.dispatchKeyEvent', {type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13}, sessionId);
      await call('Input.dispatchKeyEvent', {type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13}, sessionId);
      const source = await evaluate(`document.querySelector('#markdown-editor').value`);
      if (!source.startsWith(originalObj)) throw Error('OBJ original records changed during insertion');
      if (!source.includes('# Nodevision vertex extrusion\n')) throw Error('OBJ vertex extrusion did not execute');
      const saved = await evaluate(`window.saveMDFile('triangle.obj')`);
      if (saved !== true) throw Error('OBJ save did not succeed');
      const disk = await fs.readFile(path.join(temp,'Notebook','triangle.obj'),'utf8');
      if (disk !== source) throw Error('Saved OBJ differs from edited source');
      console.log('MESH_OBJ_PRESERVATION original records and saved source retained');
    }
    if (name.endsWith('.glb')) {
      const originalBytes = await fs.readFile(path.join(temp, 'Notebook', name));
      const copyName = name.replace(/\.glb$/, '-save-as.glb');
      await evaluate(`window.prompt=()=>${JSON.stringify(copyName)}`);
      await click('#global-toolbar [data-heading="File"] > button');
      await click('#global-toolbar [data-heading="Save As…"] > button');
      let copied = false;
      for (let i=0; i<150 && !copied; i++) {
        await new Promise(r=>setTimeout(r,100));
        copied = await fs.stat(path.join(temp, 'Notebook', copyName)).then(()=>true,()=>false);
      }
      if (!copied || !(await fs.readFile(path.join(temp, 'Notebook', name))).equals(originalBytes)) throw Error('GLB Save As did not create a copy or changed the original');
      await click('#global-toolbar [data-heading="File"] > button');
      await click('#global-toolbar [data-heading="Save File"] > button');
      let diskBytes = originalBytes;
      for (let i=0; i<150 && diskBytes.equals(originalBytes); i++) {
        await new Promise(r=>setTimeout(r,100));
        diskBytes = await fs.readFile(path.join(temp, 'Notebook', name));
      }
      if (diskBytes.equals(originalBytes)) throw Error('Ordinary GLB save did not write the document');
      const { readGlbDocument } = await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/GLBAppendPrimitives.mjs');
      const parsed = readGlbDocument(diskBytes);
      const original = readGlbDocument(name === 'empty.glb' ? glb : complexGlb);
      const baseMeshes = original.json.meshes?.length || 0;
      if (parsed.json.meshes.length !== baseMeshes + 7 || parsed.json.meshes[baseMeshes + 1].primitives[0].mode !== 0 || parsed.json.scenes[0].nodes.length !== original.json.scenes[0].nodes.length + 7) throw Error('Saved GLB lacks the inserted primitives or point mode');
      for (const key of ['asset','animations','cameras','textures','images','extensionsUsed']) if (JSON.stringify(parsed.json[key]) !== JSON.stringify(original.json[key])) throw Error('GLB changed original '+key);
      for (const key of ['nodes','meshes','materials','accessors','bufferViews']) if (JSON.stringify(parsed.json[key]?.slice(0, original.json[key]?.length || 0) || []) !== JSON.stringify(original.json[key] || [])) throw Error('GLB changed original '+key);
      if (!Buffer.from(parsed.binary.subarray(0, original.binary.length)).equals(Buffer.from(original.binary))) throw Error('GLB original binary bytes changed');
      const independentlyLoaded = await evaluate(`(async()=>{const {GLTFLoader}=await import('/lib/three/examples/jsm/loaders/GLTFLoader.js');const result=await new GLTFLoader().loadAsync('/Notebook/'+${JSON.stringify(name)}+'?reopen='+Date.now());let meshes=0,points=0;result.scene.traverse(o=>{if(o.isMesh)meshes++;if(o.isPoints)points++;});return {meshes,points,animations:result.animations.length};})()`);
      if (independentlyLoaded.meshes !== baseMeshes + 6 || independentlyLoaded.points !== 1 || independentlyLoaded.animations !== (original.json.animations?.length || 0)) throw Error('Reopened GLB differs: '+JSON.stringify(independentlyLoaded));
      const rejection = await evaluate(`(async()=>{window.GLBEditorContext.insertPrimitive('cube');try{await window.GLBEditorContext.saveAppendOnly(${JSON.stringify(name)});return ''}catch(e){return e.message}})()`);
      if (!rejection.includes('original scene') || !(await fs.readFile(path.join(temp, 'Notebook', name))).equals(diskBytes)) throw Error('GLB did not block an unsupported original-scene edit: '+rejection);
      console.log('MESH_GLB_APPEND parsed saved GLB contains seven new nodes and a point primitive');
    }
  }
} finally {
  if (browser?.pid) { try { process.kill(-browser.pid, 'SIGKILL'); } catch {} }
  server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
