// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldPhysicsMaterials.mjs
// This module resolves world object physics materials and attaches them to meshes and colliders.

import { DEFAULT_WORLD_OBJECT_MATERIAL_ID, applyDefaultWorldObjectPhysicsMaterial, materialFileForWorldObjectMaterial, readWorldObjectMatterState, readWorldObjectPhysicsMaterialId } from "../../../MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";

function readMaterialName(def = {}) {
  const material = def?.material;
  if (typeof material === "string") return material.trim().toLowerCase();
  if (material && typeof material === "object") {
    const candidate = material.type || material.kind || material.name || material.materialType;
    if (typeof candidate === "string") return candidate.trim().toLowerCase();
  }
  const direct = def?.materialType || def?.materialKind || def?.materialName;
  return typeof direct === "string" ? direct.trim().toLowerCase() : "";
}

export function isLiquidMaterialDefinition(def = {}) {
  return readWorldObjectMatterState(def, def?.isWater === true || readMaterialName(def) === "water" ? "liquid" : "") === "liquid";
}

function shouldUseDefaultPhysicsMaterial(def = {}) {
  return !isLiquidMaterialDefinition(def)
    && (def?.isSolid === true || def?.collidable === true || def?.collider === true);
}

export function ensureWorldObjectPhysicsMaterial(def = {}) {
  if (shouldUseDefaultPhysicsMaterial(def)) applyDefaultWorldObjectPhysicsMaterial(def);
  return readWorldObjectPhysicsMaterialId(def, isLiquidMaterialDefinition(def) ? "water" : "");
}

export function readResolvedPhysicsMaterialId(def = {}) {
  if (isLiquidMaterialDefinition(def)) return readWorldObjectPhysicsMaterialId(def, "water");
  if (shouldUseDefaultPhysicsMaterial(def)) {
    return readWorldObjectPhysicsMaterialId(def, DEFAULT_WORLD_OBJECT_MATERIAL_ID);
  }
  return readWorldObjectPhysicsMaterialId(def, "");
}

export function applyPhysicsMaterialToMesh(mesh, materialId) {
  if (!mesh?.userData || !materialId) return;
  mesh.userData.physicsMaterialId = materialId;
  mesh.userData.physicsMaterialFile = materialFileForWorldObjectMaterial(materialId);
}

export function attachPhysicsMaterialToCollider(colliderRef, materialId) {
  if (colliderRef && materialId) colliderRef.materialId = materialId;
  return colliderRef;
}

export function makeObjectColliderRef(THREE, mesh, def, shape) {
  if (!THREE || !mesh || isLiquidMaterialDefinition(def)) return null;
  if (def?.isSolid !== true && def?.collidable !== true) return null;
  const materialId = readResolvedPhysicsMaterialId(def);
  if (shape === "sphere") {
    const center = new THREE.Vector3(...def.position);
    const radius = (Array.isArray(def.size) && Number.isFinite(def.size[0]) ? def.size[0] : 0.5) * Math.max(Math.abs(mesh.scale.x),Math.abs(mesh.scale.y),Math.abs(mesh.scale.z));
    return attachPhysicsMaterialToCollider({ type: "sphere", center, radius }, materialId);
  }
  mesh.updateWorldMatrix?.(true, false);
  return attachPhysicsMaterialToCollider({ type: "box", box: new THREE.Box3().setFromObject(mesh) }, materialId);
}

