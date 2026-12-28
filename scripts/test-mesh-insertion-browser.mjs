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
  for (const name of ['triangle.stl','triangle.obj','empty.glb']) {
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
      const source = await evaluate(`document.querySelector('#markdown-editor').value`);
      if (!source.startsWith(originalObj)) throw Error('OBJ original records changed during insertion');
      const saved = await evaluate(`window.saveMDFile('triangle.obj')`);
      if (saved !== true) throw Error('OBJ save did not succeed');
      const disk = await fs.readFile(path.join(temp,'Notebook','triangle.obj'),'utf8');
      if (disk !== source) throw Error('Saved OBJ differs from edited source');
      console.log('MESH_OBJ_PRESERVATION original records and saved source retained');
    }
  }
} finally {
  if (browser?.pid) { try { process.kill(-browser.pid, 'SIGKILL'); } catch {} }
  server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
