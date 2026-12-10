// Exercise EPUB archive persistence through the production worker and browser.
(async () => {
  const checks = [], archives = {}, pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK',name); };
  const wait = async (fn, name) => { for (let i=0; i<600; i++) { const x=await fn(); if(x) return x; await pause(25); } throw Error('Timeout: '+name); };
  try {
    const login=document.querySelector('#login-form'); login.elements.username.value='admin'; login.elements.password.value='admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'),'authentication');
    window.alert = message => console.info('R1_EPUB_ALERT', message);
    const workspace=await import('/panels/workspace.mjs'), tabs=await import('/panels/panelTabs.mjs');
    const JSZip=await new Promise((resolve,reject)=>window.require(['/lib/jszip/jszip.min.js'],resolve,reject));
    const disk = file => fetch('/Notebook/'+file+'?'+Math.random(),{cache:'no-store'}).then(r=>r.arrayBuffer());
    const zip = async file => JSZip.loadAsync(await disk(file));
    const b64 = bytes => { const a = new Uint8Array(bytes); let s=''; for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192)); return btoa(s); };
    const record = async (label,file) => { archives[label] = b64(await disk(file)); };
    const readChapter = async (file,path) => (await zip(file)).file(path).async('text');
    const open=async file=>{
      const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:file});
      const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'), file+' host');
      await wait(()=>host.textContent.includes('Loaded EPUB') || host.textContent.includes('Load failed'), file+' loading');
      if(host.textContent.includes('Load failed') || !host.__nvHtmlEditorContext)throw Error('EPUB load error: '+host.textContent.slice(0,500));
      return {cell,host,context:host.__nvHtmlEditorContext};
    };
    const edit=(context,value)=>{ context.editorElement.innerHTML='<p>'+value+'</p>'; context.editorElement.dispatchEvent(new InputEvent('input',{bubbles:true})); };
    const choose=async(host,path)=>{ host.querySelector(`button[title="${path}"]`).click(); await wait(()=>host.textContent.includes('Editing chapter: '+path),'chapter '+path); };
    const outside=async(file,bytes)=>fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:file,content:b64(bytes),encoding:'base64'})});
    {
      const file='book.epub'; let {host,context}=await open(file); check(host.textContent.includes('2 chapters'), 'registered EPUB opens two chapters');
      edit(context,'Toolbar chapter one'); check(window.NodevisionState.fileIsDirty && context.isDirty, 'EPUB edit publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click(); document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async()=>!context.isDirty && (await readChapter(file,'OEBPS/one.xhtml')).includes('Toolbar chapter one'),'EPUB toolbar save');
      await record('toolbar',file); check(true,'EPUB toolbar saves first chapter');
      ({host,context}=await open(file)); check(context.editorElement.textContent.includes('Toolbar chapter one'), 'EPUB reopens saved first chapter');
      edit(context,''); check(await window.saveCurrentFile()===false && context.isDirty && (await readChapter(file,'OEBPS/one.xhtml')).includes('Toolbar chapter one'), 'EPUB empty HTML safety preserves saved chapter');
      edit(context,'Shortcut chapter one'); let operation,calls=0; const previous=window.saveCurrentFile;
      window.saveCurrentFile=(...args)=>{calls++; return operation=previous(...args);};
      try {context.editorElement.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));await wait(()=>operation,'EPUB shortcut');await operation;}
      finally {window.saveCurrentFile=previous;}
      check(calls===1 && (await readChapter(file,'OEBPS/one.xhtml')).includes('Shortcut chapter one'),'EPUB shortcut saves chapter');
      await choose(host,'OEBPS/two.xhtml');
      window.NodevisionMetadataTools.applyMetadata({title:'Edited chapter title'}); edit(context,'Chapter two local');
      check(await window.saveCurrentFile() && (await readChapter(file,'OEBPS/two.xhtml')).includes('Chapter two local') && (await readChapter(file,'OEBPS/one.xhtml')).includes('Shortcut chapter one'),'EPUB chapter switch preserves first chapter');
      check((await readChapter(file,'OEBPS/two.xhtml')).includes('Edited chapter title'), 'EPUB chapter metadata saves');
      await record('both',file);
      await choose(host,'OEBPS/one.xhtml');check(context.editorElement.textContent.includes('Shortcut chapter one'),'EPUB can revisit an edited XHTML chapter');
      await choose(host,'OEBPS/two.xhtml');check(context.editorElement.textContent.includes('Chapter two local'),'EPUB restores the other edited XHTML chapter');
      edit(context,'Failure retry');const oldFetch=window.fetch, alert=window.alert;window.alert=()=>{};
      window.fetch=(url,options)=>String(url)==='/api/save'?Promise.resolve(new Response('{}',{status:503})):oldFetch(url,options);
      try {check(await window.saveCurrentFile()===false && context.isDirty && !(await readChapter(file,'OEBPS/two.xhtml')).includes('Failure retry'),'EPUB failed save retains chapter');}
      finally {window.fetch=oldFetch;window.alert=alert;}
      let release;window.fetch=(url,options)=>String(url)==='/api/save'?new Promise(resolve=>{release=()=>resolve(oldFetch(url,options));}):oldFetch(url,options);
      try {const pending=window.saveCurrentFile();await wait(()=>release,'EPUB held save');window.NodevisionState.epubImageContext.zip.file('OEBPS/during-save.bin',new Uint8Array([41,42,43]));edit(context,'Later chapter edit');release();await pending;}
      finally {window.fetch=oldFetch;}
      check(context.isDirty && context.editorElement.textContent.includes('Later chapter edit') && (await readChapter(file,'OEBPS/two.xhtml')).includes('Failure retry'),'EPUB later edit survives pending archive save');
      check(await window.saveCurrentFile() && (await readChapter(file,'OEBPS/two.xhtml')).includes('Later chapter edit') && JSON.stringify(Array.from(await (await zip(file)).file('OEBPS/during-save.bin').async('uint8array'))) === '[41,42,43]','EPUB later chapter and resource changes save');
      await record('pending',file);
      edit(context,'Save As chapter');const original=b64(await disk(file));
      await window.saveWYSIWYGFile('save-as.epub');
      check(b64(await disk(file))===original && context.isDirty && (await readChapter('save-as.epub','OEBPS/two.xhtml')).includes('Save As chapter'),'EPUB Save As creates copy and retains owner edits');
      const existing=b64(await disk('same-book.epub')), oldConfirm=window.confirm;window.confirm=()=>false;
      try {await window.saveWYSIWYGFile('same-book.epub').catch(()=>false);check(b64(await disk('same-book.epub'))===existing && context.isDirty,'EPUB Save As refuses an existing destination');} finally {window.confirm=oldConfirm;}
      const external=await zip(file);external.file('OEBPS/one.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><p>External chapter</p></body></html>');const externalBytes=await external.generateAsync({type:'uint8array'});
      check((await outside(file,externalBytes)).ok,'EPUB external archive writer commits');
      const confirm=window.confirm,prompt=window.prompt;window.confirm=()=>false;window.alert=()=>{};
      try {
        check(await window.saveCurrentFile()===false && b64(await disk(file))===b64(externalBytes) && context.isDirty && context.editorElement.textContent.includes('Save As chapter'),'EPUB stale save retains external archive and local chapter');
        window.confirm=()=>true;window.prompt=()=> 'conflict-copy.epub';await window.saveCurrentFile();
        check((await readChapter('conflict-copy.epub','OEBPS/two.xhtml')).includes('Save As chapter') && b64(await disk(file))===b64(externalBytes) && context.isDirty,'EPUB conflict copy retains both archives');
        await record('copy','conflict-copy.epub');
        const choices=[false,false,true];window.confirm=()=>choices.shift()??false;
        check(await window.saveCurrentFile() && (await readChapter(file,'OEBPS/two.xhtml')).includes('Save As chapter'),'EPUB explicit overwrite saves against observed revision');
        await record('overwrite',file);
      } finally {window.confirm=confirm;window.prompt=prompt;window.alert=alert;}
      const save=window.saveWYSIWYGFile;host.__nvActiveEditorCleanup();check(await save()===false,'disposed EPUB owner cannot save');
    }
    {
      const file='same-book.epub',{cell,host,context}=await open(file);
      const first=cell.__nvPanelTabs.tabs.find(tab=>tab.contentElement.contains(host)); edit(context,'First session chapter one');const firstSave=window.saveWYSIWYGFile;
      const second=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:file,allowDuplicateTab:true});
      const secondHost=await wait(()=>second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'second EPUB host');
      const secondContext=await wait(()=>secondHost.__nvHtmlEditorContext,'second EPUB context');await wait(()=>secondHost.textContent.includes('Loaded EPUB'),'second EPUB loaded');
      await choose(secondHost,'OEBPS/two.xhtml');edit(secondContext,'Second session chapter two');
      check(await firstSave()===false,'inactive EPUB owner cannot save');
      check(await window.saveCurrentFile() && (await readChapter(file,'OEBPS/two.xhtml')).includes('Second session chapter two'),'active EPUB owner saves second chapter');
      const secondMetadata=window.NodevisionMetadataTools; tabs.activatePanelTab(cell,first.tabId);
      let rejected=false;try {secondMetadata.applyMetadata({title:'wrong owner'});}catch{rejected=true;}
      check(rejected && window.NodevisionMetadataTools.owner===context.editorElement,'EPUB metadata tools restore the active owner');const confirm=window.confirm,alert=window.alert;window.confirm=()=>false;window.alert=()=>{};
      try {check(await window.saveCurrentFile()===false && context.editorElement.textContent.includes('First session chapter one') && (await readChapter(file,'OEBPS/two.xhtml')).includes('Second session chapter two'),'independent EPUB chapters reject stale archive save');}
      finally {window.confirm=confirm;window.alert=alert;}
      tabs.activatePanelTab(cell,second.tabId);
      check(tabs.closePanelTab(cell,first.tabId,{force:true}) && await firstSave()===false && typeof window.saveWYSIWYGFile==='function','closing inactive EPUB owner preserves active save hook');
      await record('independent',file);
    }
    {
      const file='lossy-projection.epub', mixed=await zip('same-book.epub');
      const unsafeChapter='<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Unsafe</title></head><body><p data-CASE="keep">Keep case</p></body></html>';
      mixed.file('OEBPS/two.xhtml',unsafeChapter);await outside(file,await mixed.generateAsync({type:'uint8array'}));
      const {host,context}=await open(file);edit(context,'Rollback retains chapter one');
      host.querySelector('button[title="OEBPS/two.xhtml"]').click();await wait(()=>host.textContent.includes('Unable to open chapter'),'lossy XHTML rejection');
      check(context.editorElement.textContent.includes('Rollback retains chapter one') && context.isDirty,'EPUB rejects lossy chapter projection without discarding current edits');
      check(await window.saveCurrentFile() && (await readChapter(file,'OEBPS/one.xhtml')).includes('Rollback retains chapter one') && await readChapter(file,'OEBPS/two.xhtml')===unsafeChapter,'EPUB rollback saves the original chapter and preserves the rejected chapter');
    }
    {
      const book=await zip('same-book.epub');let opf=await book.file('OEBPS/content.opf').async('text');
      opf=opf.replace('version="3.0"','version="2.0"').replace(/<meta property="dcterms:modified">[^<]*<\/meta>/,'')
        .replace(/<item id="nav"[^>]*\/>/,'<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>').replace('<spine>','<spine toc="ncx">');
      book.file('OEBPS/content.opf',opf);book.remove('OEBPS/nav.xhtml');
      book.file('OEBPS/toc.ncx','<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:nodevision:test"/></head><docTitle><text>Archive integrity</text></docTitle><navMap><navPoint id="n1" playOrder="1"><navLabel><text>One</text></navLabel><content src="one.xhtml"/></navPoint><navPoint id="n2" playOrder="2"><navLabel><text>Two</text></navLabel><content src="two.xhtml"/></navPoint></navMap></ncx>');
      const original=await book.generateAsync({type:'uint8array'});await outside('epub2.epub',original);archives['epub2-original']=b64(original);
      const {host,context}=await open('epub2.epub');check(host.textContent.includes('2 chapters'),'EPUB 2 package opens ordered chapters');
      edit(context,'EPUB two chapter edit');check(await window.saveCurrentFile() && (await readChapter('epub2.epub','OEBPS/one.xhtml')).includes('EPUB two chapter edit'),'EPUB 2 chapter saves');
      await record('epub2','epub2.epub');
    }
    {
      const {cell,host,context}=await open('same-book.epub');
      const epubTab=cell.__nvPanelTabs.tabs.find(tab=>tab.contentElement.contains(host));
      edit(context,'EPUB alongside HTML');const epubSave=window.saveWYSIWYGFile;
      const htmlTab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'ordinary.html',allowDuplicateTab:true});
      const htmlHost=await wait(()=>htmlTab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'ordinary HTML host');
      const html=await wait(()=>htmlHost.__nvHtmlEditorContext,'ordinary HTML context');
      check(await epubSave()===false && window.NodevisionMetadataTools.owner===html.editorElement,'inactive EPUB cannot take ordinary HTML ownership');
      edit(html,'Ordinary alongside EPUB');const htmlSave=window.saveWYSIWYGFile;
      check(await window.saveCurrentFile() && new TextDecoder().decode(await disk('ordinary.html')).includes('Ordinary alongside EPUB'),'ordinary HTML saves beside EPUB');
      tabs.activatePanelTab(cell,epubTab.tabId);
      check(await htmlSave()===false && window.NodevisionMetadataTools.owner===context.editorElement,'inactive HTML cannot take EPUB ownership');
      check(await window.saveCurrentFile() && (await readChapter('same-book.epub','OEBPS/one.xhtml')).includes('EPUB alongside HTML'),'EPUB saves after HTML tab switch');
      check(tabs.closePanelTab(cell,htmlTab.tabId,{force:true}) && await htmlSave()===false && typeof window.saveWYSIWYGFile==='function','closing inactive HTML preserves EPUB save ownership');
    }
    {
      const bad=new JSZip();bad.file('mimetype','application/epub+zip',{compression:'STORE'});bad.file('../outside.xhtml','<html/>');
      const badBytes=await bad.generateAsync({type:'uint8array'});check((await outside('unsafe.epub',badBytes)).ok,'unsafe EPUB fixture created');
      const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'unsafe.epub'});
      const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),'unsafe EPUB host');
      await wait(()=>host.textContent.includes('Load failed'),'unsafe EPUB rejection');
      check(!host.__nvHtmlEditorContext && b64(await disk('unsafe.epub'))===b64(badBytes),'unsafe EPUB paths are rejected without replacement');
      const invalid=await zip('same-book.epub');invalid.file('OEBPS/one.xhtml',new Uint8Array([255,60,112,62]));const invalidBytes=await invalid.generateAsync({type:'uint8array'});await outside('invalid-encoding.epub',invalidBytes);
      const invalidCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'invalid-encoding.epub'});
      const invalidHost=await wait(()=>invalidCell.querySelector('[data-nv-graphical-editor-root="true"]'),'invalid encoding host');await wait(()=>invalidHost.textContent.includes('Load failed'),'invalid encoding rejection');
      check(!invalidHost.__nvHtmlEditorContext && b64(await disk('invalid-encoding.epub'))===b64(invalidBytes),'EPUB invalid chapter encoding cannot be silently replaced');
    }
    {
      const {openEpubArchive}=await import('/PanelInstances/EditorPanels/GraphicalEditors/EPUBArchive.mjs');
      const rejects=async(bytes,pattern)=>{try {await openEpubArchive(bytes);return false;}catch(error){return pattern.test(error.message);}};
      check(await rejects(new Uint8Array(50*1024*1024+1),/50 MB/),'EPUB compressed input size is bounded');
      const signed=new JSZip();signed.file('mimetype','application/epub+zip',{compression:'STORE'});signed.file('META-INF/signatures.xml','<signature/>');
      check(await rejects(await signed.generateAsync({type:'uint8array'}),/signed/),'signed EPUB packages are rejected before editing');
      const encrypted=new JSZip();encrypted.file('mimetype','application/epub+zip',{compression:'STORE'});encrypted.file('META-INF/encryption.xml','<encryption/>');
      check(await rejects(await encrypted.generateAsync({type:'uint8array'}),/Encrypted/),'encrypted EPUB packages are rejected before editing');
      const many=new JSZip();many.file('mimetype','application/epub+zip',{compression:'STORE'});for(let i=0;i<5001;i++)many.file('entry-'+i,'');
      check(await rejects(await many.generateAsync({type:'uint8array'}),/5,000/),'EPUB archive entry count is bounded');
      const bomb=new JSZip();bomb.file('mimetype','application/epub+zip',{compression:'STORE'});bomb.file('large.bin',new Uint8Array([0]));
      const forged=await bomb.generateAsync({type:'uint8array'}), dv=new DataView(forged.buffer,forged.byteOffset,forged.byteLength);
      for(let i=0;i<forged.length-46;i++)if(dv.getUint32(i,true)===0x02014b50){const length=dv.getUint16(i+28,true),name=new TextDecoder().decode(forged.subarray(i+46,i+46+length));if(name==='large.bin'){dv.setUint32(i+24,201*1024*1024,true);break;}}
      check(await rejects(forged,/200 MB/),'EPUB expanded input size is bounded before decompression');
      const escape=new JSZip();escape.file('mimetype','application/epub+zip',{compression:'STORE'});escape.file('META-INF/container.xml','<container><rootfile full-path="OEBPS/content.opf"/></container>');
      escape.file('OEBPS/content.opf','<package><manifest><item id="x" href="../../outside.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="x"/></spine></package>');
      check(await rejects(await escape.generateAsync({type:'uint8array'}),/escapes/),'EPUB package references cannot escape archive root');
      const malformed=new JSZip();malformed.file('mimetype','application/epub+zip',{compression:'STORE'});malformed.file('META-INF/container.xml','<container><rootfile full-path="content.opf"/></container>');malformed.file('content.opf','<broken');malformed.file('chapter.xhtml','<html/>');
      check(await rejects(await malformed.generateAsync({type:'uint8array'}),/Invalid EPUB package/),'malformed EPUB package metadata is rejected');
      const brokenSpine=await zip('same-book.epub');brokenSpine.file('OEBPS/content.opf',(await brokenSpine.file('OEBPS/content.opf').async('text')).replace('idref="one"','idref="missing"'));
      check(await rejects(await brokenSpine.generateAsync({type:'uint8array'}),/spine references/),'EPUB missing spine entries are rejected instead of guessed');
      const {prepareXhtml}=await import('/PanelInstances/EditorPanels/GraphicalEditors/EPUBXhtml.mjs');let rejected=false;
      try {prepareXhtml('<!DOCTYPE html [<!ENTITY x "unsafe">]><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><p>&x;</p></body></html>');}catch(error){rejected=/entity/i.test(error.message);}
      check(rejected,'EPUB XHTML internal entity declarations are rejected');
    }
    return {checks,archives};
  } catch(error) {throw Error(`After ${checks.length} checks (last: ${checks.at(-1)||'none'}): ${error?.stack||error}`);}
})()
