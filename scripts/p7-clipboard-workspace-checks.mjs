// Nodevision/scripts/p7-clipboard-workspace-checks.mjs
// Uses Chromium's clipboard and keyboard input in the disposable HTML workspace.
export async function checkClipboard({ call, sessionId, evaluate }) {
  const origin = await evaluate('location.origin');
  await call('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  const send = (method, params) => call(method, params, sessionId);
  const key = async (name, code) => {
    const data = { key: name, code: `Key${name.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: 2 };
    await send('Input.dispatchKeyEvent', { type:'keyDown', ...data });
    await send('Input.dispatchKeyEvent', { type:'keyUp', ...data });
    await new Promise(resolve => setTimeout(resolve, 100));
  };
  const setup = await evaluate(`(()=>{
    const ctx=window.__nvActiveHtmlEditorContext,root=ctx.editorElement;
    ctx.transactions.run('clipboard fixture',()=>{root.innerHTML='<p id="clipboard">alpha beta <a href="#clipboard">link</a></p>'});
    root.focus();const node=root.querySelector('#clipboard').firstChild,s=window.getSelection();
    s.setBaseAndExtent(node,0,node,5);ctx.selection.capture();return s.toString();
  })()`);
  if (setup !== 'alpha') throw Error('clipboard selection setup failed');
  await key('c',67);
  const copied = await evaluate(`navigator.clipboard.readText()`, true);
  if (copied !== 'alpha') throw Error('browser copy did not populate clipboard: '+copied);
  await key('x',88);
  const cut = await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.textContent`);
  if (cut.replaceAll('\u00a0', ' ') !== ' beta link') throw Error('browser cut changed unexpected content: '+cut);
  await key('v',86);
  const pasted = await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.textContent`);
  if (pasted.replaceAll('\u00a0', ' ') !== 'alpha beta link') throw Error('browser plain paste failed: '+pasted);
  const undone = await evaluate(`document.execCommand('undo')`);
  if (!undone || (await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.textContent`)).replaceAll('\u00a0', ' ') !== ' beta link') throw Error('paste undo failed');
  const redone = await evaluate(`document.execCommand('redo')`);
  if (!redone || (await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.textContent`)).replaceAll('\u00a0', ' ') !== 'alpha beta link') throw Error('paste redo failed');
  await evaluate(`(async()=>{await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob(['<em>formatted</em>'],{type:'text/html'}),'text/plain':new Blob(['formatted'],{type:'text/plain'})})])})()`, true);
  await key('v',86);
  const result = await evaluate(`(()=>{const r=window.__nvActiveHtmlEditorContext.editorElement;return {html:r.innerHTML,text:r.textContent,ids:[...r.querySelectorAll('[id]')].map(n=>n.id),href:r.querySelector('a')?.getAttribute('href')}})()`);
  if (!/<em(?:\s[^>]*)?>formatted<\/em>/.test(result.html) || result.href !== '#clipboard' || result.ids.filter(id=>id==='clipboard').length!==1) throw Error('formatted paste failed: '+JSON.stringify(result));
  await evaluate(`navigator.clipboard.writeText('replacement')`,true);
  await evaluate(`(()=>{const ctx=window.__nvActiveHtmlEditorContext,root=ctx.editorElement;const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){const i=node.data.indexOf('beta');if(i>=0){const s=window.getSelection();root.focus();s.setBaseAndExtent(node,i,node,i+4);ctx.selection.capture();return}}throw Error('beta text missing')})()`);
  await key('v',86);
  const replaced=await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.textContent`);
  if (!replaced.includes('replacement') || replaced.includes('beta')) throw Error('paste did not replace selected text: '+replaced);
  const serialized=await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
  await key('s',83);
  let saved='';
  for(let i=0;i<30;i++){await new Promise(resolve=>setTimeout(resolve,100));saved=await evaluate(`fetch('/Notebook/fixture.html?check='+Date.now(),{cache:'no-store'}).then(r=>r.text())`,true);if(saved===serialized)break;}
  if(saved!==serialized)throw Error('clipboard edits not persisted');
  const reopened=await evaluate(`(async()=>{const t=window.__p7HtmlTab,cell=t.contentElement.closest('.panel-cell');const tabs=await import('/panels/panelTabs.mjs');if(!tabs.closePanelTab(cell,t.tabId,{force:true}))throw Error('clipboard editor did not close');const next=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'fixture.html'});for(let i=0;i<200;i++){const ctx=next.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext;if(ctx){window.__p7HtmlTab=next;return ctx.getHTML()}await new Promise(r=>setTimeout(r,20))}throw Error('clipboard file did not reopen')})()`,true);
  if(reopened!==serialized)throw Error('clipboard structure changed after reopen');
  return { copied, cut, pasted, replaced, formatted:result, history:'plain paste undo and redo', persistence:'saved and reopened' };
}
