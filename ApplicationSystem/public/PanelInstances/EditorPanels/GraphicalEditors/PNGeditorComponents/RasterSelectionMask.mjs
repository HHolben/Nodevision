// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionMask.mjs
// Defines pixel-coordinate conversion and binary selection masks without mutating image data.
export function clientToPixel(canvas, clientX, clientY, clamp = true) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  let x = (clientX - rect.left) * canvas.width / rect.width;
  let y = (clientY - rect.top) * canvas.height / rect.height;
  if (clamp) { x = Math.max(0, Math.min(canvas.width - 1, x)); y = Math.max(0, Math.min(canvas.height - 1, y)); }
  return { x, y };
}
export function pixelBounds(a, b, width, height, square = false) {
  let dx = b.x - a.x, dy = b.y - a.y;
  if (square) { const size = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * size; dy = Math.sign(dy || 1) * size; }
  const x = Math.max(0, Math.min(width - 1, Math.floor(Math.min(a.x, a.x + dx))));
  const y = Math.max(0, Math.min(height - 1, Math.floor(Math.min(a.y, a.y + dy))));
  const right = Math.max(0, Math.min(width - 1, Math.floor(Math.max(a.x, a.x + dx))));
  const bottom = Math.max(0, Math.min(height - 1, Math.floor(Math.max(a.y, a.y + dy))));
  return { x, y, width: right - x + 1, height: bottom - y + 1 };
}
export function maskBounds(mask, width, height) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (mask[y * width + x]) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
export function createShapeMask(width, height, shape, points, square = false) {
  const mask = new Uint8Array(width * height);
  if (!points.length) return mask;
  if (shape === 'lassoselect') {
    if (points.length < 3) return mask;
    for (let y = 0; y < height; y++) {
      const scan = y + .5, intersections = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[j], b = points[i];
        if ((a.y <= scan && b.y > scan) || (b.y <= scan && a.y > scan)) intersections.push(a.x + (scan - a.y) * (b.x - a.x) / (b.y - a.y));
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        const start = Math.max(0, Math.ceil(intersections[i] - .5)), end = Math.min(width, Math.ceil(intersections[i + 1] - .5));
        mask.fill(1, y * width + start, y * width + end);
      }
    }
    return mask;
  }
  const r = pixelBounds(points[0], points.at(-1), width, height, square);
  for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) {
    const nx = (x + .5 - (r.x + r.width / 2)) / (r.width / 2), ny = (y + .5 - (r.y + r.height / 2)) / (r.height / 2);
    if (shape !== 'ellipseselect' || nx * nx + ny * ny <= 1) mask[y * width + x] = 1;
  }
  return mask;
}
export function combineMasks(a, b, mode = 'replace') {
  if (a.length !== b.length) throw new Error('Selection dimensions differ');
  const result = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) result[i] = mode === 'add' ? a[i] | b[i] : mode === 'subtract' ? a[i] & (b[i] ? 0 : 1) : mode === 'intersect' ? a[i] & b[i] : b[i];
  return result;
}
export function invertMask(mask) { return Uint8Array.from(mask, value => value ? 0 : 1); }
export function extractMasked(image, mask, width, bounds) {
  const data = new Uint8ClampedArray(bounds.width * bounds.height * 4), selected = new Uint8Array(bounds.width * bounds.height);
  for (let y = 0; y < bounds.height; y++) for (let x = 0; x < bounds.width; x++) {
    const source = (y + bounds.y) * width + x + bounds.x, target = y * bounds.width + x;
    if (mask[source]) { selected[target] = 1; data.set(image.subarray(source * 4, source * 4 + 4), target * 4); }
  }
  return { data, mask: selected, width: bounds.width, height: bounds.height };
}
