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
 const controls=()=>cell.querySelector('[data-raster-selection-controls]'), action=name=>controls().querySelector(`[data-action="${name}"]`).click();
 const pointer=(node,type,x,y,id=7,extra={})=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'mouse',button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,...extra}));
 const pixel=(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
 const drag=async(a,b,extra={})=>{canvas.setPointerCapture=()=>{};const point=(r,[x,y])=>[r.left+(x+.25)*r.width/canvas.width,r.top+(y+.25)*r.height/canvas.height];const r=canvas.getBoundingClientRect(),from=point(r,a);pointer(canvas,'pointerdown',...from,7,extra);const to=point(canvas.getBoundingClientRect(),b);window.__rasterDebug={from,to,before:r.toJSON(),after:canvas.getBoundingClientRect().toJSON()};pointer(window,'pointermove',...to,7,extra);pointer(window,'pointerup',...to,7,extra);await pause(40);};
 const command=(key,extra={})=>window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
 canvas.setPointerCapture=()=>{};{const r=canvas.getBoundingClientRect();pointer(canvas,'pointerdown',r.left+2,r.top+2);pointer(window,'pointerup',r.left+2,r.top+2);}await pause(200);tool('rectselect');await pause(200);
 for(const scale of [.25,1,2,1.37]) {
  zoom.executePanelZoom(owner,'geometric',{zoom:scale});await pause(60);await drag([5,7],[18,19]);
  const outline=cell.querySelector('[data-raster-selection-outline]'),ctx=outline.getContext('2d');
  check(ctx.getImageData(5,7,1,1).data[3]>0 && ctx.getImageData(18,19,1,1).data[3]>0,`rectangle tracking at ${scale}: ${JSON.stringify({bounds:api.getSelectionBounds(),debug:window.__rasterDebug,tool:window.NodevisionState.drawTool,mode:window.NodevisionState.currentMode,canvas:window.rasterCanvas===canvas,bar:controls().style.display})}`);
 }
 for(const [a,b] of [[[5,7],[18,19]],[[18,7],[5,19]],[[5,19],[18,7]],[[18,19],[5,7]]]){await drag(a,b);const o=cell.querySelector('[data-raster-selection-outline]').getContext('2d');check(o.getImageData(5,7,1,1).data[3]>0&&o.getImageData(18,19,1,1).data[3]>0,'rectangle tracks drag direction');}
 await drag([70,50],[120,100]);let bounds=api.getSelectionBounds();check(bounds.x===70&&bounds.y===50&&bounds.width===10&&bounds.height===10,'release outside image clamps selection and ends gesture');
 const viewport=canvas.parentElement;viewport.style.width='95px';viewport.style.height='70px';zoom.executePanelZoom(owner,'geometric',{zoom:2});await pause(100);viewport.scrollLeft=30;viewport.scrollTop=20;await drag([25,25],[40,35]);
 bounds=api.getSelectionBounds();check(bounds.x===25&&bounds.y===25&&bounds.width===16&&bounds.height===11,'tracking after panel resize and scroll');
 viewport.style.width='';viewport.style.height='';viewport.scrollLeft=0;viewport.scrollTop=0;zoom.executePanelZoom(owner,'geometric',{zoom:1});await pause(100);
 const mode=controls().querySelector('[data-mode]');await drag([1,1],[9,9]);mode.value='add';await drag([20,20],[28,28]);mode.value='subtract';await drag([4,4],[6,6]);mode.value='replace';action('delete');
 check(pixel(2,2)[3]===0&&pixel(24,24)[3]===0&&pixel(5,5)[3]===255,'add and subtract use pixel masks');command('z',{ctrlKey:true});
 await drag([1,1],[15,15]);mode.value='intersect';await drag([10,10],[20,20]);mode.value='replace';bounds=api.getSelectionBounds();check(bounds.x===10&&bounds.y===10&&bounds.width===6&&bounds.height===6,'intersection retains common pixels');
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
 const save=await import('/ToolbarCallbacks/file/saveFile/utils.mjs');await save.saveRasterCanvas('fixture.png');let response=await fetch('/api/file-binary?path=fixture.png');let bytes=new Uint8Array(await response.arrayBuffer());check(bytes[0]===137&&bytes[1]===80,'saved PNG has PNG signature');
 const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));const verify=document.createElement('canvas');verify.width=bitmap.width;verify.height=bitmap.height;verify.getContext('2d').drawImage(bitmap,0,0);bitmap.close();check(verify.getContext('2d').getImageData(6,6,1,1).data[3]===0,'saved PNG retains transparency');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');let host=cell.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('fixture.png',{force:true,host});canvas=window.__nvRasterEditorApi.getCanvas();check(canvas.getContext('2d').getImageData(6,6,1,1).data[3]===0,'saved PNG reopens with transparency');
 const second=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'fixture.jpg'});api=window.__nvRasterEditorApi;canvas=api?.getCanvas();check(Boolean(canvas&&api.filePath.endsWith('fixture.jpg')), 'production JPEG editor opened');
 tool('rectselect');await pause(100);const jpegControls=second.querySelector('[data-raster-selection-controls]');window.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()}));
 check(second.querySelector('[data-raster-transform-box]').style.display!=='none','clipboard pastes between image documents as a floating selection');jpegControls.querySelector('[data-action="commit"]').click();
 const blue=Array.from(canvas.getContext('2d').getImageData(15,15,1,1).data);check(blue[2]>blue[0],'clipboard preserves selected source colors');
 const notch=Array.from(canvas.getContext('2d').getImageData(24,29,1,1).data);check(notch[0]>notch[2]&&notch[3]===255,'lasso clipboard excludes unselected concave pixels');
 const native=document.createElement('canvas');native.width=4;native.height=4;native.getContext('2d').fillStyle='#00ffff';native.getContext('2d').fillRect(0,0,4,4);const blob=await new Promise(resolve=>native.toBlob(resolve,'image/png'));
 const transfer=new DataTransfer();transfer.items.add(new File([blob],'clipboard.png',{type:'image/png'}));const nativeEvent=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(nativeEvent,'clipboardData',{value:transfer});window.dispatchEvent(nativeEvent);
 for(let i=0;i<50&&second.querySelector('[data-raster-transform-box]').style.display==='none';i++)await pause(100);
 const beforeCommit=second.querySelector('[data-raster-transform-box]').style.display,parameters=[...jpegControls.querySelectorAll('[data-value]')].map(i=>[i.dataset.value,i.value]);jpegControls.querySelector('[data-action="commit"]').click();
 const cyan=canvas.getContext('2d').getImageData(13,13,1,1).data;check(cyan[1]>200&&cyan[2]>200&&cyan[0]<30,`native image clipboard paste is decoded: ${JSON.stringify({cyan:[...cyan],beforeCommit,parameters,types:[...transfer.items].map(i=>[i.type,i.kind,!!i.getAsFile()]),eventTypes:[...nativeEvent.clipboardData.items].map(i=>[i.type,i.kind,!!i.getAsFile()]),status:jpegControls.querySelector('[data-status]').textContent})}`);
 await drag([45,20],[70,45]);second.querySelector('[data-action="delete"]').click();second.querySelector('[data-jpeg-background]').value='#00ff00';await save.saveRasterCanvas('fixture.jpg');
 response=await fetch('/api/file-binary?path=fixture.jpg');bytes=new Uint8Array(await response.arrayBuffer());check(bytes[0]===255&&bytes[1]===216,'saved JPEG has JPEG signature');
 const jpg=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));verify.width=jpg.width;verify.height=jpg.height;verify.getContext('2d').drawImage(jpg,0,0);jpg.close();const bg=verify.getContext('2d').getImageData(58,32,1,1).data;check(bg[1]>180&&bg[0]<70&&bg[2]<70,'JPEG transparency is flattened onto configured background');
 host=second.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('fixture.jpg',{force:true,host});
 canvas=window.__nvRasterEditorApi.getCanvas();const reopened=canvas.getContext('2d').getImageData(58,32,1,1).data;check(reopened[1]>180&&reopened[0]<70,'saved JPEG reopens with configured background');
 return {checks};
})()
