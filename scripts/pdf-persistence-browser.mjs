// Exercise registered PDF annotation sidecars with the real persistence worker.
(async () => {
 const checks=[],pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const check=(ok,name)=>{if(!ok)throw Error(name);checks.push(name);console.info('R1_FAMILY_CHECK',name);};
 const wait=async(fn,name)=>{for(let i=0;i<600;i++){const value=await fn();if(value)return value;await pause(25)}throw Error('Timeout: '+name)};
 try {
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const workspaceApi=await import('/panels/workspace.mjs'),tabs=await import('/panels/panelTabs.mjs');
  const disk=file=>fetch('/Notebook/'+file+'?'+Math.random(),{cache:'no-store'}).then(r=>r.text());
  const outside=(file,content)=>fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:file,content})});
  const open=async file=>{const cell=await workspaceApi.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:file});const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),file+' host');const workspace=await wait(()=>host.__nvPdfWorkspace?.annotationReady&&host.__nvPdfWorkspace?.activeSvg&&host.__nvPdfWorkspace,file+' sidecar');return {cell,host,workspace}};
  const edit=kind=>window.SVGEditorContext.insertShape(kind);
  const external='<svg xmlns="http://www.w3.org/2000/svg" data-nodevision-pdf-annotations="1" data-source-pdf="probe.pdf"><g data-page="1" data-width="612" data-height="792"><text>external annotation</text></g></svg>';
  {
   const {host,workspace}=await open('probe.pdf');check(workspace.pages[0].annotationLayer.querySelector('rect'),'PDF opens existing annotation sidecar');
   edit('circle');check(workspace.dirty&&window.NodevisionState.fileIsDirty,'PDF annotation publishes dirty state');
   document.querySelector('#global-toolbar [data-heading="File"] > button').click();document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
   await wait(async()=>!workspace.dirty&&(await disk('probe.pdf.annotations.svg')).includes('circle'),'PDF toolbar save');check(true,'PDF toolbar saves annotations');
   const bytes=new Uint8Array(await fetch('/Notebook/probe.pdf.annotations.svg?'+Math.random()).then(r=>r.arrayBuffer()));
   check(bytes[0]===239&&bytes[1]===187&&bytes[2]===191&&(await disk('probe.pdf.annotations.svg')).includes('<?xml version="1.0" encoding="UTF-8"?>'),'PDF annotation BOM and declaration preserved');
   edit('line');let op,calls=0;const previous=window.saveCurrentFile;window.saveCurrentFile=(...args)=>{calls++;return op=previous(...args)};
   try{host.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));await wait(()=>op,'PDF shortcut');await op}finally{window.saveCurrentFile=previous}
   check(calls===1&&(await disk('probe.pdf.annotations.svg')).includes('<line'),'PDF synthetic shortcut saves annotations');
   edit('ellipse');const oldFetch=window.fetch,alert=window.alert;window.alert=()=>{};window.fetch=(url,options)=>String(url)==='/api/save'?Promise.resolve(new Response('{}',{status:503})):oldFetch(url,options);
   try{await window.currentSavePDFAnnotations().catch(()=>false);check(workspace.dirty&&!(await disk('probe.pdf.annotations.svg')).includes('<ellipse'),'PDF failed save keeps edits')}finally{window.fetch=oldFetch;window.alert=alert}
   let release;window.fetch=(url,options)=>String(url)==='/api/save'?new Promise(resolve=>{release=()=>resolve(oldFetch(url,options))}):oldFetch(url,options);
   try{const pending=window.currentSavePDFAnnotations();await wait(()=>release,'held PDF save');edit('triangle');release();await pending}finally{window.fetch=oldFetch}
   check(workspace.dirty&&(await disk('probe.pdf.annotations.svg')).includes('<ellipse')&&!(await disk('probe.pdf.annotations.svg')).includes('<polygon'),'PDF pending save preserves later edit');
   check(await window.currentSavePDFAnnotations()&&(await disk('probe.pdf.annotations.svg')).includes('<polygon'),'PDF later edit saves');
   edit('star');check((await outside('probe.pdf.annotations.svg',external)).ok,'PDF independent sidecar replacement commits');
   const confirm=window.confirm,prompt=window.prompt;window.confirm=()=>false;window.alert=()=>{};
   try{await window.currentSavePDFAnnotations().catch(()=>false);check(await disk('probe.pdf.annotations.svg')===external&&workspace.dirty,'PDF stale save preserves external and local annotations');
    window.confirm=()=>true;window.prompt=()=> 'pdf-copy.svg';await window.currentSavePDFAnnotations();check((await disk('pdf-copy.svg')).includes('<polygon')&&await disk('probe.pdf.annotations.svg')===external&&workspace.dirty,'PDF conflict copy preserves both versions');
    const choices=[false,true];window.confirm=()=>choices.shift()??false;check(await window.currentSavePDFAnnotations()&&(await disk('probe.pdf.annotations.svg')).includes('<polygon')&&!workspace.dirty,'PDF explicit overwrite uses observed revision');
   }finally{window.confirm=confirm;window.prompt=prompt;window.alert=alert}
   const save=window.currentSavePDFAnnotations;host.__nvActiveEditorCleanup();check(await save()===false,'disposed PDF owner cannot save');
  }
  {
   const {cell,host,workspace}=await open('probe.pdf');const first=cell.__nvPanelTabs.tabs.find(tab=>tab.contentElement.contains(host));edit('circle');const pdfSave=window.currentSavePDFAnnotations,pdfContext=window.SVGEditorContext;
   const viewerHost=document.createElement('div');document.body.append(viewerHost);const {renderPdfWorkspace}=await import('/PanelInstances/ViewPanels/FileViewers/PDF/PDFOverlayEditor.mjs');await renderPdfWorkspace('probe.pdf',viewerHost,{editable:false});
   check(window.__nvActivePdfWorkspace===workspace,'read-only PDF viewer cannot take editor ownership');viewerHost.__nvActiveEditorCleanup?.();viewerHost.remove();
   const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'pdf-neighbor.html',allowDuplicateTab:true});const htmlHost=await wait(()=>tab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'neighbor HTML host');const html=await wait(()=>htmlHost.__nvHtmlEditorContext,'neighbor HTML context');html.editorElement.innerHTML='<p>HTML neighbor edit</p>';html.editorElement.dispatchEvent(new InputEvent('input',{bubbles:true}));
   check(await pdfSave()===false&&pdfContext.insertShape('star')===false&&window.__nvActiveHtmlEditorContext===html,'inactive PDF cannot take HTML ownership');check(await window.saveCurrentFile()&&(await disk('pdf-neighbor.html')).includes('HTML neighbor edit'),'HTML saves beside PDF');
   tabs.activatePanelTab(cell,first.tabId);check(window.__nvActivePdfWorkspace===workspace,'PDF ownership returns after HTML switch');
   let release;const oldFetch=window.fetch;window.fetch=(url,options)=>String(url)==='/api/save'?new Promise(resolve=>{release=()=>resolve(oldFetch(url,options))}):oldFetch(url,options);
   try{const pending=window.currentSavePDFAnnotations();await wait(()=>release,'PDF cross-tab held save');tabs.activatePanelTab(cell,tab.tabId);html.editorElement.innerHTML='<p>Later HTML edit</p>';html.editorElement.dispatchEvent(new InputEvent('input',{bubbles:true}));release();await pending;check(window.__nvActiveHtmlEditorContext===html&&html.isDirty&&window.NodevisionState.fileIsDirty,'pending PDF completion preserves active HTML edits')}finally{window.fetch=oldFetch}
   tabs.activatePanelTab(cell,first.tabId);check(await window.currentSavePDFAnnotations(),'PDF Save returns after pending tab switch');
   check(tabs.closePanelTab(cell,tab.tabId,{force:true})&&typeof window.currentSavePDFAnnotations==='function','closing inactive HTML preserves PDF Save');
  }
  {
   const {cell,host,workspace}=await open('probe.pdf');const first=cell.__nvPanelTabs.tabs.find(tab=>tab.contentElement.contains(host));
   const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'pdf-neighbor.svg',allowDuplicateTab:true});const svgHost=await wait(()=>tab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'neighbor SVG host');await wait(()=>svgHost.__nvSvgEditorContext,'neighbor SVG context');
   tabs.activatePanelTab(cell,first.tabId);check(window.SVGEditorContext===workspace.svgContext&&window.NodevisionState.activeEditorFilePath==='probe.pdf','SVG tab cannot take PDF ownership on return');
  }
  {
   const file='same.pdf',{cell}=await open(file);const first=cell.__nvPanelTabs.tabs.find(tab=>tab.contentElement.querySelector('.nv-pdf-workspace'));
   edit('circle');const firstSave=window.currentSavePDFAnnotations,firstContext=window.SVGEditorContext;
   const second=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:file,allowDuplicateTab:true});const host=await wait(()=>second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'second PDF host');const owner=await wait(()=>host.__nvPdfWorkspace?.annotationReady&&host.__nvPdfWorkspace,'second PDF owner');
   edit('line');const currentContext=window.SVGEditorContext;check(firstContext.insertShape('star')===false&&window.SVGEditorContext===currentContext,'inactive PDF commands cannot claim active owner');check(await firstSave()===false,'inactive PDF owner cannot save');check(await window.currentSavePDFAnnotations()&&(await disk(file+'.annotations.svg')).includes('<line'),'active PDF owner saves');
   tabs.activatePanelTab(cell,first.tabId);const confirm=window.confirm,alert=window.alert;window.confirm=()=>false;window.alert=()=>{};try{await window.currentSavePDFAnnotations().catch(()=>false);check(window.NodevisionState.fileIsDirty&&(await disk(file+'.annotations.svg')).includes('<line'),'stale PDF owner retains changes')}finally{window.confirm=confirm;window.alert=alert}
   tabs.activatePanelTab(cell,second.tabId);check(tabs.closePanelTab(cell,first.tabId,{force:true})&&await firstSave()===false&&typeof window.currentSavePDFAnnotations==='function'&&!owner.disposed,'closing inactive PDF leaves active hook');
  }
  {
   const {workspace}=await open('new.pdf');edit('circle');check(workspace.annotationRevision===null&&await window.currentSavePDFAnnotations()&&(await disk('new.pdf.annotations.svg')).includes('circle'),'PDF missing sidecar creates conditionally');
  }
  {
   const {workspace}=await open('race.pdf');edit('circle');const path='race.pdf.annotations.svg',externalRace='<svg xmlns="http://www.w3.org/2000/svg" data-nodevision-pdf-annotations="1" data-source-pdf="race.pdf"><g data-page="1"/></svg>';check((await outside(path,externalRace)).ok,'PDF sidecar creation race writer commits');const confirm=window.confirm;window.confirm=()=>false;try{await window.currentSavePDFAnnotations().catch(()=>false);check(workspace.dirty&&await disk(path)===externalRace,'PDF sidecar creation race retains both versions')}finally{window.confirm=confirm}
  }
  {
   const cell=await workspaceApi.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'unsupported.pdf'});const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),'unsupported PDF host');const owner=await wait(()=>host.__nvPdfWorkspace?.annotationLoadError&&host.__nvPdfWorkspace,'unsupported sidecar');await window.currentSavePDFAnnotations().catch(()=>false);check(!owner.annotationReady&&(await disk('unsupported.pdf.annotations.svg')).includes('preserve me'),'unsupported PDF sidecar metadata is retained');
  }
  {
   const original=window.fetch;window.fetch=(url,options)=>String(url).includes('/Notebook/read-error.pdf.annotations.svg')?Promise.resolve(new Response('unavailable',{status:503})):original(url,options);try{const cell=await workspaceApi.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'read-error.pdf'});const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),'PDF read error host');const owner=await wait(()=>host.__nvPdfWorkspace?.annotationLoadError&&host.__nvPdfWorkspace,'sidecar read error');await window.currentSavePDFAnnotations().catch(()=>false);check(!owner.annotationReady,'PDF sidecar read error cannot authorize a save')}finally{window.fetch=original}
  }
  {
   const cell=await workspaceApi.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'bad.pdf'});const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),'bad PDF host');const owner=await wait(()=>host.__nvPdfWorkspace?.annotationLoadError&&host.__nvPdfWorkspace,'bad sidecar rejected');
   edit('circle');await window.currentSavePDFAnnotations().catch(()=>false);check(!owner.annotationReady&&owner.statusEl.textContent.includes('could not be loaded')&&await disk('bad.pdf.annotations.svg')==='<svg><broken','invalid PDF sidecar cannot be replaced');
  }
  return {checks};
 }catch(error){throw Error(`After ${checks.length} checks (last: ${checks.at(-1)||'none'}): ${error?.stack||error}`)}
})()
