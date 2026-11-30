// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldStlLoading.mjs
// This module loads STL geometry into the existing Game View scene and identifies the exact source bytes used by the parser.

import { documentRevision } from "/utils/documentRevision.mjs";

export async function loadStlWorld(filePath, state, THREE, { disposeCurrentMetaWorld, disposeSoundObjectRuntime, disposeIframeObjectRuntime, normalizeWorldPath, ensureStlLoader }) {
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
  let geometry = null, revision;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw Error(`Failed to load STL (${res.status})`);
    const buffer = await res.arrayBuffer();
    revision = await documentRevision(buffer);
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
  return revision;
}

