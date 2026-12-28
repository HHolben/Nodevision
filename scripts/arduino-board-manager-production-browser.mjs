(async()=>{
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const wait=async(fn,label)=>{for(let i=0;i<1200;i++){const result=fn();if(result)return result;await pause(100);}throw Error(`Timed out waiting for ${label}`);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const settings=await wait(()=>[...document.querySelectorAll('button.toolbar-main-button')].find(x=>x.textContent.trim()==='Settings'),'Settings menu');settings.click();
  const manager=await wait(()=>[...document.querySelectorAll('.toolbar-button--dropdown-item')].find(x=>x.dataset.heading==='Board Manager')?.querySelector('button:not(:disabled)'),'Board Manager menu');manager.click();
  const dialog=await wait(()=>document.querySelector('[data-nv-board-manager]'),'Board Manager dialog');
  await wait(()=>dialog.querySelector('[role="status"]')?.textContent.includes('Select the preferred installation'),'toolchain inventory');
  if(!dialog.textContent.includes('3.3.8') || !dialog.textContent.includes('esp32:esp32:esp32') || !dialog.textContent.includes('flashing supported'))throw Error('3.3.8 inventory missing');
  await wait(()=>dialog.querySelector('[aria-label="Device discovery status"]')?.textContent.includes('/dev/ttyUSB0'),'USB candidate');
  const select=dialog.querySelector('[aria-label="Preferred Arduino installation"]');select.dispatchEvent(new Event('change',{bubbles:true}));
  if(localStorage.getItem('nodevision.arduino.environment')!==select.value)throw Error('Installation preference not saved');
  return {ok:true,checks:['Settings Board Manager registration','real 3.3.8 CLI inventory and preferred installation','independent USB discovery without connecting']};
})()
