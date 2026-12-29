// Native construction and transfer after explicit migration of a Project D copy.
(async () => {
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<600;i++){const value=fn();if(value)return value;await pause(25);}throw Error(`Timeout: ${label}; ${[...document.querySelectorAll('[aria-label="Logic editor"] [role="status"]')].map(node=>node.textContent).join(' | ')}; drag=${JSON.stringify(window.__nvLastConnect)}`);};
  const check=(value,label)=>{if(!value)throw Error(label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs'), pending=createNewFile();
  const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new file');filename.value='Recursive.ino';filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await pending;
  const panels=await import('/panels/workspace.mjs');let cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  let logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'logic');
  let source=logic.querySelector('textarea');source.value=window.__nvRecursiveSource;source.dispatchEvent(new Event('input',{bubbles:true}));
  let viewport=await wait(()=>logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'),'workspace'),ws=viewport.__nvBlocklyWorkspace;
  const {readIoTDocument,writeIoTDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs');
  const {recognizeArduinoProcedures}=await import('/PanelInstances/EditorPanels/GraphicalEditors/ArduinoProcedural.mjs');
  const {assertIoTFirmwareCurrent}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTFirmwareConsistency.mjs');
  const {documentRevision}=await import('/utils/documentRevision.mjs');
  const get=type=>ws.getAllBlocks(false).find(block=>block.type===type);
  await wait(()=>get('nv_button_clicked') && get('nv_proc_loop'),'legacy roots');
  const migration=[...logic.querySelectorAll('button')].find(button=>button.textContent==='Migrate event logic to recursive format');check(migration,'migration button');migration.click();
  const status=logic.querySelector('[aria-label="Logic editor"] > [role="status"]');
  try {await wait(()=>readIoTDocument(source.value).model.version===4 && get('nv_button_clicked')?.getInputTargetBlock('DO')?.type==='nv_proc_set_boolean','v4 migration');}
  catch(error){throw Error(`${error.message}; status=${status?.textContent}`);}
  await assertIoTFirmwareCurrent(source.value,documentRevision);
  const variableControls=logic.querySelector('[aria-label="Logic editor"] details');if(!variableControls.open)variableControls.querySelector('summary').click();
  const variableName=variableControls.querySelector('input[placeholder="ledState"]');variableName.value='auxFlag';
  [...variableControls.querySelectorAll('button')].find(button=>button.textContent==='Add Boolean variable').click();
  await wait(()=>readIoTDocument(source.value).model.variables.some(variable=>variable.name==='auxFlag') && source.value.includes('bool auxFlag = false;'),'automatic variable synchronization');
  variableControls.querySelector('summary').click();
  const hardware=logic.querySelector('[aria-label="Hardware configuration"]');if(!hardware.open)hardware.querySelector('summary').click();
  hardware.querySelector('input[placeholder="statusLED"]').value='auxLED';const selects=hardware.querySelectorAll('select');selects[1].value='16';selects[2].value='output';
  [...hardware.querySelectorAll('button')].find(button=>button.textContent==='Add pin assignment').click();
  await wait(()=>readIoTDocument(source.value).model.pins.some(pin=>pin.name==='auxLED') && source.value.includes('pinMode(16, OUTPUT);'),'automatic GPIO synchronization');
  if(window.__nvStackScenario) {
    hardware.querySelector('input[placeholder="statusLED"]').value='stackLED';selects[1].value='17';selects[2].value='output';
    [...hardware.querySelectorAll('button')].find(button=>button.textContent==='Add pin assignment').click();
    await wait(()=>readIoTDocument(source.value).model.pins.some(pin=>pin.name==='stackLED') && source.value.includes('pinMode(17, OUTPUT);'),'stack GPIO synchronization');
  }
  hardware.querySelector('summary').click();await assertIoTFirmwareCurrent(source.value,documentRevision);
  ws.setScale(0.75);
  const arrange=()=>{Blockly.Events.disable();try {for(const [type,x,y] of [['nv_proc_setup',1600,40],['nv_proc_loop',650,100]]) {const root=get(type),p=root.getRelativeToSurfaceXY();root.moveBy(x/ws.scale-p.x,y/ws.scale-p.y);}} finally {Blockly.Events.enable();}};
  arrange();let pointer=0,textSequence=0;
  const changes=[];ws.addChangeListener(event=>{if(['create','delete','move','drag'].includes(event.type))changes.push({type:event.type,id:event.blockId,newParent:event.newParentId,isStart:event.isStart});});
  const mouse=async(start,end=start)=>{const sequence=++pointer;window.__nvBlocklyMouseRequest={sequence,x:start.x,y:start.y,tx:end.x,ty:end.y};await wait(()=>window.__nvBlocklyMouseComplete===sequence,'native pointer');await pause(150);};
  const mid=node=>{const r=node.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};};
  const chain=(block,input='DO')=>{const result=[];for(let node=block.getInputTargetBlock(input);node;node=node.getNextBlock())result.push(node);return result;};
  const add=async(category,type)=>{
    window.__nvActivateGraphicalEditorHost(logic);document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();(await wait(()=>document.querySelector('[data-heading="Logic Blocks"] > button'),'Logic Blocks menu')).click();(await wait(()=>document.querySelector(`[data-heading="${category}"] > button`),`category ${category}`)).click();await pause(100);
    const beforeSource=source.value, ids=new Set(ws.getAllBlocks(false).map(block=>block.id)), fly=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type===type),`flyout ${type}`),rect=viewport.getBoundingClientRect();
    const from=mid(fly.getSvgRoot()),to={x:rect.x+Math.min(800,rect.width-250),y:rect.y+Math.min(400,rect.height-160)};await mouse(from,to);
    try {return await wait(()=>ws.getAllBlocks(false).find(block=>block.type===type&&!ids.has(block.id)),`create ${type}`);}
    catch(error){throw Error(`${error.message}; changed=${source.value!==beforeSource}; from=${JSON.stringify(from)} to=${JSON.stringify(to)}; viewport=${JSON.stringify(rect.toJSON())}; status=${status?.textContent}; blocks=${JSON.stringify(ws.getTopBlocks(false).map(block=>block.type))}; events=${JSON.stringify(changes.slice(-15))}`);}
  };
  const connect=async(target,block)=>{const matrix=ws.getCanvas().getScreenCTM(),point=value=>new DOMPoint(value.x,value.y).matrixTransform(matrix),a=point(block.previousConnection||block.outputConnection),b=point(target),rect=block.getSvgRoot().getBoundingClientRect();const start=block.previousConnection?{x:rect.x+12*ws.scale,y:rect.y+10*ws.scale}:block.type==='logic_negate'?{x:rect.x+12*ws.scale,y:rect.y+10*ws.scale}:mid(block.getSvgRoot()),end={x:start.x+b.x-a.x,y:start.y+b.y-a.y};window.__nvLastConnect={type:block.type,start,end,source:a,target:b,hit:document.elementFromPoint(start.x,start.y)?.outerHTML?.slice(0,160)};await mouse(start,end);window.__nvLastConnect.parent=block.getParent?.()?.type || null;};
  const setText=async(block,value)=>{await mouse(mid(block.getField('TEXT').getSvgRoot()));await wait(()=>document.querySelector('input.blocklyHtmlInput'),'text input');const sequence=++textSequence;window.__nvBlocklyTextRequest={sequence,value};await wait(()=>window.__nvBlocklyTextComplete===sequence,'text entry');};
  const setNumber=async(block,value)=>{await mouse(mid(block.getField('NUM').getSvgRoot()));await wait(()=>document.querySelector('input.blocklyHtmlInput'),'number input');const sequence=++textSequence;window.__nvBlocklyTextRequest={sequence,value};await wait(()=>window.__nvBlocklyTextComplete===sequence,'number entry');};
  const choose=async(block,field,label)=>{await mouse(mid(block.getField(field).getSvgRoot()));const item=await wait(()=>[...document.querySelectorAll('.blocklyMenuItem')].find(node=>node.textContent.trim()===label),`choose ${label}`);await mouse(mid(item));};
  let createdIf=await add('Control','nv_proc_if_else');await connect(chain(get('nv_proc_loop')).at(-1).nextConnection,createdIf);
  await wait(()=>recognizeArduinoProcedures(source.value,{variables:readIoTDocument(source.value).model.variables}).functions.loop.statements.at(-1)?.type==='if' && source.value.includes('if (false)'),'construct conditional in Loop');
  const constructed=()=>chain(get('nv_proc_loop')).at(-1);
  const conditionValue=await add('Variables','nv_proc_get_boolean');await choose(conditionValue,'REF','auxFlag');await connect(constructed().getInput('CONDITION').connection,conditionValue);
  await wait(()=>recognizeArduinoProcedures(source.value,{variables:readIoTDocument(source.value).model.variables}).functions.loop.statements.at(-1)?.expression?.name==='auxFlag','construct typed condition');
  let print=await add('Serial','nv_proc_serial_println');await setText(print.getInputTargetBlock('VALUE'),'Enabled from Loop');await connect(constructed().getInput('DO').connection,print);
  await wait(()=>source.value.includes('Serial.println("Enabled from Loop")'),'construct then branch');
  const assignment=await add('Variables','nv_proc_set_boolean');await choose(assignment,'REF','auxFlag');await connect(chain(constructed()).at(-1).nextConnection,assignment);
  await wait(()=>recognizeArduinoProcedures(source.value,{variables:readIoTDocument(source.value).model.variables}).functions.loop.statements.at(-1)?.body?.some(node=>node.type==='setVariable' && node.target.name==='auxFlag'),'construct nested variable assignment');
  print=await add('Serial','nv_proc_serial_println');await setText(print.getInputTargetBlock('VALUE'),'Disabled from Loop');await connect(constructed().getInput('ELSE').connection,print);
  await wait(()=>source.value.includes('Serial.println("Disabled from Loop")'),'construct else branch');
  const write=await add('GPIO','nv_proc_digital_write');await setNumber(write.getInputTargetBlock('PIN'),'16');await choose(write.getInputTargetBlock('VALUE'),'BOOL','false');await connect(chain(constructed(),'ELSE').at(-1).nextConnection,write);
  await wait(()=>recognizeArduinoProcedures(source.value,{variables:readIoTDocument(source.value).model.variables}).functions.loop.statements.at(-1)?.elseBody?.some(node=>node.type==='digitalWrite' && node.args[0].text==='16'),'construct nested GPIO write');
  const before=source.value;arrange();
  const event=get('nv_button_clicked'),toggle=event.getInputTargetBlock('DO'),loop=get('nv_proc_loop');
  const conditional=chain(loop).at(-1);
  check(conditional && toggle,'nested conditional and event statement available');
  const matrix=ws.getCanvas().getScreenCTM(),p=value=>new DOMPoint(value.x,value.y).matrixTransform(matrix),a=p(conditional.previousConnection),b=p(toggle.nextConnection),rect=conditional.getSvgRoot().getBoundingClientRect();
  const start={x:rect.left+12*ws.scale,y:rect.top+10*ws.scale},end={x:start.x+b.x-a.x,y:start.y+b.y-a.y};
  await mouse(start,end);
  try {await wait(()=>readIoTDocument(source.value).model.entryPoints.find(item=>item.kind==='buttonClicked')?.body.some(node=>node.type==='if'),'nested conditional transfer');}
  catch(error){throw Error(`${error.message}; status=${status?.textContent}; start=${JSON.stringify(start)} end=${JSON.stringify(end)}`);}
  let changed=source.value;const model=readIoTDocument(changed).model,body=model.entryPoints.find(item=>item.kind==='buttonClicked').body;
  check(body[1]?.type==='if' && body[1].body.length===2 && body[1].elseBody.length===2 && body[1].elseBody[1].pinName==='auxLED','both branches and GPIO binding survive');
  const originalIds=readIoTDocument(before).model.workspace.sourceMappings.filter(item=>item.root==='loop' && item.path.startsWith('2'));
  check(originalIds.find(item=>item.path==='2')?.id===body[1].id && originalIds.find(item=>item.path==='2/body/0')?.id===body[1].body[0].id && originalIds.find(item=>item.path==='2/body/1')?.id===body[1].body[1].id && originalIds.find(item=>item.path==='2/else/0')?.id===body[1].elseBody[0].id && originalIds.find(item=>item.path==='2/else/1')?.id===body[1].elseBody[1].id,'conditional and branch statement identities survive transfer');
  check(!recognizeArduinoProcedures(changed,{variables:model.variables}).functions.loop.statements.some(node=>node.type==='if' && node.expression?.name==='auxFlag'),'original Loop no longer owns constructed conditional');
  await assertIoTFirmwareCurrent(changed,documentRevision);
  const {dispatchNodevisionCommand}=await import('/Commands/NodevisionCommandDispatcher.mjs');
  window.__nvActivateGraphicalEditorHost(logic);check(logic.__nvFamilyTextContext.undo(),'undo');await wait(()=>source.value===before,'undo source');
  check(logic.__nvFamilyTextContext.redo(),'redo');await wait(()=>source.value===changed,'redo source');
  let transferredSerialId=null,transferredStackIds=null;
  if(window.__nvStackScenario) {
    const placeTail=(name,x,y)=>{const root=get(`nv_proc_${name}`),tail=chain(root).at(-1),point=new DOMPoint(tail.nextConnection.x,tail.nextConnection.y).matrixTransform(ws.getCanvas().getScreenCTM());Blockly.Events.disable();try{root.moveBy((x-point.x)/ws.scale,(y-point.y)/ws.scale);}finally{Blockly.Events.enable();}};
    const procedure=()=>recognizeArduinoProcedures(source.value,{variables:readIoTDocument(source.value).model.variables});
    const findSerial=(root,text)=>chain(root).find(block=>block.type==='nv_proc_serial_print' && block.getInputTargetBlock('VALUE')?.getFieldValue('TEXT')===text);
    placeTail('setup',850,530);
    let serial=await add('Serial','nv_proc_serial_print');await setText(serial.getInputTargetBlock('VALUE'),'A serial transfer');await connect(chain(get('nv_proc_setup')).at(-1).nextConnection,serial);
    await wait(()=>procedure().functions.setup.statements.some(node=>node.type==='serialPrint' && node.args[0].text==='"A serial transfer"'),'serial in Setup');
    placeTail('setup',850,530);placeTail('loop',700,450);
    serial=findSerial(get('nv_proc_setup'),'A serial transfer');await connect(chain(get('nv_proc_loop')).at(-1).nextConnection,serial);
    await wait(()=>procedure().functions.loop.statements.some(node=>node.type==='serialPrint' && node.args[0].text==='"A serial transfer"') && !procedure().functions.setup.statements.some(node=>node.type==='serialPrint' && node.args[0].text==='"A serial transfer"'),'serial Setup to Loop');
    const serialBefore=source.value, serialId=readIoTDocument(serialBefore).model.workspace.sourceMappings.find(item=>item.root==='loop' && item.path==='2').id;transferredSerialId=serialId;
    serial=findSerial(get('nv_proc_loop'),'A serial transfer');await connect(chain(get('nv_button_clicked')).at(-1).nextConnection,serial);
    await wait(()=>readIoTDocument(source.value).model.entryPoints.find(item=>item.kind==='buttonClicked').body.some(node=>node.id===serialId),'serial Loop to event');
    const serialAfter=source.value;check(logic.__nvFamilyTextContext.undo(),'undo serial transfer');await wait(()=>source.value===serialBefore,'undo serial source');check(logic.__nvFamilyTextContext.redo(),'redo serial transfer');await wait(()=>source.value===serialAfter,'redo serial source');
    placeTail('loop',700,450);
    let toggleBlock=await add('Variables','nv_proc_toggle_boolean');await choose(toggleBlock,'REF','auxFlag');await connect(chain(get('nv_proc_loop')).at(-1).nextConnection,toggleBlock);
    await wait(()=>procedure().functions.loop.statements.some(node=>node.type==='setVariable' && node.target.name==='auxFlag'),'stack Boolean assignment');
    let gpio=await add('GPIO','nv_proc_digital_write');await setNumber(gpio.getInputTargetBlock('PIN'),'17');
    let negate=await add('Values','logic_negate'), getter=await add('Variables','nv_proc_get_boolean');await choose(getter,'REF','ledState');await connect(negate.getInput('BOOL').connection,getter);check(negate.getInputTargetBlock('BOOL')?.id===getter.id,'getter attached to negation');await connect(gpio.getInput('VALUE').connection,negate);check(gpio.getInputTargetBlock('VALUE')?.id===negate.id,`negation attached to GPIO: ${JSON.stringify(window.__nvLastConnect)}, actual=${gpio.getInputTargetBlock('VALUE')?.type}`);
    await connect(chain(get('nv_proc_loop')).at(-1).nextConnection,gpio);
    try { await wait(()=>procedure().functions.loop.statements.some(node=>node.type==='digitalWrite' && node.args[0].text==='17' && node.valueExpression?.type==='not'),'stack negated GPIO'); } catch(error) { throw Error(`${error.message}; loop=${JSON.stringify(procedure().functions.loop.statements)}; loopBlocks=${JSON.stringify(chain(get('nv_proc_loop')).map(node=>({type:node.type, pin:node.getInputTargetBlock('PIN')?.getFieldValue('NUM'), value:node.getInputTargetBlock('VALUE')?.type})))}`); }
    let last=await add('Serial','nv_proc_serial_println');await setText(last.getInputTargetBlock('VALUE'),'LED changed');await connect(chain(get('nv_proc_loop')).at(-1).nextConnection,last);
    await wait(()=>procedure().functions.loop.statements.some(node=>node.type==='serialPrintln' && node.args[0].text==='"LED changed"'),'stack serial');
    const stackBefore=source.value, mapping=readIoTDocument(stackBefore).model.workspace.sourceMappings, stackIds=['2','3','4'].map(path=>mapping.find(item=>item.root==='loop' && item.path===path).id);transferredStackIds=stackIds;
    const stack=chain(get('nv_proc_loop'))[2];await connect(chain(get('nv_button_clicked')).at(-1).nextConnection,stack);
    await wait(()=>{const entries=readIoTDocument(source.value).model.entryPoints.find(item=>item.kind==='buttonClicked').body;return stackIds.every((id,index)=>entries.at(index-3)?.id===id);},'connected stack transfer');
    changed=source.value;const stackBody=readIoTDocument(changed).model.entryPoints.find(item=>item.kind==='buttonClicked').body.slice(-3);
    check(stackBody.map(node=>node.type).join(',')==='setVariable,digitalWrite,serialPrintln' && stackBody[1].valueExpression.type==='not','stack order and expression');
    check(logic.__nvFamilyTextContext.undo(),'undo stack transfer');await wait(()=>source.value===stackBefore,'undo stack source');check(logic.__nvFamilyTextContext.redo(),'redo stack transfer');await wait(()=>source.value===changed,'redo stack source');
    await assertIoTFirmwareCurrent(changed,documentRevision);
  }
  await dispatchNodevisionCommand('arduino.openSource');
  const monaco=await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="source"]')].find(node=>node.dataset.nvArduinoView==='source')?.querySelector('.monaco-editor-container')?.__nvArduinoMonaco,'Monaco source');
  await wait(()=>monaco.getValue()===changed,'synchronized Monaco source');
  window.__nvActivateGraphicalEditorHost(logic);
  check(await window.saveCurrentFile(),'save synchronized source');
  const saved=source.value;
  cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'reopen');
  source=logic.querySelector('textarea');check(saved===changed,'source remained unchanged through save');
  viewport=await wait(()=>logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'),'reopened workspace');ws=viewport.__nvBlocklyWorkspace;
  await pause(750); // Let Blockly complete deferred layout and report any position drift.
  const loadedModel=readIoTDocument(source.value).model, savedModel=readIoTDocument(saved).model;
  const reopenedPositionsChanged=JSON.stringify(loadedModel.workspace.positions)!==JSON.stringify(savedModel.workspace.positions);
  const positionDrift=savedModel.workspace.positions.flatMap(before=>{const after=loadedModel.workspace.positions.find(item=>item.id===before.id);return after && (before.x!==after.x || before.y!==after.y)?[{id:before.id,kind:savedModel.entryPoints.find(item=>item.id===before.id)?.kind || 'other',before,after}]:[];});
  check(!reopenedPositionsChanged,`Blockly positions survive reopen: ${JSON.stringify(positionDrift)}`);
  check(writeIoTDocument(source.value,{...loadedModel,workspace:{...loadedModel.workspace,positions:savedModel.workspace.positions}})===saved,'saved program and firmware reopen unchanged');
  await wait(()=>get('nv_button_clicked')?.getInputTargetBlock('DO')?.getNextBlock()?.type==='nv_proc_if_else','reopened graphical conditional');
  const {createIoTSimulator}=await import('/PanelInstances/EditorPanels/GraphicalEditors/IoTLogic.mjs');
  const reopened=readIoTDocument(source.value).model, procedures=recognizeArduinoProcedures(source.value,{variables:reopened.variables});
  const reopenedIf=reopened.entryPoints.find(item=>item.kind==='buttonClicked').body[1];
  check(reopenedIf.id===body[1].id && reopenedIf.body[0].id===body[1].body[0].id && reopenedIf.elseBody[0].id===body[1].elseBody[0].id,'statement identities survive reopen');
  if(window.__nvStackScenario) {const entries=reopened.entryPoints.find(item=>item.kind==='buttonClicked').body;check(entries.some(node=>node.id===transferredSerialId) && transferredStackIds.every((id,index)=>entries.at(index-3)?.id===id) && entries.at(-2)?.valueExpression?.type==='not','Serial and stack identities and expression survive reopen');}
  const sim=createIoTSimulator(reopened,()=>{},{procedures,autoSchedule:false});sim.start();sim.advance(600);sim.click(reopened.widgets.find(item=>item.type==='button').id);sim.advance(200);
  check(sim.snapshot().values[reopened.variables.find(item=>item.name==='ledState').id]===true,'reopened event simulates');
  check(sim.snapshot().procedural.serial.includes('Disabled from Loop') && Object.hasOwn(sim.snapshot().procedural.gpio,'16'),'reopened conditional branch and GPIO simulate');
  if(window.__nvStackScenario) check(sim.snapshot().procedural.serial.includes('A serial transfer') && sim.snapshot().procedural.serial.includes('LED changed') && Object.hasOwn(sim.snapshot().procedural.gpio,'17') && sim.snapshot().procedural.gpio[17]===false,'reopened Serial and negated GPIO stack simulate');
  sim.set(reopened.variables.find(item=>item.name==='auxFlag').id,true);sim.advance(200);sim.click(reopened.widgets.find(item=>item.type==='button').id);sim.advance(200);
  check(sim.snapshot().procedural.serial.includes('Enabled from Loop'),'reopened conditional then branch simulates');
  sim.dispose();
  await dispatchNodevisionCommand('arduino.openWeb');
  const web=await wait(()=>[...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node=>node.dataset.nvArduinoView==='web' && node.__nvFamilyTextContext),'web view');
  const details=logic.querySelector('[aria-label="Logic editor"] details');if(!details.open)details.querySelector('summary').click();
  [...logic.querySelectorAll('button')].find(button=>button.textContent==='Run simulation').click();
  const simPanel=logic.querySelector('[aria-label="Simulation"]');await wait(()=>simPanel.textContent.includes('Simulation: running'),'UI simulation');
  const frame=await wait(()=>web.querySelector('iframe')?.contentDocument?.querySelector('#toggleButton') && web.querySelector('iframe'),'simulated webpage');
  const button=frame.contentDocument.querySelector('#toggleButton');await wait(()=>!button.disabled,'enabled webpage button');
  button.scrollIntoView({block:'center'});frame.scrollIntoView({block:'center'});
  const outer=frame.getBoundingClientRect(),target=button.getBoundingClientRect();
  await mouse({x:outer.x+frame.clientLeft+target.x+target.width/2,y:outer.y+frame.clientTop+target.y+target.height/2});
  await wait(()=>simPanel.textContent.includes('ledState: true'),'simulated webpage event');
  return {ok:true,source:saved,checks:['v4 migration on a Project D copy','automatic variable and GPIO synchronization','native construction and transfer of an If/Else with both branches','automatic firmware and Monaco synchronization','one-step undo and redo','save, reopen and native simulated webpage interaction',...(window.__nvStackScenario?['native Serial Setup to Loop to event','native connected toggle, negated GPIO and Serial stack transfer']:[])]};
})()
