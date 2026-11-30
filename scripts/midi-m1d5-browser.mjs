// Nodevision/scripts/midi-m1d5-browser.mjs
// Exercises three independently configured widgets sharing one disposable MIDI source in the authenticated graphical HTML editor.
(async () => {
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)), checks=[];
 const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
 const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated workspace');
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'carols.html'}),root=cell.querySelector('#editor-root');
 root.focus();const selection=getSelection(),range=document.createRange();range.selectNodeContents(root);range.collapse(false);selection.removeAllRanges();selection.addRange(range);window.HTMLWysiwygTools.saveCurrentSelection();
 const toolbar=document.createElement('div');document.body.append(toolbar);await (await import('/ToolbarJSONfiles/insertMediaWidget.mjs')).initToolbarWidget(toolbar);
 const insert=async()=>{[...toolbar.querySelectorAll('button')].find(button=>button.textContent==='Insert MIDI Score').click();let input;for(let i=0;i<100&&!input;i++){await pause(50);input=document.querySelector('[data-source]');}input.value='multi.mid';input.closest('form').requestSubmit();const count=root.querySelectorAll('[data-nv-midi-score]').length+1;for(let i=0;i<150;i++){const widgets=[...root.querySelectorAll('[data-nv-midi-score]')];if(widgets.length>=count&&widgets.at(-1).shadowRoot?.querySelector('svg'))return widgets.at(-1);await pause(50);}throw Error('Score insertion timed out');};
 const a=await insert(),b=await insert(),c=await insert();check(root.querySelectorAll('[data-nv-midi-score]').length===3,'three widgets inserted with same source');
 async function configure(widget,display,audible,lyrics,override,verseSelection=null) {
  [...widget.shadowRoot.querySelectorAll('button')].find(button=>button.textContent==='Score Properties').click();
  const form=widget.shadowRoot.querySelector('.nv-score-properties'),rows=[...form.querySelectorAll('tr')].slice(1);check(rows.length===3,'three musical tracks in properties');
  rows.forEach((row,i)=>{const controls=row.querySelectorAll('input');controls[0].checked=display.includes(i);controls[1].checked=audible.includes(i);});
  rows[0].querySelector('input').dispatchEvent(new Event('change',{bubbles:true}));if(override!==null)rows[0].querySelector('select').value=String(override);
  [...form.querySelectorAll('label')].find(label=>label.textContent==='Display lyrics').querySelector('input').checked=lyrics;
  if(verseSelection) [...form.querySelectorAll('fieldset label input')].forEach((input,i)=>{if(input.checked!==verseSelection.includes(i))input.click();});
  form.requestSubmit();for(let i=0;i<200&&widget.shadowRoot.querySelector('.nv-score-properties');i++)await pause(50);await pause(200);
  check(!widget.shadowRoot.querySelector('.nv-score-properties'),'score properties applied');
 }
 await configure(a,[2],[2],true,null,[0]);await configure(b,[2],[0,1,2],true,null);await configure(c,[0,1,2],[0,2],false,42);
 const configs=[a,b,c].map(widget=>JSON.parse(widget.dataset.nvMidiConfig));
 check(configs[0].tracks.filter(track=>track.display).length===1&&configs[0].tracks[2].audible,'cello practice configuration');
 check(configs[1].tracks.every(track=>track.audible)&&configs[1].lyrics,'accompaniment and hidden lyrics configuration');
 check(configs[2].tracks[0].program===42&&!configs[2].tracks[1].audible,'independent instrument and audible configuration');
 check(a.shadowRoot.textContent.includes('Cello')&&!a.shadowRoot.textContent.includes('Violin')&&a.shadowRoot.textContent.includes('Morning'),'cello practice rendering');
 check(!a.shadowRoot.textContent.includes('Sunrise')&&b.shadowRoot.textContent.includes('Sunrise')&&b.shadowRoot.textContent.includes('Stillness')&&!c.shadowRoot.textContent.includes('Morning')&&c.shadowRoot.textContent.includes('Violin'),'independent lyric and track rendering');
 const context=window.__nvActiveHtmlEditorContext;await context.save('carols.html');
 const saved=await fetch('/Notebook/carols.html?m1d5').then(response=>response.text());check((saved.match(/data-nv-midi-score=/g)||[]).length===3&&saved.includes('Before music')&&saved.includes('After music'),'save preserves three widgets and surrounding text');
 const copyModule=await import('/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.mjs');
 check(await copyModule.saveHtmlScoreCopy(context,'Copies Nested/score copy.html')==='Copies Nested/score copy.html','explicit HTML score copy saved');
 const copy=await fetch('/Notebook/Copies%20Nested/score%20copy.html').then(response=>response.text());
 check((copy.match(/data-nv-midi-score="\.\.\/multi.mid"/g)||[]).length===3&&copy.includes('../NodevisionDependencies/')&&copy.includes('../media/pixel.png')&&copy.includes('Before music'),'copy rebases shared MIDI and exact runtime references');
 let refused=false;try{await copyModule.saveHtmlScoreCopy(context,'Copies Nested/score copy.html');}catch(error){refused=/already exists/.test(error.message);}check(refused,'copy refuses existing destination');
 refused=false;try{await copyModule.saveHtmlScoreCopy(context,'../escape.html');}catch{refused=true;}check(refused,'copy rejects traversal');
 check((await fetch('/Notebook/carols.html?after-copy').then(response=>response.text()))===saved,'copy leaves original document unchanged');
 const missingContext={filePath:'carols.html',getHTML:()=>saved.replaceAll('multi.mid','missing.mid')};
 refused=false;try{await copyModule.saveHtmlScoreCopy(missingContext,'Copies Nested/missing.html');}catch(error){refused=/MIDI source unavailable/.test(error.message);}check(refused,'copy rejects missing MIDI source');
 const unsafeContext={filePath:'carols.html',getHTML:()=>saved.replace('</body>','<script>fetch("relative.json")</script></body>')};
 refused=false;try{await copyModule.saveHtmlScoreCopy(unsafeContext,'Copies Nested/unsafe.html');}catch(error){refused=/scripts/.test(error.message);}check(refused,'copy rejects ambiguous inline script');

 const oldAlert=window.alert;let alertText='';window.alert=message=>{alertText=String(message);};
 try {const action=await (await import('/callbackLoader.mjs')).loadCallback('file','SaveScoreHtmlAs');const pending=action();let dialog;for(let i=0;i<100&&!dialog;i++){await pause(20);dialog=document.querySelector('.nodevision-dialog-form');}check(Boolean(dialog),'Save Score HTML Copy dialog opened');dialog.querySelector('input').value='Copies Nested/copy via menu.html';dialog.requestSubmit();await pending;check(alertText.includes('Saved HTML copy'),'Save As menu command saved copy');} finally {window.alert=oldAlert;}

 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs'),host=cell.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('carols.html',{force:true,host});
 let reopened;for(let i=0;i<200;i++){reopened=[...cell.querySelectorAll('[data-nv-midi-score]')];if(reopened.length===3&&reopened.every(widget=>widget.shadowRoot?.querySelector('svg')))break;await pause(50);}
 check(reopened.length===3&&reopened.every(widget=>widget.dataset.nvMidiConfig),'all independent configurations survive reopening');
 await workspace.replaceWorkspaceWithPanel('CodeEditor',{panelClass:'EditorPanel',filePath:'carols.html'});
 for(let i=0;i<250&&!window.monacoEditor;i++)await pause(50);
 check(Boolean(window.monacoEditor),'source editor opened');const source=window.monacoEditor.getValue();check((source.match(/data-nv-midi-score=/g)||[]).length===3,'source retains three score widgets');check((source.match(/nodevision-published-midi/g)||[]).length===1&&!source.includes('/Notebook/'),'source retains one portable runtime reference');
 window.monacoEditor.setValue(source.replace('Before music','Before music source edited'));
 check(await (await import('/ToolbarCallbacks/file/saveFile.mjs')).default({path:'carols.html'}),'source edit saved');
 const graphical=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'carols.html'});
 let returned;for(let i=0;i<200;i++){returned=[...graphical.querySelectorAll('[data-nv-midi-score]')];if(returned.length===3&&returned.every(widget=>widget.shadowRoot?.querySelector('svg')))break;await pause(50);}
 check(returned.length===3&&returned.every(widget=>widget.dataset.nvMidiConfig)&&graphical.textContent.includes('Before music source edited'),'source to graphical transition preserves configuration and surrounding content');
 const afterCopy=await copyModule.saveHtmlScoreCopy(window.__nvActiveHtmlEditorContext,'Copies Nested/after source.html');check(afterCopy==='Copies Nested/after source.html','score copy saved after source transition');
 const afterCopyHtml=await fetch('/Notebook/Copies%20Nested/after%20source.html').then(response=>response.text());check(afterCopyHtml.includes('Before music source edited')&&afterCopyHtml.includes('../multi.mid'),'copy after source transition retains edits and rebased references');
 const olderCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'older.html'}),olderRoot=olderCell.querySelector('#editor-root');
 const oldContext=window.__nvActiveHtmlEditorContext,oldHtml=oldContext.getHTML(),oldBootstrap=oldHtml.match(/nodevision-published-midi[^<]*/)?.[0];check(Boolean(oldBootstrap),'older runtime bootstrap loaded');
 const olderRange=document.createRange();olderRange.selectNodeContents(olderRoot);olderRange.collapse(false);selection.removeAllRanges();selection.addRange(olderRange);window.HTMLWysiwygTools.saveCurrentSelection();
 [...toolbar.querySelectorAll('button')].find(button=>button.textContent==='Insert MIDI Score').click();let oldInput;for(let i=0;i<100&&!oldInput;i++){await pause(50);oldInput=document.querySelector('[data-source]');}oldInput.value='multi.mid';oldInput.closest('form').requestSubmit();
 for(let i=0;i<150&&olderRoot.querySelectorAll('[data-nv-midi-score]').length<2;i++)await pause(50);
 check(olderRoot.querySelectorAll('[data-nv-midi-score]').length===2,'second widget inserted into older document');
 await oldContext.save('older.html');const oldSaved=await fetch('/Notebook/older.html?m1d5').then(response=>response.text());
 check(oldSaved.includes(oldBootstrap)&&(oldSaved.match(/nodevision-published-midi/g)||[]).length===1&&oldSaved.includes('Original content'),'insertion preserves older runtime bootstrap');
 const oldRef=oldBootstrap.match(/score-[a-f0-9]{64}\.mjs/)?.[0];await copyModule.saveHtmlScoreCopy(oldContext,'Copies Nested/older copy.html');
 const oldCopy=await fetch('/Notebook/Copies%20Nested/older%20copy.html').then(response=>response.text());check(Boolean(oldRef)&&oldCopy.includes('../NodevisionDependencies/'+oldRef)&&oldCopy.includes('../multi.mid'),'copy preserves older runtime identity');
 return {checks};
})()
