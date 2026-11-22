import {disposeWildlife} from '../../../MetaWorld/WorldMap/Population.mjs';
import {installWorldMapAuthoring} from '../../../MetaWorld/WorldMap/Bridge.mjs';
import {installAnatomyEditor} from '/MetaWorld/Creatures/AnatomyEditor.mjs';
import {speciesById as creatureSpeciesById} from '/MetaWorld/Mobs/Registry.mjs';
import {installCreaturePreview} from '/MetaWorld/Creatures/Preview.mjs';
import {readWorldHtml,readWorldDraft} from '/MetaWorld/WorldDocumentDrafts.mjs';
import {startCreatureSession,captureCreatureSession} from '/MetaWorld/Creatures/Session.mjs';
import {validateCreatureWorld,extractCreatureWorld} from '/MetaWorld/Creatures/Document.mjs';
import {prepareCreatureWorld,builtInWorld,restoreCreatureMetadata} from '/MetaWorld/Creatures/WorldIntegration.mjs';
import {createMob} from '/MetaWorld/Mobs/Runtime.mjs';
import {installMobAuthoring} from '/MetaWorld/Mobs/Authoring.mjs';
// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/worldLoading.mjs
// This file loads a world definition from the server and builds its scene objects. The loader registers live MetaWorld layer data for side panels.
import {installEducationalWorldBridge} from '/Education/WorldLinks.mjs';
import { installWorldResourceDrops } from '/ResourceDrop/WorldResourceDrops.mjs';
import {installConstructionEditing} from '../../../MetaWorld/ConstructionEditing/Session.mjs';

import {installSessionAuthoring} from '../../../MetaWorld/SessionVoxels/Authoring.mjs';
import {worldSession,confirmWorldSessionReplacement} from '../../../MetaWorld/SessionVoxels/WorldSession.mjs';
import {createConstruction} from '../../../MetaWorld/Constructions/ConstructionRuntime.mjs';
import {installConstructionAuthoring} from '../../../MetaWorld/Constructions/Authoring.mjs';
import { createModelWorldObject, installModelWorldCommand } from "/Models/ModelWorldAsset.mjs";
import { createDownloadedImagePlane, installDownloadedImageCommand } from "/MetaWorld/DownloadedImagePlane.mjs";
import {createArcheryTarget} from '/MetaWorld/ArcheryTarget/Runtime.mjs';
import {installTargetAuthoring} from '/MetaWorld/ArcheryTarget/Authoring.mjs';
import { createTextObject } from '../../../MetaWorld/Text/TextRuntime.mjs';
import { installTextAuthoring } from '../../../MetaWorld/Text/TextAuthoringBridge.mjs';
import { terrainGridFromDefinition } from "../../../MetaWorld/TerrainRepresentation/GridDefinition.mjs";
import { installTerrainRepresentation } from "../../../MetaWorld/TerrainRepresentation/Authoring.mjs";
import { installVoxelWorldAuthoring } from "../../../MetaWorld/ProceduralVoxelWorld/VoxelWorldAuthoringBridge.mjs";
import { installSoundAuthoring } from '../../../MetaWorld/Sounds/SoundAuthoringBridge.mjs';
import { installPathAuthoring } from "../../../MetaWorld/Paths/PathAuthoringBridge.mjs";
import { createPathObject } from "../../../MetaWorld/Paths/PathRuntime.mjs";
import { validatePath } from "../../../MetaWorld/Paths/PathDefinition.mjs";
import { selectMetaWorldObject } from "../../../MetaWorld/MetaWorldLayerState.mjs";
import { createProceduralVoxelWorld } from "../../../MetaWorld/ProceduralVoxelWorld/ProceduralVoxelWorldRuntime.mjs";
import { validateVoxelWorld } from "../../../MetaWorld/ProceduralVoxelWorld/VoxelWorldDefinition.mjs";
import { guardWorldLayerBridge } from "/MetaWorld/WorldAuthoringPermissions.mjs";
import { projectIframe } from "./iframeProjection.mjs";
import { serializeMesh } from "./worldSave.mjs";
import { createEquationColliderPlaneMesh, makePlaneColliderRef, syncPlaneWaterVolumeRef } from "./equationColliderTool.mjs";
import { readWorldGravityModel } from "./gravityModel.mjs";
import { createTerrainSurfaceColliderRef } from "./TerrainTool/terrainSurfaceMesh.mjs";
import {
  DEFAULT_WORLD_GAS_MATERIAL_FILE,
  DEFAULT_WORLD_GAS_MATERIAL_ID,
  DEFAULT_WORLD_OBJECT_MATERIAL_ID,
  applyDefaultWorldObjectPhysicsMaterial,
  materialFileForWorldObjectMaterial,
  readWorldObjectMatterState,
  readWorldObjectPhysicsMaterialId,
} from "/MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";
import {
  clearActiveMetaWorldLayerBridge,
  notifyMetaWorldLayersChanged,
  setActiveMetaWorldLayerBridge,
} from "/MetaWorld/MetaWorldLayerState.mjs";
import { normalizeMetaWorldMultiplayer } from "/MetaWorld/MetaWorldMultiplayerConfig.mjs";
import {
  createDefaultExpressionLayer,
  createExpressionLayerColliderRef,
  createExpressionLayerObject,
  disposeExpressionObject,
  normalizeExpressionLayer,
} from "/MetaWorld/Expressions/ExpressionLayerObjects.mjs";

export function normalizeWorldPath(filePath) {
  if (!filePath) return "";
  const normalized = filePath.replace(/\\/g, "/");
  const notebookMarker = "/Notebook/";
  const idx = normalized.indexOf(notebookMarker);
  if (idx !== -1) return normalized.slice(idx + notebookMarker.length);
  const withoutLeading = normalized.replace(/^\/+/, "");
  if (withoutLeading.startsWith("./")) {
    return withoutLeading.slice(2);
  }
  if (withoutLeading.startsWith("Notebook/")) {
    return withoutLeading.slice("Notebook/".length);
  }
  return withoutLeading;
}

let objectFileGeometryApplier = null;
let objectFileGeometryLoaderPromise = null;
let imagePlaneTextureApplier = null;
let imagePlaneLoaderPromise = null;
let stlLoaderPromise = null;
let metaWorldRuntimePromise = null;

const IFRAME_HOST_PAGE_SOURCE = "nodevision://host-page";
const IFRAME_HOST_PAGE_KIND = "host-page";

function readIframeObjectSourceKind(def = {}) {
  const iframe = def.iframeObject && typeof def.iframeObject === "object" ? def.iframeObject : {};
  return String(def.iframeSourceKind || def.sourceKind || iframe.iframeSourceKind || iframe.sourceKind || "").trim().toLowerCase();
}

function isHostPageIframeSource(src, sourceKind = "") {
  return String(sourceKind || "").trim().toLowerCase() === IFRAME_HOST_PAGE_KIND
    || String(src || "").trim().toLowerCase() === IFRAME_HOST_PAGE_SOURCE;
}

function readEmbeddingHostPageUrl() {
  if (typeof window === "undefined") return "about:blank";
  const candidates = [];
  let framed = false;
  try {
    framed = Boolean(window.parent && window.parent !== window);
  } catch {
    framed = true;
  }
  if (framed) {
    try {
      if (window.parent?.location?.href) candidates.push(window.parent.location.href);
    } catch {}
    try {
      if (window.top && window.top !== window && window.top.location?.href) candidates.push(window.top.location.href);
    } catch {}
    if (typeof document !== "undefined" && document.referrer) candidates.push(document.referrer);
  }
  if (window.location?.href) candidates.push(window.location.href);
  return candidates.map((value) => String(value || "").trim()).find(Boolean) || "about:blank";
}

async function ensureMetaWorldRuntime() {
  if (!metaWorldRuntimePromise) {
    metaWorldRuntimePromise = import("/MetaWorld/MetaWorldRuntime.mjs");
  }
  return metaWorldRuntimePromise;
}

async function ensureObjectFileGeometryApplier() {
  if (objectFileGeometryApplier) return objectFileGeometryApplier;
  if (!objectFileGeometryLoaderPromise) {
    objectFileGeometryLoaderPromise = import("./objectFileLoader.mjs")
      .then((mod) => {
        objectFileGeometryApplier = mod.applyObjectFileGeometry;
        return objectFileGeometryApplier;
      })
      .catch((err) => {
        console.warn("Object file geometry loader failed to load:", err);
        objectFileGeometryLoaderPromise = null;
        objectFileGeometryApplier = null;
        return null;
      });
  }
  return objectFileGeometryLoaderPromise;
}

async function ensureStlLoader() {
  if (stlLoaderPromise) return stlLoaderPromise;
  stlLoaderPromise = import("/lib/three/STLLoader.js").then((mod) => new mod.STLLoader());
  return stlLoaderPromise;
}

async function ensureImagePlaneTextureApplier() {
  if (imagePlaneTextureApplier) return imagePlaneTextureApplier;
  if (!imagePlaneLoaderPromise) {
    imagePlaneLoaderPromise = import("./imagePlaneLoader.mjs")
      .then((mod) => {
        imagePlaneTextureApplier = mod.applyImagePlaneTexture;
        return imagePlaneTextureApplier;
      })
      .catch((err) => {
        console.warn("Image plane loader failed to load:", err);
        imagePlaneLoaderPromise = null;
        imagePlaneTextureApplier = null;
        return null;
      });
  }
  return imagePlaneLoaderPromise;
}

function disposeCurrentMetaWorld(ctx = window.VRWorldContext) {
  clearActiveMetaWorldLayerBridge();
  if (ctx?.metaWorldRuntime?.dispose) {
    ctx.metaWorldRuntime.dispose();
  }
  if (ctx) ctx.metaWorldRuntime = null;
}

function parseMetaWorldDocument(htmlText) {
  if (!String(htmlText || "").includes("nodevision-metaworld")) return null;
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const script = doc.getElementById("nodevision-metaworld");
  if (!script || script.type !== "application/json") return null;
  return doc;
}


function readLayerObjectId(def, index) {
  const candidates = [def?.id, def?.tag, def?.name, def?.label, def?.title];
  const explicit = candidates.find((value) => typeof value === "string" && value.trim());
  return explicit ? explicit.trim() : "metaworld-object-" + index;
}

function readLayerObjectName(def, objectId, index) {
  const candidates = [def?.name, def?.title, def?.label, def?.tag, def?.id];
  const explicit = candidates.find((value) => typeof value === "string" && value.trim());
  return explicit ? explicit.trim() : objectId || "Object " + (index + 1);
}

function readLayerObjectType(def, object3d) {
  if (typeof def?.layerType === "string" && def.layerType.trim()) return def.layerType.trim();
  if (typeof def?.type === "string" && def.type.trim()) return def.type.trim();
  if (typeof object3d?.userData?.nvType === "string" && object3d.userData.nvType.trim()) return object3d.userData.nvType.trim();
  if (object3d?.isLight) return "light";
  return "mesh";
}

function isExpressionLayerType(type) {
  return type === "functionSurface" || type === "functionCurve" || type === "parametricCurve";
}

function isEquationObjectDefinition(def) {
  return def?.type === "equation-collider-plane" || def?.type === "equation-inequality";
}

function readExpressionRenderDistance(camera) {
  const far = Number(camera?.far);
  return Number.isFinite(far) && far > 0 ? far : 1000;
}

function getExpressionLayerOptions(camera) {
  return { renderDistance: readExpressionRenderDistance(camera) };
}

function updateDefinitionVisibility(def, visible) {
  if (!def || typeof def !== "object") return;
  def.visible = visible;
  def.hidden = !visible;
}

function markMetaWorldLayersDirty(worldData) {
  if (!worldData || typeof worldData !== "object") return;
  if (!worldData.metadata || typeof worldData.metadata !== "object") worldData.metadata = {};
  worldData.metadata.visibilityDirty = true;
  worldData.metadata.layersDirty = true;
}

function updateStateWorldVisibility(state, objectId, visible) {
  const candidates = [state?.currentWorldDefinition, window.VRWorldContext?.currentWorldDefinition];
  candidates.forEach((world) => {
    const objects = Array.isArray(world?.objects) ? world.objects : [];
    const target = objects.find((entry, index) => readLayerObjectId(entry, index) === objectId);
    updateDefinitionVisibility(target, visible);
    markMetaWorldLayersDirty(world);
  });
}

function syncBridgeWorldState(state, worldData) {
  if (state) state.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
  if (window.VRWorldContext) {
    window.VRWorldContext.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
  }
}

function removeObjectFromArray(items, value) {
  if (!Array.isArray(items)) return;
  const idx = items.indexOf(value);
  if (idx !== -1) items.splice(idx, 1);
}

const PRIMITIVE_WORLD_OBJECT_TYPES = new Set(["box", "sphere", "cylinder", "torus", "cone", "pyramid"]);
const FLYING_CARPET_TYPE = "flying-carpet";
const FLYING_CARPET_DEFAULT_SIZE = [2, 0.08, 2];
const FLYING_CARPET_DEFAULT_COLOR = "#6f63d9";
const FLYING_CARPET_DEFAULT_EMISSIVE = "#24205f";
const SOUND_OBJECT_DEFAULT_VOLUME = 0.8;
const SOUND_OBJECT_DEFAULT_RANGE = 14;
const VOXEL_PATTERN_TYPE = "voxel-pattern";

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function finiteNumberArray(value, length) {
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

function expandVoxelPatternDefinitions(defs = []) {
  const expanded = [];
  for (let index = 0; index < defs.length; index += 1) {
    expanded.push(...expandVoxelPatternDefinition(defs[index], index));
  }
  return expanded;
}


function ensurePrimitiveSize(def) {
  const type = String(def?.type || "box").toLowerCase();
  if (Array.isArray(def.size) && def.size.length > 0) return def.size;
  if (type === "box") def.size = [1, 1, 1];
  else if (type === "sphere") def.size = [0.5];
  else if (type === "cylinder") def.size = [0.5, 1];
  else if (type === "torus") def.size = [1, 0.25];
  else if (type === "cone" || type === "pyramid") def.size = [0.5, 1];
  return def.size;
}

function createWorldMeshMaterial(THREE, materialOpts = null, fallbackColor = "#888") {
  const opts = materialOpts || { color: fallbackColor };
  if (opts.isLiquid === true) {
    return new THREE.MeshBasicMaterial({
      color: opts.color || fallbackColor || "#2f83b7",
      transparent: true,
      opacity: Number.isFinite(opts.opacity) ? opts.opacity : 0.48,
      depthWrite: false,
      side: opts.side || THREE.DoubleSide,
      toneMapped: false
    });
  }
  return new THREE.MeshStandardMaterial(opts);
}

function clampSoundNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeSoundObjectVolume(value, fallback = SOUND_OBJECT_DEFAULT_VOLUME) {
  return clampSoundNumber(value, 0, 1, fallback);
}

function normalizeSoundObjectRange(value, fallback = SOUND_OBJECT_DEFAULT_RANGE) {
  return clampSoundNumber(value, 0, 10000, fallback);
}

function readSoundObjectSource(def = {}) {
  return String(def.audioDataUrl || def.soundDataUrl || def.dataUrl || def.audioFile || def.soundFile || def.audioSrc || def.src || def.audioAssetPath || "").trim();
}

function isSoundObjectDefinition(def) {
  const type = String(def?.type || "").toLowerCase();
  return type === "sound-object" || type === "sound" || (type === "asset" && String(def?.assetType || "").toLowerCase() === "audio");
}

function isAbsoluteMediaSource(value) {
  const text = String(value || "").trim();
  return text.startsWith("data:") || text.startsWith("blob:") || /^https?:/i.test(text) || text.startsWith("/");
}

function notebookMediaUrl(path) {
  const normalized = normalizeWorldPath(String(path || ""));
  const segments = normalized.split("/").filter(Boolean).map((segment) => encodeURIComponent(segment));
  return segments.length ? "/Notebook/" + segments.join("/") : "";
}

function dirnameNotebookPath(path = "") {
  const normalized = normalizeWorldPath(String(path || ""));
  const parts = normalized.split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

function joinNotebookRelativePath(basePath = "", relativePath = "") {
  const stack = dirnameNotebookPath(basePath).split("/").filter(Boolean);
  String(relativePath || "").split("/").forEach((part) => {
    if (!part || part === ".") return;
    if (part === "..") stack.pop();
    else stack.push(part);
  });
  return stack.join("/");
}

function resolveSoundObjectUrl(def = {}, baseWorldPath = "") {
  const inline = String(def.audioDataUrl || def.soundDataUrl || def.dataUrl || "").trim();
  if (inline) return inline;
  const linked = String(def.audioLinkedPath || def.linkedPath || def.audioFile || def.soundFile || "").trim();
  const source = linked || String(def.audioSrc || def.src || def.audioAssetPath || "").trim();
  if (!source) return "";
  if (isAbsoluteMediaSource(source)) return source;
  const notebookPath = source.startsWith("./") || source.startsWith("../")
    ? joinNotebookRelativePath(baseWorldPath || window.VRWorldContext?.currentWorldPath || window.selectedFilePath || "", source)
    : normalizeWorldPath(source);
  return notebookMediaUrl(notebookPath);
}

function soundDefinitionFromMesh(mesh) {
  const data = mesh?.userData || {};
  const sound = data.soundObject && typeof data.soundObject === "object" ? data.soundObject : {};
  return {
    ...sound,
    src: data.soundSource || sound.src || data.audioAssetPath || "",
    audioFile: data.soundFile || sound.audioFile || "",
    audioDataUrl: data.soundDataUrl || sound.audioDataUrl || "",
    audioLinkedPath: data.soundLinkedPath || sound.audioLinkedPath || sound.linkedPath || "",
    volume: data.soundVolume ?? sound.volume,
    range: data.soundRange ?? sound.range,
    loop: data.soundLoop !== false && sound.loop !== false
  };
}

const blockedSoundRuntimes = new Set();
let soundUnlockHandlersInstalled = false;

function flushBlockedSoundRuntimes() {
  Array.from(blockedSoundRuntimes).forEach((runtime) => {
    blockedSoundRuntimes.delete(runtime);
    if (runtime) runtime.playBlocked = false;
    tryPlaySoundRuntime(runtime);
  });
}

function ensureSoundUnlockHandlers() {
  if (soundUnlockHandlersInstalled || typeof document === "undefined") return;
  soundUnlockHandlersInstalled = true;
  document.addEventListener("pointerdown", flushBlockedSoundRuntimes, true);
  document.addEventListener("keydown", flushBlockedSoundRuntimes, true);
}

function tryPlaySoundRuntime(runtime) {
  if (!runtime?.audio || runtime.disposed || runtime.completed || !runtime.audible || runtime.playPromise || runtime.playBlocked) return;
  const result = runtime.audio.play?.();
  if (!result || typeof result.then !== "function") return;
  runtime.playPromise = result
    .then(()=>{if(runtime.disposed||!runtime.audible)runtime.audio.pause();})
    .catch(() => {
      if(runtime.disposed || !runtime.audible)return;
      runtime.playBlocked = true;
      blockedSoundRuntimes.add(runtime);
      ensureSoundUnlockHandlers();
    })
    .finally(() => {
      runtime.playPromise = null;
    });
}

export function disposeSoundObjectRuntime(target) {
  const runtime = target?.audio ? target : target?.userData?.soundRuntime;
  if (!runtime) return;
  runtime.disposed=true;runtime.audible=false;
  blockedSoundRuntimes.delete(runtime);
  try {
    runtime.audio?.pause?.();
    if (runtime.audio) runtime.audio.src = "";
    runtime.audio?.load?.();
  } catch (err) {
    console.warn("Sound Object cleanup failed:", err);
  }
  if (target?.userData?.soundRuntime === runtime) delete target.userData.soundRuntime;
}

function updateSoundObjectRuntime(mesh, listenerPosition = null) {
  const runtime = mesh?.userData?.soundRuntime;
  if (!runtime?.audio) return;
  const sound = soundDefinitionFromMesh(mesh);
  runtime.baseVolume = normalizeSoundObjectVolume(sound.volume);
  runtime.range = normalizeSoundObjectRange(sound.range);
  let visible = mesh.userData?.soundEnabled !== false;
  for(let parent=mesh;parent;parent=parent.parent)if(parent.visible===false)visible=false;
  let attenuation = visible ? 1 : 0;
  if (listenerPosition?.distanceTo) {
    const position=mesh.getWorldPosition ? mesh.getWorldPosition(mesh.position.clone()) : mesh.position;
    const distance = listenerPosition.distanceTo(position);
    attenuation = runtime.range > 0 ? Math.max(0, 1 - distance / runtime.range) : (distance <= 0.001 ? 1 : 0);
  }
  if(!visible)attenuation=0;
  runtime.audible=visible && attenuation>0;
  runtime.audio.loop = sound.loop !== false;
  runtime.audio.volume = Math.max(0, Math.min(1, runtime.baseVolume * attenuation));
  if(!runtime.audible){blockedSoundRuntimes.delete(runtime);runtime.playBlocked=false;runtime.completed=false;runtime.audio.pause();}
  else if (runtime.audio.paused && runtime.sourceUrl) tryPlaySoundRuntime(runtime);
}

function attachSoundObjectRuntime(mesh, def = {}, baseWorldPath = "") {
  if (!mesh?.userData) return null;
  const sourceUrl = resolveSoundObjectUrl(def, baseWorldPath);
  const existing = mesh.userData.soundRuntime;
  if (existing && existing.sourceUrl !== sourceUrl) disposeSoundObjectRuntime(mesh);
  if (!sourceUrl || typeof Audio === "undefined") return null;
  if (mesh.userData.soundRuntime) {
    updateSoundObjectRuntime(mesh, window.VRWorldContext?.controls?.getObject?.().position || window.VRWorldContext?.camera?.position || null);
    return mesh.userData.soundRuntime;
  }
  const audio = new Audio(sourceUrl);
  audio.loop = def.loop !== false;
  audio.preload = "auto";
  audio.volume = 0;
  const runtime = { audio, sourceUrl, target: mesh, baseVolume: normalizeSoundObjectVolume(def.volume), range: normalizeSoundObjectRange(def.range), playPromise: null, playBlocked: false };
  audio.addEventListener('ended',()=>{runtime.completed=true;});
  mesh.userData.soundRuntime = runtime;
  mesh.userData.updateSoundObjectRuntime = (listenerPosition) => updateSoundObjectRuntime(mesh, listenerPosition);
  mesh.userData.syncSoundObjectRuntime = () => attachSoundObjectRuntime(mesh, soundDefinitionFromMesh(mesh), baseWorldPath);
  updateSoundObjectRuntime(mesh, window.VRWorldContext?.controls?.getObject?.().position || window.VRWorldContext?.camera?.position || null);
  return runtime;
}

function attachSoundObjectDefinitionToMesh(mesh, def = {}, baseWorldPath = "") {
  if (!mesh?.userData) return false;
  const source = readSoundObjectSource(def);
  const volume = normalizeSoundObjectVolume(def.volume ?? def.soundVolume);
  const range = normalizeSoundObjectRange(def.range ?? def.soundRange);
  const linked = String(def.audioLinkedPath || def.linkedPath || def.audioFile || def.soundFile || "").trim();
  const inline = String(def.audioDataUrl || def.soundDataUrl || def.dataUrl || "").trim();
  mesh.userData.nvType = "sound-object";
  mesh.userData.audioAssetPath = source;
  mesh.userData.soundSource = source;
  mesh.userData.soundFile = linked;
  mesh.userData.soundLinkedPath = linked;
  mesh.userData.soundDataUrl = inline;
  mesh.userData.soundVolume = volume;
  mesh.userData.soundRange = range;
  mesh.userData.soundLoop = def.loop !== false;
  mesh.userData.soundObject = {
    src: source,
    audioFile: linked,
    audioDataUrl: inline,
    audioLinkedPath: linked,
    volume,
    range,
    loop: def.loop !== false
  };
  attachSoundObjectRuntime(mesh, { ...mesh.userData.soundObject }, baseWorldPath);
  return Boolean(source);
}

function createSoundObjectMesh(THREE, def = {}, baseWorldPath = "") {
  const size = Array.isArray(def.size) && Number.isFinite(Number(def.size[0])) ? Math.max(0.08, Number(def.size[0])) : 0.25;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(size, 24, 16),
    createWorldMeshMaterial(THREE, { color: def.color || "#44aaff", emissive: def.emissive || "#113355", emissiveIntensity: Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.35 })
  );
  attachSoundObjectDefinitionToMesh(mesh, def, baseWorldPath);
  return mesh;
}

function createPrimitiveWorldMesh(THREE, def, materialOpts = null) {
  if (!THREE || !def || typeof def !== "object") return null;
  const type = String(def.type || "box").toLowerCase();
  if (!PRIMITIVE_WORLD_OBJECT_TYPES.has(type)) return null;
  const size = ensurePrimitiveSize(def);
  const material = createWorldMeshMaterial(THREE, materialOpts, def.color || "#888");

  if (type === "box") {
    return new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  }
  if (type === "sphere") {
    return new THREE.Mesh(new THREE.SphereGeometry(size[0], 32, 32), material);
  }
  if (type === "cylinder") {
    const radius = size[0];
    const height = size[1];
    return new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24), material);
  }
  if (type === "cone") {
    const radius = size[0];
    const height = size[1];
    return new THREE.Mesh(new THREE.ConeGeometry(radius, height, 32), material);
  }
  if (type === "pyramid") {
    const radius = size[0];
    const height = size[1];
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 4), material);
    mesh.rotation.y = Math.PI / 4;
    return mesh;
  }
  if (type === "torus") {
    const radius = size[0];
    const tube = size[1];
    return new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 16, 64), material);
  }
  return null;
}

