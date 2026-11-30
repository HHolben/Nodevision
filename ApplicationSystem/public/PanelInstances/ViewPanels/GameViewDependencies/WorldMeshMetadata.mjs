// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldMeshMetadata.mjs
// This module identifies world mesh types and serializes their shared material and coordinate metadata.

import { round3 } from "./WorldSerializationMath.mjs";
import { DEFAULT_WORLD_OBJECT_MATERIAL_ID, materialFileForWorldObjectMaterial, readWorldObjectMatterState, readWorldObjectPhysicsMaterialId } from "/MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";

export function vec3(v) {
  return [round3(v.x), round3(v.y), round3(v.z)];
}

export function getMeshType(mesh) {
  const hint = String(mesh?.userData?.nvType || "").toLowerCase();
  if (hint === "portal") return "portal";
  if (hint === "spawn") return "spawn";
  if (hint === "functionsurface") return "functionSurface";
  if (hint === "functioncurve") return "functionCurve";
  if (hint === "parametriccurve") return "parametricCurve";
  if (
    hint === "box"
    || hint === "sphere"
    || hint === "cylinder"
    || hint === "cone"
    || hint === "pyramid"
    || hint === "torus"
    || hint === "math-function"
    || hint === "flying-carpet"
    || hint === "equation-collider-plane"
    || hint === "equation-inequality"
    || hint === "console"
    || hint === "button"
    || hint === "object-file"
    || hint === "image-plane"
    || hint === "terrain-surface"
    || hint === "sound-object"
    || hint === "iframe"
  ) return hint;
  const gType = mesh?.geometry?.type;
  if (gType === "BoxGeometry") return "box";
  if (gType === "SphereGeometry") return "sphere";
  if (gType === "CylinderGeometry") return "cylinder";
  if (gType === "ConeGeometry") return mesh?.geometry?.parameters?.radialSegments === 4 ? "pyramid" : "cone";
  if (gType === "TorusGeometry") return "torus";
  return null;
}

export function getGeometryShape(mesh) {
  const gType = mesh?.geometry?.type;
  if (gType === "BoxGeometry") return "box";
  if (gType === "SphereGeometry") return "sphere";
  if (gType === "CylinderGeometry") return "cylinder";
  if (gType === "ConeGeometry") return mesh?.geometry?.parameters?.radialSegments === 4 ? "pyramid" : "cone";
  if (gType === "TorusGeometry") return "torus";
  return "box";
}

export function materialColorHex(mesh) {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (mat?.color?.isColor) return `#${mat.color.getHexString()}`;
  return "#888888";
}

export function materialMeta(mesh) {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!mat) return {};
  const out = {};
  if (mat.transparent === true) out.opacity = Number.isFinite(mat.opacity) ? round3(mat.opacity) : 0.65;
  if (mat.emissive?.isColor && mat.emissive.getHex() !== 0) out.emissive = `#${mat.emissive.getHexString()}`;
  if (Number.isFinite(mat.emissiveIntensity) && mat.emissiveIntensity !== 1) out.emissiveIntensity = round3(mat.emissiveIntensity);
  return out;
}

export function physicsMaterialMeta(mesh, def = {}) {
  const userData = mesh?.userData || {};
  const liquid = readWorldObjectMatterState(userData, readWorldObjectMatterState(def, userData.isWater === true || def.isWater === true || def.materialType === "water" ? "liquid" : "")) === "liquid";
  const fallback = liquid
    ? (userData.physicsMaterialId || def.physicsMaterialId || "water")
    : (def.isSolid === true || userData.isSolid === true || userData.physicsEnabled === true ? DEFAULT_WORLD_OBJECT_MATERIAL_ID : "");
  const defMaterialId = readWorldObjectPhysicsMaterialId(def, fallback);
  const materialId = readWorldObjectPhysicsMaterialId(userData, defMaterialId);
  if (!materialId) return {};
  const out = { physicsMaterialId: materialId };
  if (typeof userData.physicsMaterialFile === "string" && userData.physicsMaterialFile) out.physicsMaterialFile = userData.physicsMaterialFile;
  else if (typeof def.physicsMaterialFile === "string" && def.physicsMaterialFile) out.physicsMaterialFile = def.physicsMaterialFile;
  else out.physicsMaterialFile = materialFileForWorldObjectMaterial(materialId);
  return out;
}

