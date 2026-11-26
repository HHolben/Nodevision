// Nodevision/scripts/p7-composition-workspace-checks.mjs
// Exercises Chromium protocol composition in the disposable authenticated HTML editor.
export async function checkComposition({ call, sessionId, evaluate }) {
  const send = (method, params) => call(method, params, sessionId);
  await evaluate(`(()=>{
    const ctx=window.__nvActiveHtmlEditorContext,root=ctx.editorElement;
    ctx.transactions.run('composition fixture',()=>{root.innerHTML='<p id="composition">before after</p>'});
    const node=root.querySelector('p').firstChild,range=document.createRange();range.setStart(node,7);range.setEnd(node,12);
    root.focus();const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);ctx.selection.capture();
    window.__p7CompositionEvents=[];
    window.__p7CompositionListener=e=>window.__p7CompositionEvents.push({type:e.type,data:e.data});
    for(const type of ['compositionstart','compositionupdate','compositionend'])root.addEventListener(type,window.__p7CompositionListener);
  })()`);
  await send('Input.imeSetComposition',{text:'漢',selectionStart:1,selectionEnd:1});
  await send('Input.insertText',{text:'漢'});
  await new Promise(resolve=>setTimeout(resolve,100));
  const result=await evaluate(`(()=>({html:window.__nvActiveHtmlEditorContext.editorElement.innerHTML,events:window.__p7CompositionEvents}))()`);
  if(!result.html.includes('漢') || !result.events.some(e=>e.type==='compositionstart') || !result.events.some(e=>e.type==='compositionend')) throw Error('protocol composition did not complete: '+JSON.stringify(result));
  const history=await evaluate(`(()=>{const root=window.__nvActiveHtmlEditorContext.editorElement;const undo=document.execCommand('undo'),afterUndo=root.textContent,redo=document.execCommand('redo'),afterRedo=root.textContent;for(const type of ['compositionstart','compositionupdate','compositionend'])root.removeEventListener(type,window.__p7CompositionListener);return {undo,afterUndo,redo,afterRedo}})()`);
  if(!history.undo || history.afterUndo!=='before after' || !history.redo || history.afterRedo!=='before 漢') throw Error('composition history failed: '+JSON.stringify(history));
  return { ...result, history, method:'Chromium protocol; not an operating-system IME' };
}
