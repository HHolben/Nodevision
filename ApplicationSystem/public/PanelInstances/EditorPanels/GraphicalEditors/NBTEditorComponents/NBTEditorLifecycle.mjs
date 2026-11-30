// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorLifecycle.mjs
// This module implements the graphical NBT editor lifecycle responsibilities while retaining the owning document instance.

import * as THREE from "/lib/three/three.module.js";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { NBTEditorEditing } from "./NBTEditorEditing.mjs";

export class NBTEditorLifecycle extends NBTEditorEditing {
  updateMovement(dt) {
    const speed = (this.keys.has("shift") ? 16 : 7) * dt;
    if (!speed) return;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 0) forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
    const delta = new THREE.Vector3();
    if (this.keys.has("w")) delta.add(forward);
    if (this.keys.has("s")) delta.sub(forward);
    if (this.keys.has("d")) delta.add(right);
    if (this.keys.has("a")) delta.sub(right);
    if (this.keys.has("e")) delta.y += 1;
    if (this.keys.has("q")) delta.y -= 1;
    if (delta.lengthSq() === 0) return;
    delta.normalize().multiplyScalar(speed);
    this.camera.position.add(delta);
    this.controls.target.add(delta);
  }

  animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.updateMovement(dt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = this.viewport.clientWidth || 1;
    const height = this.viewport.clientHeight || 1;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    if (this.onResize) window.removeEventListener("resize", this.onResize);
    this.viewport?.removeEventListener("pointerdown", this.onPointerDown);
    this.viewport?.removeEventListener("pointerup", this.onPointerUp);
    this.viewport?.removeEventListener("keydown", this.onKeyDown);
    this.viewport?.removeEventListener("keyup", this.onKeyUp);
    this.controls?.dispose?.();
    this.renderer?.dispose?.();
    this.materials.forEach((material) => material.dispose?.());
    this.contextListeners.clear();
    if (window.__nvActiveNBTEditor === this) {
      window.__nvActiveNBTEditor = null;
      if (window.NBTEditorContext === this.context) delete window.NBTEditorContext;
      if (window.NodevisionState?.activeActionHandler === this.actionHandler) updateToolbarState({ activeActionHandler: null });
      window.saveMDFile = null;
      window.saveWYSIWYGFile = null;
    }
    window.dispatchEvent(new CustomEvent("nv-nbt-context-cleared", { detail: { filePath: this.filePath } }));
  }
}
