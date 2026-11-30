// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSoundRuntime.mjs
// This module owns linked sound object loading, playback, volume updates and disposal for the Game View world.

import { normalizeWorldPath } from "./WorldDocumentPath.mjs";
import { createWorldMeshMaterial } from "./WorldMeshMaterial.mjs";

export const SOUND_OBJECT_DEFAULT_VOLUME = 0.8;
export const SOUND_OBJECT_DEFAULT_RANGE = 14;

function clampSoundNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeSoundObjectVolume(value, fallback = SOUND_OBJECT_DEFAULT_VOLUME) {
  return clampSoundNumber(value, 0, 1, fallback);
}

export function normalizeSoundObjectRange(value, fallback = SOUND_OBJECT_DEFAULT_RANGE) {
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

export function attachSoundObjectRuntime(mesh, def = {}, baseWorldPath = "") {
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

export function createSoundObjectMesh(THREE, def = {}, baseWorldPath = "") {
  const size = Array.isArray(def.size) && Number.isFinite(Number(def.size[0])) ? Math.max(0.08, Number(def.size[0])) : 0.25;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(size, 24, 16),
    createWorldMeshMaterial(THREE, { color: def.color || "#44aaff", emissive: def.emissive || "#113355", emissiveIntensity: Number.isFinite(def.emissiveIntensity) ? def.emissiveIntensity : 0.35 })
  );
  attachSoundObjectDefinitionToMesh(mesh, def, baseWorldPath);
  return mesh;
}

