// Nodevision/scripts/p7-toolbar-workspace-interactions.mjs
// Drives the real workspace toolbar with Chromium pointer input and records menu geometry.
import { mkdir, writeFile } from 'node:fs/promises';
import { checkBlockInsertion } from './p7-block-workspace-checks.mjs';
import { checkEditorIsolation } from './p7-editor-isolation-checks.mjs';
import { measureBlockInsertion } from './p7-block-performance-checks.mjs';
import { checkSelectionEdges } from './p7-selection-edge-checks.mjs';
import { checkSelectionDirection } from './p7-selection-direction-checks.mjs';
import { checkClipboard } from './p7-clipboard-workspace-checks.mjs';
import { checkComposition } from './p7-composition-workspace-checks.mjs';
import { checkPointerIsolation } from './p7-pointer-isolation-checks.mjs';
import { checkCaretBoundaries } from './p7-caret-workspace-checks.mjs';
import { checkReferences } from './p7-reference-workspace-checks.mjs';

export async function run({ call, evaluate, sessionId }) {
  const send = (method, params = {}) => call(method, params, sessionId);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rect = selector => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}})()`);
  const move = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(100); };
  const click = async r => { await move(r.x + r.width / 2, r.y + r.height / 2); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x + r.width / 2, y: r.y + r.height / 2, button: 'left', clickCount: 1 }); };
  const assert = (value, label) => { if (!value) throw Error(label); };
  const results = [];
  const trace = [];
  async function snapshot(stage) {
    trace.push(await evaluate(`(()=>{const root=document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.editorElement;const selection=window.getSelection();const range=selection.rangeCount?selection.getRangeAt(0):null;return {stage:${JSON.stringify(stage)},html:root.innerHTML,serialized:document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML(),selection:selection.toString(),start:range?.startContainer.parentElement?.outerHTML.slice(0,300),offset:range?.startOffset,collapsed:range?.collapsed}})()`));
  }
  await snapshot('initial');
  await mkdir('docs/toolbar-hierarchy-workspace', { recursive: true });
  for (const [width, height] of [[1600,900], [1200,900], [800,600], [480,600]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(150);
    const main = await rect('#global-toolbar > [data-heading="Insert"] > button');
    assert(main, 'Insert heading unavailable in HTML editor');
    await move(main.x + main.width / 2, main.y + main.height / 2);
    const text = await rect('#global-toolbar > [data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button');
    assert(text, 'Insert Text is not a direct Insert child');
    await move(text.x + text.width / 2, text.y + text.height / 2);
    const nested = await rect('[data-heading="Insert Text"] > .toolbar-dropdown-panel');
    assert(nested && nested.width > 0 && nested.right <= width && nested.bottom <= height, 'Nested menu outside viewport');
    await move(nested.x + 15, nested.y + 15);
    await sleep(500);
    assert(await evaluate(`getComputedStyle(document.querySelector('[data-heading="Insert Text"] > .toolbar-dropdown-panel')).display === 'block'`), 'submenu closed during pointer travel');
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`docs/toolbar-hierarchy-workspace/html-${width}x${height}.png`, Buffer.from(screenshot.data, 'base64'));
    results.push({ width, height, main, text, nested });
    await move(width - 2, height - 2); await sleep(600);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  const main = await rect('#global-toolbar > [data-heading="Insert"] > button');
  await move(main.x + 15, main.y + 10);
  const reference = await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="References"] > button');
  assert(reference, 'References missing');
  await click(reference); await sleep(150);
  assert(await evaluate(`document.querySelector('#sub-toolbar').childElementCount > 0`), 'References sub-toolbar unavailable');
  const referencesAction = await checkReferences({ call, sessionId, evaluate });
  const paragraph = await rect('#sample');
  assert(paragraph, 'fixture paragraph missing from editor');
  await click(paragraph);
  await snapshot('before h2');
  await move(main.x + 15, main.y + 10);
  const text = await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button');
  await move(text.x + 20, text.y + 10);
  const heading = await rect('[data-heading="Insert Text"] > .toolbar-dropdown-panel > [data-heading="h2"] > button');
  assert(heading, 'h2 command missing');
  const before = await evaluate(`document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  await click(heading); await sleep(200);
  const after = await evaluate(`document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  assert(after !== before && /<h2[\s>]/i.test(after), 'heading command did not modify HTML');
  await snapshot('after h2');
  assert(await evaluate(`!document.querySelector('#wysiwyg p h2, #wysiwyg b h2')`), 'heading nested in paragraph or bold');
  // A double-click creates a real browser selection; Bold replaces it with its configured insertion.
  const sample = await rect('#wysiwyg h2');
  const sx = sample.x + 25, sy = sample.y + sample.height / 2;
  await move(sx, sy);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: sx, y: sy, button: 'left', clickCount: 2 });
  const selected = await evaluate('window.getSelection().toString()');
  assert(selected.length > 0, 'double-click did not select text');
  async function textCommand(name) {
    await move(main.x + 15, main.y + 10);
    const parent = await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button');
    await move(parent.x + 20, parent.y + 10);
    const command = await rect(`[data-heading="Insert Text"] > .toolbar-dropdown-panel > [data-heading="${name}"] > button`);
    assert(command && command.height > 0, `${name} command unavailable`);
    await click(command); await sleep(250);
  }
  await snapshot('selected before Bold');
  await textCommand('Bold');
  const boldHtml = await evaluate(`document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  assert(/<b(?:\s[^>]*)?>bold text<\/b>/i.test(boldHtml), 'Bold insertion failed: ' + boldHtml + ' selected=' + selected);
  await snapshot('after Bold');
  await click(await rect('#wysiwyg h2 b'));
  await textCommand('paragraph');
  await snapshot('after paragraph');
  assert(await evaluate(`!document.querySelector('#wysiwyg p p, #wysiwyg b p, #wysiwyg h2 p')`), 'paragraph nested in invalid parent');
  const paragraphHtml = await evaluate(`document.querySelector('[data-nv-graphical-editor-root]').__nvHtmlEditorContext.getHTML()`);
  assert(paragraphHtml.includes('<p>Paragraph</p>'), 'paragraph insertion failed: ' + paragraphHtml);
  const liveStructure = await evaluate(`(()=>{const root=window.__nvActiveHtmlEditorContext.editorElement;const walk=n=>n.nodeType===3?['#text',n.nodeValue]:[n.localName,[...n.attributes].filter(a=>['id','href','src','alt','lang','class','style'].includes(a.name)||a.name.startsWith('data-')).filter(a=>!a.name.startsWith('data-nv-origin-')).map(a=>[a.name,a.name==='src'?(a.value.startsWith('/Notebook/')?a.value.slice(10):a.value):a.name==='class'?a.value.split(' ').filter(v=>v&&v!=='nv-html-text-style-target').join(' '):a.value]).filter(a=>a[1]!==''||a[0]!=='class').sort((a,b)=>a[0].localeCompare(b[0])),Array.from(n.childNodes).filter(c=>c.nodeType===1||c.nodeType===3).map(walk)];return Array.from(root.childNodes).filter(n=>n.nodeType===1||n.nodeType===3).map(walk)})()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
  let saved = '';
  for (let i = 0; i < 30; i++) {
    await sleep(100);
    saved = await evaluate(`fetch('/Notebook/fixture.html?check=' + Date.now(), {cache:'no-store'}).then(r => r.text())`, true);
    if (saved.includes('<p>Paragraph</p>') && saved.includes('<b>bold</b>') && saved.includes('<b> text</b>')) break;
  }
  assert(saved.includes('<p>Paragraph</p>') && saved.includes('<b>bold</b>') && saved.includes('<b> text</b>') && saved.includes('<h2'), 'saved file missing inserted content: ' + saved);
  const savedStructure = await evaluate(`(()=>{const body=new DOMParser().parseFromString(${JSON.stringify(saved)},'text/html').body;const walk=n=>n.nodeType===3?['#text',n.nodeValue]:[n.localName,[...n.attributes].filter(a=>['id','href','src','alt','lang','class','style'].includes(a.name)||a.name.startsWith('data-')).filter(a=>!a.name.startsWith('data-nv-origin-')).map(a=>[a.name,a.name==='src'?(a.value.startsWith('/Notebook/')?a.value.slice(10):a.value):a.name==='class'?a.value.split(' ').filter(v=>v&&v!=='nv-html-text-style-target').join(' '):a.value]).filter(a=>a[1]!==''||a[0]!=='class').sort((a,b)=>a[0].localeCompare(b[0])),Array.from(n.childNodes).filter(c=>c.nodeType===1||c.nodeType===3).map(walk)];return Array.from(body.childNodes).filter(n=>n.nodeType===1||n.nodeType===3).map(walk)})()`);
  assert(JSON.stringify(liveStructure) === JSON.stringify(savedStructure), 'saved HTML required structural repair or changed content');
  const reopened = await evaluate(`(async()=>{
    const tab=window.__p7HtmlTab, cell=tab.contentElement.closest('.panel-cell');
    const tabs=await import('/panels/panelTabs.mjs');
    if(!tabs.closePanelTab(cell,tab.tabId,{force:true})) throw Error('Unable to close editor');
    const next=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'fixture.html'});
    for(let i=0;i<200;i++){
      const context=next.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext;
      if(context) {window.__p7HtmlTab=next;return context.getHTML();}
      await new Promise(r=>setTimeout(r,20));
    }
    throw Error('Reopened editor did not load');
  })()`, true);
  assert(reopened.includes('<b>bold</b>') && reopened.includes('<b> text</b>') && reopened.includes('Paragraph') && reopened.includes('<h2'), 'reopened editor missing saved changes');
  const reopenedStructure = await evaluate(`(()=>{const root=window.__nvActiveHtmlEditorContext.editorElement;const walk=n=>n.nodeType===3?['#text',n.nodeValue]:[n.localName,[...n.attributes].filter(a=>['id','href','src','alt','lang','class','style'].includes(a.name)||a.name.startsWith('data-')).filter(a=>!a.name.startsWith('data-nv-origin-')).map(a=>[a.name,a.name==='src'?(a.value.startsWith('/Notebook/')?a.value.slice(10):a.value):a.name==='class'?a.value.split(' ').filter(v=>v&&v!=='nv-html-text-style-target').join(' '):a.value]).filter(a=>a[1]!==''||a[0]!=='class').sort((a,b)=>a[0].localeCompare(b[0])),Array.from(n.childNodes).filter(c=>c.nodeType===1||c.nodeType===3).map(walk)];return Array.from(root.childNodes).filter(n=>n.nodeType===1||n.nodeType===3).map(walk)})()`);
  assert(JSON.stringify(savedStructure) === JSON.stringify(reopenedStructure), 'reopening changed semantic structure');
  await click(await rect('#sample'));
  const reopenedBefore = await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
  await textCommand('h2');
  await textCommand('paragraph');
  const continued = await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
  assert(continued !== reopenedBefore, 'continued editing made no change');
  assert(await evaluate(`!document.querySelector('#wysiwyg p h2, #wysiwyg p p, #wysiwyg b p')`), 'continued editing produced invalid nesting');
  assert(await evaluate(`document.execCommand('undo') && document.execCommand('undo')`), 'continued editing undo failed');
  assert(await evaluate(`document.execCommand('redo') && document.execCommand('redo')`), 'continued editing redo failed');
  const redone = await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
  assert(redone === continued, 'continued editing redo changed content');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
  let secondSaved = '';
  for (let i = 0; i < 30; i++) {
    await sleep(100);
    secondSaved = await evaluate(`fetch('/Notebook/fixture.html?check=' + Date.now(), {cache:'no-store'}).then(r => r.text())`, true);
    if (secondSaved === redone) break;
  }
  assert(secondSaved === redone, 'second save did not persist the edited document');
  const twiceReopened = await evaluate(`(async()=>{
    const tab=window.__p7HtmlTab, cell=tab.contentElement.closest('.panel-cell');
    const tabs=await import('/panels/panelTabs.mjs');
    if(!tabs.closePanelTab(cell,tab.tabId,{force:true})) throw Error('Unable to close editor again');
    const next=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'fixture.html'});
    for(let i=0;i<200;i++){
      const context=next.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext;
      if(context){window.__p7HtmlTab=next;return context.getHTML();}
      await new Promise(r=>setTimeout(r,20));
    }
    throw Error('Second reopen did not load');
  })()`, true);
  assert(twiceReopened === redone, 'second reopen changed serialized document');
  await click(await rect('#sample'));
  const beforeTyping=await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
  await send('Input.insertText', { text: 'Typed marker' });
  await sleep(100);
  assert(await evaluate(`window.__nvActiveHtmlEditorContext.getHTML().includes('Typed marker')`), 'native typing failed');
  assert(await evaluate(`document.execCommand('undo')`), 'native typing undo failed');
  assert(await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`) === beforeTyping, 'native typing undo changed other content');
  assert(await evaluate(`document.execCommand('redo')`), 'native typing redo failed');
  assert(await evaluate(`window.__nvActiveHtmlEditorContext.getHTML().includes('Typed marker')`), 'native typing redo lost text');
  const nativeKeys=[];
  for (const [key,code,virtualCode,modifiers] of [['Backspace','Backspace',8,0],['Delete','Delete',46,0],['Enter','Enter',13,0],['Enter','Enter',13,8]]) {
    await click(await rect('#sample'));
    const initial=await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtualCode,modifiers,...(key==='Enter'?{text:'\r',unmodifiedText:'\r'}:{})});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtualCode,modifiers});
    await sleep(50);
    const changed=await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`);
    assert(initial!==changed, `${key} with modifiers ${modifiers} did not edit`);
    assert(await evaluate(`document.execCommand('undo')`), `${key} undo failed`);
    assert(await evaluate(`window.__nvActiveHtmlEditorContext.getHTML()`)===initial, `${key} undo failed to restore content`);
    nativeKeys.push({key,modifiers});
  }
  await move(main.x + 15, main.y + 10);
  const media = await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Media"] > button');
  assert(media, 'Media group missing');
  await move(media.x + 20, media.y + 10); await sleep(1200);
  const mediaControls = await evaluate(`document.querySelectorAll('#nv-insert-media-widget button').length`);
  assert(mediaControls > 0, 'Media widget did not initialize');
  const structuralCases = await checkBlockInsertion(evaluate);
  const selectionEdges = await checkSelectionEdges(evaluate);
  const selectionDirection = await checkSelectionDirection({ evaluate, call, sessionId });
  const clipboard = await checkClipboard({ call, sessionId, evaluate });
  const composition = await checkComposition({ call, sessionId, evaluate });
  const caretBoundaries = await checkCaretBoundaries({ call, sessionId, evaluate });
  if (process.env.NV_P7_REVERSE_PERF === '1') await evaluate('window.__p7ReversePerformance = true');
  const performance = await measureBlockInsertion(evaluate);
  const pointerIsolation = await checkPointerIsolation({ call, sessionId, evaluate });
  const isolation = await checkEditorIsolation(evaluate);
  return { referencesAction, caretBoundaries, pointerIsolation, composition, clipboard, nativeKeys, selectionDirection, selectionEdges, nativeTyping:'input, undo and redo passed', continuedEditing:'heading and paragraph with undo/redo, second save and reopen', performance, isolation, semanticPersistence:'live, saved and reopened trees matched', structuralCases, trace, results, references: 'opened', heading: 'h2 inserted', bold: 'inserted after selecting ' + selected, paragraph: 'inserted', saved: 'verified via server and reopened editor', mediaControls, mode: await evaluate('window.NodevisionState.currentMode') };
}
