(async () => {
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<600;i++){const result=fn();if(result)return result;await pause(50);}throw Error(`Timeout: ${label}`);};
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs'), pending=createNewFile();
  const name=await wait(()=>document.querySelector('#nv-new-document-filename'),'new document');name.value='Recovery.ino';name.dispatchEvent(new Event('input',{bubbles:true}));name.closest('form').requestSubmit();
  const created=await pending, panels=await import('/panels/workspace.mjs');
  const cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'editor');
  const source=host.querySelector('textarea');
  const broken='void setup() { Serial.begin(115200); }\nvoid loop() { delay(10); if (true) { delay(20);';
  source.value=broken;source.dispatchEvent(new Event('input',{bubbles:true}));window.__nvActivateGraphicalEditorHost(host);
  const workspace=await wait(()=>host.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace,'Blockly');
  await wait(()=>workspace.getAllBlocks(false).some(b=>b.type==='nv_proc_diagnostic'),'diagnostic block');
  const types=workspace.getAllBlocks(false).map(b=>b.type);
  check(types.includes('nv_proc_serial_begin')&&types.includes('nv_proc_delay'),'recognized setup and preceding loop statement remain visible');
  check(source.value===broken,'opening broken source must not modify it');
  check(host.querySelector('[aria-label="Logic editor"]')?.textContent.includes('not validated'),'invalid source is marked unvalidated');
  const link=await wait(()=>host.querySelector('[aria-label="Source diagnostics"] button'),'diagnostic navigation');link.click();
  const editor=await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="source"]')].find(n=>n.dataset.nvGraphicalEditorPath===created.path)?.querySelector('.monaco-editor-container')?.__nvArduinoMonaco,'Monaco');
  await wait(()=>editor.getSelection().startLineNumber===2,'diagnostic source selection');
  editor.getModel().setValue(broken+' } }');
  await wait(()=>!workspace.getAllBlocks(false).some(b=>b.type==='nv_proc_diagnostic')&&workspace.getAllBlocks(false).some(b=>b.type==='nv_proc_if'),'repaired projection');
  check(!host.querySelector('[aria-label="Source diagnostics"] button'),'diagnostic removed after repair');
  return {ok:true,checks:['authenticated Arduino editor','partial Blockly projection','diagnostic navigation to Monaco','source preserved','projection refresh after repair']};
})()
