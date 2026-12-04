// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionController.mjs
// Integrates selection masks, floating transformations, editor history and the shared raster clipboard.
import { createShapeMask, combineMasks, invertMask, maskBounds } from './RasterSelectionMask.mjs';
import { captureSelection, createFloating, drawFloating, renderFloating, transformedMask } from './RasterFloating.mjs';
import { createSelectionChrome } from './RasterSelectionChrome.mjs';
import { installSelectionGestures } from './RasterSelectionGestures.mjs';
import { transformBasis } from './RasterTransformGeometry.mjs';
import { createRasterModalTransform } from './RasterModalTransform.mjs';
import { matchesCommandShortcut, isShortcutTextTarget, hasBlockingModal } from '../../../../Commands/CommandShortcuts.mjs';
import { sessionActionAvailable } from '../../../../Sessions/SessionActionAvailability.mjs';
import { registerRasterSelection, getActiveRasterSelection, notifyRasterSelection } from './RasterSelectionContext.mjs';
let clipboard = null;
const tools = new Set(['rectselect','ellipseselect','lassoselect']);
export const isRasterSelectionTool = tool => tools.has(tool);
export function installRasterSelection({ wrapper, container, canvas, history, onChange, onUndo, onRedo, isAvailable = () => true, isOwner = () => true, onStatus, filePath = '' }) {
  let mask=null, floating=null, gestureTool=null, originalOpacity='', disposed=false, mode='replace', jpegBackground='#ffffff', lastStatus='';
  let context, modal;
  const owns=()=>canvas.isConnected && isAvailable() && isOwner() && getActiveRasterSelection()===context;
  const active=()=>owns() && isRasterSelectionTool(window.NodevisionState?.drawTool) ? window.NodevisionState.drawTool : null;
  const selectTool=()=>{if(active())return;window.NodevisionState.drawTool='rectselect';window.dispatchEvent(new CustomEvent('nv-draw-tool-changed',{detail:{tool:'rectselect'}}));};
  const chrome=createSelectionChrome(wrapper,container,canvas);
  const refresh=(status='')=>{ if(disposed)return; if(status){lastStatus=status;onStatus?.(status);} chrome.update(mask,floating,Boolean(active())); notifyRasterSelection(); };
  const updateMask=next=>{ mask=next && maskBounds(next,canvas.width,canvas.height) ? next : null; chrome.drawOutline(mask); refresh(); onChange?.(); };
  const reset=()=>{ if(floating) cancel(); updateMask(null); };
  const begin=gesture=>{ if(floating) cancel(); gestureTool=active(); drawGesture(gesture); };
  const drawGesture=gesture=>chrome.drawGesture(gesture,gestureTool);
  const finish=(gesture,canceled)=>{
    if(canceled){chrome.drawOutline(mask);refresh();return;}
    const next=createShapeMask(canvas.width,canvas.height,gestureTool,gesture.points,gesture.shift&&gestureTool==='ellipseselect');
    updateMask(mask ? combineMasks(mask,next,mode) : mode==='subtract'||mode==='intersect' ? null : next);
  };
  const startFloating=(source=null,pasted=false)=>{
    if(floating)return true;
    source=source || (mask && captureSelection(canvas,mask)); if(!source){refresh('Select pixels first');return false;}
    floating=createFloating(canvas,source,pasted); originalOpacity=canvas.style.opacity; canvas.style.opacity='0';
    chrome.preview.width=canvas.width;chrome.preview.height=canvas.height;renderFloating(chrome.preview,floating);refresh();return true;
  };
  const updateFloating=patch=>{ if(!floating)return;if(Math.abs(transformBasis({...floating,...patch}).det)<.01){refresh('Skew would collapse the selection');return;}Object.assign(floating,patch);renderFloating(chrome.preview,floating);refresh(); };
  const commit=()=>{
    if(!floating)return false;modal?.end();history.push(canvas);const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(chrome.preview,0,0);
    const result=transformedMask(canvas.width,canvas.height,floating);floating=null;canvas.style.opacity=originalOpacity;updateMask(result);refresh('Transform committed');return true;
  };
  const cancel=()=>{ if(!floating)return false;modal?.end();floating=null;canvas.style.opacity=originalOpacity;refresh('Transform canceled');return true; };
  modal=createRasterModalTransform({canvas,active,getFloating:()=>floating,beginFloating:startFloating,updateFloating,cancelFloating:cancel,report:refresh});
  const copy=()=>{
    let capture;
    if(floating){const temp=document.createElement('canvas');temp.width=canvas.width;temp.height=canvas.height;drawFloating(temp.getContext('2d'),floating);capture=captureSelection(temp,transformedMask(canvas.width,canvas.height,floating));}
    else capture=mask && captureSelection(canvas,mask);
    if(!capture){refresh('Select pixels first');return false;}
    clipboard={...capture,data:new Uint8ClampedArray(capture.data),mask:new Uint8Array(capture.mask)};
    if(navigator.clipboard?.write && typeof ClipboardItem==='function') {
      const temp=document.createElement('canvas');temp.width=capture.width;temp.height=capture.height;temp.getContext('2d').putImageData(new ImageData(capture.data,capture.width,capture.height),0,0);
      temp.toBlob(blob=>{if(blob)navigator.clipboard.write([new ClipboardItem({'image/png':blob})]).catch(()=>{});},'image/png');
    }
    refresh('Copied within Nodevision; system clipboard depends on browser permission');return true;
  };
  const remove=()=>{
    if(floating)cancel();if(!mask)return false;history.push(canvas);const ctx=canvas.getContext('2d'), bounds=maskBounds(mask,canvas.width,canvas.height);
    const image=ctx.getImageData(bounds.x,bounds.y,bounds.width,bounds.height);
    for(let y=0;y<bounds.height;y++)for(let x=0;x<bounds.width;x++)if(mask[(y+bounds.y)*canvas.width+x+bounds.x])image.data.fill(0,(y*bounds.width+x)*4,(y*bounds.width+x+1)*4);
    ctx.putImageData(image,bounds.x,bounds.y);updateMask(null);refresh('Selection deleted');return true;
  };
  const paste=()=>{
    if(!clipboard){refresh('No Nodevision image on clipboard');return false;} if(floating)cancel();
    const source={...clipboard,x:Math.min(12,Math.max(0,canvas.width-clipboard.width)),y:Math.min(12,Math.max(0,canvas.height-clipboard.height))};
    return startFloating(source,true);
  };
  function action(name){
    if(['grab','rotate','scale'].includes(name))return modal.start(name);
    if(name==='confirm')name='commit';if(name==='axisX'||name==='axisY')return modal.axis(name.at(-1).toLowerCase());
    if(name==='transform')return startFloating();else if(name==='commit')return commit();else if(name==='cancel')return cancel();
    else if(name==='copy')copy();else if(name==='delete')remove();else if(name==='cut'){if(copy())remove();}
    else if(name==='paste')paste();else if(name==='duplicate'){if(copy())paste();}
    else if(name==='deselect')reset();else if(name==='invert'){if(floating)commit();updateMask(invertMask(mask||new Uint8Array(canvas.width*canvas.height)));}
    else if(name==='flipX'||name==='flipY'){if(startFloating())updateFloating({[name]:!floating[name]});}
  }
  function value(name, input){ if(!floating||typeof input==='number'&&!Number.isFinite(input))return;
    if(name==='scaleX'){name='width';input=floating.source.width*input/100;}else if(name==='scaleY'){name='height';input=floating.source.height*input/100;}
    if(name==='width'||name==='height')input=Math.max(1,Math.min(32768,input)); if(name==='skewX'||name==='skewY')input=Math.max(-80,Math.min(80,input));updateFloating({[name]:input}); }
  const gestureDispose=installSelectionGestures({canvas,chrome,active,getFloating:()=>floating,getModal:()=>modal.kind,begin,change:drawGesture,finish,updateFloating});
  const key=event=>{
    if(!owns()||event.defaultPrevented||isShortcutTextTarget(event.target)||isShortcutTextTarget(document.activeElement))return;
    const primary=event.ctrlKey||event.metaKey, k=event.key.toLowerCase();let handled=true;
    if(!active() && primary && k==='a')selectTool();
    const command=['grab','rotate','scale'].find(name=>matchesCommandShortcut(event,'transform.'+name));
    const dialog=hasBlockingModal();
    const commandAllowed=Boolean(command&&!modal.kind&&!dialog&&(mask||floating)&&sessionActionAvailable('command:transform.'+command));
    if(!active()&&mask&&commandAllowed)selectTool();
    if(!active())return;
    if(modal.kind){const axis=['x','y'].find(name=>matchesCommandShortcut(event,'transform.axis'+name.toUpperCase()));if(axis&&modal.axis(axis)){event.preventDefault();event.stopImmediatePropagation();return;}}
    if(modal.kind&&(['grab','rotate','scale'].some(name=>matchesCommandShortcut(event,'transform.'+name))||['Delete','Backspace'].includes(event.key)||primary&&['a','c','d','v','x'].includes(k))){event.preventDefault();event.stopImmediatePropagation();return;}
    if(!modal.kind&&!primary&&!event.altKey&&!dialog){
      if(commandAllowed&&modal.start(command)){event.preventDefault();event.stopImmediatePropagation();return;}
    }
    if(primary&&k==='z'){if(floating)cancel();else if(event.shiftKey)onRedo();else onUndo();}
    else if(primary&&k==='y'){if(floating)cancel();else onRedo();}
    else if(primary&&k==='a'){if(floating)commit();updateMask(new Uint8Array(canvas.width*canvas.height).fill(1));}
    else if(primary&&k==='d')reset();else if(primary&&k==='c')copy();else if(primary&&k==='x'){if(copy())remove();}
    else if(primary&&k==='v')handled=false;else if(event.key==='Delete'||event.key==='Backspace')remove();
    else if(event.key==='Escape'){if(!cancel())reset();}else if(event.key==='Enter'){if(!commit())startFloating();}else handled=false;
    if(handled){event.preventDefault();event.stopImmediatePropagation();}
  };
  const pasteEvent=event=>{
    if(!active()||isShortcutTextTarget(event.target)||isShortcutTextTarget(document.activeElement))return;
    if(modal.kind){event.preventDefault();event.stopImmediatePropagation();return;}
    const item=Array.from(event.clipboardData?.items||[]).find(entry=>entry.type.startsWith('image/'));
    if(!item && !clipboard)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!item){paste();return;}
    const blob=item.getAsFile();if(!blob){paste();return;}
    createImageBitmap(blob).then(bitmap=>{
      if(disposed||!owns()){bitmap.close();return;} const temp=document.createElement('canvas');temp.width=bitmap.width;temp.height=bitmap.height;
      const context=temp.getContext('2d');context.drawImage(bitmap,0,0);bitmap.close();const image=context.getImageData(0,0,temp.width,temp.height);
      const selected=new Uint8Array(temp.width*temp.height);for(let i=0;i<selected.length;i++)selected[i]=image.data[i*4+3]?1:0;
      clipboard={width:temp.width,height:temp.height,data:image.data,mask:selected};paste();
    }).catch(()=>{if(!owns())return;if(clipboard)paste();else refresh('Unable to read clipboard image');});
  };
  context={
    state:()=>({available:owns(),tool:active(),mode,modal:modal.kind,hasSelection:!!mask,floating,hasClipboard:!!clipboard,status:lastStatus,jpegBackground,isJpeg:/\.jpe?g$/i.test(filePath)}),
    selectTool(tool){if(!owns()||!isRasterSelectionTool(tool))return;window.NodevisionState.drawTool=tool;window.dispatchEvent(new CustomEvent('nv-draw-tool-changed',{detail:{tool}}));},
    setMode(next){if(owns()&&['replace','add','subtract','intersect'].includes(next)){mode=next;refresh();}},
    setBackground(next){if(owns()&&/^#[0-9a-f]{6}$/i.test(next)){jpegBackground=next;refresh();}},
    action(name){if(!owns())return false;const transform=['grab','rotate','scale'].includes(name);if(transform&&!sessionActionAvailable('command:transform.'+name))return false;if(transform&&mask&&!active())selectTool();if(!active())return false;return action(name);},
    value(name,input){if(owns()&&active())value(name,input);}
  };
  const unregister=registerRasterSelection(wrapper,context);
  const layout=()=>{if(owns()&&!active()&&floating)cancel();refresh();};window.addEventListener('keydown',key,true);window.addEventListener('paste',pasteEvent,true);window.addEventListener('nv-draw-tool-changed',layout);window.addEventListener('resize',layout);window.addEventListener('activePanelChanged',layout);container.addEventListener('scroll',layout);
  return { reset, commit, cancel, refresh, bounds:()=>mask&&maskBounds(mask,canvas.width,canvas.height), jpegBackground:()=>jpegBackground,
    dispose(){cancel();disposed=true;unregister();modal.dispose();gestureDispose();window.removeEventListener('keydown',key,true);window.removeEventListener('paste',pasteEvent,true);window.removeEventListener('nv-draw-tool-changed',layout);window.removeEventListener('resize',layout);window.removeEventListener('activePanelChanged',layout);container.removeEventListener('scroll',layout);chrome.dispose();} };
}
