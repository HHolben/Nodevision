// Nodevision/scripts/p7-pointer-isolation-checks.mjs
// Exercises retained HTML tab and toolbar ownership with Chromium pointer input.
export async function checkPointerIsolation({ call, sessionId, evaluate }) {
  const setup = await evaluate(`(async()=>{
    const a=window.__p7HtmlTab,cell=a.contentElement.closest('.panel-cell');
    const b=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'fixture-b.html',allowDuplicateTab:true});
    for(let i=0;i<200;i++){
      const context=b.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext;
      if(context){window.__p7PointerTabs={a,b,cell};return {a:a.tabId,b:b.tabId};}
      await new Promise(r=>setTimeout(r,20));
    }
    throw Error('second editor did not load');
  })()`,true);
  const send=(method,params)=>call(method,params,sessionId);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const rect=selector=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  async function move(r){if(!r)throw Error('pointer target missing');await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x+r.w/2,y:r.y+r.h/2});await wait(100)}
  async function click(r){await move(r);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:r.x+r.w/2,y:r.y+r.h/2,button:'left',clickCount:1});await wait(150)}
  const tab=id=>`.nv-panel-tab[data-nv-panel-tab-id="${id}"] .nv-panel-tab-label`;
  await click(await rect(tab(setup.a)));
  const beforeA=await evaluate(`window.__p7PointerTabs.a.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  await move(await rect('#global-toolbar > [data-heading="Insert"] > button'));
  if (!await evaluate(`getComputedStyle(document.querySelector('#global-toolbar > [data-heading="Insert"] > .toolbar-dropdown-panel')).display === 'block'`)) throw Error('Insert menu was not open before tab switch');
  await click(await rect(tab(setup.b)));
  const beforeB=await evaluate(`window.__p7PointerTabs.b.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  await evaluate(`document.querySelector('#second').scrollIntoView({block:'center'})`);
  const textTarget=await rect('#second');
  await click({ ...textTarget, w: Math.min(60, textTarget.w) });
  const routing=await evaluate(`(()=>{const t=window.__p7PointerTabs,a=t.a.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext,b=t.b.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext;const panel=document.querySelector('.editor-panel.active, .active-editor, [data-editor-active="true"], #editor-root');return {candidateInFirst:t.a.contentElement.contains(panel),candidateInSecond:t.b.contentElement.contains(panel),activeIsSecond:window.__nvActiveHtmlEditorContext===b,stored:!!b.selection.getRange(),targetRect:(()=>{const r=document.querySelector('#second').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,100)}})(),anchor:window.getSelection().anchorNode?.parentElement?.outerHTML.slice(0,180)}})()`);
  await move(await rect('#global-toolbar > [data-heading="Insert"] > button'));
  await move(await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button'));
  await click(await rect('[data-heading="Insert Text"] > .toolbar-dropdown-panel > [data-heading="h2"] > button'));
  await wait(700);
  const result=await evaluate(`(()=>{const t=window.__p7PointerTabs;return {a:t.a.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML(),b:t.b.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()}})()`);
  if(result.a!==beforeA || result.b===beforeB || !result.b.includes('<h2'))throw Error('pointer tab/menu targeted wrong editor: '+JSON.stringify({aChanged:result.a!==beforeA,bChanged:result.b!==beforeB,b:result.b,routing,context:await evaluate(`({mode:window.NodevisionState.currentMode,path:window.NodevisionState.activeEditorFilePath,selection:window.getSelection().toString()})`)}));
  await click(await rect(tab(setup.a)));
  if (!await evaluate(`window.__nvActiveHtmlEditorContext === window.__p7PointerTabs.a.contentElement.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext`)) throw Error('return to first editor failed');
  return {switchedWithMenuOpen:true,activeDocumentChanged:true,inactiveDocumentUnchanged:true,returnedToFirst:true};
}
