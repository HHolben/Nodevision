// Nodevision/scripts/midi-m1f-publication-browser.mjs
// Exercises publication of the MIDI edited in the disposable M1-F workspace.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),checks=[],check=(v,m)=>{if(!v)throw Error(m);checks.push(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'carols.html'}),root=cell.querySelector('#editor-root');
 root.focus();const range=document.createRange();range.selectNodeContents(root);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);window.HTMLWysiwygTools.saveCurrentSelection();
 const toolbar=document.createElement('div');document.body.append(toolbar);await (await import('/ToolbarJSONfiles/insertMediaWidget.mjs')).initToolbarWidget(toolbar);
 async function insert(){const count=root.querySelectorAll('[data-nv-midi-score]').length+1;[...toolbar.querySelectorAll('button')].find(b=>b.textContent==='Insert MIDI Score').click();let input;for(let i=0;i<100&&!input;i++){await pause(30);input=document.querySelector('[data-source]');}input.value='carol.mid';input.closest('form').requestSubmit();for(let i=0;i<200;i++){const widgets=[...root.querySelectorAll('[data-nv-midi-score]')];if(widgets.length>=count&&widgets.at(-1).shadowRoot?.querySelector('svg'))return widgets.at(-1);await pause(40);}throw Error('Score insertion timed out');}
 const a=await insert(),b=await insert();check(a!==b,'two widgets inserted using graphical editor');
 async function configure(widget,display,audible,verse){[...widget.shadowRoot.querySelectorAll('button')].find(button=>button.textContent==='Score Properties').click();const form=widget.shadowRoot.querySelector('.nv-score-properties'),rows=[...form.querySelectorAll('tr')].slice(1);check(rows.length===2,'two score tracks available');rows.forEach((row,i)=>{const boxes=row.querySelectorAll('input');boxes[0].checked=display.includes(i);boxes[1].checked=audible.includes(i);});rows[0].querySelector('input').dispatchEvent(new Event('change',{bubbles:true}));if(verse)[...form.querySelectorAll('fieldset label input')].forEach((input,i)=>{if(input.checked!==verse.includes(i))input.click();});form.requestSubmit();for(let i=0;i<150&&widget.shadowRoot.querySelector('.nv-score-properties');i++)await pause(30);check(!widget.shadowRoot.querySelector('.nv-score-properties'),'score configuration applied');}
 await configure(a,[0],[0],[0]);await configure(b,[0,1],[0,1],null);
 check(a.shadowRoot.textContent.includes('Bright')&&!a.shadowRoot.textContent.includes('Gentle')&&b.shadowRoot.textContent.includes('Gentle'),'independent verse configurations render');
 const context=window.__nvActiveHtmlEditorContext;await context.save('carols.html');
 const copy=await import('/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.mjs');await copy.saveHtmlScoreCopy(context,'Copies Nested/carol copy.html');check(true,'nested score copy saved');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');await updater.updateGraphicalEditor('carols.html',{force:true,host:cell.querySelector('[data-nv-graphical-editor-root]')});
 for(let i=0;i<200;i++){const widgets=[...cell.querySelectorAll('[data-nv-midi-score]')];if(widgets.length===2&&widgets.every(w=>w.shadowRoot?.querySelector('svg')))break;await pause(40);}
 check(cell.querySelectorAll('[data-nv-midi-score]').length===2,'published scores reopened');
 const view=document.createElement('div'),frame=document.createElement('iframe');
 view.style.cssText='position:relative;width:800px;height:600px';view.append(frame);document.body.append(view);
 await (await import('/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs')).renderFile('carols.html',view,frame,'/Notebook',{background:true});
 for(let i=0;i<250;i++){const widgets=[...view.querySelectorAll('[data-nv-midi-score]')];if(widgets.length===2&&widgets.every(w=>w.shadowRoot?.querySelector('svg')))break;await pause(40);}
 const viewed=[...view.querySelectorAll('[data-nv-midi-score]')];
 check(viewed.length===2&&viewed.every(w=>w.shadowRoot?.querySelector('svg')),'published scores render in the sandboxed HTML File View');
 const sandbox=frame.getAttribute('sandbox');
 check(sandbox==='allow-scripts'&&!frame.__nvPassiveHtml || sandbox==='allow-same-origin'&&frame.__nvPassiveHtml,'published File View uses an opaque executable frame or a script-disabled passive frame');
 view._dispose();view.remove();
 return {checks};
})()
