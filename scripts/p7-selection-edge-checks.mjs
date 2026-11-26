// Nodevision/scripts/p7-selection-edge-checks.mjs
// Exercises moved selection endpoints and noneditable containers in the disposable HTML workspace.
export async function checkSelectionEdges(evaluate) {
  return evaluate(`(async()=>{
    const ctx=window.__nvActiveHtmlEditorContext, root=ctx.editorElement;
    const {insertHtmlBlock}=await import('/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs');
    const assert=(value,message)=>{if(!value)throw Error(message)};
    ctx.transactions.run('edge fixture',()=>{root.innerHTML='<p id="a"><span id="moving">alpha</span></p><p id="b">beta</p>'});
    const text=root.querySelector('#moving').firstChild, select=window.getSelection(), range=document.createRange();
    range.setStart(text,2);range.collapse(true);root.focus();select.removeAllRanges();select.addRange(range);ctx.selection.capture();
    ctx.transactions.run('move selected node',()=>root.querySelector('#b').appendChild(root.querySelector('#moving')));
    const before=root.innerHTML, history=root.__nvProgrammaticHistory.inspect(), dirty=ctx.isDirty;
    const result=insertHtmlBlock(root,'h2','Wrong');
    assert(result===false && root.innerHTML===before && JSON.stringify(root.__nvProgrammaticHistory.inspect())===JSON.stringify(history) && ctx.isDirty===dirty,
      'moved connected endpoint accepted: '+JSON.stringify({result,html:root.innerHTML,anchor:select.anchorNode?.nodeName,originalConnected:text.isConnected}));
    ctx.transactions.run('noneditable fixture',()=>{root.innerHTML='<div contenteditable="false" id="locked">locked</div><p>outside</p>'});
    const locked=root.querySelector('#locked').firstChild, lockedRange=document.createRange();lockedRange.setStart(locked,3);lockedRange.collapse(true);
    root.focus();select.removeAllRanges();select.addRange(lockedRange);ctx.selection.capture();
    const beforeLocked=root.innerHTML, lockedHistory=root.__nvProgrammaticHistory.inspect(), lockedDirty=ctx.isDirty;
    const blocked=insertHtmlBlock(root,'h2','Wrong');
    assert(blocked===false && root.innerHTML===beforeLocked && JSON.stringify(root.__nvProgrammaticHistory.inspect())===JSON.stringify(lockedHistory) && ctx.isDirty===lockedDirty,
      'noneditable content accepted: '+JSON.stringify({blocked,html:root.innerHTML}));
    return {movedConnectedEndpoint:'rejected',noneditable:'rejected'};
  })()`,true);
}
