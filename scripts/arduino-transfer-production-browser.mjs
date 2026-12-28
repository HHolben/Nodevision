// Native transfer regression; the saved Project D sketch supplies the fixture.
(async () => {
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async (fn,label)=>{for(let i=0;i<500;i++){const value=fn();if(value)return value;await pause(25);}throw Error(`Timeout: ${label}`);};
  const check=(condition,label)=>{if(!condition)throw Error(label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs'), pending=createNewFile();
  const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new file');filename.value='Transfer.ino';filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await pending;
  const panels=await import('/panels/workspace.mjs');let cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  let logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'logic');
  let source=logic.querySelector('textarea');source.value=window.__nvTransferSource;source.dispatchEvent(new Event('input',{bubbles:true}));
  let viewport=await wait(()=>logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'),'workspace'), ws=viewport.__nvBlocklyWorkspace;
  check([0.5,0.75,1,1.25,1.5,2].includes(window.__nvTransferScale),'supported test scale');
  ws.setScale(window.__nvTransferScale);
  const get=type=>ws.getAllBlocks(false).find(block=>block.type===type);
  await wait(()=>get('nv_variable_changed')?.getInputTargetBlock('DO') && get('nv_proc_loop'),'fixture graph');
  const capture=async name=>{window.__nvIotCaptureComplete=null;window.__nvIotCaptureRequest=name;await wait(()=>window.__nvIotCaptureComplete===name,'screenshot');};
  if (window.__nvLayoutOnly) {
    await pause(200);
    const roots=ws.getTopBlocks(false), procedure=roots.filter(block=>['nv_proc_setup','nv_proc_loop'].includes(block.type));
    check(procedure.length===2,'both procedural roots exist');
    const bounds=block=>{const p=block.getRelativeToSurfaceXY(),s=block.getHeightWidth();return {x:p.x,y:p.y,...s};};
    for (const block of procedure) for (const other of roots.filter(item=>item!==block)) {
      const a=bounds(block),b=bounds(other);
      check(!(a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y),`${block.type} overlaps ${other.type}`);
    }
    await capture('default-workspace-arrangement');
    return {ok:true,checks:['initial Setup and Loop avoid event and procedure roots']};
  }
  // Fixture layout only: keep both destinations visible. All transfers below
  // are native pointer drags, not Blockly connect calls.
  const arrange=()=>{ Blockly.Events.disable();
    try { for(const [type,x,y] of [['nv_variable_changed',180,270],['nv_button_clicked',180,80],['nv_proc_setup',2200,30],['nv_proc_loop',700,400]]) { const root=get(type),p=root.getRelativeToSurfaceXY();root.moveBy(x/ws.scale-p.x,y/ws.scale-p.y); } }
    finally { Blockly.Events.enable(); } };
  arrange();
  let sequence=0;
  const mouse=async(start,end)=>{const id=++sequence;window.__nvBlocklyMouseRequest={sequence:id,x:start.x,y:start.y,tx:end.x,ty:end.y};await wait(()=>window.__nvBlocklyMouseComplete===id,'native drag');await pause(250);};
  const drag=async(block,target)=>{const matrix=ws.getCanvas().getScreenCTM(), p=value=>new DOMPoint(value.x,value.y).matrixTransform(matrix), a=p(block.previousConnection),b=p(target),r=block.getSvgRoot().getBoundingClientRect(),start={x:r.left+12*ws.scale,y:r.top+10*ws.scale};
    const end={x:start.x+b.x-a.x,y:start.y+b.y-a.y};
    window.__nvTransferDebug={start,end,sourceConnection:{x:a.x,y:a.y},targetConnection:{x:b.x,y:b.y},hit:document.elementFromPoint(start.x,start.y)?.outerHTML?.slice(0,200),targetHit:document.elementFromPoint(end.x,end.y)?.outerHTML?.slice(0,200)};
    await mouse(start,window.__nvTransferDebug.end);};
  const status=logic.querySelector('[aria-label="Logic editor"] > [role="status"]'), history=[];
  const events=[];ws.addChangeListener(event=>{if(['move','drag','delete','create'].includes(event.type)) events.push({type:event.type,blockId:event.blockId,oldParentId:event.oldParentId,newParentId:event.newParentId,oldInputName:event.oldInputName,newInputName:event.newInputName,isStart:event.isStart});});
  new MutationObserver(()=>history.push(status.textContent)).observe(status,{childList:true,characterData:true,subtree:true});
  const {readIoTDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs');
  const {recognizeArduinoProcedures}=await import('/PanelInstances/EditorPanels/GraphicalEditors/ArduinoProcedural.mjs');
  const {createIoTSimulator}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTLogic.mjs');
  const {prepareIoTWebGeneration}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTWebIntegration.mjs');
  const {documentRevision}=await import('/utils/documentRevision.mjs');
  const verifyProgram=async (text,inLoop)=>{
    const model=readIoTDocument(text).model, procedures=recognizeArduinoProcedures(text,{variables:model.variables});
    const simulator=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});simulator.start();simulator.advance(600);
    simulator.click(model.widgets.find(widget=>widget.type==='button').id);simulator.advance(200);
    check(simulator.snapshot().pins.LED===true,'transferred program sets GPIO in simulation');simulator.dispose();
    const generated=await prepareIoTWebGeneration(text,model,{username:'test',password:'password123'},documentRevision);
    check(inLoop ? generated.includes('digitalWrite(5, ledState);') && !generated.includes('digitalWrite(5, ledState ? HIGH : LOW);') : !generated.includes('digitalWrite(5, ledState);') && generated.includes('digitalWrite(5, ledState ? HIGH : LOW);'),'regenerated code has the write in exactly the selected context');
    return generated;
  };
  let event=get('nv_variable_changed'), write=event.getInputTargetBlock('DO'), loop=get('nv_proc_loop');
  let tail=loop.getInputTargetBlock('DO');while(tail.getNextBlock())tail=tail.getNextBlock();
  const beforeFirstTransfer=source.value;let forcedNoop=false;
  if (window.__nvForceNoopInsert) {
    const original=document.execCommand.bind(document);
    document.execCommand=(command,...args)=>{if (!forcedNoop && command==='insertText') {forcedNoop=true;return true;} return original(command,...args);};
  }
  await drag(write,tail.nextConnection);await wait(()=>source.value.includes('digitalWrite(5, ledState);'),'event to loop');
  if (window.__nvForceNoopInsert) check(forcedNoop,'the no-op insertion fallback was exercised');
  const inLoop=source.value, loopGenerated=await verifyProgram(inLoop,true);
  window.__nvActivateGraphicalEditorHost(logic);
  const expectStaleSave=async()=>{let rejected=false;try {await logic.__nvFamilyTextContext.save();} catch (error) {rejected=/Cannot save this sketch safely/.test(error.message);}check(rejected,'stale firmware save was refused');};
  await expectStaleSave();
  check(logic.__nvFamilyTextContext.undo(),'undo transfer');await wait(()=>source.value===beforeFirstTransfer,'undo restores generated source');
  check(await logic.__nvFamilyTextContext.save(),'save restored generated source');
  check(logic.__nvFamilyTextContext.redo(),'redo transfer');await wait(()=>source.value===inLoop,'redo restores stale transfer');
  await expectStaleSave();
  check(Math.abs(get('nv_proc_setup').getRelativeToSurfaceXY().x-2200/ws.scale)<2,'Setup position survives event graph reconstruction');
  arrange();await capture('transfer-loop');write=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='nv_proc_digital_write' && block.getInputTargetBlock('VALUE')?.type==='nv_proc_get_boolean'),'projected source write');event=get('nv_variable_changed');
  await drag(write,event.getInput('DO').connection);
  try { await wait(()=>!source.value.includes('digitalWrite(5, ledState);'),'loop to event'); }
  catch (error) { await capture('transfer-failed-zoom');const model=readIoTDocument(source.value).model;throw Error(`${error.message}; status=${JSON.stringify(history)}; drag=${JSON.stringify(window.__nvTransferDebug)}; active=${JSON.stringify(window.__nvTransferDragState)}; events=${JSON.stringify(events.slice(-20))}; graph=${JSON.stringify(model.blocks.map(block=>[block.type,block.pin,block.variable]))}; loop=${JSON.stringify(recognizeArduinoProcedures(source.value,{variables:model.variables}).functions.loop?.statements.map(node=>node.raw))}; blocks=${JSON.stringify(ws.getTopBlocks(false).map(block=>[block.type,block.getRelativeToSurfaceXY()]))}`); }
  const inEvent=source.value;await verifyProgram(inEvent,false);window.__nvActivateGraphicalEditorHost(logic);check(logic.__nvFamilyTextContext.undo(),'undo');await wait(()=>source.value===inLoop,'single undo');check(logic.__nvFamilyTextContext.redo(),'redo');await wait(()=>source.value===inEvent,'single redo');arrange();
  event=get('nv_variable_changed');write=event.getInputTargetBlock('DO');let clickEvent=get('nv_button_clicked'), toggle=clickEvent.getInputTargetBlock('DO');
  await drag(write,toggle.nextConnection);await wait(()=>get('nv_button_clicked')?.getInputTargetBlock('DO')?.getNextBlock()?.type==='nv_digital_write','move write into button event');
  write=get('nv_button_clicked').getInputTargetBlock('DO').getNextBlock();loop=get('nv_proc_loop');tail=loop.getInputTargetBlock('DO');while(tail.getNextBlock())tail=tail.getNextBlock();
  await drag(write,tail.nextConnection);await wait(()=>source.value.includes('digitalWrite(5, ledState);'),'button event to loop');await verifyProgram(source.value,true);arrange();
  write=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='nv_proc_digital_write' && block.getInputTargetBlock('VALUE')?.type==='nv_proc_get_boolean'),'button transfer projected');clickEvent=get('nv_button_clicked');toggle=clickEvent.getInputTargetBlock('DO');
  await drag(write,toggle.nextConnection);await wait(()=>!source.value.includes('digitalWrite(5, ledState);') && get('nv_button_clicked')?.getInputTargetBlock('DO')?.getNextBlock(),'loop to button event');
  const eventGenerated=await verifyProgram(source.value,false);
  await capture('transfer-event');
  const staleSource=source.value;
  window.__nvActivateGraphicalEditorHost(logic);
  await expectStaleSave();
  check(source.value===staleSource && logic.__nvFamilyTextContext.isDirty(),'stale generated firmware is not saved and edits remain open');
  // Explicit generation resolves the conflict; use the real generator output
  // produced above and let the shared document session record the update.
  source.value=eventGenerated;source.dispatchEvent(new Event('input',{bubbles:true}));
  const finalSource=source.value;
  check(await window.saveCurrentFile(),'save');
  cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'reopen');
  source=logic.querySelector('textarea');check(source.value===finalSource,'saved source');
  viewport=await wait(()=>logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'),'reopened workspace');ws=viewport.__nvBlocklyWorkspace;
  check(get('nv_button_clicked')?.getInputTargetBlock('DO')?.getNextBlock()?.type==='nv_digital_write','reopened button event write');
  return {ok:true,loopGenerated,eventGenerated,checks:[`native variable and button event to Loop and back at ${Math.round(window.__nvTransferScale*100)}% zoom`,'simulation and regenerated firmware at both locations','single-step undo and redo','stale save refused, explicit regeneration and reopen']};
})()
