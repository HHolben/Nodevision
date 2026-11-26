// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryModel.mjs
// This module validates non-destructive local image-layer metadata and affine control-point registration in terrain-local coordinates.

import { fitAffineRegistration } from '../Geographic/AffineRegistration.mjs';
import { validateNotebookAssetPath } from './NotebookAssetPath.mjs';

export const MAX_IMAGERY_LAYERS = 4;
export const MAX_IMAGERY_PIXELS = 4 * 1024 * 1024;

export const validateImagePath = validateNotebookAssetPath;

function validAcquisitionDate(value) {
  if (typeof value !== 'string' || !/^(|\d{4}|\d{4}-\d{2}-\d{2})$/.test(value)) return false;
  if (!value) return true;
  if (value.length === 4) return Number(value) > 0;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function createImageryLayer({id, path, width, height, controls, visible = true, opacity = .7, acquisitionDate = '', attribution = '', notes = '', confidence = 'unknown', sourceGeoreference = null}) {
  const layer = {id, path, width, height, controls, visible, opacity, acquisitionDate, attribution, notes, confidence, coordinateReference: 'terrain-local', registration: fitAffineRegistration(controls)};
  if (sourceGeoreference) layer.sourceGeoreference = sourceGeoreference;
  validateImageryLayers([layer]);
  return layer;
}

export function validateImageryLayers(layers) {
  if (layers === undefined) return;
  if (!Array.isArray(layers) || layers.length > MAX_IMAGERY_LAYERS) throw Error('World Map: invalid imagery layer count.');
  const ids = new Set();
  for (const layer of layers) {
    if (!layer || typeof layer.id !== 'string' || !/^[a-zA-Z0-9][\w-]{0,99}$/.test(layer.id) || ids.has(layer.id)) throw Error('World Map: invalid imagery layer identity.');
    ids.add(layer.id);
    validateImagePath(layer.path);
    if (![layer.width, layer.height].every(value => Number.isInteger(value) && value > 0 && value <= 8192) || layer.width * layer.height > MAX_IMAGERY_PIXELS) throw Error('World Map: image exceeds the dimension budget.');
    if (typeof layer.visible !== 'boolean' || !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 || layer.coordinateReference !== 'terrain-local') throw Error('World Map: invalid imagery display metadata.');
    if (!validAcquisitionDate(layer.acquisitionDate) || typeof layer.attribution !== 'string' || layer.attribution.length > 500 || typeof layer.notes !== 'string' || layer.notes.length > 2000 || !['unknown', 'estimated', 'documented'].includes(layer.confidence)) throw Error('World Map: invalid imagery provenance.');
    if (!Array.isArray(layer.controls) || layer.controls.length < 3 || layer.controls.length > 64 || layer.controls.some(point => !Array.isArray(point?.source) || point.source.length !== 2 || !point.source.every(Number.isFinite) || point.source[0] < 0 || point.source[0] > layer.width || point.source[1] < 0 || point.source[1] > layer.height || !Array.isArray(point.target) || point.target.length !== 2 || point.target.some(value => !Number.isFinite(value) || Math.abs(value) > 1e6))) throw Error('World Map: invalid imagery control points.');
    if (layer.sourceGeoreference !== undefined) {
      const source = layer.sourceGeoreference;
      if (!source || !['EPSG:26917', 'EPSG:32634'].includes(source.projectedCrs) || source.orientation !== 'north-up' || (source.method !== undefined && !['embedded', 'declared'].includes(source.method)) || !Array.isArray(source.bounds) || source.bounds.length !== 4 || !source.bounds.every(Number.isFinite) || source.bounds[0] >= source.bounds[2] || source.bounds[1] >= source.bounds[3]) throw Error('World Map: invalid declared image georeferencing.');
    }
    const computed = fitAffineRegistration(layer.controls), saved = layer.registration;
    const a = [computed.sourceOrigin, computed.targetOrigin, ...computed.matrix].flat();
    const b = saved && [saved.sourceOrigin, saved.targetOrigin, ...(saved.matrix || [])].flat();
    if (!b || b.length !== a.length || b.some((value, index) => !Number.isFinite(value) || Math.abs(value - a[index]) > 1e-8 * Math.max(1, Math.abs(a[index]))) || !Number.isFinite(saved.rms) || Math.abs(saved.rms - computed.rms) > 1e-8 * Math.max(1, computed.rms) || !Array.isArray(saved.residuals) || saved.residuals.length !== computed.residuals.length || saved.residuals.some((value, index) => !Number.isFinite(value) || Math.abs(value - computed.residuals[index]) > 1e-8 * Math.max(1, computed.residuals[index]))) throw Error('World Map: imagery registration does not match its control points.');
  }
}
