// Nodevision/scripts/p7-block-workspace-checks.mjs
// Exercises block splitting and editor history in the disposable authenticated HTML workspace.
export async function checkBlockInsertion(evaluate) {
  return evaluate(`(async () => {
    const context = window.__nvActiveHtmlEditorContext;
    const root = context.editorElement;
    const { insertHtmlBlock } = await import('/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs');
    const check = (value, message) => { if (!value) throw Error(message); };
    const cases = [
      { name:'begin', html:'<p id="x">before after</p>', path:'p', offset:0 },
      { name:'middle', html:'<p id="x">before after</p>', path:'p', offset:7 },
      { name:'end', html:'<p id="x">before after</p>', path:'p', offset:12 },
      { name:'inline', html:'<p id="x">a <b id="bold"><i>before after</i></b> z</p>', path:'i', offset:7 },
      { name:'link', html:'<section><p id="x" class="authored" lang="en" style="color: red"><a id="link" class="link-style" href="#x">before after</a></p></section>', path:'a', offset:7 },
      { name:'cell', html:'<table><tbody><tr><td><p id="x">before after</p></td></tr></tbody></table>', path:'p', offset:7 },
      { name:'list', html:'<ul><li><p id="x">before after</p></li></ul>', path:'p', offset:7 },
    ];
    const results=[]; const warnings=[]; const warn=console.warn; console.warn=(...args)=>{warnings.push(args.map(String).join(' '));warn(...args)};
    for (const item of cases) {
      context.transactions.run('fixture', () => { root.innerHTML = item.html; });
      const node = root.querySelector(item.path).firstChild;
      const range = document.createRange(); range.setStart(node,item.offset); range.collapse(true);
      root.focus(); const selection=window.getSelection(); selection.removeAllRanges(); selection.addRange(range); context.selection.capture();
      const before=root.textContent, beforeHtml=root.innerHTML;
      check(insertHtmlBlock(root,'h2','Heading'),item.name+': insertion failed');
      const after=root.innerHTML;
      check(root.textContent===before+'Heading' || root.textContent.replace('Heading','')===before,item.name+': lost text');
      check(!root.querySelector('p h2,b h2,i h2,a h2'),item.name+': invalid nesting');
      const ids=[...root.querySelectorAll('[id]')].map(e=>e.id); check(new Set(ids).size===ids.length,item.name+': duplicate id');
      check(root.querySelector('#x'),item.name+': original ID lost');
      if(item.name==='link') {
        check(root.querySelectorAll('a[href="#x"].link-style').length===2, 'split link lost destination or class');
        check(root.querySelectorAll('p.authored[lang="en"]').length===2, 'split paragraph lost attributes');
        check(root.querySelectorAll('p[style*="color: red"]').length===2, 'split paragraph lost style');
        check(root.querySelector('#link') && root.querySelectorAll('#link').length===1, 'link identity changed');
      }
      check(window.getSelection().anchorNode && root.querySelector('h2').contains(window.getSelection().anchorNode),item.name+': caret misplaced');
      const inspection=root.__nvProgrammaticHistory.inspect?.();
      for (let cycle=0; cycle<3; cycle++) {
        check(document.execCommand('undo'),item.name+': undo failed: '+JSON.stringify({inspection,warnings}));
        check(root.innerHTML===beforeHtml,item.name+': undo did not restore content');
        check(document.execCommand('redo'),item.name+': redo failed');
        check(root.innerHTML===after,item.name+': redo did not restore insertion');
      }
      results.push({name:item.name,after});
    }
    context.transactions.run('fixture', () => { root.innerHTML='<p id="x"><b>alpha </b><i>beta</i> gamma</p><p id="y">other</p>'; });
    let range=document.createRange(); range.setStart(root.querySelector('b').firstChild,2);range.setEnd(root.querySelector('i').firstChild,2);
    root.focus();let selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);context.selection.capture();
    check(insertHtmlBlock(root,'h2','Heading'),'selected inline insertion failed');
    check(root.querySelector('h2')?.textContent==='pha be' && root.querySelector('#y')?.textContent==='other','inline selection replaced wrong content');
    check(document.execCommand('undo'),'selected inline undo failed');
    range=document.createRange();range.setStart(root.querySelector('b').firstChild,1);range.setEnd(root.querySelector('#y').firstChild,2);
    selection.removeAllRanges();selection.addRange(range);context.selection.capture();
    const beforeReject=root.innerHTML, historyBefore=root.__nvProgrammaticHistory.inspect();
    check(insertHtmlBlock(root,'h2','Heading')===false,'cross-block selection was not rejected');
    check(root.innerHTML===beforeReject && JSON.stringify(root.__nvProgrammaticHistory.inspect())===JSON.stringify(historyBefore),'rejection changed content or history');
    results.push({name:'selected-inline-and-rejected-cross-block',after:beforeReject});
    context.transactions.run('stale fixture',()=>{root.innerHTML='<p id="stale">before</p>'});
    const staleTrace=[];
    const traceSelection=stage=>{const native=window.getSelection(),r=native.rangeCount?native.getRangeAt(0):null;const stored=context.selection.getRange();staleTrace.push({stage,revision:context.transactions.revision,anchor:native.anchorNode?.nodeName,anchorConnected:native.anchorNode?.isConnected,focus:native.focusNode?.nodeName,anchorOffset:native.anchorOffset,focusOffset:native.focusOffset,start:r?.startContainer.nodeName,startOffset:r?.startOffset,end:r?.endContainer.nodeName,endOffset:r?.endOffset,stored:!!stored,originalConnected:root.contains(stale)});};
    const stale=root.querySelector('#stale').firstChild;range=document.createRange();range.setStart(stale,2);range.collapse(true);
    traceSelection('before selection');
    root.focus();selection.removeAllRanges();selection.addRange(range);context.selection.capture();
    traceSelection('selected before replacement');
    context.transactions.run('replace selected node',()=>{root.innerHTML='<p id="replacement">after</p>'});
    traceSelection('after replacement before command');
    const staleBefore=root.innerHTML, staleHistory=root.__nvProgrammaticHistory.inspect();
    check(insertHtmlBlock(root,'h2','Wrong')===false,'detached selection was not rejected');
    check(root.innerHTML===staleBefore && JSON.stringify(root.__nvProgrammaticHistory.inspect())===JSON.stringify(staleHistory),'detached selection changed content or history');
    const captures=[]; const oldCapture=context.selection.capture; context.selection.capture=(...args)=>{captures.push({args,stack:new Error().stack});return oldCapture(...args)};
    traceSelection('after rejected command');
    await new Promise(resolve=>setTimeout(resolve,50));
    context.selection.capture=oldCapture;
    const delayedResult=insertHtmlBlock(root,'h2','Wrong');
    check(delayedResult===false && !root.querySelector('h2'), 'delayed selectionchange revalidated detached selection: '+JSON.stringify({delayedResult,html:root.innerHTML,stored:!!context.selection.getRange(),captures}));
    root.focus();range=document.createRange();range.setStart(root,0);range.collapse(true);
    selection.removeAllRanges();selection.addRange(range);
    root.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
    check(insertHtmlBlock(root,'h2','Root heading'),'deliberate root caret was rejected');
    check(root.firstElementChild?.textContent==='Root heading' && root.querySelector('#replacement')?.textContent==='after','root insertion misplaced content');
    results.push({name:'detached-selection-rejected-and-root-accepted',trace:staleTrace});
    console.warn=warn;
    return results;
  })()`, true);
}