function normalizeFlyingCarpetSize(def = {}) {
  const size = finiteNumberArray(def.size, 3) || FLYING_CARPET_DEFAULT_SIZE;
  return [
    Math.max(0.2, Math.abs(size[0])),
    Math.max(0.02, Math.abs(size[1])),
    Math.max(0.2, Math.abs(size[2]))
  ];
}

function createFlyingCarpetWorldMesh(THREE, def = {}) {
  const size = normalizeFlyingCarpetSize(def);
  const carpet = def.flyingCarpet && typeof def.flyingCarpet === "object" ? def.flyingCarpet : {};
  def.size = size;
  def.shape = "box";
  if (!def.color) def.color = FLYING_CARPET_DEFAULT_COLOR;
  def.collider = def.collider !== false;
  def.collidable = def.collider;
  def.isSolid = def.collider;
  def.vehicle = true;
  def.mountable = true;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    createWorldMeshMaterial(THREE, {
      color: def.color || FLYING_CARPET_DEFAULT_COLOR,
      emissive: def.emissive || FLYING_CARPET_DEFAULT_EMISSIVE,
      emissiveIntensity: Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.2,
      roughness: Number.isFinite(def.roughness) ? def.roughness : 0.78,
      metalness: Number.isFinite(def.metalness) ? def.metalness : 0.03
    }, FLYING_CARPET_DEFAULT_COLOR)
  );
  mesh.userData.nvType = FLYING_CARPET_TYPE;
  mesh.userData.isVehicle = true;
  mesh.userData.vehicleType = FLYING_CARPET_TYPE;
  mesh.userData.mountable = true;
  mesh.userData.flyingCarpet = {
    ...carpet,
    size,
    speedMultiplier: Number.isFinite(Number(carpet.speedMultiplier)) ? Number(carpet.speedMultiplier) : 0.92,
    verticalSpeedMultiplier: Number.isFinite(Number(carpet.verticalSpeedMultiplier)) ? Number(carpet.verticalSpeedMultiplier) : 0.78,
    riderSurfaceOffset: Number.isFinite(Number(carpet.riderSurfaceOffset)) ? Math.max(0, Number(carpet.riderSurfaceOffset)) : 0.03
  };
  return mesh;
}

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

function isLiquidMaterialDefinition(def = {}) {
  return readWorldObjectMatterState(def, def?.isWater === true || readMaterialName(def) === "water" ? "liquid" : "") === "liquid";
}

function shouldUseDefaultPhysicsMaterial(def = {}) {
  return !isLiquidMaterialDefinition(def)
    && (def?.isSolid === true || def?.collidable === true || def?.collider === true);
}

function ensureWorldObjectPhysicsMaterial(def = {}) {
  if (shouldUseDefaultPhysicsMaterial(def)) applyDefaultWorldObjectPhysicsMaterial(def);
  return readWorldObjectPhysicsMaterialId(def, isLiquidMaterialDefinition(def) ? "water" : "");
}

function readResolvedPhysicsMaterialId(def = {}) {
  if (isLiquidMaterialDefinition(def)) return readWorldObjectPhysicsMaterialId(def, "water");
  if (shouldUseDefaultPhysicsMaterial(def)) {
    return readWorldObjectPhysicsMaterialId(def, DEFAULT_WORLD_OBJECT_MATERIAL_ID);
  }
  return readWorldObjectPhysicsMaterialId(def, "");
}

function applyPhysicsMaterialToMesh(mesh, materialId) {
  if (!mesh?.userData || !materialId) return;
  mesh.userData.physicsMaterialId = materialId;
  mesh.userData.physicsMaterialFile = materialFileForWorldObjectMaterial(materialId);
}

function attachPhysicsMaterialToCollider(colliderRef, materialId) {
  if (colliderRef && materialId) colliderRef.materialId = materialId;
  return colliderRef;
}

function makeObjectColliderRef(THREE, mesh, def, shape) {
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

function attachObjectFileDefinitionToMesh(mesh, def = {}) {
  if (!mesh?.userData) return false;
  const objectPath = typeof def.objectFile === "string" ? def.objectFile : "";
  const objectFormat = typeof def.objectFormat === "string"
    ? def.objectFormat
    : (typeof def.objectFileFormat === "string" ? def.objectFileFormat : "");
  const objectName = typeof def.objectFileName === "string" ? def.objectFileName : "";
  const objectDataUrl = typeof def.objectDataUrl === "string"
    ? def.objectDataUrl
    : (typeof def.objectFileDataUrl === "string" ? def.objectFileDataUrl : "");
  const objectText = typeof def.objectText === "string"
    ? def.objectText
    : (typeof def.objectFileText === "string" ? def.objectFileText : "");
  mesh.userData.objectFilePath = objectPath;
  mesh.userData.objectFileFormat = objectFormat;
  mesh.userData.objectFileName = objectName;
  mesh.userData.objectFileDataUrl = objectDataUrl;
  mesh.userData.objectFileText = objectText;
  mesh.userData.objectFileColliderBinding = def.colliderBinding === "geometry" || def.collider === true || def.collidable === true || def.isSolid === true ? "geometry" : "none";
  return Boolean(objectPath || objectDataUrl || objectText);
}

function readIframeObjectSource(def = {}) {
  const iframe = def.iframeObject && typeof def.iframeObject === "object" ? def.iframeObject : {};
  const sourceKind = readIframeObjectSourceKind(def);
  const src = String(def.iframeSrc || def.src || def.url || def.href || iframe.src || iframe.iframeSrc || "").trim();
  return isHostPageIframeSource(src, sourceKind) ? IFRAME_HOST_PAGE_SOURCE : src;
}

function readIframeObjectTitle(def = {}) {
  const iframe = def.iframeObject && typeof def.iframeObject === "object" ? def.iframeObject : {};
  return String(def.iframeTitle || def.title || iframe.title || iframe.iframeTitle || def.name || "iFrame").trim() || "iFrame";
}

function normalizeIframeObjectSize(def = {}) {
  const size = Array.isArray(def.size) ? def.size : [];
  const width = Number(size[0]);
  const height = Number(size[1]);
  const depth = Number(size[2]);
  return [
    Number.isFinite(width) && width > 0 ? width : 1.6,
    Number.isFinite(height) && height > 0 ? height : 0.9,
    Number.isFinite(depth) && depth > 0 ? depth : 0.04
  ];
}

function shortenIframeLabel(value, maxLength = 54) {
  const text = String(value || "").trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, Math.max(0, maxLength - 3)) + "...";
}

