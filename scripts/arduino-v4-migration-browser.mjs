// Migrate disposable copies of saved D–F through the application and save route.
(async()=>{
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<800;i++){const value=fn();if(value)return value;await pause(25);}throw Error(`Timeout: ${label}`);};
  const check=(value,label)=>{if(!value)throw Error(label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs'), panels=await import('/panels/workspace.mjs');
  const {readIoTDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs');
  const {recognizeArduinoProcedures}=await import('/PanelInstances/EditorPanels/GraphicalEditors/ArduinoProcedural.mjs');
  const {createIoTSimulator}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTLogic.mjs');
  const {assertIoTFirmwareCurrent}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTFirmwareConsistency.mjs');
  const {documentRevision}=await import('/utils/documentRevision.mjs');
  const simulate=text=>{
    const model=readIoTDocument(text).model,procedures=recognizeArduinoProcedures(text,{variables:model.variables});
    const sim=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});sim.start();sim.advance(600);sim.click(model.widgets.find(widget=>widget.type==='button').id);sim.advance(500);
    const {values,pins}=sim.snapshot();sim.dispose();return JSON.stringify({values,pins});
  };
  const sources=[];
  for(const [index,original] of window.__nvMigrationSources.entries()) {
    const name=['D','E','F'][index], expected=simulate(original), pending=createNewFile();
    const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new file '+name);filename.value=`Migration${name}.ino`;filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await pending;
    let cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
    let host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'open '+name);
    let source=host.querySelector('textarea');source.value=original;source.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>host.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace?.getAllBlocks(false).some(block=>block.type==='nv_button_clicked'),'legacy Blockly '+name);
    check(source.value===original,'opening legacy source is non-destructive '+name);
    [...host.querySelectorAll('button')].find(button=>button.textContent==='Migrate event logic to recursive format').click();
    await wait(()=>readIoTDocument(source.value).model.version===4,'migration '+name);
    const migrated=source.value;await assertIoTFirmwareCurrent(migrated,documentRevision);
    check(simulate(migrated)===expected,'simulation equivalence '+name);
    window.__nvActivateGraphicalEditorHost(host);check(await window.saveCurrentFile(),'save '+name);
    cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
    host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'reopen '+name);
    source=host.querySelector('textarea');check(source.value===migrated,'reopened source '+name);check(simulate(source.value)===expected,'reopened simulation '+name);
    await wait(()=>host.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace?.getAllBlocks(false).some(block=>block.type==='nv_button_clicked' && block.getInputTargetBlock('DO')?.type==='nv_proc_set_boolean'),'reopened v4 Blockly '+name);
    window.__nvActivateGraphicalEditorHost(host);check(await window.saveCurrentFile(),'repeat save '+name);check(source.value===migrated,'repeat save is idempotent '+name);
    sources.push(source.value);
  }
  return {ok:true,sources,checks:['D–F migrated through application save route on copies','reopened v4 Blockly and simulator match legacy','repeat saves remain idempotent']};
})()
