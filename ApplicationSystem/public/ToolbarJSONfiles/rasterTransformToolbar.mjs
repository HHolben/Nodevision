// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/rasterTransformToolbar.mjs
// Mounts raster selection commands in the shared sub-toolbar and follows active editor ownership.
import { getActiveRasterSelection } from '../PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs';
export function initToolbarWidget(host) {
  if (!host) return;
  host.innerHTML = `<div data-raster-transform-toolbar style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
    <button data-tool="rectselect" title="Rectangle Select">Rectangle Select</button><button data-tool="ellipseselect" title="Ellipse Select (Shift for circle)">Ellipse Select</button><button data-tool="lassoselect" title="Lasso Select">Lasso Select</button>
    <label>Selection <select data-mode><option value="replace">Replace</option><option value="add">Add</option><option value="subtract">Subtract</option><option value="intersect">Intersect</option></select></label>
    <button data-action="transform">Transform</button><button data-action="grab" title="Grab (G)">Grab</button><button data-action="rotate" title="Rotate (R)">Rotate</button><button data-action="scale" title="Scale (S)">Scale</button><button data-action="copy">Copy</button><button data-action="cut">Cut</button><button data-action="paste">Paste</button><button data-action="duplicate">Duplicate</button><button data-action="delete">Delete</button><button data-action="invert">Invert Selection</button><button data-action="deselect">Deselect</button>
    <span data-transform-controls style="display:none;align-items:center;gap:4px;flex-wrap:wrap">
      <label>X <input data-value="x" type="number" step="1"></label><label>Y <input data-value="y" type="number" step="1"></label><label>W <input data-value="width" type="number" min="1" step="1"></label><label>H <input data-value="height" type="number" min="1" step="1"></label>
      <label>Scale X% <input data-value="scaleX" type="number" min="1" step="1"></label><label>Scale Y% <input data-value="scaleY" type="number" min="1" step="1"></label>
      <label>Rotate° <input data-value="rotation" type="number" step="1"></label><label>Skew X° <input data-value="skewX" type="number" min="-80" max="80"></label><label>Skew Y° <input data-value="skewY" type="number" min="-80" max="80"></label>
      <button data-action="flipX">Flip H</button><button data-action="flipY">Flip V</button><label><input data-smooth type="checkbox"> Smooth</label><button data-action="commit">Commit</button><button data-action="cancel">Cancel</button>
    </span><label data-jpeg-group title="Transparent areas are composited onto this color when saving JPEG">JPEG background <input data-jpeg-background type="color"></label><span data-status role="status"></span>
  </div>`;
  host.querySelectorAll('button').forEach(button => { button.type='button'; });
  host.querySelectorAll('input[type=number]').forEach(input => { input.style.width='54px'; });
  function refresh() {
    const context=getActiveRasterSelection(), state=context?.state();
    host.querySelectorAll('[data-tool]').forEach(button=>{const selected=state?.tool===button.dataset.tool;button.disabled=!state?.available||Boolean(state?.modal);button.setAttribute('aria-pressed',String(selected));button.style.background=selected?'#bfdbfe':'';button.style.outline=selected?'2px solid #2563eb':'';});
    const selection=Boolean(state?.hasSelection || state?.floating), active=Boolean(state?.tool);
    host.querySelectorAll('[data-action]').forEach(button=>{
      const action=button.dataset.action;
      button.disabled=(!active && !(['grab','rotate','scale'].includes(action)&&state?.available&&selection)) || (state?.modal&&!['commit','cancel'].includes(action)) || (['transform','grab','rotate','scale','copy','cut','duplicate','delete','deselect'].includes(action) && !selection) || (['grab','rotate','scale'].includes(action)&&state?.modal) || (action==='paste'&&!state?.hasClipboard) || (['commit','cancel','flipX','flipY'].includes(action)&&!state?.floating);
    });
    const mode=host.querySelector('[data-mode]');mode.disabled=!state?.available||Boolean(state?.modal); if(state)mode.value=state.mode;
    host.querySelector('[data-transform-controls]').style.display=state?.floating?'inline-flex':'none';
    host.querySelectorAll('[data-value],[data-smooth]').forEach(input=>{input.disabled=Boolean(state?.modal);});
    host.querySelector('[data-jpeg-group]').style.display=state?.isJpeg?'inline-flex':'none';
    host.querySelector('[data-jpeg-background]').disabled=!state?.available; if(state)host.querySelector('[data-jpeg-background]').value=state.jpegBackground;
    host.querySelector('[data-status]').textContent=state?.status || (state?'':'Open a raster editor');
    if(state?.floating) {
      const f=state.floating;
      host.querySelectorAll('[data-value]').forEach(input=>{if(document.activeElement===input)return;const key=input.dataset.value, n=key==='scaleX'?100*f.width/f.source.width:key==='scaleY'?100*f.height/f.source.height:f[key];input.value=String(Math.round(n*100)/100);});
      host.querySelector('[data-smooth]').checked=f.smooth;
    }
  }
  host.addEventListener('click',event=>{const context=getActiveRasterSelection(),button=event.target.closest('button');if(!context||!button||button.disabled)return;if(button.dataset.tool)context.selectTool(button.dataset.tool);if(button.dataset.action)context.action(button.dataset.action);});
  host.addEventListener('change',event=>{const context=getActiveRasterSelection(),target=event.target;if(!context)return;if(target.matches('[data-mode]'))context.setMode(target.value);if(target.matches('[data-jpeg-background]'))context.setBackground(target.value);if(target.dataset.value)context.value(target.dataset.value,Number(target.value));if(target.matches('[data-smooth]'))context.value('smooth',target.checked);});
  window.addEventListener('nv-raster-selection-changed',refresh);window.addEventListener('activePanelChanged',refresh);window.addEventListener('nv-draw-tool-changed',refresh);
  let disposed=false;
  const observer=new MutationObserver(()=>{if(!host.isConnected)dispose();});
  function dispose(){if(disposed)return;disposed=true;observer.disconnect();window.removeEventListener('nv-raster-selection-changed',refresh);window.removeEventListener('activePanelChanged',refresh);window.removeEventListener('nv-draw-tool-changed',refresh);}
  observer.observe(document.body,{childList:true,subtree:true});host.__nvCleanupRasterTransformWidget=dispose;
  refresh();
}