function createIframeObjectTexture(THREE, def = {}) {
  if (!THREE?.CanvasTexture || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sourceKind = readIframeObjectSourceKind(def);
  const rawSrc = readIframeObjectSource(def) || "about:blank";
  const src = isHostPageIframeSource(rawSrc, sourceKind) ? "containing webpage" : rawSrc;
  const title = readIframeObjectTitle(def);
  ctx.fillStyle = def.color || "#f8fbff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1f6feb";
  ctx.fillRect(0, 0, canvas.width, 42);
  ctx.strokeStyle = "#163760";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = "700 24px system-ui, sans-serif";
  ctx.fillText("iFrame", 18, 29);
  ctx.fillStyle = "#172033";
  ctx.font = "700 30px system-ui, sans-serif";
  ctx.fillText(shortenIframeLabel(title, 30), 28, 108);
  ctx.font = "18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  ctx.fillStyle = "#526173";
  ctx.fillText(shortenIframeLabel(src, 45), 28, 152);
  ctx.fillStyle = "#dbeafe";
  ctx.fillRect(28, 188, canvas.width - 56, 44);
  ctx.fillStyle = "#174268";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("Embedded web page surface", 44, 216);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createIframeObjectMaterial(THREE, def = {}) {
  const texture = createIframeObjectTexture(THREE, def);
  if (!texture) {
    return createWorldMeshMaterial(THREE, {
      color: def.color || "#f8fbff",
      emissive: "#183a5f",
      emissiveIntensity: 0.28
    });
  }
  const material = new THREE.MeshBasicMaterial({ color: "#ffffff", map: texture });
  material.userData = { ...(material.userData || {}), nvGeneratedIframeMaterial: true };
  return material;
}

function disposeIframeGeneratedMaterial(mesh) {
  const materials = Array.isArray(mesh?.material) ? mesh.material : [mesh?.material];
  materials.forEach((material) => {
    if (!material?.userData?.nvGeneratedIframeMaterial) return;
    material.map?.dispose?.();
    material.dispose?.();
  });
}

function iframeDefinitionFromMesh(mesh) {
  const data = mesh?.userData || {};
  const iframe = data.iframeObject && typeof data.iframeObject === "object" ? data.iframeObject : {};
  const sourceKind = readIframeObjectSourceKind(data);
  const src = isHostPageIframeSource(data.iframeSrc || iframe.iframeSrc || iframe.src, sourceKind)
    ? IFRAME_HOST_PAGE_SOURCE
    : (data.iframeSrc || iframe.iframeSrc || iframe.src || "about:blank");
  const normalizedSourceKind = isHostPageIframeSource(src, sourceKind) ? IFRAME_HOST_PAGE_KIND : sourceKind;
  return {
    ...iframe,
    src,
    iframeSrc: src,
    iframeSourceKind: normalizedSourceKind,
    title: data.iframeTitle || iframe.title || "Embedded Page",
    iframeTitle: data.iframeTitle || iframe.iframeTitle || iframe.title || "Embedded Page",
    sandbox: data.iframeSandbox ?? iframe.sandbox ?? "",
    allow: data.iframeAllow || iframe.allow || "",
    color: data.iframeColor || "#f8fbff"
  };
}

function attachIframeObjectDefinitionToMesh(THREE, mesh, def = {}) {
  if (!mesh?.userData) return false;
  const src = readIframeObjectSource(def) || "about:blank";
  const sourceKind = isHostPageIframeSource(src, readIframeObjectSourceKind(def)) ? IFRAME_HOST_PAGE_KIND : readIframeObjectSourceKind(def);
  const title = readIframeObjectTitle(def) || "Embedded Page";
  const sandbox = String(def.sandbox ?? def.iframeSandbox ?? "").trim();
  const allow = String(def.allow || def.iframeAllow || "").trim();
  mesh.userData.nvType = "iframe";
  mesh.userData.iframeSrc = src;
  mesh.userData.iframeTitle = title;
  mesh.userData.iframeSourceKind = sourceKind;
  mesh.userData.iframeSandbox = sandbox;
  mesh.userData.iframeAllow = allow;
  mesh.userData.iframeColor = def.color || "#f8fbff";
  mesh.userData.iframeObject = { loading: def.loading, allowfullscreen: def.allowfullscreen, iframeWidth: def.iframeWidth, iframeHeight: def.iframeHeight, iframeBorder: def.iframeBorder, iframeDocumentPath: def.iframeDocumentPath, iframeViewport: def.iframeViewport, src, iframeSrc: src, iframeSourceKind: sourceKind, title, iframeTitle: title, sandbox, allow };
  mesh.userData.refreshIframeObjectMaterial = () => {
    disposeIframeGeneratedMaterial(mesh);
    mesh.material = createIframeObjectMaterial(THREE, iframeDefinitionFromMesh(mesh));
  };
  disposeIframeGeneratedMaterial(mesh);
  mesh.material = createIframeObjectMaterial(THREE, { ...def, src, iframeSrc: src, iframeSourceKind: sourceKind, iframeTitle: title, title, sandbox, allow });
  return true;
}

function createIframeObjectMesh(THREE, def = {}) {
  const size = normalizeIframeObjectSize(def);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    createIframeObjectMaterial(THREE, def)
  );
  attachIframeObjectDefinitionToMesh(THREE, mesh, def);
  return mesh;
}

function resolveIframeObjectDomSource(src, sourceKind = "", documentPath = "") {
  const text = String(src || "").trim() || "about:blank";
  if (isHostPageIframeSource(text, sourceKind)) return readEmbeddingHostPageUrl();
  if (documentPath && !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(text)) {
    const base = '/Notebook/' + documentPath.replace(/^\/?Notebook\//, '').split('/').map(encodeURIComponent).join('/');
    return new URL(text, new URL(base, location.href)).href;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:/i.test(text)) return 'about:blank';
  if (text.startsWith("/") || text.startsWith("#") || text.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(text)) return text;
  let normalized = text;
  if (normalized.startsWith("./")) normalized = normalized.slice(2);
  while (normalized.startsWith("/")) normalized = normalized.slice(1);
  if (normalized.startsWith("Notebook/")) return "/" + normalized;
  return "/Notebook/" + normalized;
}

function getIframeOverlayLayer(panel) {
  if (!panel || typeof document === "undefined") return null;
  let layer = panel._vrIframeObjectOverlayLayer;
  if (layer?.isConnected) return layer;
  layer = document.createElement("div");
  layer.className = "gameview-iframe-object-overlays";
  Object.assign(layer.style, {
    position: "absolute",
    inset: "0",
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: "2"
  });
  panel.appendChild(layer);
  panel._vrIframeObjectOverlayLayer = layer;
  return layer;
}

function disposeIframeObjectOverlay(target) {
  const overlay = target?.userData?.iframeOverlay;
  overlay?.element?.remove?.();
  if (target?.userData) delete target.userData.iframeOverlay;
}

function syncIframeObjectOverlay(target, { panel, THREE, camera }) {
  if (!target?.userData || String(target.userData.nvType || "").toLowerCase() !== "iframe") return;
  const layer = getIframeOverlayLayer(panel);
  if (!layer || !THREE?.Vector3 || !camera) return;

  let overlay = target.userData.iframeOverlay;
  if (!overlay?.element?.isConnected) {
    const element = document.createElement("div");
    const frame = document.createElement("iframe");
    Object.assign(element.style, {
      position: "absolute",
      left: "0",
      top: "0",
      display: "none",
      overflow: "hidden",
      background: "#ffffff",
      border: "1px solid rgba(31, 111, 235, 0.48)",
      boxShadow: "0 8px 22px rgba(15, 23, 42, 0.18)",
      transformOrigin: "0 0"
    });
    Object.assign(frame.style, {
      width: "100%",
      height: "100%",
      border: "0",
      display: "block",
      background: "#ffffff",
      pointerEvents: "none"
    });
    frame.loading = "lazy";
    element.appendChild(frame);
    layer.appendChild(element);
    overlay = { element, frame, sourceKey: "", title: "", sandbox: null, allow: "" };
    target.userData.iframeOverlay = overlay;
  }

  const data = target.userData;
  const iframe = data.iframeObject && typeof data.iframeObject === "object" ? data.iframeObject : {};
  const sourceKind = readIframeObjectSourceKind(data);
  const src = isHostPageIframeSource(data.iframeSrc || iframe.iframeSrc || iframe.src, sourceKind)
    ? IFRAME_HOST_PAGE_SOURCE
    : (data.iframeSrc || iframe.iframeSrc || iframe.src || "about:blank");
  const title = data.iframeTitle || iframe.iframeTitle || iframe.title || "Embedded Page";
  const sandbox = String(data.iframeSandbox ?? iframe.sandbox ?? "").trim();
  const runtimeSandbox = sandbox.includes('allow-scripts') ? sandbox.split(/\s+/).filter(token => token !== 'allow-same-origin').join(' ') : sandbox;
  const allow = String(data.iframeAllow || iframe.allow || "").trim();
  if (overlay.rawSource !== src || overlay.sourceKind !== sourceKind) {
    overlay.resolvedSource = resolveIframeObjectDomSource(src, sourceKind, iframe.iframeDocumentPath);
    overlay.rawSource = src; overlay.sourceKind = sourceKind;
  }
  const sourceKey = overlay.resolvedSource;
  if (overlay.title !== title) {
    overlay.frame.title = title;
    overlay.title = title;
  }
  if (overlay.sandbox !== runtimeSandbox) {
    overlay.frame.setAttribute("sandbox", runtimeSandbox);
    overlay.sandbox = runtimeSandbox;
  }
  overlay.frame.loading = iframe.loading || 'lazy';
  overlay.frame.toggleAttribute('allowfullscreen', iframe.allowfullscreen === true);
  overlay.frame.style.border = iframe.iframeBorder || '0';
  if (overlay.sourceKey !== sourceKey) {
    overlay.frame.setAttribute("src", sourceKey);
    overlay.sourceKey = sourceKey;
  }

  if (overlay.allow !== allow) {
    if (allow) overlay.frame.setAttribute("allow", allow);
    else overlay.frame.removeAttribute("allow");
    overlay.allow = allow;
  }

  if (target.visible === false || target.parent?.visible === false) {
    overlay.element.style.display = "none";
    return;
  }
  target.updateMatrixWorld?.(true);
  camera.updateMatrixWorld?.();
  projectIframe(THREE, overlay, target, camera, panel.clientWidth || 1, panel.clientHeight || 1);

}

export function updateIframeObjectOverlays({ panel, THREE, objects, camera }) {
  const list = Array.isArray(objects) ? objects : [];
  const active = new Set();
  list.forEach((object) => {
    if (String(object?.userData?.nvType || "").toLowerCase() !== "iframe") {
      disposeIframeObjectOverlay(object);
      return;
    }
    syncIframeObjectOverlay(object, { panel, THREE, camera });
    if (object?.userData?.iframeOverlay?.element) active.add(object.userData.iframeOverlay.element);
  });
  const layer = panel?._vrIframeObjectOverlayLayer;
  if (!layer) return;
  Array.from(layer.children).forEach((child) => {
    if (!active.has(child)) child.remove();
  });
}

function disposeIframeObjectRuntime(target) {
  disposeIframeGeneratedMaterial(target);
  disposeIframeObjectOverlay(target);
  if (target?.userData) {
    delete target.userData.refreshIframeObjectMaterial;
  }
}

function applyObjectFileGeometryAsync(mesh) {
  void (async () => {
    const applier = await ensureObjectFileGeometryApplier();
    if (applier) await applier(mesh);
  })();
}

function makeUniqueObjectId(layerEntries, preferredId, type) {
  const existing = new Set(layerEntries.map((entry) => entry.id));
  const base = String(preferredId || "shape-" + (type || "object") + "-" + Date.now().toString(36)).trim();
  let candidate = base;
  let index = 1;
  while (existing.has(candidate)) {
    candidate = base + "-" + index;
    index += 1;
  }
  return candidate;
}

function readPortalLinkedPortalId(def) {
  const candidates = [def?.linkedPortalId, def?.portalLinkedPortalId, def?.targetPortalId, def?.portalTargetId];
  const explicit = candidates.find((value) => typeof value === "string" && value.trim());
  return explicit ? explicit.trim() : "";
}

function readPortalDestinationMode(def, sameWorld, linkedPortalId, spawn) {
  const rawMode = String(def?.portalDestinationMode || def?.destinationMode || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (["world", "metaworld", "file", "anotherworld"].includes(rawMode)) return "world";
  if (["coordinate", "coordinates", "point", "sameworldcoordinate"].includes(rawMode)) return "coordinate";
  if (["linkedportal", "linked", "bidirectional"].includes(rawMode)) return "linkedPortal";
  if (["linkedworldportal", "worldlinkedportal", "linkedmetaworldportal"].includes(rawMode)) return "linkedWorldPortal";
  if (linkedPortalId && sameWorld) return "linkedPortal";
  if (linkedPortalId) return "linkedWorldPortal";
  if (Array.isArray(spawn) && spawn.length >= 3) return "coordinate";
  if (!sameWorld) return "world";
  return "coordinate";
}

function readSpawnPointId(def, fallbackId = "") {
  const candidates = [def?.spawnId, def?.spawnPointId, def?.spawnPoint, def?.id, def?.tag, def?.name, def?.label, fallbackId];
  const explicit = candidates.find((value) => typeof value === "string" && value.trim());
  return explicit ? explicit.trim() : "default";
}

function readSpawnYaw(def, fallback = 0) {
  const yaw = Number(def?.spawnYaw ?? def?.yaw);
  return Number.isFinite(yaw) ? yaw : fallback;
}

function readSpawnPosition(def) {
  if (!Array.isArray(def?.position) || def.position.length < 3) return null;
  const position = def.position.slice(0, 3).map((value) => Number(value));
  return position.every(Number.isFinite) ? position : null;
}

function makeSpawnPointRef(def, fallbackId = "") {
  const position = readSpawnPosition(def);
  if (!position) return null;
  return {
    id: readSpawnPointId(def, fallbackId),
    position,
    yaw: readSpawnYaw(def, 0)
  };
}

export function registerMetaWorldLayerBridge({ state, filePath, worldData, layerEntries, THREE, scene, objects, colliders, portals, spawnPoints, waterVolumes, camera }) {
  if (!worldData || !Array.isArray(layerEntries)) {
    clearActiveMetaWorldLayerBridge();
    return;
  }

  const sourceId = "legacy-metaworld:" + (filePath || "active");
  const history = worldSession(filePath).history;
  const readBridgeExpressionOptions = () => getExpressionLayerOptions(camera || window.VRWorldContext?.camera);
  const managedObject = def => def?.type === 'mob' || def?.type === 'archery-target' || def?.type === 'construction' || ['gox-model','model-asset'].includes(def?.type) || def?.type === 'image-plane' || def?.type === 'terrain-surface' || PRIMITIVE_WORLD_OBJECT_TYPES.has(def?.type) || def?.type === "world-text" || def?.type === "physical-path" || def?.type === "procedural-voxel-world" || def?.type === "iframe" || def?.equationCollider?.infinite === true;
  const snapshotWorldObjects = () => {
    const meshes = new Map(layerEntries.map(entry => [entry.def, entry.object3d]));
    const definitions=(worldData.objects || []).map(def => {
      const mesh = meshes.get(def);
      return managedObject(def) && mesh ? { ...def, ...serializeMesh(mesh) } : def;
    });
    return JSON.stringify(worldData.metadata?.creature?{objects:definitions,creature:worldData.metadata.creature}:definitions);
  };
  const recordHistorySnapshot = () => {
    if (history.isRestoring) return;
    window.VRWorldContext?.sessionVoxels?.finish();
    history.undoStack.push(snapshotWorldObjects());
    if (history.undoStack.length > history.limit) history.undoStack.shift();
    history.redoStack.length = 0;
  };
  const attachLayerBreakHandler = (entry) => {
    if(entry.object3d){if(entry.def.educationalLinks!==undefined)entry.object3d.userData.educationalLinks=structuredClone(entry.def.educationalLinks);else delete entry.object3d.userData.educationalLinks;}
    if (!entry?.object3d) return;
    if (['mob','archery-target','construction','physical-path','world-text','gox-model','model-asset'].includes(entry.def?.type)) { entry.object3d.userData.onBreakTarget = () => bridge.removeObjectLayer(entry.id); return; }
    if (isExpressionLayerType(entry.def?.type)) {
      entry.object3d.userData.breakable = entry.def?.locked !== true;
      entry.object3d.userData.placedByPlayer = true;
      entry.object3d.userData.onBreakTarget = () => bridge.removeExpressionLayer(entry.id);
      return;
    }
    if (isEquationObjectDefinition(entry.def) || entry.def?.type === "portal" || entry.def?.type === "sound-object" || entry.def?.type === "iframe") {
      entry.object3d.userData.breakable = true;
      entry.object3d.userData.placedByPlayer = true;
      entry.object3d.userData.onBreakTarget = () => bridge.removeObjectLayer(entry.id);
    }
  };
  const removeColliderRef = (object3d) => {
    const colliderRef = object3d?.userData?.colliderRef;
    if (!colliderRef) return;
    removeObjectFromArray(colliders, colliderRef);
    delete object3d.userData.colliderRef;
  };
  const removeGameObjectRuntimeRefs = (object3d) => {
    // Preserve independently authored attachments while replacing their generated parent.
    for (const child of [...(object3d?.children || [])]) if (child.userData?.textRuntime) scene.add(child);
    object3d?.userData?.modelRuntime?.dispose();
    object3d?.userData?.textRuntime?.dispose();
    object3d?.userData?.archeryTargetRuntime?.dispose();
    object3d?.userData?.mobRuntime?.dispose();
    object3d?.userData?.constructionRuntime?.dispose();
    object3d?.userData?.pathRuntime?.dispose();
    object3d?.userData?.terrainRuntime?.dispose();
    object3d?.userData?.proceduralVoxelRuntime?.dispose();
    disposeSoundObjectRuntime(object3d);
    disposeIframeObjectRuntime(object3d);
    const portalRef = object3d?.userData?.portalRef;
    if (portalRef) {
      removeObjectFromArray(portals, portalRef);
      delete object3d.userData.portalRef;
    }
    const spawnPointRef = object3d?.userData?.spawnPointRef;
    if (spawnPointRef) {
      removeObjectFromArray(spawnPoints, spawnPointRef);
      delete object3d.userData.spawnPointRef;
    }
    if (Array.isArray(waterVolumes)) {
      for (let i = waterVolumes.length - 1; i >= 0; i -= 1) {
        const ref = waterVolumes[i];
        if (ref === object3d?.userData?.waterVolumeRef || ref?.target === object3d || ref?.object3d === object3d) {
          waterVolumes.splice(i, 1);
        }
      }
      if (object3d?.userData) delete object3d.userData.waterVolumeRef;
    }
  };
  const syncExpressionLayerCollider = (entry) => {
    if (!entry?.object3d || !isExpressionLayerType(entry.def?.type)) return;
    removeColliderRef(entry.object3d);
    const enabled = entry.def?.collider?.enabled === true;
    entry.object3d.userData.isSolid = enabled;
    entry.object3d.userData.physicsEnabled = enabled;
    if (!enabled || !Array.isArray(colliders)) return;
    const colliderRef = createExpressionLayerColliderRef(THREE, entry.object3d, entry.def, readBridgeExpressionOptions()) || { type: "box", box: new THREE.Box3().setFromObject(entry.object3d) };
    colliders.push(colliderRef);
    entry.object3d.userData.colliderRef = colliderRef;
  };
  const restoreWorldObjectsSnapshot = (snapshot) => {
    let restoredDefs = [];
    try {
      restoredDefs = JSON.parse(snapshot || "[]");
      if(restoredDefs.creature){const value=restoredDefs;worldData.objects=value.objects;restoreCreatureMetadata(worldData,value.creature,filePath);restoredDefs=worldData.objects;}
    } catch (err) {
      console.warn("MetaWorld undo restore failed:", err);
      return false;
    }
    if (!Array.isArray(restoredDefs)) restoredDefs = [];

    const inspector = window.VRWorldContext?.objectInspector;
    const selectedId = inspector?.getActiveTarget?.()?.userData?.metaWorldLayerId;
    const previousEntries = layerEntries.slice();
    const previousSources = new Map(previousEntries.filter(e=>e.object3d && (managedObject(e.def)||isExpressionLayerType(e.def?.type))).map(e=>[e.id,JSON.stringify(managedObject(e.def)?{...e.def,...serializeMesh(e.object3d)}:e.def)]));
    const previousById = new Map(previousEntries.map((entry) => [entry.id, entry]));
    const restoredIds = new Set();
    const nextEntries = restoredDefs.map((def, index) => {
      const id = readLayerObjectId(def, index);
      const existing = previousById.get(id);
      const entry = existing || { id, def, object3d: null };
      entry.id = id;
      entry.def = def;
      restoredIds.add(id);
      return entry;
    });

    previousEntries.forEach((entry) => {
      if (restoredIds.has(entry.id)) return;
      if (entry.object3d && (isExpressionLayerType(entry.def?.type) || managedObject(entry.def))) {
        removeColliderRef(entry.object3d);
        removeGameObjectRuntimeRefs(entry.object3d);
        scene?.remove?.(entry.object3d);
        removeObjectFromArray(objects, entry.object3d);
        disposeExpressionObject(entry.object3d);
      }
    });

    worldData.objects = restoredDefs;
    layerEntries.splice(0, layerEntries.length, ...nextEntries);
    layerEntries.forEach((entry) => {
      if (isExpressionLayerType(entry.def?.type)) {
        if(previousSources.get(entry.id)!==JSON.stringify(entry.def))bridge.regenerateExpressionLayer(entry.id);
        return;
      }
      if(entry.def.creatureRoot&&entry.object3d?.userData.mobRuntime){
        const runtime=entry.object3d.userData.mobRuntime,next=creatureSpeciesById(entry.def.speciesId,entry.object3d.userData.creatureDocument);
        const appearance=s=>JSON.stringify([s.model,s.length,s.forwardYaw,s.collision]);
        if(appearance(runtime.species)===appearance(next)&&runtime.species.id===next.id){runtime.replaceAnatomy(next);runtime.update(entry.def);previousSources.set(entry.id,JSON.stringify(entry.def));}
      }
      if (managedObject(entry.def) && previousSources.get(entry.id) !== JSON.stringify(entry.def)) {
        if (entry.object3d) {
          removeColliderRef(entry.object3d); removeGameObjectRuntimeRefs(entry.object3d);
          scene.remove(entry.object3d); removeObjectFromArray(objects, entry.object3d);
          disposeExpressionObject(entry.object3d);
        }
        const def = entry.def;
        const mesh = PRIMITIVE_WORLD_OBJECT_TYPES.has(def.type) ? createPrimitiveWorldMesh(THREE,def,{color:def.color})
          : ['gox-model','model-asset'].includes(def.type) ? createModelWorldObject(def)
          : def.type === 'image-plane' ? createDownloadedImagePlane(THREE, def)
          : def.type === 'mob' ? createMob(THREE,def,colliders,{worldPath:filePath})
          : def.type === 'archery-target' ? createArcheryTarget(THREE,def,colliders)
          : def.type === 'world-text' ? createTextObject(THREE, def)
          : def.type === 'construction' ? createConstruction(THREE,def,filePath,colliders)
          : def.type === 'physical-path' ? createPathObject(THREE, def, colliders)
          : def.type === "terrain-surface" ? terrainGridFromDefinition(THREE,def)
          : def.type === "procedural-voxel-world" ? createProceduralVoxelWorld(THREE, def, colliders,{worldPath:filePath})
          : def.type === "iframe" ? createIframeObjectMesh(THREE, def)
          : createEquationColliderPlaneMesh(THREE, def.equationCollider, { color: def.color, opacity: def.opacity });
        mesh.position.fromArray(def.position || [0, 0, 0]);
        if (Array.isArray(def.rotation)) mesh.rotation.set(...def.rotation);
        if ((def.preserveLocalTransform === true || def.equationCollider?.infinite) && Array.isArray(def.scale)) mesh.scale.fromArray(def.scale);
        Object.assign(mesh.userData, { metaWorldLayerId: entry.id, nvType: def.type, tag: def.tag,
          isSolid: def.isSolid === true, breakable: def.type !== "procedural-voxel-world", placedByPlayer: true });
        mesh.userData.preserveLocalTransform=def.preserveLocalTransform===true;
        applyPhysicsMaterialToMesh(mesh, ensureWorldObjectPhysicsMaterial(def));
        if (PRIMITIVE_WORLD_OBJECT_TYPES.has(def.type)) {
          const collider=makeObjectColliderRef(THREE,mesh,def,def.type);
          if(collider){mesh.userData.colliderRef=collider;colliders.push(collider);}
        } else if (def.type==='terrain-surface') {
          const collider=createTerrainSurfaceColliderRef(THREE,mesh);if(collider){mesh.userData.colliderRef=collider;colliders.push(collider);}
        } else if (def.collider !== false && def.equationCollider?.infinite) {
          mesh.userData.colliderRef = makePlaneColliderRef(THREE, mesh);
          colliders.push(mesh.userData.colliderRef);
        } else if (def.type === "iframe" && def.collider !== false) {
          const collider = makeObjectColliderRef(THREE, mesh, def, "box");
          if (collider) { mesh.userData.colliderRef = collider; colliders.push(collider); }
        }
        scene.add(mesh); objects.push(mesh); entry.object3d = mesh; attachLayerBreakHandler(entry);
      }
      const visible = entry.def?.visible !== false && entry.def?.hidden !== true;
      if (entry.object3d) entry.object3d.visible = visible;
    });
    for(const entry of layerEntries)if(entry.object3d){if(entry.def.educationalLinks!==undefined)entry.object3d.userData.educationalLinks=structuredClone(entry.def.educationalLinks);else delete entry.object3d.userData.educationalLinks;}
    bridge.syncPaths?.();
    markMetaWorldLayersDirty(worldData);
    syncBridgeWorldState(state, worldData);
    if (selectedId) {
      const selected = layerEntries.find(entry => entry.id === selectedId)?.object3d;
      if (selected) inspector.inspectTarget(selected);
      else inspector.hide?.();
    }
    if(worldData.metadata?.creature){installCreaturePreview(window.VRWorldContext);installAnatomyEditor(window.VRWorldContext);}
    notifyMetaWorldLayersChanged({ reason: "historyRestored" });
    return true;
  };

  const bridge = {
    sourceId,
    recordHistory: recordHistorySnapshot,
    recordSessionTransaction(transaction){history.undoStack.push(transaction);if(history.undoStack.length>history.limit)history.undoStack.shift();history.redoStack.length=0;},
    commitCapture(install,promotion,source){bridge.sessionVoxels.finish();const before=snapshotWorldObjects();try{install();promotion.redo();bridge.sessionVoxels.flush();const after=snapshotWorldObjects();history.undoStack.push({kind:'capture',before,after,promotion});if(history.undoStack.length>history.limit)history.undoStack.shift();history.redoStack.length=0;return source;}catch(error){promotion.undo();restoreWorldObjectsSnapshot(before);bridge.syncConstructions();throw error;}},
    recordObjectTransform(mesh) {
      if(mesh?.userData.anatomyHandle)return;
      const entry = layerEntries.find(item => item.object3d === mesh);
      if (!entry || !managedObject(entry.def)) return;
      recordHistorySnapshot();
      markMetaWorldLayersDirty(worldData);
    },
    undo() {
      bridge.sessionVoxels?.finish();
      if (!history.undoStack.length) return false;
      const previous = history.undoStack.pop();
      if(previous?.kind==='capture'){previous.promotion.undo();restoreWorldObjectsSnapshot(previous.before);history.redoStack.push(previous);return true;}
      if(previous?.kind==='session'){previous.undo();history.redoStack.push(previous);return true;}
      history.redoStack.push(snapshotWorldObjects());
      history.isRestoring = true;
      const restored = restoreWorldObjectsSnapshot(previous);
      history.isRestoring = false;
      return restored;
    },
    redo() {
      if (!history.redoStack.length) return false;
      const next = history.redoStack.pop();
      if(next?.kind==='capture'){restoreWorldObjectsSnapshot(next.after);next.promotion.redo();history.undoStack.push(next);return true;}
      if(next?.kind==='session'){next.redo();history.undoStack.push(next);return true;}
      history.undoStack.push(snapshotWorldObjects());
      history.isRestoring = true;
      const restored = restoreWorldObjectsSnapshot(next);
      history.isRestoring = false;
      return restored;
    },
    updateCreature(patch) {
      if(!worldData.metadata?.creature)throw Error('Not a creature document');
      const candidate=structuredClone(worldData),c=candidate.metadata.creature;
      Object.assign(c,patch);c.definition={...worldData.metadata.creature.definition,...patch.definition,id:c.speciesId,name:c.displayName,scientificName:c.scientificName};
      candidate.name=c.displayName;for(const def of candidate.objects){delete def.creatureDocument;delete def.behavior;def.speciesId=c.speciesId;def.name=c.displayName;def.creatureRevision=(def.creatureRevision||0)+1;}
      // Validate before recording history or mutating the live document.
      validateCreatureWorld(candidate,filePath);recordHistorySnapshot();worldData.name=c.displayName;
      restoreWorldObjectsSnapshot(JSON.stringify({objects:candidate.objects,creature:c}));return true;
    },
    sourcePath: filePath || "",
    worldData,
    listObjects() {
      const anatomy=window.VRWorldContext?.anatomyEditor;
      return [...layerEntries.map((entry, index) => ({
        id: entry.id,
        name: readLayerObjectName(entry.def, entry.id, index),
        type: readLayerObjectType(entry.def, entry.object3d),
        visible: entry.object3d?.visible !== false,
        tag: entry.def?.tag || "",
        expression: entry.def?.expression || entry.def?.equation || "",
        domain: entry.def?.domain || null,
        material: entry.def?.material || null,
        collider: entry.def?.collider || null,
        locked: entry.def?.locked === true,
        error: entry.def?.error || "",
        equationCollider: entry.def?.equationCollider || null,
        soundProperty: entry.def?.soundProperty || null,
      })),...(anatomy?.layers()||[])];
    },
    selectObject(objectId) {
      if(objectId.startsWith("anatomy:"))return window.VRWorldContext?.anatomyEditor?.select(objectId.slice(8));
      const entry = layerEntries.find((candidate) => candidate.id === objectId);
      if (!entry?.object3d) return false;
      if (window.VRWorldContext?.objectInspector?.inspectTarget && Array.isArray(window.VRWorldContext.objects) && window.VRWorldContext.objects.includes(entry.object3d)) {
        window.VRWorldContext.objectInspector.inspectTarget(entry.object3d);
      }
      return true;
    },
    setObjectVisibility(objectId, visible) {
      const entry = layerEntries.find((candidate) => candidate.id === objectId);
      if (!entry?.object3d) return false;
      const nextVisible = visible !== false;
      this.recordHistory();
      entry.object3d.visible = nextVisible;
      updateDefinitionVisibility(entry.def, nextVisible);
      markMetaWorldLayersDirty(worldData);
      updateStateWorldVisibility(state, objectId, nextVisible);
      // TODO: Persist visibility changes back to the selected MetaWorld HTML/JSON source definition.
      return true;
    },
    addExpressionLayer(overrides = {}) {
      if (!THREE || !scene || !Array.isArray(objects) || !worldData) return null;
      const existing = new Set(layerEntries.map((entry) => entry.id));
      this.recordHistory();
      let layer = createDefaultExpressionLayer(overrides, readBridgeExpressionOptions());
      while (existing.has(layer.id)) {
        layer = createDefaultExpressionLayer({ ...layer, id: "expr_surface_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1000) }, readBridgeExpressionOptions());
      }
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      worldData.objects.push(layer);
      const entry = { id: layer.id, def: layer, object3d: null };
      layerEntries.push(entry);
      this.regenerateExpressionLayer(layer.id);
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "expressionLayerAdded", objectId: layer.id });
      return layer;
    },
    updateExpressionLayer(objectId, patch = {}) {
      const entry = layerEntries.find((candidate) => candidate.id === objectId);
      if (!entry?.def) return false;
      const { domain, material, collider, ...rest } = patch || {};
      this.recordHistory();
      Object.assign(entry.def, rest);
      if (domain) entry.def.domain = { ...(entry.def.domain || {}), ...domain };
      if (material) entry.def.material = { ...(entry.def.material || {}), ...material };
      if (collider) entry.def.collider = { ...(entry.def.collider || {}), ...collider };
      if (isExpressionLayerType(entry.def.type)) {
        this.regenerateExpressionLayer(objectId);
      }
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      // TODO: Persist expression layer edits back to the selected MetaWorld HTML/JSON source definition.
      notifyMetaWorldLayersChanged({ reason: "expressionLayerUpdated", objectId });
      return true;
    },
    regenerateExpressionLayer(objectId) {
      const entry = layerEntries.find((candidate) => candidate.id === objectId);
      if (!entry?.def || !THREE || !scene) return false;
      try {
        const normalized = normalizeExpressionLayer(entry.def, readBridgeExpressionOptions());
        Object.assign(entry.def, normalized);
        const result = createExpressionLayerObject(THREE, entry.def, readBridgeExpressionOptions());
        Object.assign(entry.def, result.layer);
        if (entry.object3d) {
          removeColliderRef(entry.object3d);
          scene.remove(entry.object3d);
          removeObjectFromArray(objects, entry.object3d);
          disposeExpressionObject(entry.object3d);
        }
        entry.object3d = result.object3d;
        entry.object3d.userData.metaWorldLayerId = entry.id;
        entry.object3d.userData.expressionLayerDefinition = entry.def;
        attachLayerBreakHandler(entry);
        scene.add(entry.object3d);
        objects.push(entry.object3d);
        syncExpressionLayerCollider(entry);
        entry.def.error = "";
        return true;
      } catch (err) {
        entry.def.error = err?.message || String(err);
        return false;
      }
    },
    removeExpressionLayer(objectId) {
      const index = layerEntries.findIndex((candidate) => candidate.id === objectId);
      if (index < 0 || layerEntries[index].def?.creatureRoot) return false;
      this.recordHistory();
      const [entry] = layerEntries.splice(index, 1);
      if (entry.object3d) {
        removeColliderRef(entry.object3d);
        removeGameObjectRuntimeRefs(entry.object3d);
        scene?.remove?.(entry.object3d);
        removeObjectFromArray(objects, entry.object3d);
        disposeExpressionObject(entry.object3d);
      }
      const defs = Array.isArray(worldData?.objects) ? worldData.objects : [];
      removeObjectFromArray(defs, entry.def);
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "expressionLayerRemoved", objectId });
      return true;
    },
    addObjectLayer(objectDef = {}) {
      if (!THREE || !scene || !Array.isArray(objects) || !worldData) return null;
      const def = objectDef && typeof objectDef === "object" ? JSON.parse(JSON.stringify(objectDef)) : {};
      def.type = String(def.type || "box").toLowerCase();
      if (!Array.isArray(def.position) || def.position.length < 3) def.position = [0, 0.5, -2];
      ensurePrimitiveSize(def);
      const objectId = makeUniqueObjectId(layerEntries, def.id || def.tag || def.name, def.type);
      def.id = objectId;
      def.tag = typeof def.tag === "string" && def.tag.trim() ? def.tag.trim() : objectId;
      def.name = typeof def.name === "string" && def.name.trim() ? def.name.trim() : readLayerObjectName(def, objectId, layerEntries.length);
      if (!def.color) def.color = "#888888";
      if (def.isSolid !== false) def.isSolid = true;
      if (def.breakable !== false) def.breakable = true;
      const physicsMaterialId = ensureWorldObjectPhysicsMaterial(def);

      const materialOpts = { color: def.color || "#888888" };
      const mesh = createPrimitiveWorldMesh(THREE, def, materialOpts);
      if (!mesh) return null;
      this.recordHistory();
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      worldData.objects.push(def);
      mesh.position.set(...(def.position || [0, 0, 0]));
      mesh.userData.nvType = def.type;
      mesh.userData.metaWorldLayerId = objectId;
      if(def.educationalLinks)mesh.userData.educationalLinks=structuredClone(def.educationalLinks);
      mesh.userData.tag = def.tag;
      mesh.userData.isSolid = def.isSolid === true || def.collidable === true;
      mesh.userData.breakable = def.breakable !== false;
      mesh.userData.placedByPlayer = true;
      applyPhysicsMaterialToMesh(mesh, physicsMaterialId);
      if (def.hidden === true || def.visible === false) mesh.visible = false;
      scene.add(mesh);
      objects.push(mesh);
      const colliderRef = makeObjectColliderRef(THREE, mesh, def, def.type);
      if (colliderRef && Array.isArray(colliders)) {
        colliders.push(colliderRef);
        mesh.userData.colliderRef = colliderRef;
      }
      layerEntries.push({ id: objectId, def, object3d: mesh });
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "objectLayerAdded", objectId });
      return def;
    },
    addGameObjectLayer(objectDef = {}) {
      if (!THREE || !scene || !Array.isArray(objects) || !worldData) return null;
      const def = objectDef && typeof objectDef === "object" ? JSON.parse(JSON.stringify(objectDef)) : {};
      def.type = String(def.type || "portal").toLowerCase();
      if (!Array.isArray(def.position) || def.position.length < 3) def.position = [0, 0.8, -2];

      const objectId = makeUniqueObjectId(layerEntries, def.id || def.tag || def.name, def.type);
      def.id = objectId;
      def.tag = typeof def.tag === "string" && def.tag.trim() ? def.tag.trim() : objectId;
      def.name = typeof def.name === "string" && def.name.trim() ? def.name.trim() : readLayerObjectName(def, objectId, layerEntries.length);

      let meshShape = String(def.shape || def.geometry || "").toLowerCase();
      if (def.type === "portal") {
        meshShape = meshShape || "torus";
        if (!Array.isArray(def.size) || def.size.length === 0) def.size = [0.72, 0.075];
        if (!def.color) def.color = "#55ccff";
        if (!Number.isFinite(def.opacity)) def.opacity = 0.72;
        if (!def.emissive) def.emissive = "#55ccff";
        if (!Number.isFinite(def.emissiveIntensity)) def.emissiveIntensity = 0.95;
        if (!def.targetWorld && def.sameWorld !== false) def.sameWorld = true;
        if (typeof def.spawnPoint !== "string" || !def.spawnPoint.trim()) def.spawnPoint = "default";
        def.isSolid = def.isSolid === true;
        def.breakable = false;
      } else if (def.type === "spawn") {
        meshShape = meshShape || "sphere";
        if (!Array.isArray(def.size) || def.size.length === 0) def.size = [0.22];
        if (!def.color) def.color = "#35d07f";
        if (typeof def.spawnId !== "string" || !def.spawnId.trim()) def.spawnId = objectId;
        def.isSolid = false;
        def.breakable = false;
      } else if (def.type === "console") {
        meshShape = meshShape || "box";
        if (!Array.isArray(def.size) || def.size.length < 3) def.size = [0.9, 1.15, 0.7];
        if (!def.color) def.color = "#33ccaa";
        if (def.collider !== false) def.collider = true;
        def.isSolid = def.collider !== false;
        if (def.breakable !== false) def.breakable = true;
      } else if (def.type === "iframe") {
        meshShape = "box";
        def.shape = "box";
        def.size = normalizeIframeObjectSize(def);
        if (!def.color) def.color = "#f8fbff";
        const iframeSrc = readIframeObjectSource(def) || "about:blank";
        def.src = iframeSrc;
        def.iframeSrc = iframeSrc;
        const iframeSourceKind = isHostPageIframeSource(iframeSrc, readIframeObjectSourceKind(def)) ? IFRAME_HOST_PAGE_KIND : readIframeObjectSourceKind(def);
        if (iframeSourceKind) def.iframeSourceKind = iframeSourceKind;
        else delete def.iframeSourceKind;
        def.iframeTitle = readIframeObjectTitle(def) || "Embedded Page";
        def.sandbox = String(def.sandbox ?? def.iframeSandbox ?? "").trim();
        def.allow = String(def.allow ?? def.iframeAllow ?? "").trim();
        def.collider = def.collider === true || def.collidable === true || def.isSolid === true;
        def.collidable = def.collider;
        def.isSolid = def.collider;
        if (def.breakable !== false) def.breakable = true;
      } else {
        return null;
      }

      const physicsMaterialId = ensureWorldObjectPhysicsMaterial(def);

      const meshDef = { ...def, type: meshShape };
      ensurePrimitiveSize(meshDef);
      def.shape = meshShape;
      def.size = Array.isArray(meshDef.size) ? [...meshDef.size] : def.size;

      const materialOpts = { color: def.color || "#888888" };
      if (def.type === "portal") {
        materialOpts.transparent = true;
        materialOpts.opacity = def.opacity;
        materialOpts.emissive = def.emissive;
        materialOpts.emissiveIntensity = def.emissiveIntensity;
      }
      const mesh = def.type === "iframe"
        ? createIframeObjectMesh(THREE, def)
        : createPrimitiveWorldMesh(THREE, meshDef, materialOpts);
      if (!mesh) return null;

      this.recordHistory();
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      worldData.objects.push(def);
      mesh.position.set(...(def.position || [0, 0, 0]));
      mesh.userData.nvType = def.type;
      mesh.userData.metaWorldLayerId = objectId;
      if(def.educationalLinks)mesh.userData.educationalLinks=structuredClone(def.educationalLinks);
      mesh.userData.tag = def.tag;
      mesh.userData.isSolid = def.isSolid === true || def.collidable === true;
      mesh.userData.breakable = def.breakable !== false;
      mesh.userData.placedByPlayer = true;

      applyPhysicsMaterialToMesh(mesh, physicsMaterialId);

      if (def.type === "portal") {
        const targetWorld = typeof def.targetWorld === "string" ? def.targetWorld.trim() : "";
        const sameWorld = def.sameWorld === true || ["self", ".", "same", "current"].includes(targetWorld.toLowerCase());
        const resolvedTarget = sameWorld ? null : (targetWorld || null);
        const linkedPortalId = readPortalLinkedPortalId(def);
        const destinationMode = readPortalDestinationMode(def, sameWorld, linkedPortalId, def.spawn);
        def.portalDestinationMode = destinationMode;
        if (linkedPortalId) def.linkedPortalId = linkedPortalId;
        mesh.userData.isPortal = true;
        mesh.userData.portalTarget = resolvedTarget;
        mesh.userData.portalSameWorld = sameWorld;
        mesh.userData.portalDestinationMode = destinationMode;
        mesh.userData.portalLinkedPortalId = linkedPortalId;
        mesh.userData.portalSpawn = Array.isArray(def.spawn) ? [...def.spawn] : null;
        mesh.userData.portalSpawnPoint = typeof def.spawnPoint === "string" ? def.spawnPoint : null;
        mesh.userData.portalSpawnYaw = Number.isFinite(def.spawnYaw) ? def.spawnYaw : null;
        mesh.userData.portalCooldownMs = Number.isFinite(def.cooldownMs) ? def.cooldownMs : 1200;
        if ((resolvedTarget || sameWorld) && Array.isArray(portals)) {
          const portalRef = {
            box: new THREE.Box3().setFromObject(mesh),
            object3d: mesh,
            objectId,
            targetWorld: resolvedTarget,
            sameWorld,
            destinationMode,
            linkedPortalId,
            spawn: Array.isArray(def.spawn) ? def.spawn : null,
            spawnYaw: Number.isFinite(def.spawnYaw) ? def.spawnYaw : null,
            spawnPoint: typeof def.spawnPoint === "string" ? def.spawnPoint : null,
            cooldownMs: Number.isFinite(def.cooldownMs) ? def.cooldownMs : 1200,
            lastTriggeredAt: 0
          };
          portals.push(portalRef);
          mesh.userData.portalRef = portalRef;
        }
      } else if (def.type === "spawn") {
        mesh.userData.spawnId = def.spawnId;
        mesh.userData.spawnYaw = Number.isFinite(def.spawnYaw) ? def.spawnYaw : 0;
        if (Array.isArray(spawnPoints)) {
          const spawnPointRef = {
            id: readSpawnPointId(def, objectId),
            position: [Number(def.position[0]), Number(def.position[1]), Number(def.position[2])],
            yaw: readSpawnYaw(def, 0),
            object3d: mesh,
            objectId
          };
          def.spawnId = spawnPointRef.id;
          def.spawnYaw = spawnPointRef.yaw;
          spawnPoints.push(spawnPointRef);
          mesh.userData.spawnPointRef = spawnPointRef;
        }
      } else if (def.type === "console") {
        mesh.userData.consoleProperties = {
          collider: def.collider !== false,
          color: def.color || "#33ccaa",
          opacity: Number.isFinite(Number(def.opacity)) ? Math.max(0, Math.min(1, Number(def.opacity))) : 1,
          objectFile: typeof def.objectFile === "string" ? def.objectFile : "",
          linkedObject: typeof def.linkedObject === "string" ? def.linkedObject : "",
          inputs: def.inputs && typeof def.inputs === "object" ? def.inputs : {},
          outputs: def.outputs && typeof def.outputs === "object" ? def.outputs : {},
          metaWorldDemo: def.metaWorldDemo && typeof def.metaWorldDemo === "object" ? def.metaWorldDemo : null
        };
      }

      if (def.hidden === true || def.visible === false) mesh.visible = false;
      scene.add(mesh);
      objects.push(mesh);
      const colliderRef = makeObjectColliderRef(THREE, mesh, { ...def, type: meshShape }, meshShape);
      if (colliderRef && Array.isArray(colliders)) {
        colliders.push(colliderRef);
        mesh.userData.colliderRef = colliderRef;
      }
      layerEntries.push({ id: objectId, def, object3d: mesh });
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "gameObjectLayerAdded", objectId });
      return def;
    },
    addObjectFileLayer(objectDef = {}) {
      if (!THREE || !scene || !Array.isArray(objects) || !worldData) return null;
      const def = objectDef && typeof objectDef === "object" ? JSON.parse(JSON.stringify(objectDef)) : {};
      def.type = "object-file";
      if (!Array.isArray(def.position) || def.position.length < 3) def.position = [0, 0.5, -2];
      if (!Array.isArray(def.size) || def.size.length < 3) def.size = [1, 1, 1];
      def.size = [0, 1, 2].map((index) => {
        const value = Number(def.size[index]);
        return Number.isFinite(value) && value > 0 ? value : 1;
      });
      if (!def.objectFormat && typeof def.objectFileFormat === "string") def.objectFormat = def.objectFileFormat;
      if (!def.objectDataUrl && typeof def.objectFileDataUrl === "string") def.objectDataUrl = def.objectFileDataUrl;
      if (!def.objectText && typeof def.objectFileText === "string") def.objectText = def.objectFileText;

      const objectId = makeUniqueObjectId(layerEntries, def.id || def.tag || def.name, def.type);
      def.id = objectId;
      def.tag = typeof def.tag === "string" && def.tag.trim() ? def.tag.trim() : objectId;
      def.name = typeof def.name === "string" && def.name.trim() ? def.name.trim() : readLayerObjectName(def, objectId, layerEntries.length);
      if (typeof def.objectFileName !== "string" || !def.objectFileName.trim()) def.objectFileName = def.name;
      if (!def.color) def.color = "#8aa0b8";

      const colliderRequested = def.colliderBinding === "none" || def.collider === false ? false : true;
      def.collider = colliderRequested;
      def.colliderBinding = colliderRequested ? "geometry" : "none";
      def.collidable = colliderRequested;
      def.isSolid = colliderRequested;
      if (def.breakable !== false) def.breakable = true;
      const physicsMaterialId = ensureWorldObjectPhysicsMaterial(def);

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(def.size[0], def.size[1], def.size[2]),
        createWorldMeshMaterial(THREE, { color: def.color || "#8aa0b8" })
      );

      this.recordHistory();
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      worldData.objects.push(def);
      mesh.position.set(...(def.position || [0, 0, 0]));
      mesh.userData.nvType = "object-file";
      mesh.userData.metaWorldLayerId = objectId;
      if(def.educationalLinks)mesh.userData.educationalLinks=structuredClone(def.educationalLinks);
      mesh.userData.tag = def.tag;
      mesh.userData.isSolid = colliderRequested;
      mesh.userData.breakable = def.breakable !== false;
      mesh.userData.placedByPlayer = true;
      mesh.userData.placeholderHalfHeight = def.size[1] / 2;
      applyPhysicsMaterialToMesh(mesh, physicsMaterialId);
      const hasObjectFile = attachObjectFileDefinitionToMesh(mesh, def);
      if (def.hidden === true || def.visible === false) mesh.visible = false;
      scene.add(mesh);
      objects.push(mesh);
      const colliderRef = colliderRequested ? makeObjectColliderRef(THREE, mesh, def, "box") : null;
      if (colliderRef && Array.isArray(colliders)) {
        colliders.push(colliderRef);
        mesh.userData.colliderRef = colliderRef;
      }
      if (hasObjectFile) applyObjectFileGeometryAsync(mesh);
      layerEntries.push({ id: objectId, def, object3d: mesh });
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "objectFileLayerAdded", objectId });
      return def;
    },
    addSoundObjectLayer(soundDef = {}) {
      if (!THREE || !scene || !Array.isArray(objects) || !worldData) return null;
      const def = soundDef && typeof soundDef === "object" ? JSON.parse(JSON.stringify(soundDef)) : {};
      def.type = "sound-object";
      if (!Array.isArray(def.position) || def.position.length < 3) def.position = [0, 0.8, -2];
      if (!Array.isArray(def.size) || def.size.length === 0) def.size = [0.25];
      def.size = [Math.max(0.08, Number(def.size[0]) || 0.25)];
      if (!def.color) def.color = "#44aaff";
      def.volume = normalizeSoundObjectVolume(def.volume ?? def.soundVolume);
      def.range = normalizeSoundObjectRange(def.range ?? def.soundRange);
      def.loop = def.loop !== false;
      def.isSolid = false;
      def.collidable = false;
      def.collider = false;
      if (def.breakable !== false) def.breakable = true;

      const objectId = makeUniqueObjectId(layerEntries, def.id || def.tag || def.name, def.type);
      def.id = objectId;
      def.tag = typeof def.tag === "string" && def.tag.trim() ? def.tag.trim() : objectId;
      def.name = typeof def.name === "string" && def.name.trim() ? def.name.trim() : readLayerObjectName(def, objectId, layerEntries.length);

      const mesh = createSoundObjectMesh(THREE, def, filePath);
      if (!mesh) return null;
      this.recordHistory();
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      worldData.objects.push(def);
      mesh.position.set(...(def.position || [0, 0, 0]));
      mesh.userData.nvType = "sound-object";
      mesh.userData.metaWorldLayerId = objectId;
      if(def.educationalLinks)mesh.userData.educationalLinks=structuredClone(def.educationalLinks);
      mesh.userData.tag = def.tag;
      mesh.userData.isSolid = false;
      mesh.userData.physicsEnabled = false;
      mesh.userData.breakable = def.breakable !== false;
      mesh.userData.placedByPlayer = true;
      if (def.hidden === true || def.visible === false) mesh.visible = false;
      scene.add(mesh);
      objects.push(mesh);
      layerEntries.push({ id: objectId, def, object3d: mesh });
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "soundObjectLayerAdded", objectId });
      return def;
    },
    upsertObjectLayerFromMesh({ mesh, def, reason = "objectLayerUpserted" } = {}) {
      if (!mesh?.isMesh || !def || typeof def !== "object" || !worldData) return null;
      worldData.objects = Array.isArray(worldData.objects) ? worldData.objects : [];
      const existingId = mesh.userData?.metaWorldLayerId || def.id || null;
      let entry = existingId ? layerEntries.find((candidate) => candidate.id === existingId) : null;
      const objectId = entry?.id || makeUniqueObjectId(layerEntries, def.id || def.tag || def.name, def.type || mesh.userData?.nvType || "object");
      const nextDef = JSON.parse(JSON.stringify({ ...def, id: objectId }));
      if(entry?.def?.educationalLinks&&!nextDef.educationalLinks)nextDef.educationalLinks=structuredClone(entry.def.educationalLinks);
      if(nextDef.educationalLinks)mesh.userData.educationalLinks=structuredClone(nextDef.educationalLinks);
      const existingName = typeof entry?.def?.name === "string" && entry.def.name.trim() ? entry.def.name.trim() : "";
      nextDef.name = typeof nextDef.name === "string" && nextDef.name.trim()
        ? nextDef.name.trim()
        : (existingName || readLayerObjectName(nextDef, objectId, layerEntries.length));
      if (nextDef.terrain && typeof nextDef.terrain === "object") {
        nextDef.terrain.id = objectId;
        nextDef.terrain.name = nextDef.name;
      }
      if (!entry) {
        entry = { id: objectId, def: nextDef, object3d: mesh };
        layerEntries.push(entry);
        if (!worldData.objects.includes(nextDef)) worldData.objects.push(nextDef);
      } else {
        const defs = Array.isArray(worldData.objects) ? worldData.objects : [];
        const defIndex = defs.indexOf(entry.def);
        entry.def = nextDef;
        entry.object3d = mesh;
        if (defIndex >= 0) defs[defIndex] = nextDef;
        else defs.push(nextDef);
      }
      mesh.userData.metaWorldLayerId = objectId;
      if(def.educationalLinks)mesh.userData.educationalLinks=structuredClone(def.educationalLinks);
      if (mesh.userData.terrain && typeof mesh.userData.terrain === "object") {
        mesh.userData.terrain.id = objectId;
        mesh.userData.terrain.name = nextDef.name;
      }
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason, objectId });
      return nextDef;
    },
    removeObjectLayer(objectId) {
      const index = layerEntries.findIndex((candidate) => candidate.id === objectId);
      if (index < 0 || layerEntries[index].def?.creatureRoot) return false;
      this.recordHistory();
      const [entry] = layerEntries.splice(index, 1);
      if (entry.object3d) {
        removeColliderRef(entry.object3d);
        removeGameObjectRuntimeRefs(entry.object3d);
        scene?.remove?.(entry.object3d);
        removeObjectFromArray(objects, entry.object3d);
        disposeExpressionObject(entry.object3d);
      }
      const defs = Array.isArray(worldData?.objects) ? worldData.objects : [];
      removeObjectFromArray(defs, entry.def);
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "objectLayerRemoved", objectId });
      return true;
    },
    moveObjectLayer(objectId, direction) {
      const index = layerEntries.findIndex((candidate) => candidate.id === objectId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= layerEntries.length) return false;
      this.recordHistory();
      const [entry] = layerEntries.splice(index, 1);
      layerEntries.splice(nextIndex, 0, entry);
      const objectDefs = Array.isArray(worldData?.objects) ? worldData.objects : [];
      const objectIndex = objectDefs.indexOf(entry.def);
      const nextObjectIndex = objectIndex + direction;
      if (objectIndex >= 0 && nextObjectIndex >= 0 && nextObjectIndex < objectDefs.length) {
        const [objectDef] = objectDefs.splice(objectIndex, 1);
        objectDefs.splice(nextObjectIndex, 0, objectDef);
      }
      markMetaWorldLayersDirty(worldData);
      syncBridgeWorldState(state, worldData);
      notifyMetaWorldLayersChanged({ reason: "orderChanged", objectId });
      return true;
    },
  };

  installWorldMapAuthoring(bridge,{layerEntries,changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'worldMapUpdated',objectId});}});
  installVoxelWorldAuthoring(bridge, { THREE, scene, objects, colliders, waterVolumes, layerEntries, worldData, camera,
    select: selectMetaWorldObject,
    changed(objectId) { markMetaWorldLayersDirty(worldData); syncBridgeWorldState(state,worldData); notifyMetaWorldLayersChanged({reason:"voxelWorldUpdated",objectId}); }
  });
  installTerrainRepresentation(bridge,{layerEntries,worldData,
    changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'terrainRepresentation',objectId});}
  });
  installPathAuthoring(bridge, { THREE, scene, objects, colliders, layerEntries, worldData, select:selectMetaWorldObject,
    changed(objectId) { markMetaWorldLayersDirty(worldData); syncBridgeWorldState(state,worldData); notifyMetaWorldLayersChanged({reason:'pathUpdated',objectId}); }
  });
  installConstructionAuthoring(bridge,{THREE,scene,objects,colliders,layerEntries,worldData,filePath,select:selectMetaWorldObject,changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'constructionUpdated',objectId});}});
  installEducationalWorldBridge(bridge,{entries:layerEntries,THREE,camera,changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'educationalLinks',objectId});}});
  installSessionAuthoring(bridge,{objects,filePath});
  installConstructionEditing(bridge,filePath);
  installSoundAuthoring(bridge, {layerEntries,
    attach:(mesh,sound)=>attachSoundObjectRuntime(mesh,sound,filePath),dispose:disposeSoundObjectRuntime,
    changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'soundPropertyUpdated',objectId});}
  });
  installTargetAuthoring(bridge,{THREE,scene,objects,colliders,layerEntries,worldData,select:selectMetaWorldObject,changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'archeryTargetUpdated',objectId});}});
  installMobAuthoring(bridge,{THREE,scene,objects,colliders,layerEntries,worldData,select:selectMetaWorldObject,changed(objectId){markMetaWorldLayersDirty(worldData);syncBridgeWorldState(state,worldData);notifyMetaWorldLayersChanged({reason:'mobUpdated',objectId});}});
  installTextAuthoring(bridge, { THREE, scene, objects, layerEntries, worldData, select:selectMetaWorldObject,
    changed(objectId) { markMetaWorldLayersDirty(worldData); syncBridgeWorldState(state,worldData); notifyMetaWorldLayersChanged({reason:'textUpdated',objectId}); }
  });
  if (window.VRWorldContext) window.VRWorldContext.updatePathTransforms = () => { bridge.updatePathTransforms(); bridge.updateConstructionTransforms(); bridge.updateTextVisibility(); bridge.sessionVoxels.flush(); };
  if (window.VRWorldContext) window.VRWorldContext.recordObjectTransform = mesh => bridge.recordObjectTransform(mesh);
  layerEntries.forEach(attachLayerBreakHandler);
  installModelWorldCommand({ bridge, scene, objects, layerEntries, changed: objectId => {
    markMetaWorldLayersDirty(worldData); syncBridgeWorldState(state, worldData);
    notifyMetaWorldLayersChanged({ reason: "goxAssetAdded", objectId });
  } });
  installDownloadedImageCommand({ bridge, THREE, scene, objects, layerEntries, changed: objectId => {
    markMetaWorldLayersDirty(worldData); syncBridgeWorldState(state, worldData);
    notifyMetaWorldLayersChanged({ reason: "downloadedImageAdded", objectId });
  } });
  setActiveMetaWorldLayerBridge(guardWorldLayerBridge(bridge, window.VRWorldContext?.movementState));
  const dropContext = window.VRWorldContext;
  if (dropContext?.panel) {
    dropContext.panel.__nvWorldResourceDrops?.();
    dropContext.panel.__nvWorldResourceDrops = installWorldResourceDrops(dropContext);
  }
}

