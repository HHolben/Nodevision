(async()=>{
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const frame=async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);};
 const check=(value,message)=>{if(!value)throw Error(message);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 check(!document.querySelector('#app-shell').classList.contains('hidden'),'workspace login');
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'});
 const root=cell.querySelector('#midi-editor-root');check(root,'editor is open');
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const {setupPanel}=await import('/PanelInstances/ControlPanels/VirtualMidiKeyboard.mjs');
 const panel=document.createElement('div');Object.assign(panel.style,{position:'fixed',left:'0',top:'0',width:'500px',height:'230px',zIndex:'9999'});document.body.append(panel);
 await setupPanel(panel,{baseMidi:60});await frame();
 const notes=()=>parseMidiDocument(window.getEditorMIDI()).notes;
 const key=midi=>panel.querySelector(`[data-midi="${midi}"]`);
 const down=()=>panel.querySelector('[aria-label="Octave Down"]'),up=()=>panel.querySelector('[aria-label="Octave Up"]');
 const press=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,button:0}));element.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,button:0}));};
 const sizes=[];
 for(const width of [500,1360,2200]){
  panel.style.width=width+'px';await frame();await frame();
  const a=key(60).getBoundingClientRect(),b=key(62).getBoundingClientRect(),black=key(61).getBoundingClientRect(),l=down().getBoundingClientRect(),r=up().getBoundingClientRect();
  check(Math.abs((black.left+black.width/2)-a.right)<1,'black key centered on white boundary');
  check(Math.abs(a.right-b.left)<1&&Math.abs(l.right-a.left)<1,'white keys and left control are adjacent');
  check(r.left>b.right&&r.right<=panel.getBoundingClientRect().right+0.5,'right control remains visible');
  check(a.width<=2.35*96/2.54+0.1,'physical CSS reference maximum');
  sizes.push({width,whiteWidth:a.width,count:panel.querySelectorAll('[data-midi]').length});
 }
 check(sizes[1].whiteWidth>sizes[0].whiteWidth&&sizes[2].count>sizes[1].count,'responsive width and range');
 const mode=panel.querySelector('[data-midi-composition-mode]'),backspace=panel.querySelector('[data-midi-command="backspace"]'),del=panel.querySelector('[data-midi-command="delete"]'),piano=panel.querySelector('[data-midi-piano]');
 check(mode.nextElementSibling===backspace&&backspace.nextElementSibling===del&&del===del.parentElement.lastElementChild,'mode switch immediately precedes backspace and delete');
 let previousHeight=0;
 for(const height of [150,230,500]){
  panel.style.height=height+'px';await frame();await frame();
  const panelRect=panel.getBoundingClientRect(),pianoRect=piano.getBoundingClientRect(),white=key(60).getBoundingClientRect(),black=key(61).getBoundingClientRect();
  check(Math.abs(white.top-pianoRect.top-1)<1&&Math.abs(pianoRect.bottom-white.bottom-1)<1,'white keys fill available piano height at '+height);
  check(Math.abs(black.height/white.height-0.62)<0.02,'black-key height remains proportional at '+height);
  check(Math.abs(panelRect.bottom-pianoRect.bottom-4)<1,'piano reaches the panel bottom at '+height);
  check(white.height>previousHeight,'keys grow with the panel height');previousHeight=white.height;
 }
 mode.click();for(let i=0;i<100&&window.NodevisionMIDITools.getCompositionMode()!=='rest';i++)await pause(20);await frame();await frame();check(window.NodevisionMIDITools.getCompositionMode()==='rest'&&panel.querySelector('[data-midi-rest-button]')&&!key(60),'rest mode replaces the keyboard');
 mode.click();for(let i=0;i<100&&window.NodevisionMIDITools.getCompositionMode()!=='note';i++)await pause(20);await frame();await frame();check(window.NodevisionMIDITools.getCompositionMode()==='note'&&!key(60).disabled,'moved mode control restores keys');
 check(notes().length===0,'initial editor empty');down().click();await frame();check(key(48),'octave down shifts range');check(notes().length===0,'octave button does not insert');
 press(key(48));check(notes().length===1&&notes()[0].on.data[1]===48,'visible key inserts the shifted pitch in the editor');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(notes().length===0,'editor undo restores the score');
 for(let i=0;i<10;i++){up().click();await frame();}check(up().disabled&&key(127),'upper pitch limit');
 for(let i=0;i<10;i++){down().click();await frame();}check(down().disabled&&key(0),'lower pitch limit');
 check(notes().length===0,'octave controls do not create notes');
 panel.cleanup();panel.remove();return {passed:true,sizes};
})()
