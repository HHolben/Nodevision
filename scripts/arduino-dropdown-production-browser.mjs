// Mouse-based comparison dropdown and zoom checks in the production editor.
(async()=>{
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<800;i++){const value=fn();if(value)return value;await pause(25);}throw Error('Timeout: '+label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs');const creating=createNewFile();const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new file');filename.value='Dropdown.ino';filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await creating;
  const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});const logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'logic');
  const viewport=await wait(()=>logic.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace && logic.querySelector('[aria-label="Blockly workspace"]'),'workspace'),ws=viewport.__nvBlocklyWorkspace;
  let sequence=0;const mouse=async(a,b=a)=>{const n=++sequence;window.__nvBlocklyMouseRequest={sequence:n,x:a.x,y:a.y,tx:b.x,ty:b.y};await wait(()=>window.__nvBlocklyMouseComplete===n,'native mouse');await pause(100);};
  const mid=node=>{const r=node.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};};
  window.__nvActivateGraphicalEditorHost(logic);document.querySelector('#global-toolbar [data-heading="Insert"] > button').click();(await wait(()=>document.querySelector('[data-heading="Logic Blocks"] > button'),'Logic Blocks menu')).click();(await wait(()=>document.querySelector('[data-heading="Values"] > button'),'Values category')).click();await pause(100);
  const ids=new Set(ws.getAllBlocks(false).map(block=>block.id)),fly=await wait(()=>ws.getFlyout().getWorkspace().getTopBlocks(false).find(block=>block.type==='logic_compare'),'comparison block'),r=viewport.getBoundingClientRect();
  await mouse(mid(fly.getSvgRoot()),{x:r.x+Math.max(250,r.width*.52),y:r.y+Math.min(320,r.height-90)});
  const compare=await wait(()=>ws.getAllBlocks(false).find(block=>block.type==='logic_compare'&&!ids.has(block.id)),'new comparison');
  async function select(label,expected){await mouse(mid(compare.getField('OP').getSvgRoot()));const item=await wait(()=>[...document.querySelectorAll('.blocklyMenuItem')].find(node=>node.textContent.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim()===label),'menu '+label);await mouse(mid(item));await wait(()=>compare.getFieldValue('OP')===expected,'selection '+label);}
  await select('≥','GTE');const before=ws.scale,zoom=viewport.querySelector('.blocklyZoomOut'),point=new DOMPoint(16,16).matrixTransform(zoom.getScreenCTM());await mouse({x:point.x,y:point.y});await wait(()=>ws.scale<before,'zoom out');await select('≤','LTE');
  const screenshot=window.__nvSmallDropdown?'dropdown-small':'dropdown-large';window.__nvIotCaptureComplete=null;window.__nvIotCaptureRequest=screenshot;await wait(()=>window.__nvIotCaptureComplete===screenshot,'screenshot');
  return {ok:true,checks:['native comparison dropdown at two zoom levels',window.__nvSmallDropdown?'900×700 viewport':'1600×1000 viewport']};
})()