function convertMetaWorldToLegacyWorld(world) {
  if (!world || world.worldType !== "NodevisionMetaWorld" || world.metadata?.creature) return world;

  const modeHint = String(world.worldMode || world.metadata?.worldMode || "3d").toLowerCase();
  const viewHint = String(world.viewMode || world.metadata?.viewMode || "").toLowerCase();
  const movementHint = String(world.movementMode || world.metadata?.movementMode || viewHint || "").toLowerCase();
  const directObjects = Array.isArray(world.objects) ? world.objects : [];
  if (directObjects.length > 0 || world.metadata?.objectGroundOnly === true) {
    const spawn = world.spawnPosition || { x: 0, y: 1.75, z: 0 };
    const objects = directObjects.map((object, index) => ({
      id: object.id || object.tag || `metaworld-object-${index}`,
      tag: object.tag || object.id || `metaworld-object-${index}`,
      ...object
    }));
    if (!objects.some((object) => object.type === "spawn" || object.tag === "spawn" || object.isSpawn === true)) {
      objects.push({
        id: "metaworld-spawn",
        type: "spawn",
        tag: "spawn",
        spawnId: "default",
        position: [
          Number.isFinite(spawn.x) ? spawn.x : 0,
          Number.isFinite(spawn.y) ? spawn.y : 1.75,
          Number.isFinite(spawn.z) ? spawn.z : 0
        ],
        spawnYaw: Number.isFinite(world.spawnYaw) ? world.spawnYaw : 0
      });
    }
    return {
      name: world.name,
      type: world.type,
      worldType: world.worldType,
      worldMode: modeHint === "2d" ? "2d" : "3d",
      movementMode: movementHint,
      multiplayer: normalizeMetaWorldMultiplayer(world.multiplayer || world.metadata?.multiplayer),
      metadata: {
        ...(world.metadata || {}),
        source: "NodevisionMetaWorld",
        originalMetaWorld: JSON.parse(JSON.stringify(world)),
        worldMode: modeHint === "2d" ? "2d" : "3d",
        viewMode: viewHint,
        movementMode: movementHint,
        multiplayer: normalizeMetaWorldMultiplayer(world.multiplayer || world.metadata?.multiplayer),
        playerRules: {
          allowFly: false,
          allowRoll: false,
          allowPitch: false,
          allowPlace: false,
          allowBreak: false,
          allowInspect: true,
          allowToolUse: true,
          allowSave: false,
          ...(world.playerRules || world.metadata?.playerRules || {})
        },
        environment: {
          skyColor: "#ffffff",
          floorColor: "#d8dee4",
          backgroundMode: "color",
          backgroundImage: "",
          dayNightCycle: {
            enabled: false,
            durationSeconds: 120,
            periods: [
              { time: 0, brightness: 1 }
            ]
          },
          gasMaterialId: DEFAULT_WORLD_GAS_MATERIAL_ID,
          gasMaterialFile: DEFAULT_WORLD_GAS_MATERIAL_FILE,
          ...(world.environment || world.metadata?.environment || {})
        }
      },
      objects
    };
  }

  const museum = world.museum || {};
  const size = museum.size || { x: 18, y: 6, z: 14 };
  const sx = Number.isFinite(size.x) ? size.x : 18;
  const sy = Number.isFinite(size.y) ? size.y : 6;
  const sz = Number.isFinite(size.z) ? size.z : 14;
  const floorColor = museum.floorColor || "#d8dee4";
  const wallColor = museum.wallColor || "#f7f9fb";
  const accentColor = museum.accentColor || "#0f766e";
  const objects = [];
  const addBox = (id, position, boxSize, color, options = {}) => {
    objects.push({
      id,
      type: "box",
      tag: id,
      position,
      size: boxSize,
      color,
      isSolid: options.isSolid === true,
      breakable: options.breakable === true
    });
  };
  const addSphere = (id, position, radius, color, options = {}) => {
    objects.push({
      id,
      type: "sphere",
      tag: id,
      position,
      size: [radius],
      color,
      isSolid: options.isSolid === true,
      breakable: options.breakable === true
    });
  };
  const addCylinder = (id, position, radius, height, color, options = {}) => {
    objects.push({
      id,
      type: "cylinder",
      tag: id,
      position,
      size: [radius, height],
      color,
      isSolid: options.isSolid === true,
      breakable: options.breakable === true
    });
  };
  const addConsole = (id, position, demoConfig) => {
    objects.push({
      id,
      tag: id,
      type: "console",
      position,
      size: [0.35, 0.25, 0.35],
      color: "#111827",
      collider: false,
      isSolid: false,
      breakable: false,
      hidden: true,
      linkedObject: demoConfig?.linkedObject || "",
      inputs: demoConfig?.inputs || {},
      outputs: demoConfig?.outputs || {},
      metaWorldDemo: demoConfig
    });
  };
  const addButton = (id, position, consoleTag, options = {}) => {
    objects.push({
      id,
      tag: id,
      type: "button",
      position,
      size: [options.radius || 0.22, options.height || 0.12],
      color: options.color || accentColor,
      emissive: options.color || accentColor,
      emissiveIntensity: 0.35,
      isSolid: false,
      breakable: false,
      useRange: Number.isFinite(options.useRange) ? options.useRange : 3,
      useAction: {
        type: "console",
        target: consoleTag,
        event: options.event || "start",
        inputs: options.inputs || {}
      }
    });
  };
  const worldY = 0;

  addBox("metaworld-floor", [0, -0.06, 0], [sx, 0.12, sz], floorColor, { isSolid: true });
  addBox("metaworld-back-wall", [0, sy / 2, -sz / 2], [sx, sy, 0.12], wallColor, { isSolid: true });
  addBox("metaworld-left-wall", [-sx / 2, sy / 2, 0], [0.12, sy, sz], wallColor, { isSolid: true });
  addBox("metaworld-right-wall", [sx / 2, sy / 2, 0], [0.12, sy, sz], wallColor, { isSolid: true });
  addBox("metaworld-front-threshold", [0, 0.1, sz / 2], [sx, 0.2, 0.12], wallColor, { isSolid: true });

  objects.push(
    { type: "light", lightType: "hemisphere", position: [0, sy - 0.2, 0], color: "#ffffff", groundColor: "#b4bec8", intensity: 1.8 },
    { type: "light", lightType: "directional", position: [5, 8, 4], color: "#ffffff", intensity: 2.2 }
  );

  for (const exhibit of world.exhibits || []) {
    const p = exhibit.position || { x: 0, y: 0, z: 0 };
    const baseX = Number.isFinite(p.x) ? p.x : 0;
    const baseY = Number.isFinite(p.y) ? p.y : worldY;
    const baseZ = Number.isFinite(p.z) ? p.z : 0;
    const params = exhibit.parameters || {};
    const id = exhibit.id || exhibit.type || "metaworld-exhibit";

    addBox(`${id}-plinth`, [baseX, baseY + 0.08, baseZ], [2.8, 0.16, 1.6], "#d7ecdf", { isSolid: true });

    if (exhibit.type === "gravity-drop") {
      const height = Number.isFinite(params.dropHeight) ? params.dropHeight : 3.2;
      const count = Number.isFinite(params.spheres) ? Math.max(1, Math.floor(params.spheres)) : 2;
      addBox(`${id}-post`, [baseX - 1.1, baseY + height / 2, baseZ], [0.1, height, 0.1], "#384252", { isSolid: true });
      addBox(`${id}-bar`, [baseX, baseY + height, baseZ], [2.2, 0.08, 0.08], "#384252", { isSolid: true });
      for (let i = 0; i < count; i += 1) {
        const radius = Number.isFinite(params.radius) ? params.radius : 0.22;
        const x = count === 1 ? 0 : -0.45 + i * 0.9;
        addSphere(`${id}-sphere-${i}`, [baseX + x, baseY + height, baseZ], radius, i % 2 ? "#2563eb" : "#e11d48", { isSolid: true, breakable: true });
      }
    } else if (exhibit.type === "projectile-range") {
      addBox(`${id}-range-base`, [baseX + 1.6, baseY + 0.04, baseZ], [4.6, 0.08, 1.4], "#d7ecdf", { isSolid: true });
      addCylinder(`${id}-launcher`, [baseX - 1.5, baseY + 0.42, baseZ], 0.08, 0.9, "#334155", { isSolid: true });
      addSphere(`${id}-projectile`, [baseX - 1.6, baseY + 0.55, baseZ], Number.isFinite(params.radius) ? params.radius : 0.2, "#f97316", { isSolid: true, breakable: true });
    } else if (exhibit.type === "pendulum") {
      const pivotHeight = Number.isFinite(params.pivotHeight) ? params.pivotHeight : 3.1;
      const length = Number.isFinite(params.length) ? params.length : 2.2;
      addBox(`${id}-top`, [baseX, baseY + pivotHeight, baseZ], [2.4, 0.08, 0.08], "#475569", { isSolid: true });
      addBox(`${id}-left`, [baseX - 1.2, baseY + 1.55, baseZ], [0.08, 3.1, 0.08], "#475569", { isSolid: true });
      addBox(`${id}-right`, [baseX + 1.2, baseY + 1.55, baseZ], [0.08, 3.1, 0.08], "#475569", { isSolid: true });
      addBox(`${id}-rod`, [baseX, baseY + pivotHeight - length / 2, baseZ], [0.035, length, 0.035], "#111827", { isSolid: false });
      addSphere(`${id}-bob`, [baseX, baseY + pivotHeight - length, baseZ], 0.22, "#7c3aed", { isSolid: true, breakable: true });
    } else {
      addBox(`${id}-marker`, [baseX, baseY + 0.75, baseZ], [1.2, 1.2, 1.2], accentColor, { isSolid: true, breakable: true });
    }

    const consoleTag = `${id}-console`;
    const buttonColor = exhibit.button?.color || accentColor;
    const buttonPosition = Array.isArray(exhibit.button?.position)
      ? exhibit.button.position
      : [baseX, baseY + 0.18, baseZ + 1.05];
    const baseDemo = {
      id,
      title: exhibit.title || id,
      type: exhibit.type,
      linkedObject: id,
      inputs: { ...(params || {}), ...(exhibit.inputs || {}) },
      outputs: exhibit.outputs || {}
    };
    if (exhibit.type === "gravity-drop") {
      const count = Number.isFinite(params.spheres) ? Math.max(1, Math.floor(params.spheres)) : 2;
      addConsole(consoleTag, [baseX, -0.8, baseZ], {
        ...baseDemo,
        sphereTags: Array.from({ length: count }, (_, i) => `${id}-sphere-${i}`),
        dropHeight: Number.isFinite(params.dropHeight) ? params.dropHeight : 3.2,
        floorY: baseY + 0.25
      });
    } else if (exhibit.type === "projectile-range") {
      addConsole(consoleTag, [baseX, -0.8, baseZ], {
        ...baseDemo,
        projectileTag: `${id}-projectile`,
        speed: Number.isFinite(params.speed) ? params.speed : 6.5,
        angleDegrees: Number.isFinite(params.angleDegrees) ? params.angleDegrees : 38,
        startPosition: [baseX - 1.6, baseY + 0.55, baseZ],
        floorY: baseY + 0.25
      });
    } else if (exhibit.type === "pendulum") {
      const pivotHeight = Number.isFinite(params.pivotHeight) ? params.pivotHeight : 3.1;
      addConsole(consoleTag, [baseX, -0.8, baseZ], {
        ...baseDemo,
        bobTag: `${id}-bob`,
        rodTag: `${id}-rod`,
        pivot: [baseX, baseY + pivotHeight, baseZ],
        length: Number.isFinite(params.length) ? params.length : 2.2,
        initialAngleDegrees: Number.isFinite(params.initialAngleDegrees) ? params.initialAngleDegrees : 24
      });
    } else {
      addConsole(consoleTag, [baseX, -0.8, baseZ], baseDemo);
    }
    addButton(`${id}-button`, buttonPosition, consoleTag, {
      color: buttonColor,
      radius: Number.isFinite(exhibit.button?.radius) ? exhibit.button.radius : 0.22,
      height: Number.isFinite(exhibit.button?.height) ? exhibit.button.height : 0.12,
      inputs: exhibit.button?.inputs || {}
    });

  }


  for (const button of world.buttons || []) {
    if (!button || typeof button !== "object") continue;
    const id = button.id || button.tag || "metaworld-button";
    const position = Array.isArray(button.position)
      ? button.position
      : [0, 0.18, 0];
    const consoleTag = button.consoleTag || button.target || button.console || "";
    if (!consoleTag) continue;
    addButton(id, position, consoleTag, {
      color: button.color || accentColor,
      radius: Number.isFinite(button.radius) ? button.radius : 0.22,
      height: Number.isFinite(button.height) ? button.height : 0.12,
      useRange: Number.isFinite(button.useRange) ? button.useRange : 3,
      event: button.event || "start",
      inputs: button.inputs || {}
    });
  }


  const spawn = world.spawnPosition || { x: 0, y: 1.75, z: Math.min(8, sz / 2 - 1) };
  objects.push({
    id: "metaworld-spawn",
    type: "spawn",
    tag: "spawn",
    spawnId: "default",
    position: [
      Number.isFinite(spawn.x) ? spawn.x : 0,
      Number.isFinite(spawn.y) ? spawn.y : 1.75,
      Number.isFinite(spawn.z) ? spawn.z : Math.min(8, sz / 2 - 1)
    ]
  });

  return {
    name: world.name,
    type: world.type,
    worldType: world.worldType,
    worldMode: "3d",
    multiplayer: normalizeMetaWorldMultiplayer(world.multiplayer || world.metadata?.multiplayer),
    metadata: {
      source: "NodevisionMetaWorld",
      multiplayer: normalizeMetaWorldMultiplayer(world.multiplayer || world.metadata?.multiplayer),
      originalMetaWorld: JSON.parse(JSON.stringify(world)),
      worldMode: "3d",
      viewMode: world.viewMode || world.metadata?.viewMode || "",
      movementMode: world.movementMode || world.metadata?.movementMode || "",
      playerRules: {
        allowFly: true,
        allowRoll: false,
        allowPitch: false,
        allowPlace: true,
        allowBreak: true,
        allowInspect: true,
        allowToolUse: true,
        allowSave: false,
        ...(world.playerRules || world.metadata?.playerRules || {})
      },
      environment: {
        skyColor: "#ffffff",
        floorColor,
        backgroundMode: "color",
        backgroundImage: "",
        dayNightCycle: {
          enabled: false,
          durationSeconds: 120,
          periods: [
            { time: 0, brightness: 1 }
          ]
        },
        gasMaterialId: DEFAULT_WORLD_GAS_MATERIAL_ID,
        gasMaterialFile: DEFAULT_WORLD_GAS_MATERIAL_FILE,
        ...(world.environment || world.metadata?.environment || {})
      }
    },
    objects
  };
}

