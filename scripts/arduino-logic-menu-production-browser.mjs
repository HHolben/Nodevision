(async () => {
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<400;i++){const value=fn();if(value)return value;await delay(25);}throw Error(`Timeout: ${label}`);};
  const check=(value,label)=>{if(!value)throw Error(label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const workspace=await import('/panels/workspace.mjs');
  const manager=await workspace.replaceWorkspaceWithPanel('FileManager',{panelClass:'InfoPanel'});
  const file=await wait(()=>[...manager.querySelectorAll('#file-list a.file')].find(node=>node.dataset.fullPath?.endsWith('OutputPage.ino')),'file');file.click();
  document.querySelector('#global-toolbar [data-heading="Edit"] > button').click();(await wait(()=>document.querySelector('[data-heading="Graphical Editing"] > button'),'graphical editing')).click();
  const logic=await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="logic"]')].find(node=>node.__nvFamilyTextContext),'logic');
  const viewport=logic.querySelector('[aria-label="Blockly workspace"]'),ws=await wait(()=>viewport?.__nvBlocklyWorkspace,'Blockly');
  await wait(()=>ws.getAllBlocks(false).some(block=>block.type==='nv_proc_setup'),'setup');
  const web=await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="web"]')].find(node=>node.querySelector('iframe')?.contentDocument?.querySelector('h1')),'webpage preview');
  check(web,'three-panel webpage');
  window.__nvActivateGraphicalEditorHost(logic);ws.getAllBlocks(false).find(block=>block.type==='nv_proc_setup').select();await delay(100);
  const show=async name=>{
    window.__nvActivateGraphicalEditorHost(logic);document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();
    (await wait(()=>document.querySelector('[data-heading="Logic Blocks"] > button'),'logic menu')).click();
    (await wait(()=>document.querySelector(`[data-heading="${name}"] > button`),name+' category')).click();
  };
  check(!viewport.querySelector('.blocklyToolboxDiv'),'permanent category sidebar removed');
  const definitions=window.NodevisionIoTContext.getLogicCategories();check(definitions.length>=11,'all category definitions');
  const capture=async name=>{window.__nvIotCaptureComplete=null;window.__nvIotCaptureRequest=name;await wait(()=>window.__nvIotCaptureComplete===name,'screenshot');};
  window.__nvActivateGraphicalEditorHost(logic);document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();(await wait(()=>document.querySelector('[data-heading="Logic Blocks"] > button'),'logic menu screenshot')).click();
  await capture(`logic-menu-${window.innerWidth}-${window.innerHeight}`);

  for(const category of definitions) {
    await show(category.name);const expected=category.contents.filter(item=>item.kind==='block').map(item=>item.type);
    if(expected.length)await wait(()=>{const actual=ws.getFlyout().getWorkspace().getTopBlocks(false).map(block=>block.type);return expected.every(type=>actual.includes(type));},category.name+' previews');
  }
  await show('Timing');const preview=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type==='nv_proc_delay'),'delay preview');
  const menu=preview.getSvgRoot().closest('[data-nv-logic-preview="true"]');
  check(menu && menu.getBoundingClientRect().left >= 0 && menu.getBoundingClientRect().right <= innerWidth && menu.getBoundingClientRect().bottom <= innerHeight, 'native preview is inside a viewport-bounded final submenu');
  await capture(`logic-preview-${window.innerWidth}-${window.innerHeight}`);
  const box=preview.getSvgRoot().getBoundingClientRect(),hit=document.elementFromPoint(box.x+20,box.y+12);window.__nvTestHit={box:box.toJSON(),hit:hit?.outerHTML?.slice(0,400),viewport:viewport.getBoundingClientRect().toJSON(),flyout:ws.getFlyout().isVisible(),menu:{display:getComputedStyle(menu).display,rect:menu.getBoundingClientRect().toJSON(),parent:getComputedStyle(menu.parentElement?.parentElement).display,svg:getComputedStyle(menu.querySelector('svg')).display}};window.__nvBlocklyMouseRequest={sequence:1,x:box.x+20,y:box.y+12};await wait(()=>window.__nvBlocklyMouseComplete===1,'click preview');
  try {await wait(()=>logic.querySelector('textarea').value.includes('delay(500);'),'clicked delay attached to setup');} catch(error){throw Error(error.message+' status='+logic.querySelector('[role=status]')?.textContent+' menu='+JSON.stringify({display:menu.style.display,rect:menu.getBoundingClientRect().toJSON(),connected:menu.isConnected,group:preview.getSvgRoot()?.closest('[data-nv-logic-preview]')?.dataset.nvLogicPreview})+' hit='+JSON.stringify(window.__nvTestHit)+' blocks='+ws.getAllBlocks(false).map(b=>b.type+':'+b.getParent()?.type).join(','));}
  await delay(500);
  let delayBlock=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='nv_proc_delay'&&String(block.getInputTargetBlock('TIME')?.getFieldValue('NUM'))==='500'),'inserted delay');
  window.Blockly.Events.disable();try {delayBlock.getInput('TIME').connection.disconnect();} finally {window.Blockly.Events.enable();}
  delayBlock.select();await delay(100);await show('Mathematics');
  const number=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type==='math_number'),'number preview'),numberBox=number.getSvgRoot().getBoundingClientRect();
  let numberPoint=null;
  for(let y=3;y<numberBox.height-2&&!numberPoint;y+=3)for(let x=2;x<numberBox.width-2;x+=2){const hit=document.elementFromPoint(numberBox.x+x,numberBox.y+y);if(number.getSvgRoot().contains(hit)&&hit?.classList?.contains('blocklyPath')){numberPoint={x:numberBox.x+x,y:numberBox.y+y};break;}}
  check(numberPoint,'number preview has a clickable visible block path');const numberHit=document.elementFromPoint(numberPoint.x,numberPoint.y);
  window.__nvBlocklyMouseRequest={sequence:2,...numberPoint};await wait(()=>window.__nvBlocklyMouseComplete===2,'click number preview');
  try {await wait(()=>logic.querySelector('textarea').value.includes('delay(0);'),'click value fills compatible empty socket');} catch(error){throw Error(error.message+' hit='+numberHit?.outerHTML?.slice(0,500)+' input='+delayBlock.getInputTargetBlock('TIME')?.type+' shadow='+delayBlock.getInputTargetBlock('TIME')?.isShadow()+' parent='+delayBlock.getParent()?.type+' selected='+ws.getAllBlocks(false).filter(b=>b.isSelected?.()).map(b=>b.type)+' status='+logic.querySelector('[role=status]')?.textContent);}
  window.__nvActivateGraphicalEditorHost(logic);const undo=[...logic.querySelectorAll('button')].find(node=>node.textContent.trim()==='Undo');undo.click();await wait(()=>logic.querySelector('textarea').value.includes('delay(500);'),'undo value');undo.click();await wait(()=>!logic.querySelector('textarea').value.includes('delay(500);'),'undo delay');
  const populated=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='nv_proc_if'&&block.getInputTargetBlock('DO')?.type==='nv_proc_if'),'populated if container');
  populated.select();await delay(100);await show('Timing');
  const appendPreview=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type==='nv_proc_delay'),'append preview');
  const appendBox=appendPreview.getSvgRoot().getBoundingClientRect();window.__nvBlocklyMouseRequest={sequence:4,x:appendBox.x+20,y:appendBox.y+12};await wait(()=>window.__nvBlocklyMouseComplete===4,'click append preview');
  await wait(()=>logic.querySelector('textarea').value.includes('delay(500);'),'append to populated container');
  const appended=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='nv_proc_delay'&&String(block.getInputTargetBlock('TIME')?.getFieldValue('NUM'))==='500'),'appended delay');
  check(appended.getPreviousBlock()?.type==='nv_proc_if'&&appended.getRootBlock()?.type==='nv_proc_setup','append retains existing nested statement');
  undo.click();await wait(()=>!logic.querySelector('textarea').value.includes('delay(500);'),'undo append');
  await show('Timing');const dragPreview=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type==='nv_proc_delay'),'drag preview');
  const dragBox=dragPreview.getSvgRoot().getBoundingClientRect(),from={x:dragBox.x+25,y:dragBox.y+15};
  const previewMatrix=ws.getFlyout().getWorkspace().getCanvas().getScreenCTM(),mainMatrix=ws.getCanvas().getScreenCTM();
  const origin=new DOMPoint(dragPreview.previousConnection.x,dragPreview.previousConnection.y).matrixTransform(previewMatrix);
  const setup=ws.getAllBlocks(false).find(block=>block.type==='nv_proc_setup'),last=setup.getInputTargetBlock('DO');
  const destination=new DOMPoint(last.nextConnection.x,last.nextConnection.y).matrixTransform(mainMatrix);
  window.__nvBlocklyMouseRequest={sequence:3,x:from.x,y:from.y,tx:from.x+destination.x-origin.x,ty:from.y+destination.y-origin.y};await wait(()=>window.__nvBlocklyMouseComplete===3,'drag preview');
  try {await wait(()=>logic.querySelector('textarea').value.includes('delay(500);'),'drag into setup');} catch(error){throw Error(error.message+' status='+logic.querySelector('[role=status]')?.textContent+' from='+JSON.stringify(from)+' destination='+JSON.stringify(destination));}
  undo.click();await wait(()=>!logic.querySelector('textarea').value.includes('delay(500);'),'undo drag');
  ws.getAllBlocks(false).find(block=>block.type==='nv_proc_setup').select(); await delay(100); await show('Timing');
  const categoryButton=await wait(()=>document.querySelector('[data-heading="Timing"] > button'),'keyboard timing category');categoryButton.focus();
  let keySequence=0;const key=async value=>{const sequence=++keySequence;window.__nvCaretRequest={sequence,kind:'key',key:value};await wait(()=>window.__nvCaretComplete===sequence,`keyboard ${value}`);};
  await key('ArrowRight'); await wait(()=>document.activeElement?.getAttribute('role')==='menuitem','keyboard focus in previews');
  await key('ArrowDown'); await key('ArrowDown'); await key('Enter');
  await wait(()=>logic.querySelector('textarea').value.includes('delay(500);'),'keyboard preview insertion');
  undo.click();await wait(()=>!logic.querySelector('textarea').value.includes('delay(500);'),'undo keyboard insertion');
  await show('Timing');const escapeButton=await wait(()=>document.querySelector('[data-heading="Timing"] > button'),'escape category');escapeButton.focus();await key('ArrowRight');await key('Escape');
  check(document.activeElement===escapeButton && escapeButton.getAttribute('aria-expanded')==='false','Escape closes submenu and restores category focus');
  return {ok:true,checks:['authoritative categories','sidebar removed','Blockly preview parity','click into setup, populated container and value socket','native drag into setup','keyboard insertion and Escape','undo']};
})()
