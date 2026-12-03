// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionChrome.mjs
// Draws pixel-coordinate selection paths as screen-width SVG strokes, separate from image pixels.
import { pixelBounds } from './RasterSelectionMask.mjs';
const ns = 'http://www.w3.org/2000/svg';
export function createSelectionChrome(wrapper, container, canvas) {
  const preview = document.createElement('canvas'), outline = document.createElementNS(ns, 'svg'), box = document.createElement('div');
  preview.dataset.rasterTransformPreview = ''; outline.dataset.rasterSelectionOutline = ''; box.dataset.rasterTransformBox = '';
  for (const node of [preview, outline]) node.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;display:none';
  preview.style.zIndex = '12'; outline.style.zIndex = '14'; outline.style.overflow = 'visible';
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#1687ff'); path.setAttribute('stroke-width', '1.5');
  path.setAttribute('stroke-dasharray', '4 3'); path.setAttribute('vector-effect', 'non-scaling-stroke');
  outline.append(path);
  box.style.cssText = 'position:absolute;display:none;outline:1px solid #2684ff;box-sizing:border-box;z-index:18;cursor:move;touch-action:none';
  for (const handle of ['nw','n','ne','e','se','s','sw','w','rotate']) {
    const el = document.createElement('div'); el.dataset.rasterHandle = handle;
    const positions = {nw:['0%','0%'],n:['50%','0%'],ne:['100%','0%'],e:['100%','50%'],se:['100%','100%'],s:['50%','100%'],sw:['0%','100%'],w:['0%','50%'],rotate:['50%','-24px']};
    Object.assign(el.style,{position:'absolute',left:positions[handle][0],top:positions[handle][1],width:'10px',height:'10px',transform:'translate(-50%,-50%)',background:handle==='rotate'?'#ffdb40':'white',border:'1px solid #2684ff',borderRadius:handle==='rotate'?'50%':'1px',cursor:handle==='rotate'?'crosshair':'nwse-resize'}); box.append(el);
  }
  const pivot = document.createElement('span'); pivot.textContent = '+'; pivot.title = 'Transformation pivot'; pivot.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#2684ff;pointer-events:none'; box.append(pivot);
  container.append(preview, outline, box);
  function update(mask, floating, active) {
    const image = canvas.getBoundingClientRect(), outer = container.getBoundingClientRect();
    const p = {left:image.left-outer.left+container.scrollLeft,top:image.top-outer.top+container.scrollTop,sx:image.width/canvas.width,sy:image.height/canvas.height,width:image.width,height:image.height};
    for (const node of [preview,outline]) Object.assign(node.style,{left:`${p.left}px`,top:`${p.top}px`,width:`${p.width}px`,height:`${p.height}px`});
    outline.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`); outline.setAttribute('preserveAspectRatio', 'none');
    preview.style.display = floating ? 'block' : 'none'; outline.style.display = mask && !floating && active ? 'block' : 'none';
    box.style.display = floating && active ? 'block' : 'none';
    if (floating) Object.assign(box.style,{left:`${p.left+floating.x*p.sx}px`,top:`${p.top+floating.y*p.sy}px`,width:`${floating.width*p.sx}px`,height:`${floating.height*p.sy}px`,transform:`rotate(${floating.rotation}deg) skew(${floating.skewX}deg, ${floating.skewY}deg)`});
  }
  function drawOutline(mask) {
    if (!mask) { path.setAttribute('d',''); return; }
    const w=canvas.width,h=canvas.height, segments=[];
    // Merge adjacent boundary edges to avoid one SVG segment per selected pixel.
    for(let y=0;y<=h;y++) { let start=-1; for(let x=0;x<=w;x++) {
      const edge=x<w && Boolean(y>0 && mask[(y-1)*w+x]) !== Boolean(y<h && mask[y*w+x]);
      if(edge && start<0) start=x; if(!edge && start>=0){segments.push(`M${start} ${y}H${x}`);start=-1;}
    }}
    for(let x=0;x<=w;x++) { let start=-1; for(let y=0;y<=h;y++) {
      const edge=y<h && Boolean(x>0 && mask[y*w+x-1]) !== Boolean(x<w && mask[y*w+x]);
      if(edge && start<0) start=y; if(!edge && start>=0){segments.push(`M${x} ${start}V${y}`);start=-1;}
    }}
    path.setAttribute('d',segments.join(''));
  }
  function drawGesture(gesture, tool) {
    const points=gesture.points, start=points[0], end=points.at(-1);
    if(tool==='lassoselect') path.setAttribute('d',points.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(''));
    else {
      const r=pixelBounds(start,end,canvas.width,canvas.height,gesture.shift&&tool==='ellipseselect');
      path.setAttribute('d',tool==='ellipseselect' ? `M${r.x} ${r.y+r.height/2}a${r.width/2} ${r.height/2} 0 1 0 ${r.width} 0a${r.width/2} ${r.height/2} 0 1 0 ${-r.width} 0` : `M${r.x} ${r.y}h${r.width}v${r.height}h${-r.width}Z`);
    }
    outline.style.display='block';
  }
  return { preview, outline, box, update, drawOutline, drawGesture, dispose:()=>{preview.remove();outline.remove();box.remove();} };
}
