// Exercise linked HTML image cropping through the registered editor and real persistence worker.
(async () => {
  const checks=[], pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const check=(ok,name)=>{if(!ok)throw Error(name);checks.push(name);console.info('R1_FAMILY_CHECK',name);};
  const wait=async(fn,name)=>{for(let i=0;i<400;i++){const value=await fn();if(value)return value;await pause(25);}throw Error('Timeout: '+name);};
  try {
    const login=document.querySelector('#login-form');login.elements.username.value='admin';login.elements.password.value='admin';login.requestSubmit();
    await wait(()=>!document.querySelector('#app-shell')?.classList.contains('hidden'),'authentication');
    const imageData=(color,type='image/png')=>{const c=document.createElement('canvas');c.width=8;c.height=8;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,8,8);return c.toDataURL(type);};
    const png=color=>imageData(color);
    const save=async (data,path='linked.png')=>fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path,encoding:'base64',content:data.split(',')[1]})});
    const bytes=()=>fetch('/Notebook/linked.png?'+Math.random(),{cache:'no-store'}).then(r=>r.arrayBuffer());
    const decode=async data=>{const image=new Image();image.src=data;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return {width:image.width,height:image.height,pixel:Array.from(ctx.getImageData(0,0,1,1).data)};};
    const asData=buffer=>{let value='';for(const b of new Uint8Array(buffer))value+=String.fromCharCode(b);return 'data:image/png;base64,'+btoa(value);};
    const created=await save(png('#00ff00'));check(created.ok,'linked image fixture created ('+created.status+' '+(created.ok?'':await created.text())+')');
    check((await save(imageData('#00ff00','image/jpeg'),'photo.jpg')).ok && (await save('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','animation.gif')).ok,'JPEG and GIF fixtures created');
    const workspace=await import('/panels/workspace.mjs');
    const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'crop.html'});
    const host=await wait(()=>cell.querySelector('[data-nv-graphical-editor-root="true"]'),'HTML host');
    const context=await wait(()=>host.__nvHtmlEditorContext,'HTML context');
    const image=await wait(()=>context.editorElement.querySelector('img'),'linked image');await image.decode();
    image.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    await wait(()=>window.NodevisionState?.activeHtmlImageContext?.linkedNotebookPath==='linked.png','linked image selection');
    const oldPrompt=window.prompt,oldConfirm=window.confirm,oldAlert=window.alert;const notices=[];
    window.prompt=()=> '1';window.confirm=()=>false;window.alert=message=>notices.push(message);
    const crop=async (beforeApply,afterApply)=>{
      const action=window.HTMLWysiwygTools.cropSelectedImage();
      const button=await wait(()=>[...document.querySelectorAll('button')].find(item=>item.textContent==='Crop'&&item.closest('div[style*="25050"]')),'crop dialog');
      const overlay=button.closest('div[style*="25050"]'),canvas=overlay.querySelector('canvas');
      canvas.style.width=`${canvas.width*2}px`;canvas.style.height=`${canvas.height*2}px`;const rect=canvas.getBoundingClientRect();
      canvas.dispatchEvent(new MouseEvent('mousedown',{clientX:rect.left+canvas.clientLeft+canvas.width*.5,clientY:rect.top+canvas.clientTop+canvas.height*.5,bubbles:true}));
      canvas.dispatchEvent(new MouseEvent('mousemove',{clientX:rect.left+canvas.clientLeft+canvas.width*1.5,clientY:rect.top+canvas.clientTop+canvas.height*1.5,bubbles:true}));
      canvas.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
      if(beforeApply)await beforeApply();button.click();if(afterApply)await afterApply();await action;
    };
    try {
      await crop();const result=await decode(asData(await bytes()));
      check(result.width===4 && result.height===4 && result.pixel[0]===0 && result.pixel[1]===255 && result.pixel[2]===0,'scaled crop persists the selected source pixels without selection outline');
      image.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      await crop(async()=>{check((await save(png('#0000ff'))).ok,'independent image replacement commits');});
      const external=await decode(asData(await bytes())),retained=await decode(image.getAttribute('src'));
      check(external.pixel[2]===255 && external.pixel[1]===0,'stale crop preserves external image');
      check(image.getAttribute('src').startsWith('data:image/png') && retained.pixel[1]===255 && window.NodevisionState.fileIsDirty,'conflicting crop remains inline and dirty');
      check(notices.some(message=>message.includes('retained in this document')),'crop conflict is reported to the user');
      image.setAttribute('src','/Notebook/linked.png');image.setAttribute('data-nv-linked-path','linked.png');await image.decode();image.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      window.confirm=()=>true;window.prompt=question=>question.includes('Choose a new')?'cropped-copy.png':'1';
      await crop(async()=>{check((await save(png('#00ff00'))).ok,'second independent image replacement commits');});
      const copy=await decode(asData(await fetch('/Notebook/cropped-copy.png?'+Math.random()).then(r=>r.arrayBuffer()))),latest=await decode(asData(await bytes()));
      check(copy.pixel[2]===255 && latest.pixel[1]===255 && image.getAttribute('data-nv-linked-path')==='cropped-copy.png','conflict copy links cropped pixels without replacing newer image');
      image.setAttribute('src','/Notebook/linked.png');image.setAttribute('data-nv-linked-path','linked.png');await image.decode();image.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      const oldFetch=window.fetch;window.prompt=()=> '1';window.confirm=()=>false;
      try {
        await crop(async()=>{window.fetch=(url,options)=>String(url)==='/api/save'?Promise.resolve(new Response('{}',{status:503})):oldFetch(url,options);});
      } finally {window.fetch=oldFetch;}
      check(image.getAttribute('src').startsWith('data:image/png') && (await decode(asData(await bytes()))).pixel[1]===255 && window.NodevisionState.fileIsDirty,'failed crop save retains inline changes');
      const jpeg=context.editorElement.querySelector('img[src*="photo.jpg"]');await jpeg.decode();jpeg.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      await crop();const jpegBytes=new Uint8Array(await fetch('/Notebook/photo.jpg?'+Math.random()).then(r=>r.arrayBuffer()));
      check(jpegBytes[0]===255 && jpegBytes[1]===216,'JPEG crop remains JPEG encoded');
      const gif=context.editorElement.querySelector('img[src*="animation.gif"]');await gif.decode();gif.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      const originalGif=asData(await fetch('/Notebook/animation.gif?'+Math.random()).then(r=>r.arrayBuffer()));await crop();
      check(asData(await fetch('/Notebook/animation.gif?'+Math.random()).then(r=>r.arrayBuffer()))===originalGif && gif.getAttribute('src').startsWith('data:image/png'),'unsupported GIF replacement remains unchanged and crop is retained inline');
      image.setAttribute('src','/Notebook/linked.png');image.setAttribute('data-nv-linked-path','linked.png');await image.decode();image.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      let release,other;const beforeHeld=window.fetch;
      window.fetch=(url,options)=>String(url)==='/api/save'?new Promise(resolve=>{release=()=>resolve(beforeHeld(url,options));}):beforeHeld(url,options);
      try {
        await crop(null,async()=>{
          await wait(()=>release,'held crop save');
          const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'crop-other.html',allowDuplicateTab:true});
          const otherHost=await wait(()=>tab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'),'other HTML host');
          other=await wait(()=>otherHost.__nvHtmlEditorContext,'other HTML context');
          other.editorElement.innerHTML='<p>Later active edit</p>';other.editorElement.dispatchEvent(new InputEvent('input',{bubbles:true}));
          release();
        });
      } finally {window.fetch=beforeHeld;}
      check(window.__nvActiveHtmlEditorContext===other && other.isDirty && window.NodevisionState.fileIsDirty && window.NodevisionState.activeEditorFilePath==='crop-other.html','pending crop completion preserves active HTML owner and dirty state');
    } finally {window.prompt=oldPrompt;window.confirm=oldConfirm;window.alert=oldAlert;}
    return {checks};
  } catch(error) {throw Error(`After ${checks.length} checks (last: ${checks.at(-1)||'none'}): ${error?.stack||error}`);}
})()
