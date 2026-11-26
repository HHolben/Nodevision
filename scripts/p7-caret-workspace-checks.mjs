// Nodevision/scripts/p7-caret-workspace-checks.mjs
// Records native and editor-owned caret positions after real Chromium pointer and keyboard input.
export async function checkCaretBoundaries({ call, sessionId, evaluate }) {
  await evaluate(`(()=>{const c=window.__nvActiveHtmlEditorContext;c.transactions.run('caret fixture',()=>{c.editorElement.innerHTML='<p id="caret-first">first</p><p id="caret-last">last</p>'})})()`);
  const rect=await evaluate(`(()=>{const r=document.querySelector('#caret-first').getBoundingClientRect();return {x:r.x+15,y:r.y+r.height/2}})()`);
  const send=(method,params)=>call(method,params,sessionId);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...rect});
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...rect,button:'left',clickCount:1});
  const states=[];
  for(const [key,code] of [['Home',36],['End',35]]){
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code,modifiers:2});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code,modifiers:2});
    await new Promise(resolve=>setTimeout(resolve,50));
    states.push(await evaluate(`(()=>{const c=window.__nvActiveHtmlEditorContext,s=window.getSelection(),r=c.selection.getRange();return {key:${JSON.stringify(key)},anchor:s.anchorNode?.nodeName,parent:s.anchorNode?.parentElement?.localName,offset:s.anchorOffset,owned:!!r,ownedAtRoot:r?.startContainer===c.editorElement}})()`));
  }
  if(states.some(s=>!s.owned))throw Error('native boundary caret was not captured: '+JSON.stringify(states));
  return states;
}
