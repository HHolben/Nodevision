// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorEditing.mjs
// This module implements the graphical NBT editor editing responsibilities while retaining the owning document instance.

import { updateToolbarState } from "/panels/createToolbar.mjs";
import { blockKeyFromPosition, cloneBlock, isStairBlock, parseBlockState } from "../../../ViewPanels/FileViewers/ViewNBT/nbtBlocks.mjs";
import { COMMON_BLOCKS, safeInteger } from "./NBTEditorShared.mjs";
import { NBTEditorScene } from "./NBTEditorScene.mjs";
import { saveGraphicalNbt } from "./NBTEditorPersistence.mjs";

export class NBTEditorEditing extends NBTEditorScene {
  updateSelectedBlock(patch = {}) {
    if (!this.selectedBlock) return { ok: false, reason: "No block selected" };
    const current = this.selectedBlockSnapshot();
    const parsed = parseBlockState(patch.stateText || current.stateText || this.selectedBlock.id);
    const properties = { ...parsed.Properties, ...(patch.properties || {}) };
    if (!isStairBlock(parsed.Name)) {
      delete properties.facing;
      delete properties.half;
      delete properties.shape;
    } else {
      properties.facing = properties.facing || "north";
      properties.half = properties.half || "bottom";
      properties.shape = properties.shape || "straight";
    }

    const next = {
      x: safeInteger(patch.x, this.selectedBlock.x),
      y: safeInteger(patch.y, this.selectedBlock.y),
      z: safeInteger(patch.z, this.selectedBlock.z),
    };
    const key = blockKeyFromPosition(next.x, next.y, next.z);
    if (this.blockMap.has(key) && this.blockMap.get(key) !== this.selectedBlock) {
      this.setStatus("Position occupied");
      return { ok: false, reason: "Position occupied" };
    }

    this.selectedBlock.id = parsed.Name;
    this.selectedBlock.properties = properties;
    Object.assign(this.selectedBlock, next);
    this.markDirty("Block updated");
    this.renderBlocks();
    this.notifyContext("block-updated");
    return { ok: true };
  }

  addNearSelection() {
    const base = this.selectedBlock || { x: 0, y: 0, z: 0 };
    this.placeBlock(base.x, base.y + 1, base.z);
  }

  placeBlock(x, y, z) {
    const key = blockKeyFromPosition(x, y, z);
    if (this.blockMap.has(key)) {
      this.selectBlock(this.blockMap.get(key));
      this.setStatus("Position occupied");
      return;
    }
    const parsed = parseBlockState(this.placementBlock || COMMON_BLOCKS[0]);
    const block = cloneBlock(null, { id: parsed.Name, properties: parsed.Properties, x, y, z });
    this.blocks.push(block);
    this.selectBlock(block);
    this.markDirty("Block placed");
    this.renderBlocks();
    this.notifyContext("block-placed");
  }

  deleteSelectedBlock() {
    if (this.selectedBlock) this.deleteBlock(this.selectedBlock);
  }

  deleteBlock(block) {
    this.blocks = this.blocks.filter((candidate) => candidate !== block);
    if (this.selectedBlock === block) this.selectedBlock = null;
    this.markDirty("Block deleted");
    this.renderBlocks();
    this.notifyContext("block-deleted");
  }

  markDirty(message) {
    this.editVersion++;
    this.dirty = true;
    window.NodevisionState = window.NodevisionState || {};
    window.NodevisionState.fileIsDirty = true;
    updateToolbarState({ fileIsDirty: true });
    this.setStatus(message);
  }

  async save(path = this.filePath) {
    return saveGraphicalNbt(this, path);
  }

}