function resetLegacyWorldScene(ctx, state, worldData = null) {
  const { scene, objects, colliders, lights, portals, collisionActions, useTargets, spawnPoints, waterVolumes, measurementVisuals, movementState } = ctx;
  disposeCurrentMetaWorld(ctx);
  if (ctx.panel) ctx.panel.classList.remove("gameview-metaworld-active");
  if (ctx.canvas) ctx.canvas.style.display = "block";
  if (ctx.metaWorldHost?.parentNode) ctx.metaWorldHost.parentNode.removeChild(ctx.metaWorldHost);
  ctx.metaWorldHost = null;
  objects?.forEach((obj) => {
    obj?.userData?.modelRuntime?.dispose();
    obj?.userData?.textRuntime?.dispose();
    obj?.userData?.archeryTargetRuntime?.dispose();
    obj?.userData?.mobRuntime?.dispose();
    obj?.userData?.constructionRuntime?.dispose();
    obj?.userData?.pathRuntime?.dispose();
    obj?.userData?.terrainRuntime?.dispose();
    obj?.userData?.proceduralVoxelRuntime?.dispose();
    disposeSoundObjectRuntime(obj);
    disposeIframeObjectRuntime(obj);
    scene.remove(obj);
  });
  if (objects) objects.length = 0;
  if (colliders) colliders.length = 0;
  if (portals) portals.length = 0;
  if (collisionActions) collisionActions.length = 0;
  if (useTargets) useTargets.length = 0;
  if (spawnPoints) spawnPoints.length = 0;
  if (waterVolumes) waterVolumes.length = 0;
  if (Array.isArray(measurementVisuals) && measurementVisuals.length > 0) {
    measurementVisuals.forEach((entry) => {
      if (entry?.parent) entry.parent.remove(entry);
      if (entry?.geometry?.dispose) entry.geometry.dispose();
      if (entry?.material?.dispose) entry.material.dispose();
      if (entry?.material?.map?.dispose) entry.material.map.dispose();
    });
    measurementVisuals.length = 0;
  }
  if (movementState) {
    movementState.tapeMeasureFirstPoint = null;
    movementState.tapeMeasureSecondPoint = null;
    movementState.tapeMeasureFirstMarker = null;
    movementState.tapeMeasureSecondMarker = null;
    movementState.tapeMeasureLine = null;
    movementState.tapeMeasureLabel = null;
    movementState.tapeToolLatch = false;
  }
  if (lights) {
    lights.forEach(light => scene.remove(light));
    lights.length = 0;
  }
  if (state) state.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
  ctx.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
}

export async function detectWorldKind(filePath) {
  if (!filePath) return { kind: "unknown", reason: "missing path" };
  const ext = String(filePath).split(".").pop()?.toLowerCase() || "";
  if (ext !== "html" && ext !== "htm") return { kind: "legacy" };
  const worldPath = normalizeWorldPath(filePath);
  try {
    const res = await fetch(filePath.startsWith("/BuiltIn/") ? filePath : "/Notebook/" + encodeURI(worldPath), { cache: "no-store" });
    if (!res.ok) return { kind: "unknown", reason: `fetch failed ${res.status}` };
    const htmlText = await res.text();
    const metaWorldDoc = parseMetaWorldDocument(htmlText);
    if (!metaWorldDoc) return { kind: "legacy" };
    const script = metaWorldDoc.getElementById("nodevision-metaworld");
    const definition = JSON.parse(script.textContent || "{}");
    if (definition?.worldType === "NodevisionMetaWorld") {
      return { kind: "metaworld", document: metaWorldDoc, worldPath };
    }
    return { kind: "legacy" };
  } catch (err) {
    return { kind: "unknown", error: err };
  }
}

export function disposeMetaWorldRuntime(runtime) {
  if (!runtime?.dispose) return;
  runtime.dispose();
  console.log("MetaWorld runtime disposed");
}

