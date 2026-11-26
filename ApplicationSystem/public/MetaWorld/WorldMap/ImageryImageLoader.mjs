// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryImageLoader.mjs
// This module owns one local image request, enforces the preview dimension budget and discards late load callbacks.

import { MAX_IMAGERY_PIXELS } from './ImageryModel.mjs';

export function createImageryImageLoader({createImage = () => new Image(), onReady, onError, loadGeoTiff = async (path, signal) => (await import('./ImageryGeoTiffSource.mjs')).createGeoTiffImageBlob(path, signal)}) {
  let image = null, controller = null, objectUrl = null, generation = 0, disposed = false;
  function release() {
    generation++;
    controller?.abort();
    controller = null;
    if (image) {
      image.onload = null;
      image.onerror = null;
      image.src = '';
      image = null;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  async function load(path) {
    release();
    if (disposed) return;
    const current = generation;
    controller = new AbortController();
    let source = path, metadata = null;
    try {
      if (/\.tiff?$/i.test(decodeURIComponent(path))) {
        const decoded = await loadGeoTiff(path, controller.signal);
        if (disposed || current !== generation) return;
        metadata = decoded.metadata;
        objectUrl = URL.createObjectURL(decoded.blob);
        source = objectUrl;
      }
      const candidate = createImage();
      image = candidate;
      candidate.onload = () => {
        if (disposed || current !== generation || image !== candidate) return;
        const width = candidate.naturalWidth, height = candidate.naturalHeight;
        if (!width || !height || width > 8192 || height > 8192 || width * height > MAX_IMAGERY_PIXELS) {
          release();
          onError('Image exceeds the 4-megapixel preview limit.');
          return;
        }
        onReady(candidate, metadata);
      };
      candidate.onerror = () => {
        if (disposed || current !== generation || image !== candidate) return;
        release();
        onError('Could not load the local image.');
      };
      candidate.src = source;
    } catch (error) {
      if (disposed || current !== generation) return;
      release();
      onError(error.message);
    }
  }
  return {load, cancel: release, dispose() { disposed = true; release(); }};
}
