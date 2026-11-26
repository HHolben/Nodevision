// Nodevision/scripts/p7-block-performance-checks.mjs
// Samples HTML block insertion, history and serialization in a disposable workspace document.
export async function measureBlockInsertion(evaluate) {
  return evaluate(`(async()=>{
    const context=window.__nvActiveHtmlEditorContext, root=context.editorElement;
    const {insertHtmlBlock}=await import('/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs');
    const results=[];
    const sizes=window.__p7ReversePerformance?[20000,5000,1000]:[1000,5000,20000];
    for(const words of sizes){
      const paragraphs=words/100, text=Array(100).fill('word').join(' ');
      context.transactions.run('performance fixture',()=>{root.innerHTML=Array(paragraphs).fill('<p><b>'+text+'</b></p>').join('')});
      const indices=[0,Math.floor(paragraphs/2),paragraphs-1];
      if(window.__p7ReversePerformance)indices.reverse();
      for(const index of indices){
        const node=root.querySelectorAll('p')[index].querySelector('b').firstChild;
        const range=document.createRange();range.setStart(node,Math.floor(node.length/2));range.collapse(true);
        root.focus();const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        let start=performance.now();context.selection.capture();const selectionMs=performance.now()-start;
        start=performance.now();if(!insertHtmlBlock(root,'h2','Heading'))throw Error('performance insertion failed');const insertionMs=performance.now()-start;
        start=performance.now();if(!document.execCommand('undo'))throw Error('performance undo failed');const undoMs=performance.now()-start;
        start=performance.now();if(!document.execCommand('redo'))throw Error('performance redo failed');const redoMs=performance.now()-start;
        start=performance.now();context.getHTML();const serializationMs=performance.now()-start;
        results.push({words,index,selectionMs,insertionMs,undoMs,redoMs,serializationMs});
        if(!document.execCommand('undo'))throw Error('performance reset failed');
      }
    }
    return results;
  })()`, true);
}
