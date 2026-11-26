// Nodevision/scripts/p7-reference-workspace-checks.mjs
// Exercises the configured References sub-toolbar in the disposable authenticated HTML editor.
export async function checkReferences({ call, sessionId, evaluate }) {
  const send=(method,params)=>call(method,params,sessionId);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const rect=selector=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  async function move(r){if(!r)throw Error('References pointer target missing');await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x+Math.min(25,r.w/2),y:r.y+r.h/2});await wait(100)}
  async function click(r){await move(r);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:r.x+Math.min(25,r.w/2),y:r.y+r.h/2,button:'left',clickCount:1});await wait(200)}
  await click(await rect('#sample'));
  await move(await rect('#global-toolbar > [data-heading="Insert"] > button'));
  await click(await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="References"] > button'));
  await click(await rect('#sub-toolbar button[aria-label^="Footnote"]'));
  let result;
  for(let i=0;i<30;i++){
    await wait(100);
    result=await evaluate(`(()=>{const root=window.__nvActiveHtmlEditorContext.editorElement,a=root.querySelector('a[data-nv-reference="footnote"]'),note=root.querySelector('li[data-nv-note-kind="footnote"]');return {anchors:root.querySelectorAll('a[data-nv-reference="footnote"]').length,notes:root.querySelectorAll('li[data-nv-note-kind="footnote"]').length,href:a?.getAttribute('href'),id:note?.id,anchorIdentity:a?.getAttribute('data-nv-note-id'),noteIdentity:note?.getAttribute('data-nv-note-id')}})()`);
    if(result.anchors&&result.notes)break;
  }
  if(result.anchors!==1||result.notes!==1||result.href!=='#'+result.id||result.anchorIdentity!==result.noteIdentity)throw Error('Footnote relationship failed: '+JSON.stringify(result));
  const undone=await evaluate(`document.execCommand('undo')`);
  if(!undone || await evaluate(`window.__nvActiveHtmlEditorContext.editorElement.querySelectorAll('[data-nv-reference="footnote"]').length`)!==0)throw Error('Footnote undo failed');
  return {...result,undo:'removed footnote'};
}
