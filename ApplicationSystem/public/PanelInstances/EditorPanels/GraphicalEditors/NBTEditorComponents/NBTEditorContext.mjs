// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorContext.mjs
// This module implements the graphical NBT editor context responsibilities while retaining the owning document instance.

import * as THREE from "/lib/three/three.module.js";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { cloneBlock, extractBlocks, parseBlockState, stringifyBlockState } from "../../../ViewPanels/FileViewers/ViewNBT/nbtBlocks.mjs";
import { COMMON_BLOCKS } from "./NBTEditorShared.mjs";

export class NBTEditorContext {
  constructor(filePath, host, nbt, options = {}) {
    this.filePath = filePath;
    this.host = host;
    this.nbt = nbt;
    this.wasGzip = Boolean(options.gzip);
    this.diskRevision = options.revision;
    this.editVersion = 0;
    this.blocks = extractBlocks(nbt).map((block) => cloneBlock(block, { index: block.index, entry: block.entry }));
    this.blockMap = new Map();
    this.materials = new Map();
    this.keys = new Set();
    this.mode = "select";
    this.placementBlock = COMMON_BLOCKS[0];
    this.selectedBlock = null;
    this.pointerDown = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.clock = new THREE.Clock();
    this.dirty = false;
    this.disposed = false;
    this.contextListeners = new Set();
    this.init();
  }

  init() {
    this.host.innerHTML = "";
    this.rootEl = document.createElement("div");
    this.rootEl.className = "nv-nbt-editor";
    this.host.appendChild(this.rootEl);
    this.buildViewport();
    this.initScene();
    this.renderBlocks();
    this.bindEvents();
    this.installContext();
    this.animate();
    this.setMode("select");
    this.setStatus(`${this.blocks.length} blocks`);
  }

  buildViewport() {
    this.viewport = document.createElement("div");
    this.viewport.className = "nv-nbt-viewport";
    this.viewport.tabIndex = 0;
    this.rootEl.appendChild(this.viewport);
  }

  installContext() {
    const editor = this;
    const actionHandler = (actionKey) => editor.handleToolbarAction(actionKey);
    this.actionHandler = actionHandler;
    this.context = {
      id: "nbt",
      title: "NBT Block Properties",
      commonBlocks: [...COMMON_BLOCKS],
      getState() {
        return editor.contextSnapshot();
      },
      getSelectedBlock() {
        return editor.selectedBlockSnapshot();
      },
      getPlacementBlock() {
        return editor.placementBlock;
      },
      setPlacementBlock(value) {
        editor.setPlacementBlock(value);
      },
      getMode() {
        return editor.mode;
      },
      setMode(mode) {
        editor.setMode(mode);
      },
      updateSelectedBlock(patch) {
        return editor.updateSelectedBlock(patch);
      },
      addNearSelection() {
        editor.addNearSelection();
      },
      deleteSelectedBlock() {
        editor.deleteSelectedBlock();
      },
      save(path = editor.filePath) {
        return editor.save(path);
      },
      handleToolbarAction(actionKey) {
        return editor.handleToolbarAction(actionKey);
      },
      subscribe(listener) {
        if (typeof listener !== "function") return () => {};
        editor.contextListeners.add(listener);
        listener(editor.contextSnapshot());
        return () => editor.contextListeners.delete(listener);
      },
    };

    window.NBTEditorContext = this.context;
    window.dispatchEvent(new CustomEvent("nv-nbt-context-ready", {
      detail: this.contextSnapshot(),
    }));

    updateToolbarState({
      currentMode: "NBTediting",
      activePanelType: "GraphicalEditor",
      selectedFile: this.filePath,
      activeEditorFilePath: this.filePath,
      activeActionHandler: actionHandler,
      fileIsDirty: false,
      nbtToolMode: this.mode,
      nbtHasSelection: Boolean(this.selectedBlock),
      nbtPlacementBlock: this.placementBlock,
    });

    window.dispatchEvent(new CustomEvent("nv-show-subtoolbar", {
      detail: { heading: "NBT Blocks", force: true, toggle: false },
    }));
  }

  contextSnapshot() {
    return {
      id: "nbt",
      filePath: this.filePath,
      mode: this.mode,
      placementBlock: this.placementBlock,
      selectedBlock: this.selectedBlockSnapshot(),
      hasSelection: Boolean(this.selectedBlock),
      blockCount: this.blocks.length,
      dirty: this.dirty,
    };
  }

  selectedBlockSnapshot() {
    if (!this.selectedBlock) return null;
    return {
      id: this.selectedBlock.id,
      properties: { ...(this.selectedBlock.properties || {}) },
      stateText: stringifyBlockState(this.selectedBlock),
      x: this.selectedBlock.x,
      y: this.selectedBlock.y,
      z: this.selectedBlock.z,
    };
  }

  notifyContext(reason = "change") {
    const snapshot = this.contextSnapshot();
    updateToolbarState({
      currentMode: "NBTediting",
      activePanelType: "GraphicalEditor",
      selectedFile: this.filePath,
      activeEditorFilePath: this.filePath,
      activeActionHandler: this.actionHandler,
      fileIsDirty: this.dirty,
      nbtToolMode: this.mode,
      nbtHasSelection: snapshot.hasSelection,
      nbtPlacementBlock: this.placementBlock,
    });
    for (const listener of this.contextListeners) listener(snapshot);
    window.dispatchEvent(new CustomEvent("nv-nbt-context-changed", {
      detail: { ...snapshot, reason },
    }));
  }

  handleToolbarAction(actionKey) {
    const actions = {
      nbtModeSelect: () => this.setMode("select"),
      nbtModePlace: () => this.setMode("place"),
      nbtModeDelete: () => this.setMode("delete"),
      nbtAddBlock: () => this.addNearSelection(),
      nbtDeleteBlock: () => this.deleteSelectedBlock(),
      nbtSave: () => window.saveFile({ graphicalEditor: true }),
    };
    if (typeof actions[actionKey] === "function") {
      actions[actionKey]();
      return true;
    }
    return false;
  }

  setPlacementBlock(value) {
    const parsed = parseBlockState(value || COMMON_BLOCKS[0]);
    this.placementBlock = stringifyBlockState({ id: parsed.Name, properties: parsed.Properties });
    this.notifyContext("placement-block");
    this.setStatus("Placement block: " + this.placementBlock);
  }


}
