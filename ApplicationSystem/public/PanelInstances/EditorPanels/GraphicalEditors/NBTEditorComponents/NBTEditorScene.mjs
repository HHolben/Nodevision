// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorScene.mjs
// This module implements the graphical NBT editor scene responsibilities while retaining the owning document instance.

import * as THREE from "/lib/three/three.module.js";
import { OrbitControls } from "/lib/three/OrbitControls.js";
import { setStatus as setNodevisionStatus } from "/StatusBar.mjs";
import { blockColor, blockKeyFromPosition, createBlockObject, stringifyBlockState } from "../../../ViewPanels/FileViewers/ViewNBT/nbtBlocks.mjs";
import { NBTEditorContext } from "./NBTEditorContext.mjs";

export class NBTEditorScene extends NBTEditorContext {
  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xbfd1e5);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10000);
    this.camera.position.set(20, 18, 20);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.viewport.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(5, 10, 8);
    sun.castShadow = true;
    this.scene.add(sun);
    this.grid = new THREE.GridHelper(64, 64, 0x5f6b7a, 0x9aa7b5);
    this.scene.add(this.grid);
    this.blockRoot = new THREE.Group();
    this.scene.add(this.blockRoot);
    this.selectionBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd166);
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.viewport);
    } else {
      this.onResize = () => this.resize();
      window.addEventListener("resize", this.onResize);
    }
    this.resize();
  }

  bindEvents() {
    this.onPointerDown = (event) => {
      this.viewport.focus();
      this.pointerDown = { x: event.clientX, y: event.clientY };
    };
    this.onPointerUp = (event) => {
      if (!this.pointerDown) return;
      const moved = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
      this.pointerDown = null;
      if (moved <= 4) this.handlePick(event);
    };
    this.onKeyDown = (event) => {
      if (event.target?.closest?.("input, select, textarea")) return;
      this.keys.add(event.key.toLowerCase());
    };
    this.onKeyUp = (event) => this.keys.delete(event.key.toLowerCase());
    this.viewport.addEventListener("pointerdown", this.onPointerDown);
    this.viewport.addEventListener("pointerup", this.onPointerUp);
    this.viewport.addEventListener("keydown", this.onKeyDown);
    this.viewport.addEventListener("keyup", this.onKeyUp);
  }

  setMode(mode) {
    const normalized = ["select", "place", "delete"].includes(mode) ? mode : "select";
    this.mode = normalized;
    this.notifyContext("mode");
    this.setStatus(normalized[0].toUpperCase() + normalized.slice(1) + " tool active");
  }

  setStatus(message) {
    setNodevisionStatus("NBT", message || "Ready");
  }

  materialFor(block) {
    const key = block.id;
    if (!this.materials.has(key)) {
      this.materials.set(key, new THREE.MeshLambertMaterial({
        color: blockColor(key),
        transparent: key.includes("glass"),
        opacity: key.includes("glass") ? 0.55 : 1,
      }));
    }
    return this.materials.get(key);
  }

  renderBlocks({ keepCamera = true } = {}) {
    while (this.blockRoot.children.length) this.blockRoot.remove(this.blockRoot.children[0]);
    this.blockRoot.position.set(0, 0, 0);
    this.blockMap.clear();
    for (const block of this.blocks) {
      block.key = blockKeyFromPosition(block.x, block.y, block.z);
      this.blockMap.set(block.key, block);
      if (block.id.includes("air")) continue;
      this.blockRoot.add(createBlockObject(block, this.materialFor(block)));
    }
    this.center = this.centerBlockRoot();
    if (!keepCamera) {
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(20, 18, 20);
    }
    this.refreshSelectionBox();
  }

  centerBlockRoot() {
    const box = new THREE.Box3().setFromObject(this.blockRoot);
    if (box.isEmpty()) return new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getCenter(center);
    this.blockRoot.position.sub(center);
    return center;
  }

  refreshSelectionBox() {
    if (!this.selectedBlock) {
      this.selectionBox.visible = false;
      return;
    }
    const min = new THREE.Vector3(this.selectedBlock.x - 0.52, this.selectedBlock.y - 0.52, this.selectedBlock.z - 0.52).add(this.blockRoot.position);
    const max = new THREE.Vector3(this.selectedBlock.x + 0.52, this.selectedBlock.y + 0.52, this.selectedBlock.z + 0.52).add(this.blockRoot.position);
    this.selectionBox.box.set(min, max);
    this.selectionBox.visible = true;
  }

  handlePick(event) {
    const hit = this.pick(event);
    if (!hit) {
      if (this.mode === "select") this.selectBlock(null);
      return;
    }
    const block = hit.object.userData.nbtBlock;
    if (!block) return;
    if (this.mode === "delete") {
      this.deleteBlock(block);
      return;
    }
    if (this.mode === "place") {
      const normal = this.normalFromHit(hit);
      this.placeBlock(block.x + normal.x, block.y + normal.y, block.z + normal.z);
      return;
    }
    this.selectBlock(block);
  }

  pick(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects(this.blockRoot.children, true)[0] || null;
  }

  normalFromHit(hit) {
    const normal = hit.face?.normal?.clone?.() || new THREE.Vector3(0, 1, 0);
    normal.transformDirection(hit.object.matrixWorld);
    const abs = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
    if (abs[0] >= abs[1] && abs[0] >= abs[2]) return { x: Math.sign(normal.x), y: 0, z: 0 };
    if (abs[1] >= abs[0] && abs[1] >= abs[2]) return { x: 0, y: Math.sign(normal.y), z: 0 };
    return { x: 0, y: 0, z: Math.sign(normal.z) };
  }

  selectBlock(block) {
    this.selectedBlock = block || null;
    this.refreshSelectionBox();
    this.notifyContext("selection");
    if (block) this.setStatus("Selected " + stringifyBlockState(block) + " at " + block.x + ", " + block.y + ", " + block.z);
  }


}
