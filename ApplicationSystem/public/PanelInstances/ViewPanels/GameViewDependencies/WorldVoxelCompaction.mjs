// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldVoxelCompaction.mjs
// This module compacts compatible voxel box definitions into equivalent grid patterns for world documents.

import { round3 } from "./WorldSerializationMath.mjs";

const VOXEL_PATTERN_TYPE = "voxel-pattern";
const VOXEL_COMPACT_EPSILON = 0.001;

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function finiteNumberArray(value, length) {
  if (!Array.isArray(value) || value.length < length) return null;
  const numbers = value.slice(0, length).map(Number);
  return numbers.every(Number.isFinite) ? numbers : null;
}

function isVoxelDefinition(def) {
  return def && typeof def === "object" && (def.isVoxel === true || def.voxel === true || def.voxelPlacer);
}

function isAutoVoxelId(value) {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return !text || text.startsWith("voxel-") || text.startsWith("voxel-pattern-");
}

function voxelStepFromDefinition(def) {
  const size = finiteNumberArray(def?.size, 3);
  if (size && size.every((value) => value > 0)) return size.map((value) => round3(Math.abs(value)));
  const voxel = def?.voxelPlacer && typeof def.voxelPlacer === "object" ? def.voxelPlacer : {};
  const voxelSize = Number(def?.voxelSize ?? voxel.size);
  if (Number.isFinite(voxelSize) && voxelSize > 0) {
    const safeSize = round3(Math.abs(voxelSize));
    return [safeSize, safeSize, safeSize];
  }
  return null;
}

function voxelTemplateForPattern(def) {
  const template = cloneJson(def);
  delete template.position;
  delete template.id;
  delete template.tag;
  delete template.name;
  return template;
}

function hasVoxelPatternBlockingMetadata(def) {
  if ([def?.id, def?.tag, def?.name].some((value) => !isAutoVoxelId(value))) return true;
  return [
    "useAction",
    "onUse",
    "collisionAction",
    "onCollide",
    "spawnId",
    "spawnYaw",
    "portalDestinationMode",
    "destinationMode",
    "targetWorld",
    "linkedPortalId"
  ].some((key) => def?.[key] !== undefined);
}

function moduloPositiveNumber(value, modulus) {
  if (!Number.isFinite(value) || !Number.isFinite(modulus) || modulus <= 0) return 0;
  const result = ((value % modulus) + modulus) % modulus;
  return Math.abs(result - modulus) <= VOXEL_COMPACT_EPSILON ? 0 : result;
}

function voxelCompactEntry(def) {
  if(def?.educationalLinks?.length)return null;
  if (!isVoxelDefinition(def) || String(def.type || "").toLowerCase() !== "box") return null;
  if (hasVoxelPatternBlockingMetadata(def)) return null;
  const position = finiteNumberArray(def.position, 3);
  const step = voxelStepFromDefinition(def);
  if (!position || !step || !step.every((value) => Number.isFinite(value) && value > 0)) return null;
  const offset = position.map((value, index) => round3(moduloPositiveNumber(value, step[index])));
  const grid = position.map((value, index) => Math.round((value - offset[index]) / step[index]));
  const aligned = grid.every((coord, index) => Math.abs(offset[index] + coord * step[index] - position[index]) <= VOXEL_COMPACT_EPSILON);
  if (!aligned) return null;
  const template = voxelTemplateForPattern(def);
  const key = JSON.stringify({ template, step, offset });
  return { def, template, key, step, offset, gx: grid[0], gy: grid[1], gz: grid[2] };
}

function voxelCellKey(gx, gy, gz) {
  return String(gx) + ":" + String(gy) + ":" + String(gz);
}

function createVoxelPatternDefinition(start, width, height, depth) {
  const counts = [width, height, depth];
  const step = start.step.map(round3);
  const pattern = {
    kind: "grid",
    shape: "cuboid",
    counts,
    step
  };
  if (height === 1 && width === depth) {
    pattern.shape = "square";
    pattern.base = width;
  } else if (width === height && height === depth) {
    pattern.shape = "cube";
    pattern.base = width;
  }
  if (step.every((value) => Math.abs(value - step[0]) <= VOXEL_COMPACT_EPSILON)) {
    pattern.unit = step[0];
  }
  return {
    type: VOXEL_PATTERN_TYPE,
    position: start.def.position.slice(0, 3).map(round3),
    voxel: cloneJson(start.template),
    pattern
  };
}

function compactVoxelGroup(entries) {
  const remaining = new Map();
  for (const entry of entries) {
    const key = voxelCellKey(entry.gx, entry.gy, entry.gz);
    if (!remaining.has(key)) remaining.set(key, entry);
  }

  const compacted = [];
  const sortedCells = () => Array.from(remaining.values()).sort((a, b) => (a.gy - b.gy) || (a.gz - b.gz) || (a.gx - b.gx));

  while (remaining.size > 0) {
    const start = sortedCells()[0];
    let width = 1;
    while (remaining.has(voxelCellKey(start.gx + width, start.gy, start.gz))) width += 1;

    let depth = 1;
    let canGrowDepth = true;
    while (canGrowDepth) {
      for (let dx = 0; dx < width; dx += 1) {
        if (!remaining.has(voxelCellKey(start.gx + dx, start.gy, start.gz + depth))) {
          canGrowDepth = false;
          break;
        }
      }
      if (canGrowDepth) depth += 1;
    }

    let height = 1;
    let canGrowHeight = true;
    while (canGrowHeight) {
      for (let dz = 0; dz < depth; dz += 1) {
        for (let dx = 0; dx < width; dx += 1) {
          if (!remaining.has(voxelCellKey(start.gx + dx, start.gy + height, start.gz + dz))) {
            canGrowHeight = false;
            break;
          }
        }
        if (!canGrowHeight) break;
      }
      if (canGrowHeight) height += 1;
    }

    for (let dy = 0; dy < height; dy += 1) {
      for (let dz = 0; dz < depth; dz += 1) {
        for (let dx = 0; dx < width; dx += 1) {
          remaining.delete(voxelCellKey(start.gx + dx, start.gy + dy, start.gz + dz));
        }
      }
    }

    if (width * height * depth <= 1) compacted.push(start.def);
    else compacted.push(createVoxelPatternDefinition(start, width, height, depth));
  }

  return compacted;
}

export function compactVoxelDefinitions(defs = []) {
  const passthrough = [];
  const groups = new Map();

  for (const def of defs) {
    const entry = voxelCompactEntry(def);
    if (!entry) {
      passthrough.push(def);
      continue;
    }
    if (!groups.has(entry.key)) groups.set(entry.key, []);
    groups.get(entry.key).push(entry);
  }

  const compactedVoxels = [];
  for (const entries of groups.values()) {
    compactedVoxels.push(...compactVoxelGroup(entries));
  }

  return passthrough.concat(compactedVoxels);
}


