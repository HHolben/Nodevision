// Nodevision/scripts/p7-editor-isolation-checks.mjs
// Checks insertion ownership between retained HTML editor instances in the disposable workspace.
export async function checkEditorIsolation(evaluate) {
  return evaluate(`(async()=>{
    const assert=(ok,message)=>{if(!ok)throw Error(message)};
    const first=window.__p7HtmlTab, cell=first.contentElement.closest('.panel-cell');
    const a=first.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext;
    const original=a.getHTML();
    const second=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'fixture-b.html',allowDuplicateTab:true});
    let b;
    for(let i=0;i<200;i++){b=second.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext;if(b)break;await new Promise(r=>setTimeout(r,20))}
    assert(b,'second editor did not open'); b.activate();
    const {insertHtmlBlock}=await import('/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs');
    const root=b.editorElement, node=root.querySelector('#second').firstChild;
    const range=document.createRange();range.setStart(node,6);range.collapse(true);root.focus();
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);b.selection.capture();
    const beforeB=b.getHTML(), beforeHistory=a.editorElement.__nvProgrammaticHistory.inspect();
    assert(insertHtmlBlock(a.editorElement,'h2','Wrong')===false,'inactive editor accepted command');
    assert(a.getHTML()===original && b.getHTML()===beforeB,'inactive command changed a document');
    assert(JSON.stringify(a.editorElement.__nvProgrammaticHistory.inspect())===JSON.stringify(beforeHistory),'inactive command changed history');
    assert(insertHtmlBlock(root,'h2','Second heading'),'active editor rejected command');
    assert(b.getHTML().includes('Second heading') && a.getHTML()===original,'active insertion changed wrong editor');
    const tabs=await import('/panels/panelTabs.mjs');assert(tabs.closePanelTab(cell,first.tabId,{force:true}),'inactive editor did not close');
    assert(b.getHTML().includes('Second heading'),'closing inactive editor changed active content');
    assert(!a.editorElement.isConnected && a.selection.getRange()===null,'closed editor retained a live selection');
    assert(b.editorElement.isConnected && window.__nvActiveHtmlEditorContext===b,'closing inactive editor disrupted active context');
    return {inactiveRejected:true,activeInsertion:true,inactiveClose:true,closedSelectionReleased:true};
  })()`, true);
}
