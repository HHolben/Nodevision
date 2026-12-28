(async () => {
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label,iterations=1000)=>{for(let i=0;i<iterations;i++){const value=fn();if(value)return value;await pause(100);}throw Error(`Timeout: ${label}; dialog=${document.querySelector('[data-nv-arduino-run]')?.innerText}; buttons=${JSON.stringify([...document.querySelectorAll('button.toolbar-dropdown-button')].map(x=>({text:x.textContent,disabled:x.disabled})).slice(0,40))}; state=${JSON.stringify({mode:window.NodevisionState?.currentMode,path:window.NodevisionState?.activeEditorFilePath, selected:window.NodevisionState?.selectedFile})}`);};
  const check=(value,label)=>{if(!value)throw Error(label);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const {createNewFile}=await import('/TemplateSystem/NewDocumentController.mjs'),pending=createNewFile();
  const filename=await wait(()=>document.querySelector('#nv-new-document-filename'),'new file');filename.value='Heartbeat.ino';filename.dispatchEvent(new Event('input',{bubbles:true}));filename.closest('form').requestSubmit();const created=await pending;
  const panels=await import('/panels/workspace.mjs'),cell=await panels.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:created.path});
  const logic=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'),'editor');
  const source=logic.querySelector('textarea'),sketch=window.__nvHeartbeatSource+(window.__nvCompileError?'\nthis is not valid C++;\n':'');source.value=sketch;source.dispatchEvent(new Event('input',{bubbles:true}));
  window.__nvActivateGraphicalEditorHost(logic);
  const run=await wait(()=>[...document.querySelectorAll('button.toolbar-main-button')].find(item=>item.textContent.trim()==='Run'),'Run menu');run.click();
  const heading=window.__nvFlashReview?'Flash':'Compile';
  const compile=await wait(()=>[...document.querySelectorAll('.toolbar-button--dropdown-item')].find(item=>item.dataset.heading===heading)?.querySelector('button:not(:disabled)'),`${heading} menu`,100);compile.click();
  const dialog=await wait(()=>document.querySelector('[data-nv-arduino-run]'),'compile dialog');
  await wait(()=>dialog.querySelector('[role="status"]')?.textContent.startsWith(window.__nvCompileError?'Compilation failed.':'Compilation successful.'),'real compilation',2400);
  if(window.__nvCompileError){const target=await wait(()=>dialog.querySelector('[aria-label="Compiler diagnostics"] button'),'clickable diagnostic');target.click();await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="source"]')].some(host=>host.querySelector('.monaco-editor-container')?.__nvArduinoMonaco),'diagnostic source navigation');return {ok:true,checks:['Run menu reports real compiler errors','diagnostic opens Monaco source','unsaved broken sketch preserved']};}
  check(dialog.querySelector('[aria-label="Arduino compiler output"]').textContent.includes('Sketch uses'),'compiler size output');
  check(source.value===sketch && logic.__nvFamilyTextContext.isDirty(),'unsaved source preserved');
  check(dialog.querySelector('[aria-label="Board"]').value==='esp32:esp32:esp32','installed ESP32 board selected');
  check(dialog.querySelector('[aria-label="Board"]').selectedOptions[0].textContent.includes(window.__nvExpectedCore),'expected ESP32 core selected');
  if(window.__nvFlashReview) {
    const port=await wait(()=>dialog.querySelector('[aria-label="Serial port"] option[value="/dev/ttyUSB0"]')?.parentElement,'USB serial candidate');port.value='/dev/ttyUSB0';port.dispatchEvent(new Event('change',{bubbles:true}));
    const review=[...dialog.querySelectorAll('button')].find(item=>item.textContent==='Review upload');check(review && !review.disabled,'review button enabled');
    const bounds=review.getBoundingClientRect(),sequence=1;window.__nvBlocklyMouseRequest={sequence,x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
    await wait(()=>window.__nvBlocklyMouseComplete===sequence,'native review click');
    await wait(()=>dialog.querySelector('[role="status"]')?.textContent.includes('separate window'),'independent upload review',150);
    window.__nvReviewInspectRequest=true;const info=await wait(()=>window.__nvReviewInspectResult,'loaded isolated review',150);check(info.identify && info.uploadDisabled && info.details.includes('ESP32 Dev Module'),'physical upload requires explicit identification');
    [...dialog.querySelectorAll('button')].find(item=>item.textContent==='Close').click();
  }
  return {ok:true,checks:['Run menu opens '+(window.__nvFlashReview?'Flash':'Compile'),'real heartbeat compilation','current unsaved document preserved',`ESP32 ${window.__nvExpectedCore} selected`,...(window.__nvFlashReview?['USB candidate discovery','independent upload review reached without identifying or flashing hardware']:[])]};
})()
