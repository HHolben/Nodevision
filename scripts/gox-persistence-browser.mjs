// Nodevision/scripts/gox-persistence-browser.mjs
// Exercise a GOX editor against the authenticated application and actual persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (condition, message) => { if (!condition) throw Error(message); checks.push(message); };
  const wait = async (predicate, message) => { for (let i=0;i<400;i++) { const result=predicate(); if (result) return result; await pause(25); } throw Error('Timeout: '+message); };
  const login=document.querySelector('#login-form'); login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'authentication');
  const workspace=await import('/panels/workspace.mjs');
  const {encodeGox,decodeGox}=await import('/Voxels/GoxCodec.mjs');
  const {newModel,getVoxel,setVoxel}=await import('/Voxels/VoxelModel.mjs');
  let cell,api;
  const open=async()=>{cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'probe.gox'});api=await wait(()=>cell.querySelector('[data-nv-gox]')?.__nvGoxApi,'GOX editor');await wait(()=>!api.loading,'GOX load');};
  const bytes=async()=>new Uint8Array(await fetch('/Notebook/probe.gox?'+Math.random(),{cache:'no-store'}).then(response=>response.arrayBuffer()));
  const voxel=async pos=>getVoxel((await decodeGox(await bytes())).layers[0],pos);
  await open();check(api.editing,'production graphical GOX editor opens');
  await api.run('add',{at:[1,2,3],color:[12,34,56,255]});check(api.doc.dirty && window.NodevisionState.fileIsDirty,'GOX edit publishes dirty state');
  const menu=document.querySelector('#global-toolbar [data-heading="File"] > button');check(menu,'File menu exists');menu.click();
  const save=document.querySelector('#global-toolbar [data-heading="Save File"] > button');check(save&&!save.disabled,'toolbar Save available');save.click();
  await wait(()=>!api.doc.dirty,'toolbar save');check((await voxel([1,2,3]))[0]===12,'toolbar Save persisted voxel');
  await open();check(api.voxel([1,2,3])[0]===12,'reopened GOX contains toolbar edit');
  await api.run('add',{at:[4,5,6],color:[78,90,12,255]});
  let calls=0,operation;const previousSave=window.saveCurrentFile;window.saveCurrentFile=(...args)=>{calls++;return operation=previousSave(...args);};
  try { api.viewport.renderer.domElement.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));await wait(()=>operation,'shortcut dispatch');await operation; }
  finally {window.saveCurrentFile=previousSave;}
  check(calls===1&&!api.doc.dirty,'configured shortcut dispatches one Save');
  await open();check(api.voxel([4,5,6])[0]===78,'reopened GOX contains shortcut edit');
  await api.run('add',{at:[2,3,4],color:[77,66,55,255]});
  const existing=await bytes();let existingBinary='';for(const byte of existing)existingBinary+=String.fromCharCode(byte);
  const created=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'existing.gox',content:btoa(existingBinary),encoding:'base64',mimeType:'application/octet-stream'})});check(created.ok,'existing Save As destination created');
  const previousConfirm=window.confirm;window.confirm=()=>false;
  let copyConflict=false;try{await api.run('save-as',{path:'existing.gox'});}catch(error){copyConflict=error.code==='REVISION_CONFLICT';}finally{window.confirm=previousConfirm;}
  check(copyConflict&&api.filePath==='probe.gox'&&api.doc.dirty,'Save As refuses to overwrite an existing destination and keeps the original active');
  check(await api.run('save-as',{path:'copy.gox'}) && api.filePath==='copy.gox'&&!api.doc.dirty,'Save As creates and retargets a unique copy');
  const copied=await decodeGox(await fetch('/Notebook/copy.gox',{cache:'no-store'}).then(response=>response.arrayBuffer()));check(getVoxel(copied.layers[0],[2,3,4])[0]===77,'Save As copy contains the edited voxel');
  await open();await api.run('add',{at:[6,7,8],color:[33,22,11,255]});
  const originalFetch=window.fetch;let release,started;window.fetch=(url,options)=>String(url)==='/api/save'?new Promise(resolve=>{release=()=>resolve(originalFetch(url,options));started=true;}):originalFetch(url,options);
  try {const pending=api.save();await wait(()=>started,'held GOX write');await api.run('add',{at:[8,9,10],color:[99,88,77,255]});release();await pending;}
  finally {window.fetch=originalFetch;}
  check(api.doc.dirty&&(await voxel([6,7,8]))[0]===33&&(await voxel([8,9,10]))[3]===0,'edits during a pending save remain dirty and are not included in its snapshot');
  check(await api.save()&&!api.doc.dirty&&(await voxel([8,9,10]))[0]===99,'a later save persists the newer revision');
  await api.run('add',{at:[7,8,9],color:[22,44,66,255]});
  window.fetch=(url,options)=>String(url)==='/api/save'?Promise.resolve(new Response(JSON.stringify({error:'Injected failure'}),{status:503,headers:{'Content-Type':'application/json'}})):originalFetch(url,options);
  let failed=false;try{await api.save();}catch{failed=true;}finally{window.fetch=originalFetch;}
  check(failed&&api.doc.dirty&&(await voxel([7,8,9]))[3]===0,'failed save keeps dirty edits and original bytes');
  const external=newModel();setVoxel(external.layers[0],[10,11,12],[201,202,203,255]);const externalBytes=await encodeGox(external);
  let binary='';for(const byte of externalBytes)binary+=String.fromCharCode(byte);
  const response=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'probe.gox',content:btoa(binary),encoding:'base64',mimeType:'application/octet-stream'})});
  check(response.ok,'external writer replaced the disposable GOX file');
  window.confirm=()=>false;
  let conflict=false;try{await api.save();}catch(error){conflict=error.code==='REVISION_CONFLICT';}finally{window.confirm=previousConfirm;}
  check(conflict&&api.doc.dirty&&(await voxel([10,11,12]))[0]===201,'stale GOX save is rejected without overwriting the external revision');
  const root=api.element;root.remove();await wait(()=>api.viewport.closed && !root.__nvGoxApi,'GOX disposal after panel removal');check(true,'removing the editor releases its viewport and document owner');
  return {checks};
})()
