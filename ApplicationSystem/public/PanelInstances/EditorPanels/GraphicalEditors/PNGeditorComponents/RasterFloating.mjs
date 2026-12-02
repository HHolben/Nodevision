// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterFloating.mjs
// Holds one reversible floating selection and always renders transformations from its original pixels and mask.
import { maskBounds } from './RasterSelectionMask.mjs';
function makeCanvas(width, height) { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas; }
function imageCanvas(width, height, data) {
  const canvas = makeCanvas(width, height); canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0); return canvas;
}
function maskCanvas(width, height, mask) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < mask.length; i++) if (mask[i]) pixels.set([255,255,255,255], i * 4);
  return imageCanvas(width, height, pixels);
}
export function captureSelection(canvas, mask) {
  const bounds = maskBounds(mask, canvas.width, canvas.height); if (!bounds) return null;
  const image = canvas.getContext('2d').getImageData(bounds.x, bounds.y, bounds.width, bounds.height);
  const selected = new Uint8Array(bounds.width * bounds.height);
  for (let y = 0; y < bounds.height; y++) for (let x = 0; x < bounds.width; x++) {
    const target = y * bounds.width + x;
    if (mask[(y + bounds.y) * canvas.width + x + bounds.x]) selected[target] = 1;
    else image.data.fill(0, target * 4, target * 4 + 4);
  }
  return { data:image.data, mask:selected, width:bounds.width, height:bounds.height, x:bounds.x, y:bounds.y };
}
export function createFloating(canvas, selection, pasted = false) {
  const base = makeCanvas(canvas.width, canvas.height), baseCtx = base.getContext('2d');
  baseCtx.drawImage(canvas, 0, 0);
  const shape = maskCanvas(selection.width, selection.height, selection.mask);
  if (!pasted) { baseCtx.save(); baseCtx.globalCompositeOperation = 'destination-out'; baseCtx.drawImage(shape, selection.x, selection.y); baseCtx.restore(); }
  return { base, shape, texture: imageCanvas(selection.width, selection.height, selection.data), source: selection,
    x: selection.x, y: selection.y, width: selection.width, height: selection.height, rotation: 0, skewX: 0, skewY: 0, flipX: false, flipY: false, smooth: false };
}
export function drawFloating(ctx, floating, mask = false) {
  const f = floating; ctx.save(); ctx.imageSmoothingEnabled = mask ? false : f.smooth;
  ctx.translate(f.x + f.width / 2, f.y + f.height / 2); ctx.rotate(f.rotation * Math.PI / 180);
  ctx.transform(f.flipX ? -1 : 1, Math.tan(f.skewY * Math.PI / 180), Math.tan(f.skewX * Math.PI / 180), f.flipY ? -1 : 1, 0, 0);
  ctx.drawImage(mask ? f.shape : f.texture, -f.width / 2, -f.height / 2, f.width, f.height); ctx.restore();
}
export function renderFloating(canvas, f) {
  const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(f.base, 0, 0); drawFloating(ctx, f);
}
export function transformedMask(width, height, floating) {
  const canvas = makeCanvas(width, height), ctx = canvas.getContext('2d'); drawFloating(ctx, floating, true);
  const data = ctx.getImageData(0, 0, width, height).data, mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  return mask;
}
