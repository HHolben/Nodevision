// Nodevision/scripts/p7-selection-direction-checks.mjs
// Observes browser selection direction and Shift+Arrow behavior after editor bookmark restoration.
export async function checkSelectionDirection({ evaluate, call, sessionId }) {
  const initial = await evaluate(`(async()=>{
    const ctx=window.__nvActiveHtmlEditorContext,root=ctx.editorElement;
    ctx.transactions.run('direction fixture',()=>{root.innerHTML='<p>abcdef</p>'});
    const text=root.querySelector('p').firstChild, selection=window.getSelection();root.focus();
    selection.setBaseAndExtent(text,5,text,1);ctx.selection.capture();
    const before={anchor:selection.anchorOffset,focus:selection.focusOffset,text:selection.toString()};
    const bookmark=ctx.selection.bookmark();
    const {insertHtmlBlock}=await import('/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs');
    if(!insertHtmlBlock(root,'h2','Heading')||!document.execCommand('undo'))throw Error('direction history setup failed');
    const history={anchor:selection.anchorOffset,focus:selection.focusOffset,text:selection.toString()};
    if(history.anchor!==5||history.focus!==1)throw Error('undo did not restore backward selection: '+JSON.stringify(history));
    ctx.selection.restore(bookmark);
    return {before,history,after:{anchor:selection.anchorOffset,focus:selection.focusOffset,text:selection.toString()}};
  })()`, true);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37,modifiers:8},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37,modifiers:8},sessionId);
  const shifted = await evaluate(`(()=>{const s=window.getSelection();return {anchor:s.anchorOffset,focus:s.focusOffset,text:s.toString()}})()`);
  if (initial.after.anchor !== 5 || initial.after.focus !== 1 || shifted.anchor !== 5 || shifted.focus !== 0) {
    throw Error('Backward selection restoration changed keyboard behavior: ' + JSON.stringify({ ...initial, shifted }));
  }
  const spans = await evaluate(`(()=>{
    const ctx=window.__nvActiveHtmlEditorContext,root=ctx.editorElement;
    ctx.transactions.run('direction spans',()=>{root.innerHTML='<p><b>abc</b><i>def</i></p>'});
    const first=root.querySelector('b').firstChild,last=root.querySelector('i').firstChild,s=window.getSelection();
    const results=[];
    for(const backward of [false,true]) {
      root.focus();
      s.setBaseAndExtent(backward?last:first,backward?2:1,backward?first:last,backward?1:2);
      ctx.selection.capture();const saved=ctx.selection.bookmark();ctx.selection.restore(saved);
      const actual={backward,anchor:s.anchorNode.parentElement.localName,anchorOffset:s.anchorOffset,focus:s.focusNode.parentElement.localName,focusOffset:s.focusOffset,text:s.toString()};
      if(actual.anchor!==(backward?'i':'b')||actual.focus!==(backward?'b':'i')||actual.text!=='bcde')throw Error('inline selection restoration failed: '+JSON.stringify(actual));
      results.push(actual);
    }
    return results;
  })()`);
  return { ...initial, shifted, spans };
}
