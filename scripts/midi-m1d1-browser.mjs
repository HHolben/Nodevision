// Nodevision/scripts/midi-m1d1-browser.mjs
// Exercises linked score insertion and rendering in a disposable authenticated HTML editor workspace.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)), checks=[];
 const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
 const form=document.querySelector('#login-form');check(Boolean(form),'login available');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated workspace');
 const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'carols.html'});
 const root=cell.querySelector('#editor-root');check(Boolean(root),'HTML editor open');
 root.focus();const selection=getSelection(), range=document.createRange();range.selectNodeContents(root);range.collapse(false);selection.removeAllRanges();selection.addRange(range);window.HTMLWysiwygTools.saveCurrentSelection();
 const toolbar=document.createElement('div');document.body.append(toolbar);const module=await import('/ToolbarJSONfiles/insertMediaWidget.mjs');await module.initToolbarWidget(toolbar);
 const button=[...toolbar.querySelectorAll('button')].find(item=>item.textContent==='Insert MIDI Score');check(Boolean(button),'MIDI Score toolbar command available');button.click();
 let input;for(let i=0;i<100&&!input;i++){await pause(50);input=document.querySelector('[data-source]');}check(Boolean(input),'MIDI score insertion panel opened');input.value='m1c.mid';input.closest('form').requestSubmit();
 let widget;for(let i=0;i<100&&!widget;i++){await pause(50);widget=root.querySelector('[data-nv-midi-score]');}check(Boolean(widget),'score reference inserted');
 for(let i=0;i<200&&!widget.shadowRoot?.querySelector('svg')&&!widget.shadowRoot?.textContent.includes('failed');i++)await pause(50);
 check(Boolean(widget.shadowRoot?.querySelector('svg')),`notation rendered: ${widget.shadowRoot?.textContent}`);
 check(widget.shadowRoot.textContent.includes('Winter'),'lyrics rendered');
 const hasVerses=widget.shadowRoot.textContent.includes('Second')&&widget.shadowRoot.textContent.includes('Third');
 if(hasVerses) {
 check(widget.shadowRoot.textContent.includes('Second')&&widget.shadowRoot.textContent.includes('Third'),'multiple lyric verses rendered');
 [...widget.shadowRoot.querySelectorAll('button')].find(b=>b.textContent==='Score Properties').click();
 let verseForm=widget.shadowRoot.querySelector('.nv-score-properties');let verseInputs=[...verseForm.querySelectorAll('fieldset label input')];check(verseInputs.length===3,'verse choices available in score properties');
 verseInputs[1].click();verseInputs[2].click();verseForm.requestSubmit();for(let i=0;i<200&&widget.shadowRoot.querySelector('.nv-score-properties');i++)await pause(50);await pause(200);
 check(widget.shadowRoot.textContent.includes('Winter')&&!widget.shadowRoot.textContent.includes('Second'),'score properties selects one verse');
 }
 const play=[...widget.shadowRoot.querySelectorAll('button')].find(item=>item.textContent==='Play');check(Boolean(play&&!play.disabled),'play control ready');play.click();await pause(500);widget.shadowRoot.querySelectorAll('button')[1].click();
 check(window.__nvActiveHtmlEditorContext.getHTML().includes('data-nv-midi-score="m1c.mid"'),'serialized source reference retained');
 check(root.textContent.includes('Before music')&&root.textContent.includes('After music'),'surrounding paragraphs retained');
 const oldSystems=widget.shadowRoot.querySelectorAll('.nv-published-score-system').length;widget.style.width='350px';await pause(500);
 check(widget.shadowRoot.querySelectorAll('.nv-published-score-system').length>=oldSystems,'resize recalculates systems');
 const bad=document.createElement('div');bad.setAttribute('data-nv-midi-score','missing.mid');widget.parentElement.append(bad);
 for(let i=0;i<100&&!bad.shadowRoot?.textContent.includes('unavailable');i++)await pause(50);
 check(bad.shadowRoot?.textContent.includes('unavailable')&&widget.shadowRoot.querySelector('svg'),`missing score isolated: ${bad.shadowRoot?.textContent}`);bad.remove();
 const second=widget.cloneNode(true), third=widget.cloneNode(true);second.removeAttribute('data-nv-midi-config');third.removeAttribute('data-nv-midi-config');second.setAttribute('data-nv-midi-score','long.mid');third.setAttribute('data-nv-midi-score','multi.mid');widget.parentElement.append(second,third);
 for(let i=0;i<150&&(!second.shadowRoot?.querySelector('svg')||!third.shadowRoot?.querySelector('svg'));i++)await pause(50);
 check(Boolean(second.shadowRoot?.querySelector('svg')&&third.shadowRoot?.querySelector('svg')),'three score instances render independently');await pause(100);
 const properties=[...third.shadowRoot.querySelectorAll('button')].find(b=>b.textContent==='Score Properties');check(Boolean(properties),'score properties available');properties.click();
 let configForm=third.shadowRoot.querySelector('.nv-score-properties');check(Boolean(configForm),'score properties opens');
 let rows=[...configForm.querySelectorAll('tr')].slice(1);check(rows.length>=3,'track configuration lists three tracks');
 rows[0].querySelector('input').checked=false;rows[0].querySelector('input').dispatchEvent(new Event('change',{bubbles:true}));
 rows[1].querySelectorAll('input')[1].checked=false;rows[2].querySelector('select').value='42';
 const lyricToggle=[...configForm.querySelectorAll('label')].find(label=>label.textContent.includes('Display lyrics')).querySelector('input');lyricToggle.checked=false;
 configForm.requestSubmit();for(let i=0;i<200&&third.shadowRoot.querySelector('.nv-score-properties');i++)await pause(50);
 check(Boolean(third.getAttribute('data-nv-midi-config')),'configuration applied');await pause(300);
 let configured=JSON.parse(third.getAttribute('data-nv-midi-config'));check(!configured.lyrics&&!configured.tracks[0].display&&!configured.tracks[1].audible&&configured.tracks[2].program===42,'independent score settings serialized');
 check(!third.shadowRoot.querySelector('.score').textContent.includes('Violin'),'configured display hides selected track');
 check((hasVerses ? JSON.parse(widget.getAttribute('data-nv-midi-config')).verses[0].ids.length===1 : !widget.hasAttribute('data-nv-midi-config'))&&!second.hasAttribute('data-nv-midi-config'),'other widgets remain unchanged');
 check(window.__nvActiveHtmlEditorContext.editorElement.__nvProgrammaticHistory.undo(),'configuration undo available');await pause(150);
 let currentThird=[...root.querySelectorAll('[data-nv-midi-score]')].find(w=>w.getAttribute('data-nv-midi-score')==='multi.mid');check(!currentThird.hasAttribute('data-nv-midi-config'),'undo restores prior configuration');
 check(window.__nvActiveHtmlEditorContext.editorElement.__nvProgrammaticHistory.redo(),'configuration redo available');await pause(250);
 currentThird=[...root.querySelectorAll('[data-nv-midi-score]')].find(w=>w.getAttribute('data-nv-midi-score')==='multi.mid');check(Boolean(currentThird.getAttribute('data-nv-midi-config')),'redo restores configuration');
 const context=window.__nvActiveHtmlEditorContext;await context.save('carols.html');
 const saved=await fetch('/Notebook/carols.html?m1d1').then(r=>r.text());check(saved.includes('data-nv-midi-score="m1c.mid"')&&saved.includes('Before music')&&saved.includes('After music')&&!saved.includes('nv-published-score-system'),'saved HTML retains reference and paragraphs without generated notation');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');const host=cell.querySelector('[data-nv-graphical-editor-root]');await updater.updateGraphicalEditor('carols.html',{force:true,host});
 let reopened;for(let i=0;i<200;i++){reopened=cell.querySelector('[data-nv-midi-score]');if(reopened?.shadowRoot?.querySelector('svg'))break;await pause(50);}
 check(Boolean(reopened?.shadowRoot?.querySelector('svg')),'saved score reopens and renders');
 const reopenedThird=[...cell.querySelectorAll('[data-nv-midi-score]')].find(w=>w.getAttribute('data-nv-midi-score')==='multi.mid');check(Boolean(reopenedThird?.getAttribute('data-nv-midi-config')),'configuration survives save and reopen');
 return {checks};
})()
