// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldCommonMeshShape.mjs
// This module serializes media, terrain and primitive geometry shapes for world documents.

import { round3 } from "./WorldSerializationMath.mjs";
import { clampFiniteNumber } from "./WorldEnvironmentSerialization.mjs";

export function applyCommonMeshShape({ def, mesh, type, shape, geometry: g, sx, sy, sz }) {
  if (type === "image-plane") {
    const p = g?.parameters || {};
    def.size = [
      round3((p.width ?? 2) * sx),
      round3((p.height ?? 2) * sy)
    ];
    if (typeof mesh.userData?.imageFilePath === "string" && mesh.userData.imageFilePath) {
      def.imageFile = mesh.userData.imageFilePath;
    }
  } else if (type === "iframe") {
    const iframe = mesh.userData?.iframeObject && typeof mesh.userData.iframeObject === "object" ? mesh.userData.iframeObject : {};
    const p = g?.parameters || {};
    def.shape = "box";
    def.size = [
      round3((p.width ?? 1.6) * sx),
      round3((p.height ?? 0.9) * sy),
      round3((p.depth ?? 0.04) * sz)
    ];
    const src = mesh.userData?.iframeSrc || iframe.iframeSrc || iframe.src || "about:blank";
    const title = mesh.userData?.iframeTitle || iframe.iframeTitle || iframe.title || "Embedded Page";
    def.src = src;
    def.iframeSrc = src;
    def.iframeTitle = title;
    const sourceKind = String(mesh.userData?.iframeSourceKind || iframe.iframeSourceKind || iframe.sourceKind || "").trim()
      || (String(src || "").trim().toLowerCase() === "nodevision://host-page" ? "host-page" : "");
    if (sourceKind) def.iframeSourceKind = sourceKind;
    if (mesh.userData?.iframeColor) def.color = mesh.userData.iframeColor;
    def.sandbox = mesh.userData?.iframeSandbox ?? iframe.sandbox ?? "";
    for (const key of ['loading','allowfullscreen','iframeWidth','iframeHeight','iframeBorder','iframeDocumentPath','iframeViewport']) if (iframe[key] !== undefined) def[key] = iframe[key];
    if (mesh.userData?.iframeAllow || iframe.allow) def.allow = mesh.userData?.iframeAllow || iframe.allow;
    def.collider = mesh.userData?.colliderRef ? true : false;
    def.collidable = def.collider;
    def.isSolid = def.collider;
  } else if (type === "sound-object") {
    const sound = mesh.userData?.soundObject && typeof mesh.userData.soundObject === "object" ? mesh.userData.soundObject : {};
    const p = g?.parameters || {};
    const scale = Math.max(sx, sy, sz);
    def.size = [round3((p.radius ?? 0.25) * scale)];
    const source = mesh.userData?.soundSource || sound.src || mesh.userData?.audioAssetPath || "";
    const linked = mesh.userData?.soundLinkedPath || mesh.userData?.soundFile || sound.audioLinkedPath || sound.audioFile || "";
    const inline = mesh.userData?.soundDataUrl || sound.audioDataUrl || "";
    if (source) def.src = source;
    if (linked) {
      def.audioFile = linked;
      def.audioLinkedPath = linked;
    }
    if (inline) def.audioDataUrl = inline;
    def.volume = round3(clampFiniteNumber(mesh.userData?.soundVolume ?? sound.volume, 0, 1, 0.8));
    def.range = round3(clampFiniteNumber(mesh.userData?.soundRange ?? sound.range, 0, 10000, 14));
    def.loop = mesh.userData?.soundLoop !== false && sound.loop !== false;
    def.collider = false;
    def.collidable = false;
    def.isSolid = false;
  } else if (type === "terrain-surface") {
    def.representation=mesh.userData.terrainRuntime?.representation??mesh.userData.terrain?.representation??"polygonal";
    const terrain = mesh.userData?.terrain || {};
    def.size = [
      round3(Number(terrain.width) || 1),
      round3(Number(terrain.depth) || 1)
    ];
    def.columns = Math.max(1, Math.floor(Number(terrain.columns) || 1));
    def.rows = Math.max(1, Math.floor(Number(terrain.rows) || 1));
    def.tileSize = round3(Number(terrain.tileSize) || 1);
    def.texture = terrain.texture || "solid";
    def.kind = terrain.kind || "grass";
    if (Array.isArray(terrain.heights)) def.heights = terrain.heights.map(round3);
    if (Array.isArray(terrain.vertexColors)) def.vertexColors = terrain.vertexColors.slice();
  } else if (shape === "box") {
    const p = g?.parameters || {};
    def.size = [
      round3((p.width ?? 1) * sx),
      round3((p.height ?? 1) * sy),
      round3((p.depth ?? 1) * sz)
    ];
  } else if (shape === "sphere") {
    const p = g?.parameters || {};
    const scale = Math.max(sx, sy, sz);
    def.size = [round3((p.radius ?? 0.5) * scale)];
  } else if (shape === "cylinder") {
    const p = g?.parameters || {};
    const rScale = Math.max(sx, sz);
    def.size = [
      round3((p.radiusTop ?? p.radius ?? 0.5) * rScale),
      round3((p.height ?? 1) * sy)
    ];
  } else if (shape === "cone" || shape === "pyramid") {
    const p = g?.parameters || {};
    const rScale = Math.max(sx, sz);
    def.size = [
      round3((p.radius ?? 0.5) * rScale),
      round3((p.height ?? 1) * sy)
    ];
  } else if (shape === "torus") {
    const p = g?.parameters || {};
    const rScale = Math.max(sx, sz);
    def.size = [
      round3((p.radius ?? 1) * rScale),
      round3((p.tube ?? 0.25) * rScale)
    ];
  }
}
