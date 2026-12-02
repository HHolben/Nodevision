// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionChrome.mjs
// Builds the raster selection controls and overlays, positioned in the scrolling canvas coordinate system.
export function createSelectionChrome(wrapper, container, canvas, callbacks) {
  const toolbar = document.createElement('div'); toolbar.dataset.rasterSelectionControls = '';
  toolbar.style.cssText = 'display:none;align-items:center;gap:4px;flex-wrap:wrap;font:12px sans-serif;padding:4px;background:#eee';
  toolbar.innerHTML = `<label>Selection <select data-mode><option value="replace">Replace</option><option value="add">Add</option><option value="subtract">Subtract</option><option value="intersect">Intersect</option></select></label>
  <button type="button" data-action="transform">Transform</button><button type="button" data-action="copy">Copy</button><button type="button" data-action="cut">Cut</button><button type="button" data-action="paste">Paste</button><button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Delete</button><button type="button" data-action="invert">Invert</button><button type="button" data-action="deselect">Deselect</button>
  <span data-transform-controls style="display:none;align-items:center;gap:4px;flex-wrap:wrap">
  <label>X <input data-value="x" type="number" step="1"></label><label>Y <input data-value="y" type="number" step="1"></label><label>W <input data-value="width" type="number" min="1" step="1"></label><label>H <input data-value="height" type="number" min="1" step="1"></label>
  <label>Scale X% <input data-value="scaleX" type="number" min="1" step="1"></label><label>Scale Y% <input data-value="scaleY" type="number" min="1" step="1"></label>
  <label>Rotate° <input data-value="rotation" type="number" step="1"></label><label>Skew X° <input data-value="skewX" type="number" min="-80" max="80"></label><label>Skew Y° <input data-value="skewY" type="number" min="-80" max="80"></label>
  <button type="button" data-action="flipX">Flip H</button><button type="button" data-action="flipY">Flip V</button><label><input data-smooth type="checkbox"> Smooth</label><button type="button" data-action="commit">Commit</button><button type="button" data-action="cancel">Cancel</button></span>
  <label title="Transparent areas are composited onto this color when saving JPEG">JPEG background <input data-jpeg-background type="color" value="#ffffff"></label><span data-status role="status"></span>`;
  toolbar.querySelectorAll('input[type=number]').forEach(input => { input.style.width = '54px'; });
  wrapper.insertBefore(toolbar, wrapper.firstChild);
  const preview = document.createElement('canvas'), outline = document.createElement('canvas'), box = document.createElement('div');
  preview.dataset.rasterTransformPreview = ''; outline.dataset.rasterSelectionOutline = ''; box.dataset.rasterTransformBox = '';
  for (const node of [preview, outline]) node.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;display:none';
  preview.style.zIndex = '12'; outline.style.zIndex = '14'; box.style.cssText = 'position:absolute;display:none;border:1px solid #2684ff;box-sizing:border-box;z-index:18;cursor:move;touch-action:none';
  for (const handle of ['nw','n','ne','e','se','s','sw','w','rotate']) {
    const el = document.createElement('div'); el.dataset.rasterHandle = handle;
    const positions = {nw:['0%','0%'],n:['50%','0%'],ne:['100%','0%'],e:['100%','50%'],se:['100%','100%'],s:['50%','100%'],sw:['0%','100%'],w:['0%','50%'],rotate:['50%','-24px']};
    Object.assign(el.style,{position:'absolute',left:positions[handle][0],top:positions[handle][1],width:'10px',height:'10px',transform:'translate(-50%,-50%)',background:handle==='rotate'?'#ffdb40':'white',border:'1px solid #2684ff',borderRadius:handle==='rotate'?'50%':'1px',cursor:handle==='rotate'?'crosshair':'nwse-resize'}); box.append(el);
  }
  const pivot = document.createElement('span'); pivot.textContent = '+'; pivot.title = 'Transformation pivot'; pivot.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#2684ff;pointer-events:none'; box.append(pivot);
  container.append(preview, outline, box);
  toolbar.addEventListener('click', event => { const action = event.target.closest('[data-action]')?.dataset.action; if (action) callbacks.action(action); });
  toolbar.addEventListener('change', event => {
    if (event.target.dataset.value) callbacks.value(event.target.dataset.value, Number(event.target.value));
    if (event.target.matches('[data-smooth]')) callbacks.value('smooth',event.target.checked);
  });
  const updatePosition = () => {
    const image = canvas.getBoundingClientRect(), outer = container.getBoundingClientRect();
    return { left:image.left-outer.left+container.scrollLeft, top:image.top-outer.top+container.scrollTop, sx:image.width/canvas.width, sy:image.height/canvas.height, width:image.width, height:image.height };
  };
  function update(mask, floating, active, status = '') {
    toolbar.style.display = active ? 'flex' : 'none'; toolbar.querySelector('[data-transform-controls]').style.display = floating ? 'inline-flex' : 'none';
    if (status) toolbar.querySelector('[data-status]').textContent = status;
    const p = updatePosition();
    for (const node of [preview,outline]) Object.assign(node.style,{left:`${p.left}px`,top:`${p.top}px`,width:`${p.width}px`,height:`${p.height}px`});
    preview.style.display = floating ? 'block' : 'none'; outline.style.display = mask && !floating && active ? 'block' : 'none';
    box.style.display = floating && active ? 'block' : 'none';
    if (floating) {
      Object.assign(box.style,{left:`${p.left+floating.x*p.sx}px`,top:`${p.top+floating.y*p.sy}px`,width:`${floating.width*p.sx}px`,height:`${floating.height*p.sy}px`,transform:`rotate(${floating.rotation}deg) skew(${floating.skewX}deg, ${floating.skewY}deg)`});
      for (const input of toolbar.querySelectorAll('[data-value]')) if (document.activeElement !== input) {
        const key = input.dataset.value, number = key === 'scaleX' ? 100 * floating.width / floating.source.width : key === 'scaleY' ? 100 * floating.height / floating.source.height : floating[key];
        input.value = String(Math.round(number * 100) / 100);
      }
      toolbar.querySelector('[data-smooth]').checked = floating.smooth;
    }
  }
  function drawOutline(mask) {
    outline.width=canvas.width; outline.height=canvas.height; if (!mask) return;
    const ctx=outline.getContext('2d'), image=ctx.createImageData(canvas.width,canvas.height), w=canvas.width,h=canvas.height;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){const i=y*w+x;if(!mask[i])continue;
      if(x===0||y===0||x===w-1||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w]) { const c=((x+y)>>2)%2?255:0; image.data.set([c,c,c,255],i*4); }}
    ctx.putImageData(image,0,0);
  }
  return { toolbar, preview, outline, box, update, drawOutline, mode:()=>toolbar.querySelector('[data-mode]').value,
    jpegBackground:()=>toolbar.querySelector('[data-jpeg-background]').value, dispose:()=>{toolbar.remove();preview.remove();outline.remove();box.remove();} };
}
