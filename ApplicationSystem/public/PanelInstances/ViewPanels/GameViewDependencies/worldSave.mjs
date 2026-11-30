// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/worldSave.mjs
// This file defines browser-side world Save logic for the Nodevision UI. It renders interface components and handles user interactions.

import { buildEnvironmentMeta } from "./WorldEnvironmentSerialization.mjs";
import { round3 } from "./WorldSerializationMath.mjs";
import { compactTerrainDefinitions } from "./WorldTerrainCompaction.mjs";
import { compactVoxelDefinitions } from "./WorldVoxelCompaction.mjs";
import { normalizeGravityModel } from "./gravityModel.mjs";
import { normalizeMetaWorldMultiplayer } from "/MetaWorld/MetaWorldMultiplayerConfig.mjs";
import { serializeMesh } from "./WorldMeshSerialization.mjs";
import { vec3 } from "./WorldMeshMetadata.mjs";
export { serializeMesh } from "./WorldMeshSerialization.mjs";

function serializeLight(light) {
  if (!light?.isLight) return null;
  let lightType = "point";
  if (light.isAmbientLight) lightType = "ambient";
  else if (light.isDirectionalLight) lightType = "directional";
  else if (light.isSpotLight) lightType = "spot";
  else if (light.isHemisphereLight) lightType = "hemisphere";
  return {
    type: "light",
    ...(light.userData?.metaWorldLayerId?{id:light.userData.metaWorldLayerId}:{}),
    ...(light.userData?.educationalLinks?{educationalLinks:structuredClone(light.userData.educationalLinks)}:{}),
    lightType,
    position: vec3(light.position),
    color: light.color?.isColor ? `#${light.color.getHexString()}` : "#ffffff",
    intensity: Number.isFinite(light.intensity) ? round3(light.intensity) : 1
  };
}

export function buildWorldDefinition({
  existingWorldDefinition,
  objects,
  lights,
  movementState
}) {
  const existing = existingWorldDefinition && typeof existingWorldDefinition === "object"
    ? JSON.parse(JSON.stringify(existingWorldDefinition))
    : {};

  const objectArray = objects || [];
  const rawMeshDefs = objectArray
    .map(serializeMesh)
    .filter(Boolean);
  const meshDefs = compactVoxelDefinitions(compactTerrainDefinitions(rawMeshDefs));
  const lightDefs = (lights || [])
    .map(serializeLight)
    .filter(Boolean);

  const shouldFallbackToExistingObjects = meshDefs.length === 0
    && objectArray.length > 0
    && Array.isArray(existing.objects)
    && existing.objects.length > 0;
  if (shouldFallbackToExistingObjects) {
    console.warn("[worldSave] Retaining previously saved objects because serialization returned 0 meshes after environment update.");
  }

  const finalMeshDefs = shouldFallbackToExistingObjects ? existing.objects : meshDefs;
  const worldRules = movementState?.worldRules || {};
  const environment = buildEnvironmentMeta(movementState);
  const gravityModel = normalizeGravityModel(movementState?.gravityModel || existing?.metadata?.gravityModel || existing?.gravityModel || {});
  const multiplayer = normalizeMetaWorldMultiplayer(movementState?.multiplayer || existing?.metadata?.multiplayer || existing?.multiplayer || {});
  const temporalState = movementState?.temporal || window.VRWorldContext?.temporalController?.getSettings?.() || existing?.metadata?.temporal || {};
  const temporal = {
    staticTimeEnabled: temporalState.staticTimeEnabled === true,
    staticTimeSeconds: Number.isFinite(temporalState.staticTimeSeconds) ? round3(temporalState.staticTimeSeconds) : 0,
    timeScale: Number.isFinite(temporalState.timeScale) ? round3(temporalState.timeScale) : 1,
    samplingRateHz: Number.isFinite(temporalState.samplingRateHz) ? round3(temporalState.samplingRateHz) : 10
  };
  const metadata = {
    ...(existing.metadata || {}),
    source: existing?.metadata?.source || "GameView",
    lastSavedAt: new Date().toISOString(),
    playerRules: {
      allowFly: worldRules.allowFly === true,
      allowRoll: worldRules.allowRoll === true,
      allowPitch: worldRules.allowPitch === true,
      allowPlace: worldRules.allowPlace === true,
      allowBreak: worldRules.allowBreak === true,
      allowInspect: worldRules.allowInspect === true,
      allowToolUse: worldRules.allowToolUse === true,
      allowSave: worldRules.allowSave === true
    },
    editorGravityEnabled: movementState?.editorGravityEnabled !== false,
    playerSkills: movementState?.playerSkills || existing?.metadata?.playerSkills || existing?.playerSkills || undefined,
    playerCharacter: movementState?.playerCharacter || existing?.metadata?.playerCharacter || existing?.playerCharacter || undefined,
    environment,
    gravityModel,
    temporal,
    multiplayer
  };

  return {
    ...existing,
    worldMode: movementState?.worldMode === "2d" ? "2d" : "3d",
    environment,
    gravityModel,
    multiplayer,
    metadata,
    objects: finalMeshDefs.concat(existing.metadata?.creature?[]:lightDefs)
  };
}

export { injectWorldDefinitionIntoHtml } from "./WorldHtmlSerialization.mjs";

export { saveCurrentWorldFile } from "./WorldDocumentSave.mjs";
