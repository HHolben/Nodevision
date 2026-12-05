// Nodevision/scripts/raster-large-browser.mjs
// Verifies image, drawing preview, selection and pointer alignment in a large scrollable production PNG editor.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),checks=[];
 const check=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);};
 const visual=async phase=>{if(window.__nvRasterVisualCapture){window.__nvRasterVisualPhase=phase;await new Promise(resolve=>window.__nvRasterVisualResume=resolve);}};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated');
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'large.png'});
 const api=window.__nvRasterEditorApi,canvas=api.getCanvas(),viewport=canvas.parentElement,preview=cell.querySelector('[data-raster-shape-preview]');
 check(canvas.width===2400&&canvas.height===1600&&preview,'large PNG opens in production editor');
 const zoom=await import('/panels/panelZoomCapabilities.mjs'),owner=canvas.closest('[data-nv-zoom-capabilities]'),scales=[];
 for(const scale of [.25,.5,1,1.37,2]) {
  zoom.executePanelZoom(owner,'geometric',{zoom:scale});await pause(100);
  const c=canvas.getBoundingClientRect(),p=preview.getBoundingClientRect();
  check(Math.abs(c.width-canvas.width*scale)<.1&&Math.abs(c.height-canvas.height*scale)<.1,`image dimensions at ${scale}`);
  check(Math.abs(c.left-p.left)<.1&&Math.abs(c.top-p.top)<.1&&Math.abs(c.width-p.width)<.1&&Math.abs(c.height-p.height)<.1,`drawing preview aligns at ${scale}`);
  check(viewport.scrollWidth<=Math.max(viewport.clientWidth,Math.ceil(c.width))+2&&viewport.scrollHeight<=Math.max(viewport.clientHeight,Math.ceil(c.height))+2,`no excess scrolling at ${scale}`);
  scales.push({scale,width:c.width,height:c.height,scrollWidth:viewport.scrollWidth,scrollHeight:viewport.scrollHeight});
 }
 zoom.executePanelZoom(owner,'geometric',{zoom:2});await pause(100);viewport.scrollLeft=1200;viewport.scrollTop=800;await pause(100);
 viewport.style.width='800px';viewport.style.height='400px';await pause(100);
 {const image=canvas.getBoundingClientRect(),shape=preview.getBoundingClientRect();check(Math.abs(image.left-shape.left)<.1&&Math.abs(image.top-shape.top)<.1&&Math.abs(image.width-shape.width)<.1&&Math.abs(image.height-shape.height)<.1,'drawing preview stays aligned after panel resize');}
 const tool=name=>{window.NodevisionState.drawTool=name;window.dispatchEvent(new CustomEvent('nv-draw-tool-changed',{detail:{tool:name}}));};
 const at=(x,y)=>{const r=canvas.getBoundingClientRect();return {clientX:r.left+(x+.25)*r.width/canvas.width,clientY:r.top+(y+.25)*r.height/canvas.height};};
 const mouse=(node,type,pt)=>node.dispatchEvent(new MouseEvent(type,{...pt,bubbles:true,cancelable:true,button:0,buttons:type==='mouseup'?0:1}));
 tool('brush');window.NodevisionState.drawColor='#00ff00';window.NodevisionState.drawAlpha=0;window.NodevisionState.drawBrushSize=1;
 const brushPoint=at(650,450),brushBefore=canvas.getBoundingClientRect().toJSON();mouse(canvas,'mousedown',brushPoint);mouse(window,'mouseup',at(650,450));let pixel=canvas.getContext('2d').getImageData(650,450,1,1).data;
 check(pixel[0]===0&&pixel[1]===255&&pixel[2]===0,`brush marks the clicked native pixel after scrolling: ${JSON.stringify({pixel:[...pixel],tool:window.NodevisionState.drawTool,color:window.NodevisionState.drawColor,point:brushPoint,before:brushBefore,canvas:canvas.getBoundingClientRect().toJSON(),scroll:[viewport.scrollLeft,viewport.scrollTop]})}`);
 const pointer=(node,type,pt)=>node.dispatchEvent(new PointerEvent(type,{...pt,bubbles:true,cancelable:true,button:0,buttons:type==='pointerup'?0:1,pointerId:7}));
 const press=at(690,475);pointer(canvas,'pointerdown',press);mouse(canvas,'mousedown',press);pointer(window,'pointerup',press);mouse(window,'mouseup',press);
 pixel=canvas.getContext('2d').getImageData(690,475,1,1).data;check(pixel[0]===0&&pixel[1]===255&&pixel[2]===0,'pointerdown and mousedown preserve the original pixel through activation');
 tool('line');mouse(canvas,'mousedown',at(660,460));mouse(window,'mousemove',at(680,470));
 const shapePixel=preview.getContext('2d').getImageData(680,470,1,1).data;
 check(shapePixel[3]===255,'line preview reaches the pointer pixel');
 let cr=canvas.getBoundingClientRect(),pr=preview.getBoundingClientRect();
 check(Math.abs((cr.left+680*cr.width/canvas.width)-(pr.left+680*pr.width/preview.width))<.1&&Math.abs((cr.top+470*cr.height/canvas.height)-(pr.top+470*pr.height/preview.height))<.1,'line preview and committed pixels share screen coordinates');
 mouse(window,'mouseup',at(680,470));pixel=canvas.getContext('2d').getImageData(680,470,1,1).data;check(pixel[1]===255&&pixel[0]===0,'line commits at its preview endpoint');
 const registry=await import('/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs'),selection=registry.getActiveRasterSelection();
 check(Boolean(selection),'active raster selection context exists');selection.selectTool('rectselect');canvas.setPointerCapture=()=>{};
 pointer(canvas,'pointerdown',at(700,500));pointer(window,'pointermove',at(720,520));pointer(window,'pointerup',at(720,520));await pause(150);
 const bounds=api.getSelectionBounds(),outline=cell.querySelector('[data-raster-selection-outline]');check(bounds?.x===700&&bounds.y===500&&bounds.width===21&&bounds.height===21,'large scrolled selection tracks native image pixels');
 cr=canvas.getBoundingClientRect();let or=outline.getBoundingClientRect();check(Math.abs(cr.left-or.left)<.2&&Math.abs(cr.top-or.top)<.2&&Math.abs(cr.width-or.width)<.2&&Math.abs(cr.height-or.height)<.2,'selection outline aligns with large image');
 if(window.__nvRasterVisualCapture){
  await visual('rectangle');
  for(const [tool,phase] of [['ellipseselect','ellipse'],['lassoselect','lasso']]){
   selection.selectTool(tool);pointer(canvas,'pointerdown',at(700,500));pointer(window,'pointermove',at(720,500));pointer(window,'pointermove',at(720,520));pointer(window,'pointerup',at(700,520));await pause(150);
   const selected=api.getSelectionBounds();check(selected?.width>0&&selected.height>0,`${phase} selection has nonempty geometry`);await visual(phase);
  }
  selection.selectTool('rectselect');pointer(canvas,'pointerdown',at(700,500));pointer(window,'pointermove',at(720,520));pointer(window,'pointerup',at(720,520));await pause(100);
 }
 selection.action('transform');await pause(100);const box=cell.querySelector('[data-raster-transform-box]'),br=box.getBoundingClientRect();cr=canvas.getBoundingClientRect();
 check(Math.abs(br.left-(cr.left+700*cr.width/canvas.width))<1&&Math.abs(br.top-(cr.top+500*cr.height/canvas.height))<1,'transform handles align with selected pixels');
 viewport.scrollLeft+=100;viewport.scrollTop+=80;await pause(100);cr=canvas.getBoundingClientRect();const moved=box.getBoundingClientRect();
 check(Math.abs(moved.left-(cr.left+700*cr.width/canvas.width))<1&&Math.abs(moved.top-(cr.top+500*cr.height/canvas.height))<1,'transform handles remain aligned after scrolling');selection.action('cancel');
 const asset=document.createElement('canvas');asset.width=12;asset.height=10;asset.getContext('2d').fillRect(0,0,12,10);
 await api.insertImageFromInsertion({src:asset.toDataURL('image/png')});await pause(100);viewport.scrollLeft+=100;viewport.scrollTop+=80;await pause(100);
 cr=canvas.getBoundingClientRect();const legacy=cell.querySelector('#png-selection-overlay').getBoundingClientRect();
 check(Math.abs(legacy.left-cr.left)<1&&Math.abs(legacy.top-cr.top)<1,'asset placement overlay remains aligned after scrolling');api.cancelAssetPlacement();
 return {checks,scales,devicePixelRatio:devicePixelRatio};
})()
