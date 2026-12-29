(async () => {
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<600;i++){const value=fn();if(value)return value;await pause(50);}throw Error(`Timeout: ${label}`);};
  const login=document.querySelector('#login-form');
  if (login && !document.querySelector('#app-shell')?.classList.contains('hidden')) { /* Existing session. */ }
  else if(login) { login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit(); }
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'authentication after restart');
  document.querySelector('#global-toolbar [data-heading="View"] > button').click();
  (await wait(()=>document.querySelector('[data-heading="Layout Controls"] > button'),'layout controls')).click();
  (await wait(()=>document.querySelector('[data-heading="Load Saved Layout"] > button'),'load saved layout')).click();
  const dialog=await wait(()=>[...document.querySelectorAll('dialog')].find(node=>node.open && node.querySelector('[aria-label="Saved layouts"]')),'saved layouts');
  const list=dialog.querySelector('[aria-label="Saved layouts"]');list.selectedIndex=0;
  [...dialog.querySelectorAll('button')].find(button=>button.textContent==='Load layout').click();
  await wait(()=>!dialog.open,'layout loaded after restart');
  const path=window.__nvRestartExpected.path, expected=window.__nvRestartExpected.viewport;
  const logic=await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="logic"]')].find(node=>node.dataset.nvGraphicalEditorPath===path && node.__nvFamilyTextContext && node.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace),'restarted logic');
  await wait(()=>[...document.querySelectorAll('[data-nv-arduino-view="web"]')].find(node=>node.dataset.nvGraphicalEditorPath===path && node.querySelector('iframe')?.contentDocument?.querySelector('h1')),'restarted webpage');
  const ws=logic.querySelector('[aria-label="Blockly workspace"]').__nvBlocklyWorkspace;
  await wait(()=>Math.abs(ws.scale-expected.scale)<0.001 && Math.abs(ws.scrollX-expected.scrollX)<3 && Math.abs(ws.scrollY-expected.scrollY)<3,'restarted viewport');
  return {ok:true,checks:['application server and browser restarted','saved Arduino panel paths','Blockly viewport after restart']};
})()
