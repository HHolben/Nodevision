// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/Regeneration.mjs
// This module preserves terrain-local map authoring positions when geographic terrain is regenerated around a new crop origin.

import { fitAffineRegistration } from '../Geographic/AffineRegistration.mjs';
import { validateWorldMap } from './Definition.mjs';

export function remapWorldMapForRegeneration(current, next) {
  const oldMap = current.worldMap;
  if (!oldMap) return next;
  if (JSON.stringify(oldMap) !== JSON.stringify(next.worldMap)) throw Error('World Map data changed while terrain settings were open; reopen terrain settings before regenerating.');
  const spatial = oldMap.operations?.length || oldMap.imageryLayers?.length || oldMap.wildlife?.some(rule => rule.exclusions?.length);
  if (!spatial || current.terrainSource !== 'geographic' && next.terrainSource !== 'geographic') return next;
  if (current.terrainSource !== 'geographic' || next.terrainSource !== 'geographic' || current.geographic?.projection !== next.geographic?.projection) throw Error('Cannot change geographic frame while spatial World Map data exists.');
  if (current.geographic.horizontalScale !== next.geographic.horizontalScale) throw Error('Cannot change geographic horizontal scale while spatial World Map data exists.');
  const oldPosition = current.position, newPosition = next.position;
  if (!Array.isArray(oldPosition) || !Array.isArray(newPosition) || ![oldPosition[0],oldPosition[2],newPosition[0],newPosition[2]].every(Number.isFinite)) throw Error('Cannot preserve World Map data without finite terrain positions.');
  const dx = oldPosition[0] - newPosition[0], dz = oldPosition[2] - newPosition[2];
  if (dx === 0 && dz === 0) return next;
  const map = structuredClone(next.worldMap);
  for (const operation of map.operations) {
    for (const point of operation.points) {
      point[0] += dx;
      point[1] += dz;
    }
  }
  for (const rule of map.wildlife) {
    for (const exclusion of rule.exclusions) {
      exclusion[0] += dx;
      exclusion[1] += dz;
    }
  }
  for (const layer of map.imageryLayers || []) {
    for (const point of layer.controls) {
      point.target[0] += dx;
      point.target[1] += dz;
    }
    layer.registration = fitAffineRegistration(layer.controls);
  }
  validateWorldMap(map);
  return {...next, worldMap:map};
}
