// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldMeshSerialization.mjs
// This module serializes live world meshes and their shared metadata while delegating shape-specific document representation to focused serializers.

import { round3 } from "./WorldSerializationMath.mjs";
import { vec3, getMeshType, getGeometryShape, materialColorHex, materialMeta, physicsMaterialMeta } from "./WorldMeshMetadata.mjs";
import { applySpecialMeshShape } from "./WorldSpecialMeshShape.mjs";
import { applyCommonMeshShape } from "./WorldCommonMeshShape.mjs";
import { TEXT_PARENT_TYPES } from "../../../MetaWorld/Text/TextDefinition.mjs";
import { readWorldObjectMatterState } from "/MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";

export function serializeMesh(mesh) {
  const def=serializeMeshGeometry(mesh);
  if(def && mesh?.userData?.educationalLinks)def.educationalLinks=structuredClone(mesh.userData.educationalLinks);
  if(def && mesh?.userData?.soundProperty)def.soundProperty=JSON.parse(JSON.stringify(mesh.userData.soundProperty));
  return def;
}

function serializeMeshGeometry(mesh) {
  if(mesh?.userData?.runtimeGenerated)return null;
  if(mesh?.userData?.mobRuntime)return mesh.userData.mobRuntime.serialize();
  if(mesh?.userData?.archeryTargetRuntime)return mesh.userData.archeryTargetRuntime.serialize();
  if(mesh?.userData?.constructionRuntime)return mesh.userData.constructionRuntime.serialize();
  if (mesh?.userData?.runtimeGenerated) return null;
  if (mesh?.userData?.modelRuntime) return mesh.userData.modelRuntime.serialize();
  if (mesh?.userData?.textRuntime) return mesh.userData.textRuntime.serialize();
  if (mesh?.userData?.pathRuntime) return mesh.userData.pathRuntime.serialize();
  if (mesh?.userData?.proceduralVoxelRuntime) return mesh.userData.proceduralVoxelRuntime.serialize();
  if (!mesh?.isMesh) return null;
  const type = getMeshType(mesh);
  if (!type) return null;

  if (mesh.userData?.metaWorldExpressionLayer === true || ["functionSurface", "functionCurve", "parametricCurve"].includes(type)) {
    const source = mesh.userData?.expressionLayerDefinition && typeof mesh.userData.expressionLayerDefinition === "object"
      ? mesh.userData.expressionLayerDefinition
      : {};
    const def = JSON.parse(JSON.stringify(source));
    def.id = def.id || mesh.userData?.expressionLayerId || mesh.userData?.metaWorldLayerId || mesh.uuid;
    def.type = type;
    def.position = vec3(mesh.position);
    def.visible = mesh.visible !== false;
    return def;
  }

  const def = {
    id: mesh.userData?.metaWorldLayerId || undefined,
    type,
    position: vec3(mesh.position),
    rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
    color: materialColorHex(mesh),
    isSolid: mesh.userData?.isSolid === true
  };

  if (mesh.userData?.assetProvenance) def.assetProvenance = JSON.parse(JSON.stringify(mesh.userData.assetProvenance));

  const preserveLocalTransform=TEXT_PARENT_TYPES.includes(type)&&(mesh.userData.preserveLocalTransform===true||mesh.children.some(child=>child.userData?.textRuntime));
  if(preserveLocalTransform){def.preserveLocalTransform=true;def.scale=mesh.scale.toArray();def.position=mesh.position.toArray();}
  const g = mesh.geometry;
  const sx = preserveLocalTransform ? 1 : Math.abs(mesh.scale?.x || 1);
  const sy = preserveLocalTransform ? 1 : Math.abs(mesh.scale?.y || 1);
  const sz = preserveLocalTransform ? 1 : Math.abs(mesh.scale?.z || 1);

  const shape = type === "portal" || type === "spawn" ? getGeometryShape(mesh) : type;

  if (!applySpecialMeshShape({ def, mesh, type, geometry: g, sx, sy, sz })) {
    applyCommonMeshShape({ def, mesh, type, shape, geometry: g, sx, sy, sz });
  }

  if (mesh.userData?.isVoxel === true || mesh.userData?.voxel === true || mesh.userData?.voxelPlacer) {
    const voxel = mesh.userData?.voxelPlacer && typeof mesh.userData.voxelPlacer === "object" ? mesh.userData.voxelPlacer : {};
    def.isVoxel = true;
    def.voxel = true;
    if (Number.isFinite(mesh.userData?.voxelSize)) def.voxelSize = round3(mesh.userData.voxelSize);
    else if (Number.isFinite(voxel.size)) def.voxelSize = round3(voxel.size);
    def.collider = mesh.userData?.colliderRef ? true : false;
    def.isSolid = def.collider;
    def.breakable = mesh.userData?.breakable !== false;
    def.voxelPlacer = {
      size: Number.isFinite(voxel.size) ? round3(voxel.size) : def.voxelSize,
      materialId: voxel.materialId || mesh.userData?.physicsMaterialId || "",
      materialFile: voxel.materialFile || mesh.userData?.physicsMaterialFile || "",
      materialName: voxel.materialName || mesh.userData?.materialName || "",
      matterState: voxel.matterState || mesh.userData?.MatterState || mesh.userData?.matterState || "",
      color: voxel.color || def.color,
      opacity: Number.isFinite(Number(voxel.opacity ?? def.opacity)) ? round3(Math.max(0, Math.min(1, Number(voxel.opacity ?? def.opacity)))) : undefined,
      collider: def.collider,
      faceCenterSnap: voxel.faceCenterSnap === true
    };
  }

  Object.assign(def, materialMeta(mesh));
  Object.assign(def, physicsMaterialMeta(mesh, def));

  const savedMatterState = readWorldObjectMatterState(mesh.userData || {}, readWorldObjectMatterState(def));
  if (savedMatterState) def.MatterState = savedMatterState;
  if (savedMatterState === "liquid") {
    def.isLiquid = true;
    def.isSolid = false;
  }
  if (mesh.visible === false) def.hidden = true;
  if (mesh.userData?.useAction) def.useAction = mesh.userData.useAction;
  if (typeof mesh.userData?.tag === "string" && mesh.userData.tag) def.tag = mesh.userData.tag;
  if (typeof mesh.userData?.spawnId === "string" && mesh.userData.spawnId) def.spawnId = mesh.userData.spawnId;
  if (Number.isFinite(mesh.userData?.spawnYaw)) def.spawnYaw = mesh.userData.spawnYaw;
  if (mesh.userData?.terrain && typeof mesh.userData.terrain === "object") {
    def.terrain = JSON.parse(JSON.stringify(mesh.userData.terrain));
  }

  if (type === "spawn") {
    def.type = "spawn";
    def.shape = shape;
    def.isSolid = false;
  }

  if (mesh.userData?.isPortal === true || type === "portal") {
    def.type = "portal";
    def.shape = shape;
    def.isSolid = mesh.userData?.isSolid === true;
    if (typeof mesh.userData?.portalDestinationMode === "string" && mesh.userData.portalDestinationMode) {
      def.portalDestinationMode = mesh.userData.portalDestinationMode;
      def.destinationMode = mesh.userData.portalDestinationMode;
    }
    if (typeof mesh.userData?.portalLinkedPortalId === "string" && mesh.userData.portalLinkedPortalId) def.linkedPortalId = mesh.userData.portalLinkedPortalId;
    if (typeof mesh.userData?.portalTarget === "string" && mesh.userData.portalTarget) def.targetWorld = mesh.userData.portalTarget;
    if (mesh.userData?.portalSameWorld === true) def.sameWorld = true;
    if (Array.isArray(mesh.userData?.portalSpawn) && mesh.userData.portalSpawn.length >= 3) def.spawn = mesh.userData.portalSpawn.slice(0, 3).map(round3);
    if (typeof mesh.userData?.portalSpawnPoint === "string" && mesh.userData.portalSpawnPoint) def.spawnPoint = mesh.userData.portalSpawnPoint;
    if (Number.isFinite(mesh.userData?.portalSpawnYaw)) def.spawnYaw = mesh.userData.portalSpawnYaw;
    if (Number.isFinite(mesh.userData?.portalCooldownMs)) def.cooldownMs = mesh.userData.portalCooldownMs;
  }

  return def;
}

