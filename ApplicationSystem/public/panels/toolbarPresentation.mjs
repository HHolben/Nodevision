// Nodevision/ApplicationSystem/public/panels/toolbarPresentation.mjs
// This module prepares toolbar labels, accessible tooltips, and fallback icon text. It keeps presentation formatting independent from toolbar construction.

// Resolve toolbar presentation and context using the supplied item or active state.
export function toolbarItemLabel(item, fallback = "toolbar action") {
  return String(item?.tooltipText || item?.heading || item?.label || item?.shortLabel || fallback).trim() || fallback;
}

const TEMPORARY_TOOLBAR_ICON_KEYWORDS = [
  ["merge", "M"],
  ["split", "/"],
  ["column", "C"],
  ["row", "R"],
  ["table", "#"],
  ["image", "IM"],
  ["media", "ME"],
  ["audio", "AU"],
  ["video", "VI"],
  ["model", "3D"],
  ["world", "W"],
  ["graph", "G"],
  ["terminal", ">_"],
  ["settings", "*"],
  ["search", "?"],
  ["user", "@"],
  ["link", "@"],
  ["file", "F"],
  ["folder", "D"],
  ["edit", "E"],
  ["draw", "~"],
  ["delete", "X"],
  ["remove", "X"],
  ["close", "X"],
  ["clear", "X"],
  ["download", "DL"],
  ["upload", "UP"],
  ["import", "IN"],
  ["export", "EX"],
  ["add", "+"],
  ["insert", "+"],
  ["new", "+"],
  ["open", ">"],
  ["save", "S"],
];

function trimToolbarGlyph(value, maxLength = 3) {
  return Array.from(String(value || "").trim()).slice(0, maxLength).join("");
}

export function toolbarTemporaryIconText(item) {
  const explicit = trimToolbarGlyph(item?.temporaryIcon || item?.iconText || item?.emoji || item?.glyph);
  if (explicit) return explicit;

  const shortLabel = trimToolbarGlyph(item?.shortLabel);
  if (shortLabel) return shortLabel;

  const label = toolbarItemLabel(item, "");
  const normalizedLabel = label.toLowerCase();
  for (const [keyword, glyph] of TEMPORARY_TOOLBAR_ICON_KEYWORDS) {
    if (normalizedLabel.includes(keyword)) return glyph;
  }

  const words = label.match(/[A-Za-z0-9]+/g) || [];
  if (words.length > 1) {
    return words.slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
  }
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return "?";
}

export function toolbarHotkeyText(item) {
  const raw = item?.hotkeyText ?? item?.shortcutText ?? item?.hotkey ?? item?.shortcut ?? item?.keybinding ?? "";
  if (Array.isArray(raw)) {
    return raw.map((value) => String(value || "").trim()).filter(Boolean).join(", ");
  }
  return String(raw || "").trim();
}

export function toolbarHasHotkeyField(item) {
  if (!item || typeof item !== "object") return false;
  return ["hotkeyText", "shortcutText", "hotkey", "shortcut", "keybinding"]
    .some((key) => Object.prototype.hasOwnProperty.call(item, key));
}

export function toolbarShortcutDisplayText(item) {
  return toolbarHotkeyText(item) || (toolbarHasHotkeyField(item) ? "Not assigned" : "");
}

export function toolbarTooltipText(item, fallback = "toolbar action") {
  const label = toolbarItemLabel(item, fallback);
  const hotkey = toolbarShortcutDisplayText(item);
  return hotkey ? `${label}\nShortcut: ${hotkey}` : label;
}

export function toolbarAriaLabel(item, fallback = "toolbar action") {
  const label = toolbarItemLabel(item, fallback);
  const hotkey = toolbarShortcutDisplayText(item);
  return hotkey ? `${label}. Shortcut: ${hotkey}.` : label;
}

export function applyToolbarTooltip(element, item, { aria = false } = {}) {
  if (!element) return;
  const tooltip = toolbarTooltipText(item);
  element.title = tooltip;
  element.dataset.tooltipText = tooltip;
  const hotkey = toolbarHotkeyText(item);
  if (hotkey) element.dataset.hotkeyText = hotkey;
  else delete element.dataset.hotkeyText;
  if (aria) element.setAttribute("aria-label", toolbarAriaLabel(item));
}

