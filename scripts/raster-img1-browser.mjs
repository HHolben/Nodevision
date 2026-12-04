// Nodevision/scripts/raster-img1-browser.mjs
// Exercises real raster editors against known pixels, selection masks, previews, history and image serialization.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),checks=[];const check=(v,m)=>{if(!v)throw Error(m);checks.push(m);console.info('RASTER_CHECK',m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated');
 const floatOps=await import('/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterFloating.mjs');
 const probe=document.createElement('canvas');probe.width=8;probe.height=8;const probeCtx=probe.getContext('2d');
 probeCtx.fillStyle='#00ff00';probeCtx.fillRect(1,1,2,2);probeCtx.fillStyle='#ff0000';probeCtx.fillRect(1,1,1,1);probeCtx.fillStyle='#0000ff';probeCtx.fillRect(2,1,1,1);
 const probeMask=new Uint8Array(64);for(const i of [9,10,17,18])probeMask[i]=1;const source=floatOps.captureSelection(probe,probeMask),floating=floatOps.createFloating(probe,source);
 floating.x=4;floating.y=4;floating.rotation=90;const painted=document.createElement('canvas');painted.width=8;painted.height=8;floatOps.renderFloating(painted,floating);
 let pp=painted.getContext('2d');check(pp.getImageData(5,4,1,1).data[0]===255&&pp.getImageData(5,5,1,1).data[2]===255,'rotation maps known source pixels exactly');
 floating.flipX=true;floatOps.renderFloating(painted,floating);check(pp.getImageData(5,5,1,1).data[0]===255&&pp.getImageData(5,4,1,1).data[2]===255,'flip transforms known source pixels');
 probeCtx.clearRect(0,0,8,8);probeCtx.fillStyle='rgba(255,0,0,.5)';probeCtx.fillRect(1,1,1,1);probeCtx.fillStyle='#0000ff';probeCtx.fillRect(4,4,1,1);
 const alphaMask=new Uint8Array(64);alphaMask[9]=1;const alpha=floatOps.createFloating(probe,floatOps.captureSelection(probe,alphaMask));alpha.x=4;alpha.y=4;floatOps.renderFloating(painted,alpha);
 const mixed=pp.getImageData(4,4,1,1).data;check(mixed[0]>=126&&mixed[0]<=129&&mixed[2]>=126&&mixed[2]<=129&&mixed[3]===255,'floating alpha composites over destination');
 const workspace=await import('/panels/workspace.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'fixture.png'});
 let api=window.__nvRasterEditorApi, canvas=api?.getCanvas();check(Boolean(canvas&&canvas.width===80&&canvas.height===60),'production PNG editor opened');
 const owner=canvas.closest('[data-nv-zoom-capabilities]'), zoom=await import('/panels/panelZoomCapabilities.mjs');
 const tool=name=>{window.NodevisionState.drawTool=name;window.dispatchEvent(new CustomEvent('nv-draw-tool-changed',{detail:{tool:name}}));};
 const controls=()=>document.querySelector('[data-raster-transform-toolbar]'), action=name=>controls().querySelector(`[data-action="${name}"]`).click();
 const openTransform=async()=>{document.querySelector('#global-toolbar [data-heading="Draw"] > button').click();await pause(100);const button=document.querySelector('[data-heading="Transform"] > button');check(button,'Draw menu exposes Transform: '+JSON.stringify({mode:window.NodevisionState.currentMode,items:[...document.querySelectorAll('[data-heading]')].map(x=>x.dataset.heading)}));button.click();for(let i=0;i<100&&!controls();i++)await pause(20);check(controls(),'official Transform sub-toolbar appears');};
 const pointer=(node,type,x,y,id=7,extra={})=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'mouse',button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,...extra}));
 const pixel=(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
 const drag=async(a,b,extra={})=>{canvas.setPointerCapture=()=>{};const point=(r,[x,y])=>[r.left+(x+.25)*r.width/canvas.width,r.top+(y+.25)*r.height/canvas.height];const r=canvas.getBoundingClientRect(),from=point(r,a);pointer(canvas,'pointerdown',...from,7,extra);const to=point(canvas.getBoundingClientRect(),b);window.__rasterDebug={from,to,before:r.toJSON(),after:canvas.getBoundingClientRect().toJSON()};pointer(window,'pointermove',...to,7,extra);pointer(window,'pointerup',...to,7,extra);await pause(40);};
 const command=(key,extra={})=>window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
 canvas.setPointerCapture=()=>{};{const r=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',r.left+2,r.top+2);pointer(window,'pointerup',r.left+2,r.top+2);}await pause(200);await openTransform();check(!cell.querySelector('[data-raster-selection-controls]'),'editor-local toolbar is absent');check(controls().querySelector('[data-jpeg-group]').style.display==='none','PNG does not show JPEG background');controls().querySelector('[data-tool=rectselect]').click();await pause(100);
 // Exercise the same selection transaction through shared keyboard commands and toolbar actions.
 zoom.executePanelZoom(owner,'geometric',{zoom:1});await pause(80);await drag([5,5],[16,13]);
 const pixels=()=>Array.from(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data), beforeRotation=pixels();
 const selectionContext=await import('/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs');
 const selectedContext=()=>selectionContext.getActiveRasterSelection();
 const moveToPixel=(x,y)=>{const r=canvas.getBoundingClientRect();pointer(window,'pointermove',r.left+x*r.width/canvas.width,r.top+y*r.height/canvas.height,7,{buttons:0});};
 command('r');check(selectedContext().state().modal==='rotate','R immediately starts raster rotation');command('Delete');check(selectedContext().state().modal==='rotate'&&JSON.stringify(pixels())===JSON.stringify(beforeRotation),'active modal rotation blocks destructive selection commands');
 let f=selectedContext().state().floating;const center={x:f.x+f.width/2,y:f.y+f.height/2},start={x:16.25,y:13.25};
 moveToPixel(center.x-(start.y-center.y),center.y+(start.x-center.x));f=selectedContext().state().floating;
 check(Math.abs(f.rotation-90)<2,'pointer movement rotates around the selection center');check(JSON.stringify(pixels())===JSON.stringify(beforeRotation),'rotation preview leaves image pixels unchanged');
 command('Enter');const rotatedPixels=pixels();check(!selectedContext().state().floating&&JSON.stringify(rotatedPixels)!==JSON.stringify(beforeRotation),'Enter commits rotated pixels and selection');
 command('z',{ctrlKey:true});check(JSON.stringify(pixels())===JSON.stringify(beforeRotation),'keyboard rotation is one undoable edit');command('y',{ctrlKey:true});check(JSON.stringify(pixels())===JSON.stringify(rotatedPixels),'keyboard rotation redoes the same pixels');command('z',{ctrlKey:true});
 await drag([5,5],[16,13]);command('r');moveToPixel(10,20);command('Escape');check(!selectedContext().state().floating&&JSON.stringify(pixels())===JSON.stringify(beforeRotation),'Escape cancels rotation without changing pixels');
 command('g');check(selectedContext().state().modal==='grab','G starts interactive raster grab');command('x');f=selectedContext().state().floating;const yBeforeGrab=f.y;moveToPixel(30,30);check(selectedContext().state().floating.y===yBeforeGrab,'X constrains raster translation');command('Escape');
 command('s');check(selectedContext().state().modal==='scale','S starts interactive raster scaling');f=selectedContext().state().floating;const widthBeforeScale=f.width;moveToPixel(40,40);check(selectedContext().state().floating.width!==widthBeforeScale,'pointer movement scales raster selection');command('Escape');
 action('rotate');check(selectedContext().state().modal==='rotate','official Rotate button starts the same modal operation');command('Escape');
 tool('brush');command('r');check(selectedContext().state().modal==='rotate','R resumes a retained pixel selection after changing drawing tools');command('Escape');
 command('r');const suspendedRotation=selectedContext().state().floating.rotation,tempInput=document.createElement('input');document.body.append(tempInput);tempInput.focus();moveToPixel(40,40);check(selectedContext().state().floating.rotation===suspendedRotation,'text focus suspends pointer-driven transformation');tempInput.remove();command('Escape');

 const dispatcher=await import('/Commands/NodevisionCommandDispatcher.mjs');check(await dispatcher.dispatchNodevisionCommand('transform.rotate')&&selectedContext().state().modal==='rotate','shared command dispatch starts the active raster rotation');check(await dispatcher.dispatchNodevisionCommand('transform.cancel')&&!selectedContext().state().floating,'shared cancel command uses the same transaction');
 const input=document.createElement('input');document.body.append(input);input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'r',bubbles:true,cancelable:true}));check(!selectedContext().state().floating,'typing R in a text input does not start rotation');input.remove();
 const editable=document.createElement('div');editable.contentEditable='true';document.body.append(editable);editable.focus();const typing=new KeyboardEvent('keydown',{key:'r',bubbles:true,cancelable:true});editable.dispatchEvent(typing);check(!typing.defaultPrevented&&!selectedContext().state().floating,'typing R in editable content remains ordinary text input');editable.remove();
 const dialog=document.createElement('dialog');document.body.append(dialog);dialog.showModal();command('r');check(!selectedContext().state().floating,'an open modal dialog blocks raster transformation shortcuts');dialog.close();dialog.remove();
 const deny=event=>{if(event.detail.action==='command:transform.rotate')event.preventDefault();};document.addEventListener('nodevision-session-action',deny);command('r');action('rotate');document.removeEventListener('nodevision-session-action',deny);check(!selectedContext().state().floating,'active Session policy can veto keyboard and toolbar transforms');
 const commandRegistry=await import('/Commands/NodevisionCommandRegistry.mjs'),rotateDefinition=commandRegistry.getNodevisionCommandDefinition('transform.rotate');commandRegistry.registerNodevisionCommand({...rotateDefinition,defaultShortcut:'T'});command('r');check(!selectedContext().state().floating,'the old key no longer triggers after a runtime command override');command('t');check(selectedContext().state().modal==='rotate','a runtime registry override changes raster shortcut activation');command('Escape');commandRegistry.registerNodevisionCommand(rotateDefinition);

 const definitions=await import('/Controls/ControlsMetadata.mjs'),rows=await definitions.loadControlsRows();const rotateRow=rows.find(row=>row.id==='transform.rotate');check(rotateRow?.shortcuts.includes('R')&&rotateRow.locations.includes('Draw > Transform')&&rotateRow.description,'Control Mappings includes the rotation command, shortcut, location and description');
 for(const shape of ['ellipseselect','lassoselect']){
   const selectShape=async()=>{controls().querySelector(`[data-tool="${shape}"]`).click();if(shape==='ellipseselect')await drag([5,5],[16,13]);else{let rect=canvas.getBoundingClientRect();const p=(x,y)=>[rect.left+(x+.25)*rect.width/canvas.width,rect.top+(y+.25)*rect.height/canvas.height];pointer(canvas,'pointerdown',...p(5,5));rect=canvas.getBoundingClientRect();for(const pt of [[16,5],[16,13],[5,13]])pointer(window,'pointermove',...p(...pt));pointer(window,'pointerup',...p(5,13));}};
   await selectShape();const prior=pixels(),priorBounds=api.getSelectionBounds();command('r');check(selectedContext().state().modal==='rotate',`${shape} can rotate directly with R`);
   const shapeFloat=selectedContext().state().floating, c={x:shapeFloat.x+shapeFloat.width/2,y:shapeFloat.y+shapeFloat.height/2},last=shape==='ellipseselect'?{x:16.25,y:13.25}:{x:5.25,y:13.25};moveToPixel(c.x-(last.y-c.y),c.y+(last.x-c.x));const angle=selectedContext().state().floating.rotation;command('Enter');
   const nextBounds=api.getSelectionBounds();check(nextBounds&&Math.abs(nextBounds.width-priorBounds.height)<=1&&Math.abs(nextBounds.height-priorBounds.width)<=1,`${shape} rotates its pixel mask with the image: ${JSON.stringify({priorBounds,nextBounds,angle,c,last})}`);command('z',{ctrlKey:true});check(JSON.stringify(pixels())===JSON.stringify(prior),`${shape} rotation undo restores pixels`);
   await selectShape();command('r');moveToPixel(20,22);command('Escape');check(JSON.stringify(pixels())===JSON.stringify(prior),`${shape} rotation cancellation preserves pixels`);
 }
 controls().querySelector('[data-tool=rectselect]').click();command('d',{ctrlKey:true});const unselectedKey=new KeyboardEvent('keydown',{key:'r',bubbles:true,cancelable:true});window.dispatchEvent(unselectedKey);check(!unselectedKey.defaultPrevented&&!selectedContext().state().floating,'R without selected pixels does not start or consume a transform');
 for(const scale of [.25,1,2,5,10,20,1.37]) {
  zoom.executePanelZoom(owner,'geometric',{zoom:scale});await pause(60);await drag([5,7],[18,19]);
  const outline=cell.querySelector('[data-raster-selection-outline]'),path=outline.querySelector('path');
  const bounds=api.getSelectionBounds();check(outline.tagName.toLowerCase()==='svg'&&path.getAttribute('vector-effect')==='non-scaling-stroke'&&path.getAttribute('stroke-width')==='1.5'&&bounds.x===5&&bounds.y===7&&bounds.width===14&&bounds.height===13,`rectangle tracking and fixed-width vector outline at ${scale}`);
 }
 for(const [a,b] of [[[5,7],[18,19]],[[18,7],[5,19]],[[5,19],[18,7]],[[18,19],[5,7]]]){await drag(a,b);const selected=api.getSelectionBounds();check(selected.x===5&&selected.y===7&&selected.width===14&&selected.height===13,'rectangle tracks drag direction');}
 await drag([70,50],[120,100]);let bounds=api.getSelectionBounds();check(bounds.x===70&&bounds.y===50&&bounds.width===10&&bounds.height===10,'release outside image clamps selection and ends gesture');
 const viewport=canvas.parentElement;viewport.style.width='95px';viewport.style.height='70px';zoom.executePanelZoom(owner,'geometric',{zoom:2});await pause(100);viewport.scrollLeft=30;viewport.scrollTop=20;await drag([25,25],[40,35]);
 bounds=api.getSelectionBounds();check(bounds.x===25&&bounds.y===25&&bounds.width===16&&bounds.height===11,'tracking after panel resize and scroll');
 viewport.style.width='';viewport.style.height='';viewport.scrollLeft=0;viewport.scrollTop=0;zoom.executePanelZoom(owner,'geometric',{zoom:1});await pause(100);
 const mode=controls().querySelector('[data-mode]');await drag([1,1],[9,9]);mode.value='add';mode.dispatchEvent(new Event('change',{bubbles:true}));await drag([20,20],[28,28]);mode.value='subtract';mode.dispatchEvent(new Event('change',{bubbles:true}));await drag([4,4],[6,6]);mode.value='replace';mode.dispatchEvent(new Event('change',{bubbles:true}));action('delete');
 check(pixel(2,2)[3]===0&&pixel(24,24)[3]===0&&pixel(5,5)[3]===255,'add and subtract use pixel masks');command('z',{ctrlKey:true});
 await drag([1,1],[15,15]);mode.value='intersect';mode.dispatchEvent(new Event('change',{bubbles:true}));await drag([10,10],[20,20]);mode.value='replace';mode.dispatchEvent(new Event('change',{bubbles:true}));bounds=api.getSelectionBounds();check(bounds.x===10&&bounds.y===10&&bounds.width===6&&bounds.height===6,'intersection retains common pixels');
 command('a',{ctrlKey:true});bounds=api.getSelectionBounds();check(bounds.width===80&&bounds.height===60,'select all keyboard shortcut');command('d',{ctrlKey:true});check(api.getSelectionBounds()===null,'deselect keyboard shortcut');
 action('invert');check(api.getSelectionBounds().width===80,'invert selects previously unselected pixels');action('invert');check(api.getSelectionBounds()===null,'inverting full selection clears it');
 await drag([40,5],[45,10]);command('x',{ctrlKey:true});check(pixel(42,7)[3]===0,'cut keyboard shortcut deletes selected pixels');command('z',{ctrlKey:true});check(pixel(42,7)[3]===255,'cut undo restores pixels');
 await drag([40,5],[45,10]);action('duplicate');check(cell.querySelector('[data-raster-transform-box]').style.display!=='none','duplicate creates floating selection');action('cancel');
 tool('ellipseselect');await drag([10,10],[29,29],{shiftKey:true});action('delete');check(pixel(10,10)[3]===255&&pixel(20,20)[3]===0,'ellipse deletion preserves bounding corners');command('z',{ctrlKey:true});check(pixel(20,20)[3]===255,'delete undo restores pixels');
 tool('lassoselect');canvas.setPointerCapture=()=>{};let r=canvas.getBoundingClientRect();const pt=(x,y)=>[r.left+(x+.1)*r.width/80,r.top+(y+.1)*r.height/60];
 const points=[[5,5],[30,5],[30,15],[15,15],[15,30],[5,30]];pointer(canvas,'pointerdown',...pt(...points[0]));for(const p of points.slice(1))pointer(window,'pointermove',...pt(...p));pointer(window,'pointerup',...pt(...points.at(-1)));action('delete');
 check(pixel(10,25)[3]===0&&pixel(25,25)[3]===255,'concave lasso excludes empty corner');command('z',{ctrlKey:true});
 tool('rectselect');await drag([5,5],[14,14]);action('transform');const box=cell.querySelector('[data-raster-transform-box]');check(box.style.display!=='none','transform handles displayed');
 const x=controls().querySelector('[data-value="x"]');x.value='30';x.dispatchEvent(new Event('change',{bubbles:true}));
 check(pixel(6,6)[3]===255&&pixel(31,6)[3]===255,'preview leaves canonical pixels unchanged');action('cancel');check(pixel(6,6)[3]===255,'cancel preserves pixels');
 action('transform');x.value='30';x.dispatchEvent(new Event('change',{bubbles:true}));action('commit');check(pixel(6,6)[3]===0&&pixel(31,6)[3]===255,'move commits selected pixels');command('z',{ctrlKey:true});check(pixel(6,6)[3]===255,'transform undo restores source');command('y',{ctrlKey:true});check(pixel(6,6)[3]===0,'transform redo restores result');
 await drag([30,5],[39,14]);action('transform');const handle=box.querySelector('[data-raster-handle="e"]');box.setPointerCapture=()=>{};r=handle.getBoundingClientRect();pointer(handle,'pointerdown',r.x+r.width/2,r.y+r.height/2);pointer(window,'pointermove',r.x+r.width/2+10,r.y+r.height/2);pointer(window,'pointerup',r.x+r.width/2+10,r.y+r.height/2);
 check(Number(controls().querySelector('[data-value="width"]').value)>10,'edge handle changes horizontal scale');
 const widthBefore=Number(controls().querySelector('[data-value="width"]').value),heightBefore=Number(controls().querySelector('[data-value="height"]').value),corner=box.querySelector('[data-raster-handle="se"]');
 r=corner.getBoundingClientRect();pointer(corner,'pointerdown',r.x+r.width/2,r.y+r.height/2);pointer(window,'pointermove',r.x+r.width/2+8,r.y+r.height/2+8,7,{shiftKey:true});pointer(window,'pointerup',r.x+r.width/2+8,r.y+r.height/2+8,7,{shiftKey:true});
 const widthAfter=Number(controls().querySelector('[data-value="width"]').value),heightAfter=Number(controls().querySelector('[data-value="height"]').value);check(Math.abs(widthAfter/heightAfter-widthBefore/heightBefore)<.02,'shift corner handle preserves proportions');
 const vertical=box.querySelector('[data-raster-handle="s"]');r=vertical.getBoundingClientRect();pointer(vertical,'pointerdown',r.x+r.width/2,r.y+r.height/2);pointer(window,'pointermove',r.x+r.width/2,r.y+r.height/2+8);pointer(window,'pointerup',r.x+r.width/2,r.y+r.height/2+8);check(Number(controls().querySelector('[data-value="height"]').value)>heightAfter,'edge handle changes vertical scale');
 const turn=box.querySelector('[data-raster-handle="rotate"]'),turnRect=turn.getBoundingClientRect(),boxRect=box.getBoundingClientRect(),cx=boxRect.x+boxRect.width/2,cy=boxRect.y+boxRect.height/2,radius=cy-(turnRect.y+turnRect.height/2);
 pointer(turn,'pointerdown',turnRect.x+turnRect.width/2,turnRect.y+turnRect.height/2);pointer(window,'pointermove',cx+radius,cy);pointer(window,'pointerup',cx+radius,cy);check(Math.abs(Number(controls().querySelector('[data-value="rotation"]').value))>45,'rotation handle changes angle');
 for(const [field,value] of [['width',16],['height',8],['rotation',90],['skewX',15]]){const input=controls().querySelector(`[data-value="${field}"]`);input.value=String(value);input.dispatchEvent(new Event('change',{bubbles:true}));}
 action('flipX');action('flipY');action('commit');bounds=api.getSelectionBounds();check(bounds&&bounds.width>0&&bounds.height>0,'rotation scaling flipping and skew update the selection mask');command('z',{ctrlKey:true});
 tool('lassoselect');r=canvas.getBoundingClientRect();const copyPoints=[[30,5],[45,5],[45,15],[36,15],[36,25],[30,25]];
 const mapped=(p)=>{const box=canvas.getBoundingClientRect();return [box.left+(p[0]+.1)*box.width/80,box.top+(p[1]+.1)*box.height/60];};
 pointer(canvas,'pointerdown',...mapped(copyPoints[0]));for(const p of copyPoints.slice(1))pointer(window,'pointermove',...mapped(p));pointer(window,'pointerup',...mapped(copyPoints.at(-1)));command('c',{ctrlKey:true});
 const save=await import('/ToolbarCallbacks/file/saveFile/utils.mjs');const pixelsBeforeSave=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;await save.saveRasterCanvas('fixture.png');let response=await fetch('/api/file-binary?path=fixture.png');let bytes=new Uint8Array(await response.arrayBuffer());check(bytes[0]===137&&bytes[1]===80,'saved PNG has PNG signature');
 const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));const verify=document.createElement('canvas');verify.width=bitmap.width;verify.height=bitmap.height;verify.getContext('2d').drawImage(bitmap,0,0);bitmap.close();check(verify.getContext('2d').getImageData(6,6,1,1).data[3]===0,'saved PNG retains transparency');const savedPixels=verify.getContext('2d').getImageData(0,0,verify.width,verify.height).data;check(savedPixels.length===pixelsBeforeSave.length&&savedPixels.every((value,index)=>value===pixelsBeforeSave[index]),'selection overlay never enters saved image pixels');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');let host=cell.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('fixture.png',{force:true,host});canvas=window.__nvRasterEditorApi.getCanvas();check(canvas.getContext('2d').getImageData(6,6,1,1).data[3]===0,'saved PNG reopens with transparency');
 const second=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'fixture.jpg'});api=window.__nvRasterEditorApi;canvas=api?.getCanvas();check(Boolean(canvas&&api.filePath.endsWith('fixture.jpg')), 'production JPEG editor opened');
 tool('rectselect');await pause(100);if(!controls())await openTransform();const jpegControls=controls();check(jpegControls.querySelector('[data-jpeg-group]').style.display!=='none','JPEG-specific background is available');
 await drag([4,4],[18,13]);const jpegBefore=pixels();command('r');check(selectedContext().state().modal==='rotate','R starts interactive JPEG rotation');let jf=selectedContext().state().floating;const jc={x:jf.x+jf.width/2,y:jf.y+jf.height/2};moveToPixel(jc.x-(13.25-jc.y),jc.y+(18.25-jc.x));command('Enter');check(JSON.stringify(pixels())!==JSON.stringify(jpegBefore),'JPEG rotation commits changed pixels');command('z',{ctrlKey:true});check(JSON.stringify(pixels())===JSON.stringify(jpegBefore),'JPEG rotation undo restores its original pixels');
 await drag([4,4],[18,13]);command('r');moveToPixel(10,25);command('Escape');check(JSON.stringify(pixels())===JSON.stringify(jpegBefore),'JPEG rotation cancellation leaves committed pixels unchanged');
 for(const shape of ['ellipseselect','lassoselect']){
   jpegControls.querySelector(`[data-tool="${shape}"]`).click();if(shape==='ellipseselect')await drag([4,4],[18,13]);else{let rect=canvas.getBoundingClientRect();const p=(x,y)=>[rect.left+(x+.25)*rect.width/canvas.width,rect.top+(y+.25)*rect.height/canvas.height];pointer(canvas,'pointerdown',...p(4,4));rect=canvas.getBoundingClientRect();for(const pt of [[18,4],[18,13],[4,13]])pointer(window,'pointermove',...p(...pt));pointer(window,'pointerup',...p(4,13));}
   const boundsBefore=api.getSelectionBounds(),last=shape==='ellipseselect'?{x:18.25,y:13.25}:{x:4.25,y:13.25};command('r');const f=selectedContext().state().floating,c={x:f.x+f.width/2,y:f.y+f.height/2};moveToPixel(c.x-(last.y-c.y),c.y+(last.x-c.x));command('Enter');const after=api.getSelectionBounds();
   check(after&&Math.abs(after.width-boundsBefore.height)<=1&&Math.abs(after.height-boundsBefore.width)<=1,`JPEG ${shape} rotates its selection mask`);command('z',{ctrlKey:true});check(JSON.stringify(pixels())===JSON.stringify(jpegBefore),`JPEG ${shape} rotation undo restores pixels`);
 }
 tool('rectselect');
 window.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()}));
 check(second.querySelector('[data-raster-transform-box]').style.display!=='none','clipboard pastes between image documents as a floating selection');jpegControls.querySelector('[data-action="commit"]').click();
 const blue=Array.from(canvas.getContext('2d').getImageData(15,15,1,1).data);check(blue[2]>blue[0],'clipboard preserves selected source colors');
 const notch=Array.from(canvas.getContext('2d').getImageData(24,29,1,1).data);check(notch[0]>notch[2]&&notch[3]===255,'lasso clipboard excludes unselected concave pixels');
 const native=document.createElement('canvas');native.width=4;native.height=4;native.getContext('2d').fillStyle='#00ffff';native.getContext('2d').fillRect(0,0,4,4);const blob=await new Promise(resolve=>native.toBlob(resolve,'image/png'));
 const transfer=new DataTransfer();transfer.items.add(new File([blob],'clipboard.png',{type:'image/png'}));const nativeEvent=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(nativeEvent,'clipboardData',{value:transfer});window.dispatchEvent(nativeEvent);
 for(let i=0;i<50&&second.querySelector('[data-raster-transform-box]').style.display==='none';i++)await pause(100);
 const beforeCommit=second.querySelector('[data-raster-transform-box]').style.display,parameters=[...jpegControls.querySelectorAll('[data-value]')].map(i=>[i.dataset.value,i.value]);jpegControls.querySelector('[data-action="commit"]').click();
 const cyan=canvas.getContext('2d').getImageData(13,13,1,1).data;check(cyan[1]>200&&cyan[2]>200&&cyan[0]<30,`native image clipboard paste is decoded: ${JSON.stringify({cyan:[...cyan],beforeCommit,parameters,types:[...transfer.items].map(i=>[i.type,i.kind,!!i.getAsFile()]),eventTypes:[...nativeEvent.clipboardData.items].map(i=>[i.type,i.kind,!!i.getAsFile()]),status:jpegControls.querySelector('[data-status]').textContent})}`);
 await drag([45,20],[70,45]);jpegControls.querySelector('[data-action="delete"]').click();jpegControls.querySelector('[data-jpeg-background]').value='#00ff00';jpegControls.querySelector('[data-jpeg-background]').dispatchEvent(new Event('change',{bubbles:true}));await save.saveRasterCanvas('fixture.jpg');
 response=await fetch('/api/file-binary?path=fixture.jpg');bytes=new Uint8Array(await response.arrayBuffer());check(bytes[0]===255&&bytes[1]===216,'saved JPEG has JPEG signature');
 const jpg=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));verify.width=jpg.width;verify.height=jpg.height;verify.getContext('2d').drawImage(jpg,0,0);jpg.close();const bg=verify.getContext('2d').getImageData(58,32,1,1).data;check(bg[1]>180&&bg[0]<70&&bg[2]<70,'JPEG transparency is flattened onto configured background');
 host=second.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('fixture.jpg',{force:true,host});
 canvas=window.__nvRasterEditorApi.getCanvas();const reopened=canvas.getContext('2d').getImageData(58,32,1,1).data;check(reopened[1]>180&&reopened[0]<70,'saved JPEG reopens with configured background');

 // Exercise in-progress geometry on pixel art at each requested scale.
 const pixelCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'pixel.png'});
 api=window.__nvRasterEditorApi;canvas=api.getCanvas();check(canvas.width===32&&canvas.height===32,'32×32 pixel-art image opened');
 canvas.setPointerCapture=()=>{};{const box=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',box.left+2,box.top+2);pointer(window,'pointerup',box.left+2,box.top+2);}await pause(100);
 if(!controls())await openTransform();controls().querySelector('[data-tool=rectselect]').click();
 const pixelOwner=canvas.closest('[data-nv-zoom-capabilities]');
 for(const scale of [.25,1,2,5,10,20,1.37]) {
   zoom.executePanelZoom(pixelOwner,'geometric',{zoom:scale});await pause(50);
   let rect=canvas.getBoundingClientRect();const at=(x,y)=>[rect.left+(x+.25)*rect.width/32,rect.top+(y+.25)*rect.height/32];
   pointer(canvas,'pointerdown',...at(3,4));rect=canvas.getBoundingClientRect();pointer(window,'pointermove',...at(13,14));
   const svg=pixelCell.querySelector('[data-raster-selection-outline]'),path=svg.querySelector('path'),box=path.getBBox(),matrix=path.getScreenCTM();
   check(svg.style.display==='block'&&box.x===3&&box.y===4&&box.width===11&&box.height===11&&Math.abs(matrix.a-scale)<.02&&getComputedStyle(path).strokeWidth==='1.5px'&&path.getAttribute('vector-effect')==='non-scaling-stroke',`pixel-art live drag tracks pixels with constant stroke at ${scale}: ${JSON.stringify({display:svg.style.display,box:{x:box.x,y:box.y,width:box.width,height:box.height},matrix:matrix.a,stroke:getComputedStyle(path).strokeWidth,vector:path.getAttribute("vector-effect"),d:path.getAttribute("d"),rect:rect.toJSON(),tool:window.NodevisionState.drawTool})}`);
   pointer(window,'pointerup',...at(13,14));
   const selected=api.getSelectionBounds();check(selected.x===3&&selected.y===4&&selected.width===11&&selected.height===11,`pixel-art selection mask at ${scale}`);
   action('transform');rect=canvas.getBoundingClientRect();const transform=pixelCell.querySelector('[data-raster-transform-box]'),handle=transform.querySelector('[data-raster-handle="se"]'),br=transform.getBoundingClientRect(),hr=handle.getBoundingClientRect();
   check(Math.abs(br.left-(rect.left+3*scale))<1&&Math.abs(br.top-(rect.top+4*scale))<1&&Math.abs(hr.width-12)<.1&&Math.abs(hr.left+hr.width/2-br.right)<1,'transform box and fixed-size handle align at '+scale+': '+JSON.stringify({rect:rect.toJSON(),br:br.toJSON(),hr:hr.toJSON()}));action('cancel');
   controls().querySelector('[data-tool=ellipseselect]').click();rect=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',...at(4,5),7,{shiftKey:true});rect=canvas.getBoundingClientRect();pointer(window,'pointermove',...at(11,9),7,{shiftKey:true});
   const ellipse=svg.querySelector('path'),ellipseBox=ellipse.getBBox();check(Math.abs(ellipseBox.width-ellipseBox.height)<.01&&ellipse.getAttribute('vector-effect')==='non-scaling-stroke','circular selection stays aligned during drag at '+scale);pointer(window,'pointerup',...at(11,9),7,{shiftKey:true});
   controls().querySelector('[data-tool=lassoselect]').click();rect=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',...at(2,3));rect=canvas.getBoundingClientRect();pointer(window,'pointermove',...at(10,3));pointer(window,'pointermove',...at(10,12));
   const lasso=svg.querySelector('path'),lassoBox=lasso.getBBox();check(Math.abs(lassoBox.width-8)<.1&&Math.abs(lassoBox.height-9)<.1&&lasso.getAttribute('vector-effect')==='non-scaling-stroke','lasso tracks pointer during drag at '+scale);pointer(window,'pointerup',...at(10,12));controls().querySelector('[data-tool=rectselect]').click();
 }
 zoom.executePanelZoom(pixelOwner,'geometric',{zoom:10});await pause(50);
 for(const shape of ['ellipseselect','lassoselect']) {
   controls().querySelector(`[data-tool="${shape}"]`).click();const rect=canvas.getBoundingClientRect(),at=(x,y)=>[rect.left+(x+.2)*rect.width/32,rect.top+(y+.2)*rect.height/32];
   pointer(canvas,'pointerdown',...at(2,3));pointer(window,'pointermove',...at(12,3));pointer(window,'pointermove',...at(12,13));
   const path=pixelCell.querySelector('[data-raster-selection-outline] path');check(path.getAttribute('d').length>0&&path.getAttribute('vector-effect')==='non-scaling-stroke',`${shape} live drag uses screen-width vector stroke`);pointer(window,'pointerup',...at(12,13));
 }
 controls().querySelector('[data-tool=rectselect]').click();
 document.querySelector('#global-toolbar [data-heading="Draw"] > button').click();await pause(50);document.querySelector('[data-heading="Layout"] > button').click();await pause(150);
 check(!controls()&&document.querySelector('[data-image-layout-widget]'),'switching to Layout replaces the Transform sub-toolbar');await openTransform();
 check(controls().querySelector('[data-tool=rectselect]').getAttribute('aria-pressed')==='true'&&getComputedStyle(controls().querySelector('[data-tool=rectselect]')).outlineStyle==='solid','returning to Transform visibly restores active tool');
 await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'fixture.jpg'});await pause(150);
 if(!controls())await openTransform();check(controls().querySelector('[data-jpeg-group]').style.display!=='none','toolbar follows active JPEG after PNG');
 const third=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'pixel.png'});await pause(150);
 if(!controls())await openTransform();check(controls().querySelector('[data-jpeg-group]').style.display==='none','toolbar returns to PNG without JPEG controls');
 const tabs=await import('/panels/panelTabs.mjs'), firstTab=third.__nvPanelTabs.tabs.find(tab=>tab.tabId===third.__nvPanelTabs.activeTabId);
 const firstCanvas=window.__nvRasterEditorApi.getCanvas(), firstBefore=Array.from(firstCanvas.getContext('2d').getImageData(1,1,1,1).data);
 canvas=firstCanvas;controls().querySelector('[data-tool=rectselect]').click();command('a',{ctrlKey:true});action('transform');
 const firstX=Number(controls().querySelector('[data-value=x]').value),firstBox=third.querySelector('[data-raster-transform-box]'),firstBoxRect=firstBox.getBoundingClientRect();firstBox.setPointerCapture=()=>{};pointer(firstBox,'pointerdown',firstBoxRect.x+firstBoxRect.width/2,firstBoxRect.y+firstBoxRect.height/2);
 const raster=await import('/PanelInstances/EditorPanels/GraphicalEditors/PNGeditor.mjs');
 const secondTab=await tabs.openPanelTabInCell(third,{panelType:'GraphicalEditor',panelClass:'EditorPanel',panelVars:{filePath:'fixture.jpg'},allowDuplicate:true},host=>raster.renderRasterEditor('fixture.jpg',host));await pause(150);
 pointer(window,'pointermove',firstBoxRect.x+firstBoxRect.width/2+60,firstBoxRect.y+firstBoxRect.height/2+60);pointer(window,'pointerup',firstBoxRect.x+firstBoxRect.width/2+60,firstBoxRect.y+firstBoxRect.height/2+60);
 check(controls().querySelector('[data-jpeg-group]').style.display!=='none','toolbar follows the second simultaneously mounted editor');
 canvas=secondTab.contentElement.querySelector('canvas[data-raster-canvas]') || window.__nvRasterEditorApi.getCanvas(); api=window.__nvRasterEditorApi;
 controls().querySelector('[data-tool=rectselect]').click();await drag([1,1],[3,3]);action('delete');
 check(canvas.getContext('2d').getImageData(2,2,1,1).data[3]===0&&JSON.stringify(Array.from(firstCanvas.getContext('2d').getImageData(1,1,1,1).data))===JSON.stringify(firstBefore),'toolbar edits only the active document');
 tabs.activatePanelTab(third,firstTab.tabId);await pause(150);check(controls().querySelector('[data-jpeg-group]').style.display==='none','toolbar restores the first mounted document');
 check(firstBox.style.display!=='none'&&Number(controls().querySelector('[data-value=x]').value)===firstX,'switching panels cancels an in-progress gesture without mutating its inactive transform');action('cancel');
 command('r');check(selectedContext().state().modal==='rotate','keyboard transform starts in the first active tab');tabs.activatePanelTab(third,secondTab.tabId);pointer(window,'pointermove',firstBoxRect.x+100,firstBoxRect.y+100);tabs.activatePanelTab(third,firstTab.tabId);await pause(100);check(!selectedContext().state().floating&&JSON.stringify(Array.from(firstCanvas.getContext('2d').getImageData(1,1,1,1).data))===JSON.stringify(firstBefore),'changing active tabs cancels modal raster transform without mutating pixels');
 const savedInactive=Array.from(canvas.getContext('2d').getImageData(2,2,1,1).data);action('invert');action('delete');
 check(JSON.stringify(Array.from(canvas.getContext('2d').getImageData(2,2,1,1).data))===JSON.stringify(savedInactive),'switching tabs cannot mutate the inactive raster document');
 await workspace.replaceWorkspaceWithPanel('FileManager',{panelClass:'ViewPanel'});await pause(200);
 const registry=await import('/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs');
 check(!registry.getActiveRasterSelection()&&!window.NodevisionState.rasterTransformAvailable,'closing raster editor clears active toolbar ownership');
 document.querySelector('#global-toolbar [data-heading="Settings"] > button').click();await pause(100);document.querySelector('[data-heading="Control Mappings"] > button').click();
 let controlPanel;for(let i=0;i<100;i++){controlPanel=document.querySelector('.panel[data-instance-name="ControlsPanel"]');if(controlPanel?.querySelector('tbody tr'))break;await pause(30);}
 const mappingRow=[...controlPanel.querySelectorAll('tbody tr')].find(row=>row.textContent.includes('transform.rotate'));
 check(mappingRow&&mappingRow.textContent.includes('Rotate Selection')&&mappingRow.textContent.includes('Draw > Transform')&&mappingRow.textContent.includes('R'),'Settings Control Mappings displays the registered rotate command');
 controlPanel.querySelector('.panel-close-btn').click();await pause(100);
 const svgCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'transform.svg'});await pause(150);
 const svgContext=window.SVGEditorContext,svgRoot=svgContext.svgRoot, svgTarget=svgRoot.querySelector('#target');svgContext.setMode('select');svgContext.setSelection([svgTarget]);
 const svgFocus=svgRoot.closest('[tabindex]'),svgKey=key=>svgFocus.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 const beforeSvg=svgTarget.getAttribute('transform')||'';for(const key of ['r','d','9','0','Enter'])svgKey(key);const rotatedSvg=svgRoot.querySelector('#target').getAttribute('transform')||'';
 check(rotatedSvg!==beforeSvg,'SVG editor uses the shared R rotation default');svgContext.undo();check((svgRoot.querySelector('#target').getAttribute('transform')||'')===beforeSvg,'SVG rotation undo restores its geometry');svgContext.redo();check((svgRoot.querySelector('#target').getAttribute('transform')||'')===rotatedSvg,'SVG rotation redo restores its geometry');
 svgContext.setMode('select');svgContext.setSelection([svgRoot.querySelector('#target')]);for(const key of ['g','x','1','0','Enter'])svgKey(key);check((svgRoot.querySelector('#target').getAttribute('transform')||'')!==rotatedSvg,'SVG editor uses the shared G grab default');svgContext.undo();
 svgContext.setMode('select');svgContext.setSelection([svgRoot.querySelector('#target')]);for(const key of ['s','2','Enter'])svgKey(key);check((svgRoot.querySelector('#target').getAttribute('transform')||'')!==rotatedSvg,'SVG editor uses the shared S scaling default');
 const svgBeforeOverride=svgRoot.querySelector('#target').getAttribute('transform')||'';svgContext.setMode('select');svgContext.setSelection([svgRoot.querySelector('#target')]);commandRegistry.registerNodevisionCommand({...rotateDefinition,defaultShortcut:'T'});for(const key of ['t','d','4','5','Enter'])svgKey(key);check((svgRoot.querySelector('#target').getAttribute('transform')||'')!==svgBeforeOverride,'SVG rotation follows the same runtime registry override');commandRegistry.registerNodevisionCommand(rotateDefinition);

 const stlCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'triangle.stl'});await pause(200);
 const stlHost=stlCell.querySelector('[data-nv-graphical-editor-root]');stlHost.focus();
 const stlKey=key=>stlHost.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));stlKey('a');check(window.NodevisionState.stlHasSelection,'STL editor selects its mesh vertices with A');
 commandRegistry.registerNodevisionCommand({...rotateDefinition,defaultShortcut:'T'});stlKey('t');check(document.querySelector('#status-left').textContent.includes('Mode: Rotate'),'STL rotation follows the same runtime registry override');stlKey('Escape');commandRegistry.registerNodevisionCommand(rotateDefinition);

 for(const [key,label] of [['r','Rotate'],['g','Grab'],['s','Scale']]){stlKey(key);check(document.querySelector('#status-left').textContent.includes('Mode: '+label),'STL starts '+label+' using its shared default');if(key==='r')for(const axis of ['x','y','z']){stlKey(axis);check(document.querySelector('#status-left').textContent.includes(axis.toUpperCase()+' + locked'),'STL rotation supports '+axis.toUpperCase()+' axis constraint');}stlKey('Escape');}
 const objCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'triangle.obj'});await pause(250);const objRoot=objCell.querySelector('[data-nv-graphical-editor-root]'),objCanvas=objRoot.querySelector('canvas'),objRect=objCanvas.getBoundingClientRect();
 pointer(objCanvas,'pointerdown',objRect.left+2,objRect.top+2);pointer(window,'pointermove',objRect.right-2,objRect.bottom-2);pointer(window,'pointerup',objRect.right-2,objRect.bottom-2);
 check(window.NodevisionState.objHasPartSelection,'OBJ part selection works in the production editor');const objKey=key=>objCanvas.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));objKey('g');
 check(objRoot.textContent.includes('OBJ grab:'),'OBJ preserves the G grab shortcut');objKey('Escape');
 pointer(objCanvas,'pointerdown',objRect.left+2,objRect.top+2);pointer(window,'pointermove',objRect.right-2,objRect.bottom-2);pointer(window,'pointerup',objRect.right-2,objRect.bottom-2);objKey('e');check(objRoot.textContent.includes('OBJ grab:'),'OBJ preserves the E extrude shortcut');objKey('Escape');
 const glbCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'empty.glb'});await pause(300);const glbRoot=glbCell.querySelector('[data-nv-graphical-editor-root]');
 check(window.GLBEditorContext?.insertPrimitive('cube')&&window.GLBEditorContext.insertMeshVertex(),'GLB editor creates and selects a mesh vertex');glbRoot.focus();command('g');check(glbRoot.textContent.includes('Mesh grab:'),'GLB mesh editor uses the shared G default');command('Escape');check(glbRoot.textContent.includes('Mesh grab canceled'),'GLB mesh grab cancels');
 const glbTab=glbCell.__nvPanelTabs.tabs.find(tab=>tab.tabId===glbCell.__nvPanelTabs.activeTabId);
 const rasterTab=await tabs.openPanelTabInCell(glbCell,{panelType:'GraphicalEditor',panelClass:'EditorPanel',panelVars:{filePath:'pixel.png'},allowDuplicate:true},host=>raster.renderRasterEditor('pixel.png',host));api=window.__nvRasterEditorApi;canvas=api.getCanvas();await pause(100);if(!controls())await openTransform();controls().querySelector('[data-tool=rectselect]').click();await drag([3,3],[12,10]);
 const activeRaster=selectedContext();command('g');check(activeRaster.state().modal==='grab'&&glbRoot.textContent.includes('Mesh grab canceled'),'raster G does not invoke the inactive GLB editor');
 tabs.activatePanelTab(glbCell,glbTab.tabId);await pause(100);command('g');check(!activeRaster.state().floating&&glbRoot.textContent.includes('Mesh grab:'),'GLB G targets only the newly active editor');command('Escape');





 const evidence=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'pixel.png'});canvas=window.__nvRasterEditorApi.getCanvas();canvas.setPointerCapture=()=>{};
 {const box=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',box.left+2,box.top+2);pointer(window,'pointerup',box.left+2,box.top+2);}await pause(100);
 if(!controls())await openTransform();controls().querySelector('[data-tool=rectselect]').click();zoom.executePanelZoom(canvas.closest('[data-nv-zoom-capabilities]'),'geometric',{zoom:10});await pause(100);
 let shotRect=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',shotRect.left+30,shotRect.top+40);shotRect=canvas.getBoundingClientRect();pointer(window,'pointermove',shotRect.left+200,shotRect.top+180);
 check(evidence.querySelector('[data-raster-selection-outline]').style.display==='block','in-progress magnified selection remains visible for screenshot inspection');
 return {checks,devicePixelRatio:window.devicePixelRatio};
})()
