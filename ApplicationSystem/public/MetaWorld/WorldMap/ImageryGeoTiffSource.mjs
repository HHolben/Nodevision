// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryGeoTiffSource.mjs
// This module obtains an authenticated bounded GeoTIFF, decodes supported RGB data and produces a temporary browser image without altering the source.

export async function createGeoTiffImageBlob(path, signal) {
  const [{openRangeRaster}, {decodeImageryGeoTiff}] = await Promise.all([
    import('../Geographic/RangeSource.mjs'),
    import('./ImageryGeoTiff.mjs')
  ]);
  const source = await openRangeRaster(path, signal);
  const {metadata, rgba} = await decodeImageryGeoTiff(source.image, signal);
  if (signal.aborted) throw new DOMException('Image loading cancelled.', 'AbortError');
  const canvas = document.createElement('canvas');
  canvas.width = metadata.width;
  canvas.height = metadata.height;
  const context = canvas.getContext('2d');
  if (!context) throw Error('Cannot create a canvas for the GeoTIFF preview.');
  const pixels = context.createImageData(metadata.width, metadata.height);
  pixels.data.set(rgba);
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 1;
  canvas.height = 1;
  if (signal.aborted) throw new DOMException('Image loading cancelled.', 'AbortError');
  if (!blob) throw Error('Could not create a GeoTIFF image preview.');
  return {blob, metadata};
}
