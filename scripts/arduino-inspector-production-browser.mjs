(async () => {
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const wait=async(fn,label)=>{for(let i=0;i<500;i++){const v=await fn();if(v)return v;await pause(25);}throw Error('Timeout: '+label);};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const button=(host,label)=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs');const creating=createNewFile();const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new document');filename.value='Inspector.ino';filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await creating;
  const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  const logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'logic');const source=logic.querySelector('textarea');
  const open=async heading=>{window.__nvActivateGraphicalEditorHost(logic);const menu=await wait(()=>document.querySelector('#global-toolbar [data-heading="View"] > button'),'View menu');menu.click();const item=await wait(()=>document.querySelector(`[data-heading="${heading}"] > button`),heading);check(!item.disabled,heading+' enabled');item.click();await pause(250);};
  await open('Arduino Layers');const layers=await wait(()=>[...document.querySelectorAll('.panel-cell')].find(n=>n.textContent.includes('Arduino Layers')&&button(n,'GPIO')),'Arduino Layers');
  await open('Arduino Properties');const props=await wait(()=>[...document.querySelectorAll('.panel-cell')].find(n=>n.textContent.includes('Arduino Properties')&&n.querySelector('[aria-label="Board model"]')),'Arduino Properties');
  check(layers!==props && logic.isConnected,'panels open beside the editor');
  props.querySelector('[aria-label="Board model"]').value='esp32-dev-module';button(props,'Apply board').click();await wait(()=>layers.textContent.includes('ESP32 Dev Module'),'board synchronized');
  button(layers,'GPIO').click();await wait(()=>props.querySelector('[aria-label="GPIO name"]'),'GPIO properties');props.querySelector('[aria-label="GPIO name"]').value='LED';props.querySelector('[aria-label="Physical GPIO number"]').value='5';button(props,'Add GPIO').click();await wait(()=>layers.textContent.includes('LED — GPIO 5'),'GPIO created');
  const {readIoTDocument,writeIoTDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs');
  let model=readIoTDocument(source.value).model;model.blocks.push({id:'testWrite',type:'digitalWrite',x:200,y:300,variable:null,pin:'LED'});source.value=writeIoTDocument(source.value,model);source.dispatchEvent(new Event('input',{bubbles:true}));
  button(layers,'LED — GPIO 5').click();await wait(()=>props.querySelector('[aria-label="GPIO name"]')?.value==='LED','selected pin');props.querySelector('[aria-label="GPIO name"]').value='lamp';button(props,'Apply GPIO').click();await wait(()=>layers.textContent.includes('lamp — GPIO 5'),'renamed pin');
  model=readIoTDocument(source.value).model;check(model.blocks.find(b=>b.id==='testWrite').pin==='lamp','renaming updates logic reference');
  button(layers,'Variables').click();await wait(()=>props.querySelector('[aria-label="Variable name"]'),'variable properties');props.querySelector('[aria-label="Variable name"]').value='ledState';props.querySelector('[aria-label="Variable web access"]').value='read';button(props,'Add variable').click();await wait(()=>layers.textContent.includes('ledState'),'variable created');
  model=readIoTDocument(source.value).model;check(model.variables.some(v=>v.name==='ledState'&&v.access==='read'),'variable persisted in shared model');
  window.__nvIotCaptureComplete=null;window.__nvIotCaptureRequest='layers-and-properties';await wait(()=>window.__nvIotCaptureComplete==='layers-and-properties','screenshot');
  window.__nvActivateGraphicalEditorHost(logic);button(logic,'Undo').click();check(!readIoTDocument(source.value).model.variables.some(v=>v.name==='ledState'),'document undo includes inspector edit');button(logic,'Redo').click();check(readIoTDocument(source.value).model.variables.some(v=>v.name==='ledState'),'document redo restores inspector edit');check(await window.saveCurrentFile(),'save inspector edits');
  return {ok:true,checks:['Arduino Layers and Properties through View menu','board and GPIO configuration','GPIO rename updates Blockly graph reference','Boolean variable properties','shared undo, redo and save']};
})()
