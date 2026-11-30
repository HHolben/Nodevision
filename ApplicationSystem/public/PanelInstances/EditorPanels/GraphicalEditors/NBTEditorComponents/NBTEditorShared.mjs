// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorShared.mjs
// This module defines shared block choices and numeric normalization for the graphical NBT editor.

export const COMMON_BLOCKS = [
  "minecraft:stone",
  "minecraft:cobblestone",
  "minecraft:grass_block",
  "minecraft:dirt",
  "minecraft:oak_planks",
  "minecraft:oak_stairs[facing=north,half=bottom,shape=straight]",
  "minecraft:stone_brick_stairs[facing=north,half=bottom,shape=straight]",
  "minecraft:glass",
  "minecraft:sand",
  "minecraft:bricks",
];


export function safeInteger(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

