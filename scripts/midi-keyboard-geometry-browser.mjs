(async()=>{
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await wait(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs');await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'});
 let cell;for(let i=0;i<200;i++){cell=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]');if(cell?.querySelector('[data-midi="60"]'))break;await wait(25);}
 if(!cell?.querySelector('[data-midi="60"]'))throw Error('Keyboard failed to open');
 await wait(250);
 const describe=e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {tag:e.tagName,id:e.id,classes:e.className,rect:{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom},clientHeight:e.clientHeight,scrollHeight:e.scrollHeight,style:{display:c.display,height:c.height,minHeight:c.minHeight,maxHeight:c.maxHeight,flex:c.flex,gridTemplateRows:c.gridTemplateRows,overflow:c.overflow,boxSizing:c.boxSizing,padding:c.padding,alignItems:c.alignItems,position:c.position},inline:e.getAttribute('style')};};
 const key=cell.querySelector('[data-midi="60"]'),ancestors=[];for(let e=key;e;e=e.parentElement)ancestors.push(describe(e));
 const elements=[...document.querySelectorAll('.layout-divider,.panel-cell')].map(describe);
 const snapshot=()=>{const surface=cell.querySelector('[data-midi-keyboard-surface]'),region=cell.querySelector('[data-midi-piano]'),natural=cell.querySelector('[data-midi-key-type="natural"]'),accidental=cell.querySelector('[data-midi-key-type="accidental"]'),rest=cell.querySelector('[data-midi-rest-button]'),octave=cell.querySelector('[aria-label="Octave Down"]'),divider=cell.previousElementSibling,toolbar=cell.querySelector('[role="toolbar"][aria-label="Rhythmic duration"]');
  return {cell:describe(cell),surface:describe(surface),region:describe(region),toolbar:describe(toolbar),natural:natural&&describe(natural),accidental:accidental&&describe(accidental),octave:octave&&describe(octave),rest:rest&&describe(rest),divider:divider&&describe(divider),sounding:natural?.dataset.midiSounding || null,naturalColor:natural&&getComputedStyle(natural).backgroundColor,mode:window.NodevisionMIDITools.getCompositionMode(),duration:window.NodevisionMIDITools.getEntryDuration(),method:window.NodevisionMIDITools.getDurationInputMethod(),custom:window.NodevisionMIDITools.getCustomDuration(),base:cell.querySelector('[data-midi]')?.dataset.midi,score:Array.from(new Uint8Array(window.getEditorMIDI())).join()};};
 window.__nvGeometry={cell,describe,snapshot};
 return {ancestors,elements};
})()