export async function mountMetaWorldPanel({ panel, filePath, state, document: metaWorldDoc }) {
  if (!panel || !metaWorldDoc) return null;
  const runtime = await ensureMetaWorldRuntime();
  const world = runtime.loadMetaWorldFromHtmlDocument(metaWorldDoc);
  if (world.worldType !== "NodevisionMetaWorld") return null;
  console.log("Detected Nodevision MetaWorld.");
  panel.innerHTML = "";
  panel.classList.add("gameview-metaworld-active");
  const host = document.createElement("div");
  host.className = "gameview-metaworld-host";
  host.innerHTML = `<main class="gameview-metaworld-viewport" aria-label="MetaWorld viewport"></main><section class="gameview-metaworld-ui" aria-label="MetaWorld controls"></section>`;
  Object.assign(host.style, {
    position: "absolute",
    inset: "0",
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) 320px",
    width: "100%",
    height: "100%",
    background: "#eef2f4",
  });
  const viewport = host.querySelector(".gameview-metaworld-viewport");
  const uiRoot = host.querySelector(".gameview-metaworld-ui");
  Object.assign(viewport.style, { minWidth: "0", minHeight: "0" });
  Object.assign(uiRoot.style, { minWidth: "0", minHeight: "0", overflow: "auto" });
  panel.appendChild(host);
  const mounted = runtime.mountMetaWorld({
    viewport,
    uiRoot,
    world,
    displayName: "Nodevision " + world.name,
  });
  const wrapped = {
    ...mounted,
    host,
    dispose() {
      mounted.dispose?.();
      host.parentNode?.removeChild(host);
    },
  };
  if (state) {
    state.currentWorldPath = filePath;
    state.currentWorldDefinition = JSON.parse(JSON.stringify(world));
    state.metaWorldRuntime = wrapped;
  }
  return wrapped;
}

async function loadStlWorld(filePath, state, THREE) {
  const ctx = window.VRWorldContext || {};
  const { scene, objects, colliders, lights, movementState, ground, consolePanels } = ctx;
  disposeCurrentMetaWorld(ctx);
  if (ctx.panel) ctx.panel.classList.remove("gameview-metaworld-active");
  if (ctx.canvas) ctx.canvas.style.display = "block";
  if (ctx.metaWorldHost?.parentNode) ctx.metaWorldHost.parentNode.removeChild(ctx.metaWorldHost);
  ctx.metaWorldHost = null;
  if (!scene || !movementState || !ground) return;
  ground.visible = true;
  movementState.objectGroundOnly = false;
  if (!ground.parent) scene.add(ground);

  objects?.forEach((obj) => {
    obj?.userData?.modelRuntime?.dispose();
    obj?.userData?.textRuntime?.dispose();
    obj?.userData?.archeryTargetRuntime?.dispose();
    obj?.userData?.mobRuntime?.dispose();
    obj?.userData?.constructionRuntime?.dispose();
    obj?.userData?.pathRuntime?.dispose();
    obj?.userData?.terrainRuntime?.dispose();
    obj?.userData?.proceduralVoxelRuntime?.dispose();
    disposeSoundObjectRuntime(obj);
    disposeIframeObjectRuntime(obj);
    scene.remove(obj);
  });
  if (objects) objects.length = 0;
  if (colliders) colliders.length = 0;
  if (lights) {
    lights.forEach((light) => scene.remove(light));
    lights.length = 0;
  }

  movementState.worldMode = "3d";
  movementState.worldRules = {
    allowFly: true,
    allowRoll: false,
    allowPitch: false,
    allowPlace: true,
    allowBreak: true,
    allowInspect: true,
    allowToolUse: true,
    allowSave: true
  };
  movementState.stlEdit = true;
  movementState.stlVertices = [];
  movementState.stlNeedsMarkerRefresh = true;

  ground.material.color?.set("#ffffff");
  ground.material.needsUpdate = true;
  if (!scene.__nvGridHelper) {
    const grid = new THREE.GridHelper(100, 100, 0x999999, 0xcccccc);
    grid.position.y = 0.001;
    scene.add(grid);
    scene.__nvGridHelper = grid;
  } else {
    scene.__nvGridHelper.visible = true;
  }
  const envDef = {
    skyColor: "#ffffff",
    floorColor: "#ffffff",
    backgroundMode: "color",
    backgroundImage: "",
    dayNightCycle: {
      enabled: false,
      durationSeconds: 120,
      periods: [
        { time: 0, brightness: 1 }
      ]
    }
  };
  consolePanels?.applyEnvironmentDefinition?.(envDef);
  if (movementState.environment) Object.assign(movementState.environment, envDef);

  const normalized = normalizeWorldPath(filePath);
  const url = "/Notebook/" + encodeURI(normalized);
  let geometry = null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    const buffer = await res.arrayBuffer();
    const loader = await ensureStlLoader();
    geometry = loader.parse(buffer);
  } catch (err) {
    console.error("Failed to load STL geometry:", err);
    return;
  }
  if (!geometry) return;
  geometry.computeBoundingBox?.();
  geometry.computeVertexNormals?.();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: "#999999", metalness: 0.1, roughness: 0.5 })
  );
  mesh.userData.nvType = "object-file";
  mesh.userData.objectFilePath = normalized;
  scene.add(mesh);
  objects?.push(mesh);

  const pos = geometry.getAttribute("position");
  if (pos?.count) {
    for (let i = 0; i < pos.count; i++) {
      movementState.stlVertices.push({
        x: pos.getX(i),
        y: pos.getY(i),
        z: pos.getZ(i)
      });
    }
    if (movementState.stlVertices.length > 500) {
      movementState.stlNeedsMarkerRefresh = false;
    }
  }
  if (state) state.currentWorldDefinition = null;
  if (ctx) ctx.currentWorldDefinition = null;
}


