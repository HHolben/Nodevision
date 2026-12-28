(async()=>{
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));const wait=async(fn,label)=>{for(let i=0;i<300;i++){const value=fn();if(value)return value;await pause(100);}throw Error(`Timeout: ${label}; dialog=${document.querySelector('[data-nv-arduino-serial]')?.innerText}`);};
  const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'login');
  const menu=await wait(()=>[...document.querySelectorAll('button.toolbar-main-button')].find(button=>button.textContent.trim()==='Run'),'Run');menu.click();
  const monitor=await wait(()=>[...document.querySelectorAll('.toolbar-button--dropdown-item')].find(item=>item.dataset.heading==='Serial Monitor')?.querySelector('button:not(:disabled)'),'Serial Monitor');monitor.click();
  const dialog=await wait(()=>document.querySelector('[data-nv-arduino-serial]'),'serial dialog');const option=await wait(()=>dialog.querySelector('[aria-label="Serial port"] option[value="/dev/ttyUSB0"]'),'USB candidate');
  const select=option.parentElement;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));const review=[...dialog.querySelectorAll('button')].find(button=>button.textContent==='Review serial access');
  const bounds=review.getBoundingClientRect(),sequence=1;window.__nvBlocklyMouseRequest={sequence,x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};await wait(()=>window.__nvBlocklyMouseComplete===sequence,'native click');
  await wait(()=>dialog.querySelector('[role="status"]')?.textContent.includes('separate physical serial monitor'),'serial review');window.__nvReviewInspectRequest=true;
  const info=await wait(()=>window.__nvReviewInspectResult,'loaded serial review');if(info.title!=='Physical serial monitor' || info.connectDisabled!==false)throw Error('Physical serial review did not load correctly.');
  [...dialog.querySelectorAll('button')].find(button=>button.textContent==='Close').click();
  return {ok:true,checks:['Run Serial Monitor registered','USB serial discovered','isolated monitor reached without connecting or resetting the board']};
})()
