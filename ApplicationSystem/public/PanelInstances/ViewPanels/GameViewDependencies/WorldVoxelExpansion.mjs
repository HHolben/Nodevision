// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldVoxelExpansion.mjs
// This module expands compact voxel pattern definitions into the individual object definitions used by Game View world loading.

import { validateVoxelWorld } from '../../../MetaWorld/ProceduralVoxelWorld/VoxelWorldDefinition.mjs';
import { round3 } from "./WorldSerializationMath.mjs";

const VOXEL_PATTERN_TYPE = "voxel-pattern";



function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function finiteNumberArray(value, length) {
  if (!Array.isArray(value) || value.length < length) return null;
  const numbers = value.slice(0, length).map(Number);
  return numbers.every(Number.isFinite) ? numbers : null;
}

function isVoxelPatternDefinition(def) {
  const type = String(def?.type || "").trim().toLowerCase();
  return type === VOXEL_PATTERN_TYPE || Boolean(def?.voxelPattern && typeof def.voxelPattern === "object");
}

function readPatternCount(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(1, Math.floor(number)) : fallback;
}

function readVoxelPatternCounts(pattern = {}) {
  const arraySource = Array.isArray(pattern.counts)
    ? pattern.counts
    : Array.isArray(pattern.dimensions)
      ? pattern.dimensions
      : Array.isArray(pattern.size)
        ? pattern.size
        : null;
  if (arraySource && arraySource.length >= 3) {
    return [
      readPatternCount(arraySource[0]),
      readPatternCount(arraySource[1]),
      readPatternCount(arraySource[2])
    ];
  }
  if (arraySource && arraySource.length >= 2) {
    return [readPatternCount(arraySource[0]), 1, readPatternCount(arraySource[1])];
  }
  const base = Number(pattern.base);
  const shape = String(pattern.shape || "").trim().toLowerCase();
  if (shape === "square" && Number.isFinite(base) && base > 0) {
    const count = readPatternCount(base);
    return [count, 1, count];
  }
  if (shape === "cube" && Number.isFinite(base) && base > 0) {
    const count = readPatternCount(base);
    return [count, count, count];
  }
  return [
    readPatternCount(pattern.x ?? pattern.width ?? pattern.columns ?? pattern.countX),
    readPatternCount(pattern.y ?? pattern.height ?? pattern.layers ?? pattern.countY),
    readPatternCount(pattern.z ?? pattern.depth ?? pattern.rows ?? pattern.countZ)
  ];
}

function readVoxelTemplateStep(template = {}) {
  const size = finiteNumberArray(template.size, 3);
  if (size && size.every((value) => value > 0)) return size.map((value) => round3(Math.abs(value)));
  const voxel = template.voxelPlacer && typeof template.voxelPlacer === "object" ? template.voxelPlacer : {};
  const voxelSize = Number(template.voxelSize ?? voxel.size);
  const safeSize = Number.isFinite(voxelSize) && voxelSize > 0 ? round3(Math.abs(voxelSize)) : 1;
  return [safeSize, safeSize, safeSize];
}

function readVoxelPatternStep(pattern = {}, template = {}) {
  const fallback = readVoxelTemplateStep(template);
  const source = pattern.step ?? pattern.spacing ?? pattern.cellSize ?? pattern.unit;
  if (Array.isArray(source) && source.length >= 3) {
    const step = source.slice(0, 3).map(Number);
    return step.every((value) => Number.isFinite(value) && value > 0) ? step.map(round3) : fallback;
  }
  if (Array.isArray(source) && source.length >= 2) {
    const x = Number(source[0]);
    const z = Number(source[1]);
    if (Number.isFinite(x) && x > 0 && Number.isFinite(z) && z > 0) return [round3(x), fallback[1], round3(z)];
  }
  const scalar = Number(source);
  if (Number.isFinite(scalar) && scalar > 0) {
    const unit = round3(scalar);
    return [unit, unit, unit];
  }
  return fallback;
}

function buildVoxelPatternTemplate(def = {}) {
  const rawTemplate = def.voxel && typeof def.voxel === "object"
    ? def.voxel
    : def.template && typeof def.template === "object"
      ? def.template
      : null;
  const template = rawTemplate ? cloneJson(rawTemplate) : cloneJson(def);
  delete template.pattern;
  delete template.voxelPattern;
  delete template.voxel;
  delete template.template;
  delete template.position;
  delete template.id;
  delete template.tag;
  delete template.name;
  if (!template.type || String(template.type).toLowerCase() === VOXEL_PATTERN_TYPE) template.type = "box";
  template.isVoxel = true;
  template.voxel = true;
  return template;
}

function inheritVoxelPatternField(clone, def, key) {
  if (clone[key] === undefined && def[key] !== undefined) clone[key] = cloneJson(def[key]);
}

function expandVoxelPatternDefinition(def, index) {
  if (def?.type === "physical-path") return [validatePath(def)];
  if (def?.type === "procedural-voxel-world") return [validateVoxelWorld(def)];
  if (!isVoxelPatternDefinition(def)) return [def];
  const pattern = def.pattern && typeof def.pattern === "object" ? def.pattern : (def.voxelPattern || {});
  const rawTemplate = def.voxel && typeof def.voxel === "object"
    ? def.voxel
    : def.template && typeof def.template === "object"
      ? def.template
      : null;
  const rawTemplatePosition = rawTemplate?.position;
  const template = buildVoxelPatternTemplate(def);
  [
    "color",
    "isSolid",
    "collider",
    "collidable",
    "breakable",
    "physicsMaterialId",
    "physicsMaterialFile",
    "materialName",
    "MatterState",
    "matterState",
    "voxelSize",
    "voxelPlacer",
    "hidden",
    "visible"
  ].forEach((key) => inheritVoxelPatternField(template, def, key));
  const counts = readVoxelPatternCounts(pattern);
  const step = readVoxelPatternStep(pattern, template);
  const basePosition = finiteNumberArray(def.position, 3) || finiteNumberArray(rawTemplatePosition, 3) || [0, 0, 0];
  const patternId = [def.id, def.tag, def.name]
    .find((value) => typeof value === "string" && value.trim()) || "voxel-pattern-" + index;
  const expanded = [];
  for (let y = 0; y < counts[1]; y += 1) {
    for (let z = 0; z < counts[2]; z += 1) {
      for (let x = 0; x < counts[0]; x += 1) {
        const clone = cloneJson(template);
        clone.id = patternId + "-" + x + "-" + y + "-" + z;
        clone.position = [
          round3(basePosition[0] + x * step[0]),
          round3(basePosition[1] + y * step[1]),
          round3(basePosition[2] + z * step[2])
        ];
        if (!Array.isArray(clone.size) || clone.size.length < 3) clone.size = step.slice();
        clone.voxelPatternInstance = { source: patternId, cell: [x, y, z] };
        expanded.push(clone);
      }
    }
  }
  return expanded;
}

export function expandVoxelPatternDefinitions(defs = []) {
  const expanded = [];
  for (let index = 0; index < defs.length; index += 1) {
    expanded.push(...expandVoxelPatternDefinition(defs[index], index));
  }
  return expanded;
}


