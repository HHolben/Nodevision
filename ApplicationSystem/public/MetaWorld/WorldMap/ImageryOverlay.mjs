// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryOverlay.mjs
// This module owns bounded local image resources and draws registered imagery into a World Map canvas without changing source files or terrain.

import { worldToPixel } from './Coordinates.mjs';
import { createImageryImageLoader } from './ImageryImageLoader.mjs';

export function createImageryOverlay({redraw, onError = () => {}, createImage = () => new Image(), loadGeoTiff}) {
  const images = new Map();
  let disposed = false, active = null;
  function release(entry) {
    entry.loader.dispose();
    if (active === entry) active = null;
  }
  function pump() {
    if (disposed || active) return;
    const entry = [...images.values()].find(item => item.state === 'queued');
    if (!entry) return;
    active = entry;
    entry.state = 'loading';
    void entry.loader.load(entry.path);
  }
  function getImage(layer) {
    if (images.has(layer.path)) return images.get(layer.path);
    const entry = {path:layer.path, image:null, metadata:null, state:'queued', reported:new Set()};
    entry.loader = createImageryImageLoader({
      createImage, loadGeoTiff,
      onReady(image, metadata) {
        if (disposed || images.get(layer.path) !== entry) return;
        entry.image = image;
        entry.metadata = metadata;
        entry.state = 'ready';
        if (active === entry) active = null;
        pump();
        redraw();
      },
      onError(message) {
        if (disposed || images.get(layer.path) !== entry) return;
        entry.state = 'error';
        if (active === entry) active = null;
        pump();
        onError(`${message} (${layer.path})`);
        redraw();
      }
    });
    images.set(layer.path, entry);
    pump();
    return entry;
  }
  function draw(context, view, position, layers = []) {
    if (disposed) return;
    const paths = new Set(layers.map(layer => layer.path));
    for (const [path, entry] of images) {
      if (!paths.has(path)) {
        release(entry);
        images.delete(path);
      }
    }
    pump();
    for (const layer of layers) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const entry = getImage(layer);
      if (entry.state !== 'ready') continue;
      const changedDimensions = entry.image.naturalWidth !== layer.width || entry.image.naturalHeight !== layer.height;
      const source = layer.sourceGeoreference, metadata = entry.metadata;
      const changedGeo = metadata && source?.method === 'embedded' && (source.projectedCrs !== metadata.projectedCrs || source.orientation !== metadata.orientation || source.bounds.some((value, index) => value !== metadata.bounds[index]));
      if (changedDimensions || changedGeo) {
        if (!entry.reported.has(layer.id)) onError(`${changedDimensions ? 'Image dimensions changed' : 'Image georeferencing changed'} for ${layer.path}; realign the layer.`);
        entry.reported.add(layer.id);
        continue;
      }
      const {sourceOrigin, targetOrigin, matrix} = layer.registration;
      const [a,b] = matrix[0], [c,d] = matrix[1];
      const x = targetOrigin[0] - a * sourceOrigin[0] - b * sourceOrigin[1] + position.x;
      const z = targetOrigin[1] - c * sourceOrigin[0] - d * sourceOrigin[1] + position.z;
      const [px, py] = worldToPixel(view, x, z), scale = view.metresPerPixel;
      context.save();
      context.globalAlpha = layer.opacity;
      context.transform(a / scale, c / scale, b / scale, d / scale, px, py);
      context.drawImage(entry.image, 0, 0);
      context.restore();
    }
  }
  function clearImages() {
    for (const entry of images.values()) release(entry);
    images.clear();
  }
  return {
    draw,
    retry: clearImages,
    dispose() {
      disposed = true;
      clearImages();
    }
  };
}