export async function loadWorldFromFile(filePath, state, THREE, options = {}) {
  console.log("Loading world:", filePath);

  try {
    if (!filePath) return;
    if(!confirmWorldSessionReplacement(filePath))return false;
    captureCreatureSession(window.VRWorldContext);
    window.VRWorldContext?.creaturePreview?.dispose();window.VRWorldContext?.anatomyEditor?.dispose();window.VRWorldContext?.behaviorEditor?.dispose();window.VRWorldContext?.worldMapEditor?.dispose();if(window.VRWorldContext)disposeWildlife(window.VRWorldContext);
    window.VRWorldContext?.cancelConstructionCapture?.();window.VRWorldContext?.captureCommandAbort?.abort();
    const ext = String(filePath).split(".").pop()?.toLowerCase() || "";
    state.currentWorldPath = filePath;
    const ctx = window.VRWorldContext;
    if (ctx) {
      ctx.currentWorldPath = filePath;
      ctx.worldLoadComplete = false;
      if (ctx.scene?.__nvGridHelper) ctx.scene.__nvGridHelper.visible = false;
      if (ctx.movementState) {
        ctx.movementState.stlEdit = false;
        ctx.movementState.stlVertices = [];
        ctx.movementState.stlNeedsMarkerRefresh = false;
      }
    }
    if (!window.VRWorldContext) {
      state.pendingWorldPath = filePath;
      state.pendingWorldOptions = options;
      return;
    }

    window.VRWorldContext?.multiplayerClient?.configure?.({ worldPath: "", settings: { enabled: false } });

    // Special path: directly edit an STL file instead of an HTML world.
    if (ext === "stl") {
      await loadStlWorld(filePath, state, THREE);
      return;
    }

    const worldPath = normalizeWorldPath(filePath);
    if (!options.worldDefinition && filePath.startsWith('/BuiltIn/')) options.worldDefinition = await builtInWorld(filePath);
    const res = options.worldDefinition ? { ok: true, json: async () => ({ worldDefinition: structuredClone(options.worldDefinition) }) } : await fetch("/api/load-world", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ worldPath })
    });

    if (!res.ok) {
      let errorMessage = res.statusText;
      try {
        const payload = await res.json();
        if (payload?.error) errorMessage = payload.error;
        if (payload?.details) errorMessage = `${errorMessage} (${payload.details})`;
      } catch (_) {
        // ignore parse errors
      }
      if (options.throwOnError) throw new Error(errorMessage);
      console.warn("World load failed:", res.status, errorMessage);
      return;
    }

    const data = await res.json();
    let worldData = data?.worldDefinition || null;
    let creatureSourceHtml=null,creatureDraftRestored=false;
    if(worldData?.metadata?.creature){creatureSourceHtml=await readWorldHtml(filePath);extractCreatureWorld(creatureSourceHtml);const draft=readWorldDraft(filePath,creatureSourceHtml);if(draft){worldData=draft;creatureDraftRestored=true;}}
    if (worldData) await prepareCreatureWorld(worldData,filePath);
    if (worldData?.worldType === "NodevisionMetaWorld") {
      worldData = convertMetaWorldToLegacyWorld(worldData);
    }
    resetLegacyWorldScene(window.VRWorldContext, state, worldData);
    if (!worldData || typeof worldData !== "object") {
      clearActiveMetaWorldLayerBridge();
      console.warn("World has no definition.");
      return;
    }
    const runtime = window.VRWorldContext;
    runtime.movementState.objectGroundOnly = worldData.metadata?.objectGroundOnly === true;
    if (runtime.ground) {
      runtime.ground.visible = !runtime.movementState.objectGroundOnly;
      if (runtime.movementState.objectGroundOnly) runtime.scene.remove(runtime.ground);
      else if (!runtime.ground.parent) runtime.scene.add(runtime.ground);
    }
    let objectDefs = Array.isArray(worldData.objects) ? worldData.objects : [];
    worldData.objects = objectDefs;

    const { scene, camera, objects, colliders, lights, portals, collisionActions, useTargets, spawnPoints, waterVolumes, measurementVisuals, controls, movementState } = window.VRWorldContext;
    if (state) {
      state.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
    }
    if (window.VRWorldContext) {
      window.VRWorldContext.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
    }
    const modeHint = String(
      worldData?.worldMode
      || worldData?.mode
      || worldData?.metadata?.worldMode
      || worldData?.usd?.metadata?.worldMode
      || "3d"
    ).toLowerCase();
    if (movementState) {
      movementState.worldMode = modeHint === "2d" ? "2d" : "3d";
      movementState.viewMode = String(
        worldData?.viewMode
        || worldData?.metadata?.viewMode
        || worldData?.cameraMode
        || worldData?.metadata?.cameraMode
        || ""
      ).toLowerCase();
      movementState.movementMode = String(
        worldData?.movementMode
        || worldData?.metadata?.movementMode
        || movementState.viewMode
        || ""
      ).toLowerCase();
      movementState.cameraModeInitialized = false;
      movementState.requestCycleCamera = false;

      const rawRules = worldData?.playerRules
        || worldData?.metadata?.playerRules
        || worldData?.metadata?.capabilities
        || worldData?.usd?.metadata?.playerRules
        || worldData?.usd?.metadata?.capabilities
        || {};
      const readRule = (name, fallback = false) => {
        const value = rawRules?.[name];
        return typeof value === "boolean" ? value : fallback;
      };
      movementState.worldRules = {
        allowFly: readRule("allowFly", false),
        allowRoll: readRule("allowRoll", false),
        allowPitch: readRule("allowPitch", false),
        allowPlace: readRule("allowPlace", false),
        allowBreak: readRule("allowBreak", false),
        allowInspect: readRule("allowInspect", false),
        allowToolUse: readRule("allowToolUse", false),
        allowSave: readRule("allowSave", false)
      };
      const editorGravityValue = worldData?.editorGravityEnabled ?? worldData?.metadata?.editorGravityEnabled ?? worldData?.metadata?.editor?.gravityEnabled;
      movementState.editorGravityEnabled = typeof editorGravityValue === "boolean" ? editorGravityValue : true;
      movementState.gravityModel = readWorldGravityModel(worldData);
      const playableCharacter = Array.isArray(worldData?.characters)
        ? worldData.characters.find((entry) => String(entry?.role || "").toLowerCase() === "playable")
        : null;
      const playerCharacter = worldData?.playerCharacter
        || worldData?.character
        || worldData?.metadata?.playerCharacter
        || playableCharacter
        || null;
      movementState.playerCharacter = playerCharacter && typeof playerCharacter === "object" ? JSON.parse(JSON.stringify(playerCharacter)) : null;
      const playerSkills = worldData?.playerSkills
        || worldData?.metadata?.playerSkills
        || playerCharacter?.skills
        || {
          walking: { id: "walking", name: "Walking", type: "active", level: 1 },
          running: { id: "running", name: "Running", type: "modifier", modifierSkill: true, stacksOn: "walking", level: 1 }
        };
      movementState.playerSkills = playerSkills && typeof playerSkills === "object" ? JSON.parse(JSON.stringify(playerSkills)) : {};

      const rawEnvDef =
        worldData?.metadata?.environment
        || worldData?.environment
        || window.VRWorldContext?.environment
        || null;
      const envDef = {
        gasMaterialId: DEFAULT_WORLD_GAS_MATERIAL_ID,
        gasMaterialFile: DEFAULT_WORLD_GAS_MATERIAL_FILE,
        dayNightCycle: {
          enabled: false,
          durationSeconds: 120,
          periods: [
            { time: 0, brightness: 1 }
          ]
        },
        ...(rawEnvDef || {})
      };
      worldData.metadata = worldData.metadata && typeof worldData.metadata === "object" ? worldData.metadata : {};
      worldData.metadata.environment = envDef;
      window.VRWorldContext?.consolePanels?.applyEnvironmentDefinition?.(envDef);
      const temporalDef = worldData?.metadata?.temporal || worldData?.temporal || null;
      window.VRWorldContext?.temporalController?.applySettings?.(temporalDef || { elapsedSeconds: 0 }, { resetElapsed: true });

      const multiplayerDef = normalizeMetaWorldMultiplayer(
        worldData?.metadata?.multiplayer
        || worldData?.multiplayer
        || worldData?.usd?.metadata?.multiplayer
        || {}
      );
      movementState.multiplayer = multiplayerDef;
      worldData.multiplayer = multiplayerDef;
      worldData.metadata.multiplayer = multiplayerDef;
    }
    objects.forEach((obj) => {
      obj?.userData?.modelRuntime?.dispose();
      obj?.userData?.textRuntime?.dispose();
    obj?.userData?.archeryTargetRuntime?.dispose();
    obj?.userData?.mobRuntime?.dispose();
      obj?.userData?.constructionRuntime?.dispose();
      obj?.userData?.pathRuntime?.dispose();
      obj?.userData?.terrainRuntime?.dispose();
      obj?.userData?.proceduralVoxelRuntime?.dispose();
      disposeSoundObjectRuntime(obj);
      disposeIframeObjectRuntime(obj);
      scene.remove(obj);
    });
    objects.length = 0;
    colliders.length = 0;
    if (portals) portals.length = 0;
    if (collisionActions) collisionActions.length = 0;
    if (useTargets) useTargets.length = 0;
    if (spawnPoints) spawnPoints.length = 0;
    if (waterVolumes) waterVolumes.length = 0;
    if (Array.isArray(measurementVisuals) && measurementVisuals.length > 0) {
      measurementVisuals.forEach((entry) => {
        if (entry?.parent) entry.parent.remove(entry);
        if (entry?.geometry?.dispose) entry.geometry.dispose();
        if (entry?.material?.dispose) entry.material.dispose();
        if (entry?.material?.map?.dispose) entry.material.map.dispose();
      });
      measurementVisuals.length = 0;
    }
    if (movementState) {
      movementState.tapeMeasureFirstPoint = null;
      movementState.tapeMeasureSecondPoint = null;
      movementState.tapeMeasureFirstMarker = null;
      movementState.tapeMeasureSecondMarker = null;
      movementState.tapeMeasureLine = null;
      movementState.tapeMeasureLabel = null;
      movementState.tapeToolLatch = false;
    }
    if (lights) {
      lights.forEach(light => scene.remove(light));
      lights.length = 0;
    }

    const isSameWorldTarget = (value) => {
      if (typeof value !== "string") return false;
      const normalized = value.trim().toLowerCase();
      return normalized === "self" || normalized === "." || normalized === "same" || normalized === "current";
    };

    const readTypedValue = (entry) => {
      if (!entry) return entry;
      if (typeof entry === "object" && "value" in entry) return entry.value;
      return entry;
    };

    const parseMaybeJson = (value) => {
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch (_) {
        return value;
      }
    };

    const color3fToHex = (value) => {
      if (!Array.isArray(value) || value.length < 3) return null;
      const clamp = (num) => Math.max(0, Math.min(255, Math.round(num * 255)));
      const [r, g, b] = value;
      const toHex = (num) => clamp(num).toString(16).padStart(2, "0");
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    };

    const normalizeUsdObjects = (primDefs) => {
      return primDefs.map((prim) => {
        if (!prim || typeof prim !== "object") return null;
        const attrs = prim.attributes || {};
        const custom = prim.customAttributes || prim.custom || {};
        const typeName = prim.typeName || prim.type || "";

        const readAttr = (name) => readTypedValue(attrs[name]);
        const readCustom = (name) => readTypedValue(custom[name]);

        const translate = readAttr("xformOp:translate") || readCustom("nv:position") || [0, 0, 0];
        const scale = readAttr("xformOp:scale");

        const displayColor = readAttr("primvars:displayColor");
        let colorValue = null;
        if (Array.isArray(displayColor)) {
          colorValue = Array.isArray(displayColor[0]) ? displayColor[0] : displayColor;
        }
        const colorHex = color3fToHex(colorValue) || readCustom("nv:color") || readCustom("nv:colorHex") || null;

        const nvType = readCustom("nv:type") || readCustom("nv:kind");
        const isPortal = readCustom("nv:isPortal") === true || nvType === "portal";
        const isLight = /light/i.test(typeName) || nvType === "light";

        const def = {
          position: Array.isArray(translate) ? translate : [0, 0, 0]
        };

        if (colorHex) def.color = colorHex;

        if (isLight) {
          def.type = "light";
          const lightTypeName = (typeName || readCustom("nv:lightType") || "point").toLowerCase();
          if (lightTypeName.includes("distant")) def.lightType = "directional";
          else if (lightTypeName.includes("dome")) def.lightType = "ambient";
          else if (lightTypeName.includes("disk")) def.lightType = "spot";
          else def.lightType = "point";
          const intensity = readAttr("intensity") ?? readCustom("nv:intensity");
          if (Number.isFinite(intensity)) def.intensity = intensity;
          const distance = readCustom("nv:distance");
          if (Number.isFinite(distance)) def.distance = distance;
          const decay = readCustom("nv:decay");
          if (Number.isFinite(decay)) def.decay = decay;
          const angle = readCustom("nv:angle");
          if (Number.isFinite(angle)) def.angle = angle;
          const penumbra = readCustom("nv:penumbra");
          if (Number.isFinite(penumbra)) def.penumbra = penumbra;
          const target = readCustom("nv:target");
          if (Array.isArray(target)) def.target = target;
          return def;
        }

        if (isPortal) {
          def.type = "portal";
          const shape = readCustom("nv:shape");
          if (shape) def.shape = shape;
          const size = readCustom("nv:size") || scale;
          if (Array.isArray(size)) def.size = size;
          const targetWorld = readCustom("nv:targetWorld");
          if (targetWorld) def.targetWorld = targetWorld;
          const destinationMode = readCustom("nv:portalDestinationMode") || readCustom("nv:destinationMode");
          if (destinationMode) def.portalDestinationMode = destinationMode;
          const linkedPortalId = readCustom("nv:linkedPortalId") || readCustom("nv:portalLinkedPortalId");
          if (linkedPortalId) def.linkedPortalId = linkedPortalId;
          if (readCustom("nv:sameWorld") === true) def.sameWorld = true;
          const spawn = readCustom("nv:spawn");
          if (Array.isArray(spawn)) def.spawn = spawn;
          const spawnPoint = readCustom("nv:spawnPoint");
          if (spawnPoint) def.spawnPoint = spawnPoint;
          const spawnYaw = readCustom("nv:spawnYaw");
          if (Number.isFinite(spawnYaw)) def.spawnYaw = spawnYaw;
          const cooldownMs = readCustom("nv:cooldownMs");
          if (Number.isFinite(cooldownMs)) def.cooldownMs = cooldownMs;
          const opacity = readCustom("nv:opacity");
          if (Number.isFinite(opacity)) def.opacity = opacity;
          const emissive = readCustom("nv:emissive");
          if (emissive !== undefined) def.emissive = emissive;
          const emissiveIntensity = readCustom("nv:emissiveIntensity");
          if (Number.isFinite(emissiveIntensity)) def.emissiveIntensity = emissiveIntensity;
          const isSolid = readCustom("nv:isSolid");
          if (isSolid !== undefined) def.isSolid = isSolid;
          const tag = readCustom("nv:tag");
          if (tag) def.tag = tag;
          return def;
        }

        if (typeName === "Cube") {
          def.type = "box";
          def.size = Array.isArray(scale) ? scale : [1, 1, 1];
        } else if (typeName === "Sphere") {
          def.type = "sphere";
          const radius = readAttr("radius") ?? readCustom("nv:radius");
          def.size = [Number.isFinite(radius) ? radius : 0.5];
        } else if (typeName === "Cylinder") {
          def.type = "cylinder";
          const radius = readAttr("radius") ?? readCustom("nv:radius");
          const height = readAttr("height") ?? readCustom("nv:height");
          def.size = [
            Number.isFinite(radius) ? radius : 0.5,
            Number.isFinite(height) ? height : 1
          ];
        } else if (typeName === "Mesh") {
          const shape = readCustom("nv:shape");
          if (shape) {
            def.type = shape === "torus" ? "torus" : shape;
          } else {
            def.type = "box";
          }
          const size = readCustom("nv:size") || scale;
          if (Array.isArray(size)) def.size = size;
        } else if (nvType) {
          def.type = nvType;
          const size = readCustom("nv:size") || scale;
          if (Array.isArray(size)) def.size = size;
        } else {
          return null;
        }

        const isSolid = readCustom("nv:isSolid");
        if (isSolid !== undefined) def.isSolid = isSolid;
        const isWater = readCustom("nv:isWater");
        if (isWater !== undefined) def.isWater = isWater;
        const waterBuoyancyScale = readCustom("nv:waterBuoyancyScale");
        if (Number.isFinite(waterBuoyancyScale)) def.waterBuoyancyScale = waterBuoyancyScale;
        const tag = readCustom("nv:tag");
        if (tag) def.tag = tag;
        const spawnId = readCustom("nv:spawnId");
        if (spawnId) def.spawnId = spawnId;
        const spawnYaw = readCustom("nv:spawnYaw");
        if (Number.isFinite(spawnYaw)) def.spawnYaw = spawnYaw;
        const useRange = readCustom("nv:useRange");
        if (Number.isFinite(useRange)) def.useRange = useRange;
        const useAction = parseMaybeJson(readCustom("nv:useAction"));
        if (useAction) def.useAction = useAction;
        const collisionAction = parseMaybeJson(readCustom("nv:collisionAction"));
        if (collisionAction) def.collisionAction = collisionAction;

        return def;
      }).filter(Boolean);
    };

    const isUsdLike = Array.isArray(objectDefs)
      && (worldData?.usd?.metadata || objectDefs.some(def => def?.typeName || def?.path || def?.primPath));
    if (isUsdLike) {
      objectDefs = normalizeUsdObjects(objectDefs);
    }
    objectDefs = expandVoxelPatternDefinitions(objectDefs);
    if (worldData) worldData.objects = objectDefs;
    if (state) {
      state.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
    }
    if (window.VRWorldContext) {
      window.VRWorldContext.currentWorldDefinition = worldData ? JSON.parse(JSON.stringify(worldData)) : null;
    }
    const layerEntries = [];

    const normalizeAction = (action, fallbackTarget, fallbackSameWorld) => {
      if (!action) return null;
      if (typeof action === "string") return { type: action };
      if (typeof action === "object") {
        const normalized = { ...action };
        if (normalized.type === "portal") {
          const sameWorld = normalized.sameWorld === true || isSameWorldTarget(normalized.targetWorld) || fallbackSameWorld === true;
          if (!normalized.targetWorld && fallbackTarget && !sameWorld) {
            normalized.targetWorld = fallbackTarget;
          }
          if (sameWorld) {
            normalized.sameWorld = true;
            if (isSameWorldTarget(normalized.targetWorld)) {
              normalized.targetWorld = null;
            }
          }
        }
        return normalized;
      }
      return null;
    };

    const evaluateFunctionY = (equation, x) => {
      try {
        const fn = new Function("x", "Math", `"use strict"; return (${equation});`);
        const y = fn(x, Math);
        if (!Number.isFinite(y)) return null;
        return Math.max(-100, Math.min(100, y));
      } catch (_) {
        return Math.sin(x);
      }
    };

    const createTileMapMesh = (def) => {
      const rows = Array.isArray(def.tiles) ? def.tiles : [];
      if (rows.length === 0) return null;
      const normalizedRows = rows.map((row) => Array.isArray(row) ? row.join("") : String(row || ""));
      const height = normalizedRows.length;
      const width = Math.max(...normalizedRows.map((row) => row.length));
      if (width <= 0 || height <= 0) return null;
      const tilePixels = Number.isFinite(def.tilePixels) ? Math.max(4, Math.min(64, Math.floor(def.tilePixels))) : 16;
      const tileSize = Number.isFinite(def.tileSize) ? Math.max(0.05, def.tileSize) : 1;
      const canvas = document.createElement("canvas");
      canvas.width = width * tilePixels;
      canvas.height = height * tilePixels;
      const context = canvas.getContext("2d");
      const palette = def.palette && typeof def.palette === "object" ? def.palette : {};
      const defaultTile = palette[def.defaultTile || "."] || { color: "#2477a6" };
      const fillTile = (tile, px, py) => {
        const entry = palette[tile] || defaultTile;
        const color = typeof entry === "string" ? entry : entry.color || defaultTile.color || "#2477a6";
        context.fillStyle = color;
        context.fillRect(px, py, tilePixels, tilePixels);
        if (entry.noise) {
          context.fillStyle = entry.noiseColor || "rgba(255,255,255,0.12)";
          const inset = Math.max(1, Math.floor(tilePixels / 8));
          const dot = Math.max(1, Math.floor(tilePixels / 6));
          context.fillRect(px + inset, py + inset, dot, dot);
          context.fillRect(px + tilePixels - inset - dot, py + Math.floor(tilePixels * 0.58), dot, dot);
        }
        if (entry.edge) {
          context.strokeStyle = entry.edge;
          context.lineWidth = Math.max(1, Math.floor(tilePixels / 16));
          context.strokeRect(px + 0.5, py + 0.5, tilePixels - 1, tilePixels - 1);
        }
      };
      context.imageSmoothingEnabled = false;
      for (let y = 0; y < height; y += 1) {
        const row = normalizedRows[y].padEnd(width, def.defaultTile || ".");
        for (let x = 0; x < width; x += 1) {
          fillTile(row[x], x * tilePixels, y * tilePixels);
        }
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * tileSize, height * tileSize), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.userData.tileMap = { width, height, tileSize, tilePixels };
      return mesh;
    };

    const createLabelSprite = (def) => {
      const text = typeof def.text === "string" && def.text.trim()
        ? def.text.trim()
        : (typeof def.label === "string" ? def.label.trim() : "");
      if (!text) return null;
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      const fontSize = Number.isFinite(def.fontSize) ? Math.max(14, Math.min(96, def.fontSize)) : 32;
      context.font = `700 ${fontSize}px system-ui, sans-serif`;
      const metrics = context.measureText(text);
      canvas.width = Math.max(128, Math.ceil(metrics.width + 36));
      canvas.height = Math.max(48, fontSize + 24);
      context.font = `700 ${fontSize}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      if (def.background !== false) {
        context.fillStyle = def.backgroundColor || "rgba(255, 250, 226, 0.88)";
        context.strokeStyle = def.borderColor || "rgba(72, 52, 24, 0.5)";
        context.lineWidth = 4;
        context.fillRect(2, 2, canvas.width - 4, canvas.height - 4);
        context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
      }
      context.fillStyle = def.color || "#2f2112";
      context.fillText(text, canvas.width / 2, canvas.height / 2);
      const texture = new THREE.CanvasTexture(canvas);
      texture.needsUpdate = true;
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(material);
      const scale = Number.isFinite(def.scale) ? def.scale : 1;
      sprite.scale.set((canvas.width / 80) * scale, (canvas.height / 80) * scale, 1);
      sprite.userData.labelText = text;
      return sprite;
    };

    const createMathFunctionMesh = (def) => {
      const equation = typeof def.equation === "string" && def.equation ? def.equation : "Math.sin(x)";
      const limits = Array.isArray(def.limits) && def.limits.length >= 2 ? def.limits : [-8, 8];
      const xMin = Number.isFinite(limits[0]) ? limits[0] : -8;
      const xMax = Number.isFinite(limits[1]) ? limits[1] : 8;
      const resolution = Number.isFinite(def.resolution) ? Math.max(16, Math.min(192, Math.floor(def.resolution))) : 96;
      const points = [];
      for (let i = 0; i <= resolution; i += 1) {
        const t = i / resolution;
        const x = xMin + (xMax - xMin) * t;
        const y = evaluateFunctionY(equation, x);
        if (!Number.isFinite(y)) continue;
        points.push(new THREE.Vector3(x, y, 0));
      }
      if (points.length < 2) return null;
      const curve = new THREE.CatmullRomCurve3(points);
      const geometry = new THREE.TubeGeometry(curve, Math.max(16, resolution), 0.035, 8, false);
      const material = new THREE.MeshStandardMaterial({
        color: def.color || "#44bbff",
        emissive: def.color || "#44bbff",
        emissiveIntensity: 0.22
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.mathFunctionProperties = {
        equation,
        resolution,
        limits: [xMin, xMax],
        collider: def.collider !== false,
        color: def.color || "#44bbff"
      };
      return mesh;
    };

    const spawnCandidates = [];
    const recordSpawnPoint = (def, fallbackId = "") => {
      const candidate = makeSpawnPointRef(def, fallbackId);
      if (!candidate) return null;
      def.spawnId = candidate.id;
      def.spawnYaw = candidate.yaw;
      spawnCandidates.push(candidate);
      return candidate;
    };

    for (let defIndex = 0; defIndex < objectDefs.length; defIndex += 1) {
      const def = objectDefs[defIndex];
      const layerObjectId = readLayerObjectId(def, defIndex);
      let mesh = null;
      let light = null;
      const isPortal = def.type === "portal" || def.isPortal === true;
      const portalTarget = def.targetWorld || def.target || def.href || def.world;
      const sameWorld = def.sameWorld === true || isSameWorldTarget(portalTarget);
      const resolvedPortalTarget = isSameWorldTarget(portalTarget) ? null : portalTarget;
      const portalLinkedPortalId = readPortalLinkedPortalId(def);
      const portalDestinationMode = readPortalDestinationMode(def, sameWorld, portalLinkedPortalId, def.spawn);
      const portalSpawnPoint = def.spawnPoint ?? def.spawnId ?? null;
      const isSpawnPoint = def.type === "spawn" || def.tag === "spawn" || def.isSpawn === true;
      const spawnCandidate = isSpawnPoint ? recordSpawnPoint(def, layerObjectId) : null;
      if (def.type === FLYING_CARPET_TYPE) {
        def.size = normalizeFlyingCarpetSize(def);
        def.shape = "box";
        if (!def.color) def.color = FLYING_CARPET_DEFAULT_COLOR;
        def.collider = def.collider !== false;
        def.collidable = def.collider;
        def.isSolid = def.collider;
        def.vehicle = true;
        def.mountable = true;
      }
      const isLiquidDefinition = isLiquidMaterialDefinition(def);
      const physicsMaterialId = readResolvedPhysicsMaterialId(def);
      const isEquationInequalityDefinition = def.type === "equation-inequality"
        || def.inequality === true
        || def.equationCollider?.inequality === true
        || String(def.equationCollider?.kind || "").toLowerCase().includes("inequality");
      const rawActions = def.collisionAction ?? def.onCollide;
      const actionList = Array.isArray(rawActions) ? rawActions : (rawActions ? [rawActions] : []);
      if (isPortal && actionList.length === 0) {
        actionList.push({
          type: "portal",
          targetWorld: resolvedPortalTarget,
          sameWorld,
          spawn: def.spawn,
          spawnYaw: def.spawnYaw,
          spawnPoint: portalSpawnPoint,
          linkedPortalId: portalLinkedPortalId,
          destinationMode: portalDestinationMode
        });
      }
      const portalShape = (def.shape || def.geometry || (def.type === "portal" ? "box" : def.type) || "").toLowerCase();
      if (!Array.isArray(def.size) || def.size.length === 0) {
        if (portalShape === "box") def.size = [1, 1, 1];
        else if (portalShape === "sphere") def.size = [0.5];
        else if (portalShape === "cylinder") def.size = [0.5, 1];
        else if (portalShape === "cone" || portalShape === "pyramid") def.size = [0.5, 1];
        else if (portalShape === "torus") def.size = [1, 0.25];
      }
      const materialOpts = {
        color: def.color || "#888"
      };
      if (isLiquidDefinition) {
        materialOpts.color = def.color || "#2f83b7";
        materialOpts.transparent = true;
        materialOpts.opacity = Number.isFinite(def.opacity) ? def.opacity : 0.48;
        materialOpts.depthWrite = false;
        materialOpts.emissive = def.emissive || "#164a66";
        materialOpts.emissiveIntensity = Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.22;
        materialOpts.side = THREE.DoubleSide;
        materialOpts.isLiquid = true;
      }
      if (isPortal) {
        materialOpts.transparent = true;
        materialOpts.opacity = Number.isFinite(def.opacity) ? def.opacity : 0.65;
        materialOpts.emissive = def.emissive === true ? (def.color || "#55ccff") : (def.emissive || "#55ccff");
        materialOpts.emissiveIntensity = Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.9;
      }
      if (def.emissive && !isPortal) {
        materialOpts.emissive = def.emissive === true ? def.color || "#888" : def.emissive;
        materialOpts.emissiveIntensity = Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.75;
      }
      if (isEquationObjectDefinition(def)) {
        const planeProps = def.equationCollider && typeof def.equationCollider === "object" ? def.equationCollider : {};
        const size = Array.isArray(def.size) && Number.isFinite(def.size[0]) ? def.size[0] : planeProps.size;
        const thickness = Array.isArray(def.size) && Number.isFinite(def.size[1]) ? def.size[1] : planeProps.thickness;
        const equationProps = {
          ...planeProps,
          size,
          thickness,
          inequality: isEquationInequalityDefinition,
          operator: def.operator || def.inequalityOperator || planeProps.operator,
          inequalitySide: def.inequalitySide || planeProps.inequalitySide || def.liquidSide || def.equationLiquidSide || def.waterSide || def.equationWaterSide,
          expression: def.equationExpression || def.expression || planeProps.expression,
          equationTemporal: def.equationTemporal === true || planeProps.equationTemporal === true,
          equationBaseExpression: def.equationBaseExpression || planeProps.equationBaseExpression || def.equationExpression || def.expression || planeProps.expression || "",
          timeSeconds: window.VRWorldContext?.temporalController?.getTimeSeconds?.() ?? 0
        };
        mesh = createEquationColliderPlaneMesh(THREE, equationProps, { ...materialOpts, opacity: def.opacity });
      } else if (def.type === "asset") {
        const assetType = String(def.assetType || "").toLowerCase();
        const src = typeof def.src === "string" ? def.src : "";
        const scale = Array.isArray(def.scale) ? def.scale : [1, 1, 1];
        if (assetType === "billboard") {
          mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(Number.isFinite(scale[0]) ? scale[0] : 1, Number.isFinite(scale[1]) ? scale[1] : 1),
            new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.DoubleSide, transparent: true })
          );
          mesh.userData.imageFilePath = src;
          void (async () => {
            const applier = await ensureImagePlaneTextureApplier();
            if (applier) await applier(mesh, THREE);
          })();
        } else if (assetType === "audio") {
          def.type = "sound-object";
          def.src = src;
          if (!Number.isFinite(def.volume)) def.volume = SOUND_OBJECT_DEFAULT_VOLUME;
          if (!Number.isFinite(def.range)) def.range = SOUND_OBJECT_DEFAULT_RANGE;
          mesh = createSoundObjectMesh(THREE, def, filePath);
        } else if (assetType === "iframe" || assetType === "html") {
          def.type = "iframe";
          def.src = src || readIframeObjectSource(def) || "about:blank";
          def.iframeSrc = def.src;
          const iframeSourceKind = isHostPageIframeSource(def.src, readIframeObjectSourceKind(def)) ? IFRAME_HOST_PAGE_KIND : readIframeObjectSourceKind(def);
          if (iframeSourceKind) def.iframeSourceKind = iframeSourceKind;
          else delete def.iframeSourceKind;
          if (!def.iframeTitle) def.iframeTitle = def.title || def.name || "Embedded Page";
          def.size = Array.isArray(def.size) && def.size.length >= 2
            ? normalizeIframeObjectSize(def)
            : [Number.isFinite(scale[0]) ? scale[0] * 1.6 : 1.6, Number.isFinite(scale[1]) ? scale[1] : 0.9, 0.04];
          if (!def.color) def.color = "#f8fbff";
          mesh = createIframeObjectMesh(THREE, def);
        } else if (assetType === "video") {
          mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(Number.isFinite(scale[0]) ? scale[0] * 1.6 : 1.6, Number.isFinite(scale[1]) ? scale[1] : 1),
            new THREE.MeshStandardMaterial({ color: def.color || "#111111", emissive: "#222222", emissiveIntensity: 0.2, side: THREE.DoubleSide })
          );
          mesh.userData.videoAssetPath = src;
        } else {
          mesh = new THREE.Mesh(
            new THREE.BoxGeometry(Number.isFinite(scale[0]) ? scale[0] : 1, Number.isFinite(scale[1]) ? scale[1] : 1, Number.isFinite(scale[2]) ? scale[2] : 1),
            new THREE.MeshStandardMaterial({ color: def.color || "#8aa0b8" })
          );
          mesh.userData.objectFilePath = src;
          mesh.userData.objectFileColliderBinding = def.colliderBinding === "geometry" || def.collider === true || def.collidable === true || def.isSolid === true ? "geometry" : "none";
          void (async () => {
            const applier = await ensureObjectFileGeometryApplier();
            if (applier) await applier(mesh);
          })();
        }
      } else if (def.type === "tilemap") {
        mesh = createTileMapMesh(def);
      } else if (def.type === "label") {
        mesh = createLabelSprite(def);
      } else if (isExpressionLayerType(def.type)) {
        try {
          if (!Array.isArray(def.position)) def.position = [0, 0, 0];
          const result = createExpressionLayerObject(THREE, def, getExpressionLayerOptions(camera || window.VRWorldContext?.camera));
          Object.assign(def, result.layer);
          mesh = result.object3d;
          def.error = "";
        } catch (err) {
          def.error = err?.message || String(err);
          mesh = new THREE.Group();
          mesh.name = def.name || def.id || "Expression Layer";
          mesh.visible = def.visible !== false;
          mesh.userData.nvType = def.type;
          mesh.userData.metaWorldExpressionLayer = true;
          mesh.userData.expressionLayerId = def.id || layerObjectId;
          if (!Array.isArray(def.position)) def.position = [0, 0, 0];
        }
      } else if (def.type === FLYING_CARPET_TYPE) {
        mesh = createFlyingCarpetWorldMesh(THREE, def);
      } else if (def.type === "math-function") {
        mesh = createMathFunctionMesh(def);
      } else if (def.type === "iframe") {
        def.shape = "box";
        def.size = normalizeIframeObjectSize(def);
        if (!def.color) def.color = "#f8fbff";
        const iframeSrc = readIframeObjectSource(def) || "about:blank";
        def.src = iframeSrc;
        def.iframeSrc = iframeSrc;
        const iframeSourceKind = isHostPageIframeSource(iframeSrc, readIframeObjectSourceKind(def)) ? IFRAME_HOST_PAGE_KIND : readIframeObjectSourceKind(def);
        if (iframeSourceKind) def.iframeSourceKind = iframeSourceKind;
        else delete def.iframeSourceKind;
        def.iframeTitle = readIframeObjectTitle(def) || "Embedded Page";
        def.sandbox = String(def.sandbox ?? def.iframeSandbox ?? "").trim();
        def.allow = String(def.allow ?? def.iframeAllow ?? "").trim();
        def.collider = def.collider === true || def.collidable === true || def.isSolid === true;
        def.collidable = def.collider;
        def.isSolid = def.collider;
        mesh = createIframeObjectMesh(THREE, def);
      } else if (def.type === "console") {
        const size = Array.isArray(def.size) && def.size.length >= 3 ? def.size : [0.9, 1.15, 0.7];
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(size[0], size[1], size[2]),
          createWorldMeshMaterial(THREE, materialOpts)
        );
        mesh.userData.consoleProperties = {
          collider: def.collider !== false,
          color: def.color || "#33ccaa",
          opacity: Number.isFinite(Number(def.opacity)) ? Math.max(0, Math.min(1, Number(def.opacity))) : 1,
          objectFile: typeof def.objectFile === "string" ? def.objectFile : "",
          linkedObject: typeof def.linkedObject === "string" ? def.linkedObject : "",
          inputs: def.inputs && typeof def.inputs === "object" ? def.inputs : {},
          outputs: def.outputs && typeof def.outputs === "object" ? def.outputs : {},
          metaWorldDemo: def.metaWorldDemo && typeof def.metaWorldDemo === "object" ? def.metaWorldDemo : null
        };
      } else if (def.type === "button") {
        const radius = Array.isArray(def.size) && Number.isFinite(def.size[0]) ? def.size[0] : 0.22;
        const height = Array.isArray(def.size) && Number.isFinite(def.size[1]) ? def.size[1] : 0.12;
        mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, height, 32),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (def.type === "object-file") {
        const size = Array.isArray(def.size) && def.size.length >= 3 ? def.size : [1, 1, 1];
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(size[0], size[1], size[2]),
          createWorldMeshMaterial(THREE, materialOpts)
        );
        mesh.userData.placeholderHalfHeight = size[1] / 2;
        const hasObjectFile = attachObjectFileDefinitionToMesh(mesh, def);
        if (hasObjectFile) applyObjectFileGeometryAsync(mesh);
      } else if (def.type === "sound-object" || def.type === "sound") {
        if (!Array.isArray(def.size) || def.size.length === 0) def.size = [0.25];
        if (!def.color) def.color = "#44aaff";
        if (!Number.isFinite(def.volume)) def.volume = SOUND_OBJECT_DEFAULT_VOLUME;
        if (!Number.isFinite(def.range)) def.range = SOUND_OBJECT_DEFAULT_RANGE;
        def.loop = def.loop !== false;
        def.isSolid = false;
        def.collidable = false;
        mesh = createSoundObjectMesh(THREE, def, filePath);
      } else if (["gox-model","model-asset"].includes(def.type)) {
        mesh = createModelWorldObject(def);
      } else if (def.type === "image-plane") {
        const size = Array.isArray(def.size) && def.size.length >= 2 ? def.size : [2, 2];
        mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(size[0], size[1]),
          new THREE.MeshBasicMaterial({
            color: def.color || "#ffffff",
            transparent: true,
            opacity: Number.isFinite(def.opacity) ? def.opacity : 1,
            side: THREE.DoubleSide
          })
        );
        if (def.assetProvenance) mesh.userData.assetProvenance = JSON.parse(JSON.stringify(def.assetProvenance));
        const imageFile = typeof def.imageFile === "string"
          ? def.imageFile
          : typeof def.image === "string"
            ? def.image
            : "";
        if (imageFile) {
          mesh.userData.imageFilePath = imageFile;
          void (async () => {
            const applier = await ensureImagePlaneTextureApplier();
            if (applier) {
              await applier(mesh, THREE);
            }
          })();
        }
      } else if (def.type === 'mob') {
        mesh=createMob(THREE,def,colliders,{worldPath:filePath});
      } else if (def.type === 'archery-target') {
        mesh=createArcheryTarget(THREE,def,colliders);
      } else if (def.type === 'world-text') {
        mesh = createTextObject(THREE, def);
      } else if (def.type === 'construction') {
        mesh = createConstruction(THREE,def,filePath,colliders);
      } else if (def.type === 'physical-path') {
        mesh = createPathObject(THREE, def, colliders);
      } else if (def.type === "procedural-voxel-world") {
        mesh = createProceduralVoxelWorld(THREE, def, colliders,{worldPath:filePath});
      } else if (def.type === "terrain-surface") {
        mesh = terrainGridFromDefinition(THREE,def);
      } else if (portalShape === "box") {
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(...def.size),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (portalShape === "sphere") {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(def.size[0], 32, 32),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (portalShape === "cylinder") {
        const radius = def.size[0];
        const height = def.size[1];
        mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, height, 24),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (portalShape === "cone") {
        const radius = def.size[0];
        const height = def.size[1];
        mesh = new THREE.Mesh(
          new THREE.ConeGeometry(radius, height, 32),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (portalShape === "pyramid") {
        const radius = def.size[0];
        const height = def.size[1];
        mesh = new THREE.Mesh(
          new THREE.ConeGeometry(radius, height, 4),
          createWorldMeshMaterial(THREE, materialOpts)
        );
        mesh.rotation.y = Math.PI / 4;
      } else if (portalShape === "torus") {
        const radius = def.size[0];
        const tube = def.size[1];
        mesh = new THREE.Mesh(
          new THREE.TorusGeometry(radius, tube, 16, 64),
          createWorldMeshMaterial(THREE, materialOpts)
        );
      } else if (def.type === "light") {
        const lightType = (def.lightType || "point").toLowerCase();
        const color = def.color || "#ffffff";
        const intensity = Number.isFinite(def.intensity) ? def.intensity : 1;
        if (lightType === "ambient") {
          light = new THREE.AmbientLight(color, intensity);
        } else if (lightType === "directional") {
          light = new THREE.DirectionalLight(color, intensity);
        } else if (lightType === "spot") {
          const distance = Number.isFinite(def.distance) ? def.distance : 0;
          const angle = Number.isFinite(def.angle) ? def.angle : Math.PI / 6;
          const penumbra = Number.isFinite(def.penumbra) ? def.penumbra : 0;
          const decay = Number.isFinite(def.decay) ? def.decay : 1;
          light = new THREE.SpotLight(color, intensity, distance, angle, penumbra, decay);
        } else if (lightType === "hemisphere") {
          const groundColor = def.groundColor || "#111111";
          light = new THREE.HemisphereLight(color, groundColor, intensity);
        } else {
          const distance = Number.isFinite(def.distance) ? def.distance : 0;
          const decay = Number.isFinite(def.decay) ? def.decay : 1;
          light = new THREE.PointLight(color, intensity, distance, decay);
        }
      }

      if (mesh) {
        if (!isEquationObjectDefinition(def) || def.equationCollider?.infinite || !(def.equationCollider && typeof def.equationCollider === "object")) {
          mesh.position.set(...(def.position || [0, 0, 0]));
        }
        if (Array.isArray(def.rotation)) mesh.rotation.set(...def.rotation);
        if ((def.preserveLocalTransform === true || def.equationCollider?.infinite) && Array.isArray(def.scale)) mesh.scale.set(...def.scale);
        mesh.userData.preserveLocalTransform=def.preserveLocalTransform===true;
        mesh.userData.nvType = isEquationObjectDefinition(def)
          ? (isEquationInequalityDefinition ? "equation-inequality" : "equation-collider-plane")
          : (def.type || portalShape || null);
        mesh.userData.metaWorldLayerId = layerObjectId;
        if (typeof def.tag === "string" && def.tag) mesh.userData.tag = def.tag;
        if (typeof def.spawnId === "string" && def.spawnId) mesh.userData.spawnId = def.spawnId;
        if (Number.isFinite(def.spawnYaw)) mesh.userData.spawnYaw = def.spawnYaw;
        mesh.userData.isSolid = isLiquidDefinition
          ? false
          : (isExpressionLayerType(def.type)
            ? def.collider?.enabled === true
            : (isEquationObjectDefinition(def) ? (!isEquationInequalityDefinition && def.collider !== false) : (def.isSolid === true || def.collidable === true)));
        if(mesh.userData.mobRuntime?.missing)mesh.userData.isSolid=false;
        mesh.userData.breakable = isExpressionLayerType(def.type)
          ? def.locked !== true
          : (isEquationObjectDefinition(def) ? false : (def.breakable !== false && !isPortal && !isSpawnPoint && !isLiquidDefinition));
        mesh.userData.isLiquid = isLiquidDefinition;
        mesh.userData.isWater = false;
        mesh.userData.MatterState = isLiquidDefinition ? "liquid" : readWorldObjectMatterState(def);
        mesh.userData.matterState = mesh.userData.MatterState || "";
        applyPhysicsMaterialToMesh(mesh, physicsMaterialId);
        if (def.isVoxel === true || def.voxel === true || def.voxelPlacer) {
          const voxel = def.voxelPlacer && typeof def.voxelPlacer === "object" ? def.voxelPlacer : {};
          const voxelSize = Number(def.voxelSize ?? voxel.size);
          mesh.userData.isVoxel = true;
          mesh.userData.voxel = true;
          if (Number.isFinite(voxelSize)) mesh.userData.voxelSize = voxelSize;
          mesh.userData.voxelPlacer = {
            size: Number.isFinite(voxelSize) ? voxelSize : undefined,
            materialId: voxel.materialId || def.physicsMaterialId || "",
            materialFile: voxel.materialFile || def.physicsMaterialFile || "",
            materialName: voxel.materialName || def.materialName || "",
            matterState: voxel.matterState || def.MatterState || def.matterState || "",
            color: voxel.color || def.color || "",
            opacity: Number.isFinite(Number(voxel.opacity ?? def.opacity)) ? Math.max(0, Math.min(1, Number(voxel.opacity ?? def.opacity))) : 1,
            collider: def.collider === true || def.collidable === true || def.isSolid === true,
            faceCenterSnap: voxel.faceCenterSnap === true
          };
          if (Number.isFinite(mesh.userData.voxelPlacer.opacity)) {
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            materials.forEach((material) => {
              if (!material) return;
              material.opacity = mesh.userData.voxelPlacer.opacity;
              material.transparent = mesh.userData.voxelPlacer.opacity < 1;
              material.depthWrite = mesh.userData.voxelPlacer.opacity >= 1;
              material.needsUpdate = true;
            });
          }
        }
        if (isEquationObjectDefinition(def)) {
          mesh.userData.equationExpression = def.equationExpression || def.expression || mesh.userData.equationExpression || "";
          mesh.userData.equationTemporal = def.equationTemporal === true || def.equationCollider?.equationTemporal === true || mesh.userData.equationTemporal === true;
          mesh.userData.equationBaseExpression = def.equationBaseExpression || def.equationCollider?.equationBaseExpression || mesh.userData.equationBaseExpression || (mesh.userData.equationTemporal ? mesh.userData.equationExpression : "");
          mesh.userData.equationTimeSeconds = window.VRWorldContext?.temporalController?.getTimeSeconds?.() ?? 0;
          mesh.userData.equationInequalityOperator = def.operator || def.inequalityOperator || mesh.userData.equationInequalityOperator || "";
          mesh.userData.equationInequalitySide = def.inequalitySide || mesh.userData.equationInequalitySide || "negative";
          delete mesh.userData.materialType;
          if (isLiquidDefinition) {
            mesh.userData.equationLiquidSide = def.equationLiquidSide || def.liquidSide || def.equationWaterSide || def.waterSide || mesh.userData.equationInequalitySide || "negative";
            mesh.userData.equationLiquidInfinite = def.equationLiquidInfinite !== false && def.liquidInfinite !== false && def.equationWaterInfinite !== false && def.waterInfinite !== false;
          } else {
            delete mesh.userData.equationLiquidSide;
            delete mesh.userData.equationLiquidInfinite;
          }
          delete mesh.userData.equationWaterSide;
          delete mesh.userData.equationWaterInfinite;
        }
        if (def.terrain && typeof def.terrain === "object") {
          const restoredTerrain = JSON.parse(JSON.stringify(def.terrain));
          mesh.userData.terrain = def.type === "terrain-surface"
            ? { ...mesh.userData.terrain, ...restoredTerrain, representation:def.representation??restoredTerrain.representation??'polygonal' }
            : restoredTerrain;
        }
        if (def.hidden === true || def.visible === false) mesh.visible = false;
        scene.add(mesh);
        objects.push(mesh);
        layerEntries.push({ id: layerObjectId, def, object3d: mesh });
        if (isSpawnPoint && spawnCandidate) {
          spawnCandidate.object3d = mesh;
          spawnCandidate.objectId = layerObjectId;
          spawnCandidate.position = [mesh.position.x, mesh.position.y, mesh.position.z];
          mesh.userData.isSpawn = true;
          mesh.userData.spawnId = spawnCandidate.id;
          mesh.userData.spawnYaw = Number.isFinite(spawnCandidate.yaw) ? spawnCandidate.yaw : 0;
          mesh.userData.spawnPointRef = spawnCandidate;
        }
        if (isPortal) {
          mesh.userData.isPortal = true;
          def.portalDestinationMode = portalDestinationMode;
          if (portalLinkedPortalId) def.linkedPortalId = portalLinkedPortalId;
          mesh.userData.portalTarget = resolvedPortalTarget;
          mesh.userData.portalSameWorld = sameWorld;
          mesh.userData.portalDestinationMode = portalDestinationMode;
          mesh.userData.portalLinkedPortalId = portalLinkedPortalId;
          mesh.userData.portalSpawn = Array.isArray(def.spawn) ? [...def.spawn] : null;
          mesh.userData.portalSpawnPoint = typeof portalSpawnPoint === "string" ? portalSpawnPoint : null;
          mesh.userData.portalSpawnYaw = Number.isFinite(def.spawnYaw) ? def.spawnYaw : null;
          mesh.userData.portalCooldownMs = Number.isFinite(def.cooldownMs) ? def.cooldownMs : 1200;
          if ((resolvedPortalTarget || sameWorld) && portals) {
            const box = new THREE.Box3().setFromObject(mesh);
            const portalRef = {
              box,
              object3d: mesh,
              objectId: layerObjectId,
              targetWorld: resolvedPortalTarget,
              sameWorld,
              destinationMode: portalDestinationMode,
              linkedPortalId: portalLinkedPortalId,
              spawn: Array.isArray(def.spawn) ? def.spawn : null,
              spawnYaw: Number.isFinite(def.spawnYaw) ? def.spawnYaw : null,
              spawnPoint: typeof portalSpawnPoint === "string" ? portalSpawnPoint : null,
              cooldownMs: Number.isFinite(def.cooldownMs) ? def.cooldownMs : 1200,
              lastTriggeredAt: 0
            };
            portals.push(portalRef);
            mesh.userData.portalRef = portalRef;
          } else {
            console.warn("Portal missing targetWorld:", def);
          }
        }
        if (actionList.length > 0 && collisionActions) {
          const box = new THREE.Box3().setFromObject(mesh);
          const actions = actionList
            .map(action => normalizeAction(action, resolvedPortalTarget, sameWorld))
            .filter(Boolean);
          if (actions.length > 0) {
            const collisionRef = {
              box,
              object3d: mesh,
              actions,
              cooldownMs: Number.isFinite(def.cooldownMs) ? def.cooldownMs : 1200,
              lastTriggeredAt: 0
            };
            collisionActions.push(collisionRef);
            mesh.userData.collisionActionRef = collisionRef;
          }
        }
        if (useTargets) {
          const rawUseActions = def.useAction ?? def.onUse;
          const useList = Array.isArray(rawUseActions) ? rawUseActions : (rawUseActions ? [rawUseActions] : []);
          if (useList.length > 0) {
            mesh.userData.useAction = rawUseActions;
            const actions = useList
              .map(action => normalizeAction(action, resolvedPortalTarget, sameWorld))
              .filter(Boolean);
            if (actions.length > 0) {
              const useRef = {
                position: mesh.position.clone(),
                range: Number.isFinite(def.useRange) ? def.useRange : 2,
                actions,
                cooldownMs: Number.isFinite(def.useCooldownMs) ? def.useCooldownMs : 600,
                lastTriggeredAt: 0
              };
              useTargets.push(useRef);
              mesh.userData.useTargetRef = useRef;
            }
          }
        }

        if (isLiquidDefinition && waterVolumes) {
          if (isEquationObjectDefinition(def)) {
            syncPlaneWaterVolumeRef(THREE, waterVolumes, mesh, mesh.userData.equationCollider || def.equationCollider || {}, {
              liquid: true,
              side: mesh.userData.equationLiquidSide,
              infinite: mesh.userData.equationLiquidInfinite,
              buoyancyScale: Number.isFinite(def.liquidBuoyancyScale) ? def.liquidBuoyancyScale : (Number.isFinite(def.waterBuoyancyScale) ? def.waterBuoyancyScale : 1)
            });
          } else {
            const box = new THREE.Box3().setFromObject(mesh);
            waterVolumes.push({
              box,
              buoyancyScale: Number.isFinite(def.liquidBuoyancyScale) ? def.liquidBuoyancyScale : (Number.isFinite(def.waterBuoyancyScale) ? def.waterBuoyancyScale : 1)
            });
          }
        }

        if (def.type!=='mob' && def.type!=='archery-target' && ((isEquationObjectDefinition(def) && !isEquationInequalityDefinition && def.collider !== false) || (isExpressionLayerType(def.type) && def.collider?.enabled === true) || def.isSolid || def.collidable === true) && !isLiquidDefinition) {
          if(def.preserveLocalTransform===true){
            const colliderRef=makeObjectColliderRef(THREE,mesh,def,portalShape||def.type);
            if(colliderRef){colliders.push(colliderRef);mesh.userData.colliderRef=colliderRef;}
          } else if (isExpressionLayerType(def.type) && def.collider?.enabled === true) {
            const colliderRef = createExpressionLayerColliderRef(THREE, mesh, def, getExpressionLayerOptions(camera || window.VRWorldContext?.camera)) || { type: "box", box: new THREE.Box3().setFromObject(mesh) };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (def.type === "terrain-surface") {
            const colliderRef = createTerrainSurfaceColliderRef(THREE, mesh) || { type: "box", box: new THREE.Box3().setFromObject(mesh) };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (portalShape === "box") {
            const [sx, sy, sz] = def.size;
            const halfSize = new THREE.Vector3(sx / 2, sy / 2, sz / 2);
            const center = new THREE.Vector3(...def.position);
            const box = new THREE.Box3(center.clone().sub(halfSize), center.clone().add(halfSize));
            const colliderRef = { type: "box", box };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (portalShape === "sphere") {
            const center = new THREE.Vector3(...def.position);
            const radius = def.size[0];
            const colliderRef = { type: "sphere", center, radius };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (["cylinder", "cone", "pyramid", "torus"].includes(portalShape)) {
            const colliderRef = { type: "box", box: new THREE.Box3().setFromObject(mesh) };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (isEquationObjectDefinition(def) && !isEquationInequalityDefinition && def.collider !== false) {
            const colliderRef = makePlaneColliderRef(THREE, mesh);
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          } else if (def.type === "console" || def.type === "object-file" || def.type === "asset") {
            const colliderRef = { type: "box", box: new THREE.Box3().setFromObject(mesh) };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
            mesh.userData.objectFileColliderFactory?.(colliderRef);
          } else if (def.type === "math-function" && def.collider !== false) {
            const sphere = new THREE.Sphere();
            new THREE.Box3().setFromObject(mesh).getBoundingSphere(sphere);
            const colliderRef = { type: "sphere", center: sphere.center.clone(), radius: sphere.radius };
            attachPhysicsMaterialToCollider(colliderRef, physicsMaterialId);
            colliders.push(colliderRef);
            mesh.userData.colliderRef = colliderRef;
          }
        }
      }

      if (light) {
        light.userData = light.userData || {};
        light.userData.metaWorldLayerId = layerObjectId;
        if (def.hidden === true || def.visible === false) light.visible = false;
        if (Array.isArray(def.position)) {
          light.position.set(...def.position);
        }
        if (Array.isArray(def.target) && light.target) {
          light.target.position.set(...def.target);
          scene.add(light.target);
        }
        scene.add(light);
        if (lights) lights.push(light);
        layerEntries.push({ id: layerObjectId, def, object3d: light });
      }
    }

    window.VRWorldContext?.temporalController?.forceSample?.();
    registerMetaWorldLayerBridge({ state, filePath, worldData, layerEntries, THREE, scene, objects, colliders, portals, spawnPoints, waterVolumes, camera });
    notifyMetaWorldLayersChanged({ reason: "worldLoaded" });

    if (spawnPoints) {
      spawnPoints.push(...spawnCandidates);
    }

    const shouldAutoSpawn = options?.skipAutoSpawn !== true;
    if (shouldAutoSpawn && controls) {
      const defaultHeight = Number.isFinite(movementState?.playerHeight) ? movementState.playerHeight : 1.75;
      const fallbackSpawn = { position: [0, defaultHeight, 0], yaw: null };
      const availableSpawns = spawnPoints && spawnPoints.length > 0 ? spawnPoints : spawnCandidates;
      const spawnPointId = typeof options?.spawnPoint === "string" ? options.spawnPoint.trim() : null;
      const portalTargetId = typeof options?.portalTargetId === "string" ? options.portalTargetId.trim() : "";
      const findPortalTargetObject = (portalId) => {
        if (!portalId) return null;
        const entry = layerEntries.find((candidate) => {
          const object = candidate?.object3d;
          const def = candidate?.def || {};
          if (!object) return false;
          return candidate.id === portalId
            || def.id === portalId
            || def.tag === portalId
            || def.name === portalId
            || object.userData?.metaWorldLayerId === portalId
            || object.userData?.tag === portalId;
        });
        return entry?.object3d || null;
      };
      const readPortalExitPosition = (target) => {
        if (!target) return null;
        const worldPosition = new THREE.Vector3();
        const worldQuaternion = new THREE.Quaternion();
        target.getWorldPosition?.(worldPosition);
        target.getWorldQuaternion?.(worldQuaternion);
        const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuaternion);
        if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1);
        direction.normalize();
        const exit = worldPosition.addScaledVector(direction, 1.25);
        exit.y = Math.max(exit.y + 0.35, defaultHeight);
        const targetRef = target.userData?.portalRef;
        if (targetRef) targetRef.lastTriggeredAt = performance.now();
        return [exit.x, exit.y, exit.z];
      };

      let chosen = null;
      let position = null;
      const portalTargetObject = findPortalTargetObject(portalTargetId);
      if (portalTargetObject) {
        position = readPortalExitPosition(portalTargetObject);
      }
      if (!position && availableSpawns.length > 0) {
        if (spawnPointId) {
          chosen = availableSpawns.find(point => String(point?.id || "").trim() === spawnPointId)
            || availableSpawns.find(point => String(point?.id || "").trim().toLowerCase() === spawnPointId.toLowerCase())
            || null;
        }
        if (!chosen) {
          const idx = Math.floor(Math.random() * availableSpawns.length);
          chosen = availableSpawns[idx] || null;
        }
        if (Array.isArray(chosen?.position) && chosen.position.length >= 3) {
          position = chosen.position;
        }
      }
      if (!position) position = fallbackSpawn.position;
      controls.getObject().position.set(position[0], position[1], position[2]);
      for(const object of objects){const runtime=object.userData?.proceduralVoxelRuntime;if(runtime?.map){await runtime.ready;const p=controls.getObject().position,origin=object.position;await runtime.prepareMapRegion({minX:Math.max(0,Math.min(runtime.definition.size[0],p.x-origin.x-16)),maxX:Math.max(0,Math.min(runtime.definition.size[0],p.x-origin.x+16)),minZ:Math.max(0,Math.min(runtime.definition.size[2],p.z-origin.z-16)),maxZ:Math.max(0,Math.min(runtime.definition.size[2],p.z-origin.z+16))});}runtime?.prepareSpawn(controls.getObject().position,movementState?.playerHeight||1.75);}
      if (movementState?.worldMode === "2d" && movementState?.movementMode !== "topdown") {
        movementState.planeZ = Number.isFinite(position[2]) ? position[2] : 0;
        controls.getObject().position.z = movementState.planeZ;
      }
      if (movementState) {
        movementState.velocityY = 0;
        movementState.isGrounded = true;
      }
      const yaw = Number.isFinite(options?.spawnYaw)
        ? options.spawnYaw
        : Number.isFinite(chosen?.yaw)
          ? chosen.yaw
          : Number.isFinite(worldData.spawnYaw) ? worldData.spawnYaw : null;
      if (Number.isFinite(yaw)) {
        controls.getObject().rotation.y = yaw;
        if (worldData.metadata?.objectGroundOnly && !chosen && !portalTargetObject) {
          controls.getObject().rotation.x = 0;
          controls.getObject().rotation.z = 0;
        }
      }
    }

    window.VRWorldContext?.multiplayerClient?.configure?.({
      worldPath,
      settings: movementState?.multiplayer || {}
    });
    if (worldData.metadata?.creature) {const target=new THREE.Vector3(...worldData.objects[0].position).add(new THREE.Vector3(0,.25,0));camera.lookAt(target);}
    if (worldData.metadata?.creature) {installCreaturePreview(window.VRWorldContext);installAnatomyEditor(window.VRWorldContext);startCreatureSession(window.VRWorldContext,filePath,creatureSourceHtml,creatureDraftRestored);}
    if (window.VRWorldContext) window.VRWorldContext.worldLoadComplete = true;
  } catch (err) {
    console.error("Failed to load world:", err);
    if (options.throwOnError) throw err;
  }
}
