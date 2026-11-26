// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryGeoTiff.mjs
// This module decodes bounded north-up RGB GeoTIFF imagery and its explicit projected extent without treating elevation as color imagery.

import { MAX_IMAGERY_PIXELS } from './ImageryModel.mjs';

export function imageryGeoTiffMetadata(image) {
  const fd = image.getFileDirectory(), keys = image.getGeoKeys() || {};
  const width = image.getWidth(), height = image.getHeight(), crs = keys.ProjectedCSTypeGeoKey;
  if (![26917, 32634].includes(crs) || keys.GTModelTypeGeoKey !== 1) throw Error('RGB GeoTIFF requires explicit EPSG:26917 or EPSG:32634 projected metadata.');
  if (crs === 26917 && keys.GeographicTypeGeoKey && keys.GeographicTypeGeoKey !== 4269) throw Error('RGB GeoTIFF projected and geographic datums conflict.');
  if (crs === 32634 && keys.GeographicTypeGeoKey && keys.GeographicTypeGeoKey !== 4326) throw Error('RGB GeoTIFF projected and geographic datums conflict.');
  if (keys.ProjLinearUnitsGeoKey && keys.ProjLinearUnitsGeoKey !== 9001) throw Error('RGB GeoTIFF projected coordinates must use metres.');
  if (keys.GTRasterTypeGeoKey !== 1) throw Error('RGB GeoTIFF requires explicit PixelIsArea sample placement.');
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > MAX_IMAGERY_PIXELS) throw Error('RGB GeoTIFF exceeds the 4-megapixel image budget.');
  const bits = fd.getValue('BitsPerSample'), format = fd.getValue('SampleFormat');
  const formats = format == null ? [1] : typeof format === 'number' ? [format] : Array.from(format);
  if (image.getSamplesPerPixel() !== 3 || fd.getValue('PhotometricInterpretation') !== 2 || !bits || bits.length !== 3 || !Array.from(bits).every(value => value === 8) || !formats.length || !formats.every(value => value === 1)) throw Error('Only unsigned 8-bit three-band RGB GeoTIFF imagery is supported.');
  if (image.getGDALNoData() != null) throw Error('RGB GeoTIFF NoData masks are not supported.');
  if ((fd.getValue('Orientation') ?? 1) !== 1 || fd.getValue('ModelTransformation')) throw Error('RGB GeoTIFF must be north-up without a matrix transform.');
  if (![1,5,8,32946,32773].includes(fd.getValue('Compression') ?? 1)) throw Error('Unsupported RGB GeoTIFF compression.');
  const tileWidth = image.getTileWidth(), tileHeight = image.getTileHeight();
  if (!Number.isSafeInteger(tileWidth * tileHeight * 3) || tileWidth < 1 || tileHeight < 1 || tileWidth * tileHeight * 3 > 32 * 1024 ** 2) throw Error('RGB GeoTIFF tile or strip exceeds the decode budget.');
  const tie = fd.getValue('ModelTiepoint'), scale = fd.getValue('ModelPixelScale');
  if (tie?.length !== 6 || scale?.length !== 3 || ![...tie,...scale].every(Number.isFinite) || scale[0] <= 0 || scale[1] <= 0) throw Error('RGB GeoTIFF requires a finite tiepoint and positive pixel scale.');
  const west = tie[3] - tie[0] * scale[0], north = tie[4] + tie[1] * scale[1];
  const bounds = [west, north - height * scale[1], west + width * scale[0], north];
  if (!bounds.every(Number.isFinite)) throw Error('RGB GeoTIFF bounds exceed numeric limits.');
  return {width, height, projectedCrs:`EPSG:${crs}`, bounds, orientation:'north-up'};
}

export async function decodeImageryGeoTiff(image, signal) {
  const metadata = imageryGeoTiffMetadata(image);
  const rgb = await image.readRasters({window:[0,0,metadata.width,metadata.height], samples:[0,1,2], interleave:true, signal});
  if (signal?.aborted) throw new DOMException('Image loading cancelled.', 'AbortError');
  if (!(rgb instanceof Uint8Array) || rgb.length !== metadata.width * metadata.height * 3) throw Error('RGB GeoTIFF decoder returned unexpected pixel data.');
  const rgba = new Uint8ClampedArray(metadata.width * metadata.height * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    rgba[j] = rgb[i];
    rgba[j + 1] = rgb[i + 1];
    rgba[j + 2] = rgb[i + 2];
    rgba[j + 3] = 255;
  }
  return {metadata, rgba};
}
