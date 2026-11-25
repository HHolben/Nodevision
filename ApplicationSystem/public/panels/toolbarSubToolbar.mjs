// Nodevision/ApplicationSystem/public/panels/toolbarSubToolbar.mjs
// This module constructs and displays context-sensitive sub-toolbar controls. It uses the owning toolbar's active heading, container, action routing, and widget lifecycle so panel-specific controls remain coordinated.
import { createPanel } from '/panels/panelManager.mjs';
import { getToolbarItemState, checkToolbarConditions, applyToolbarButtonState } from './toolbarItemState.mjs';
import { createToolbarIconElement } from './toolbarMainItems.mjs';
import { applyToolbarTooltip } from './toolbarPresentation.mjs';
import { attachToolbarScript, cleanupToolbarWidgets } from './toolbarWidgets.mjs';
import { ensureSingleContextualToolbarRender } from './contextualToolbarRegistry.mjs';

// Keep the active heading and container in the owning toolbar rather than duplicating state.
export function createSubToolbar({ toolbarDataCache, getHeading, setHeading, getContainer, playToolbarHighlightSound, runToolbarItemCallback }) {
  function toolbarSubItemInstanceKey(item = {}, index = 0) {
    return [
      item.parentHeading || item.toolbarHeading || getHeading() || "sub-toolbar",
      item.heading || item.label || item.shortLabel || "item",
      item.callbackKey || item.script || item.panelTemplateId || item.panelTemplate || item.ToolbarCategory || "action",
      index,
    ].map(value => String(value || "").trim()).join("::");
  }

  // === Build sub-toolbar ===
  function buildSubToolbar(items, container = getContainer()) {
    if (!container) return;
    const state = window.NodevisionState || {};

    // Clear + FORCE visibility (fixes "disappearing" bug)
    container.innerHTML = "";
    Object.assign(container.style, {
      display: "flex",
    });

    items.forEach((item, index) => {
      const itemState = getToolbarItemState(item, state);
      if (!itemState.visible) return;

      const hasWidgetContent = typeof item?.content === "string" && item.content.trim() !== "";
      if (hasWidgetContent || item.script) {
        const host = document.createElement("div");
        host.className = "nv-subtoolbar-widget";
        host.dataset.nvContextualToolbarInstance = toolbarSubItemInstanceKey(item, index);
        host.classList.add("nv-subtoolbar-widget--compact-script");
        applyToolbarTooltip(host, item);
        if (hasWidgetContent) {
          host.innerHTML = item.content;
        }
        if (item.script) {
          attachToolbarScript(item, host);
        }
        container.appendChild(host);
        return;
      }

      const btn = document.createElement("button");
      btn.className = "nv-subtoolbar-icon-btn";
      btn.dataset.nvContextualToolbarInstance = toolbarSubItemInstanceKey(item, index);
      applyToolbarTooltip(btn, item, { aria: true });
      applyToolbarButtonState(btn, itemState);

      // Sub-toolbar is icon-only.
      const iconEl = createToolbarIconElement(item, { allowFallback: true });
      if (iconEl) btn.appendChild(iconEl);
      btn.addEventListener("mouseenter", playToolbarHighlightSound);

      btn.addEventListener("click", e => {
        e.stopPropagation();
        if (btn.disabled || btn.getAttribute("aria-disabled") === "true") return;

        if (item.panelTemplateId || item.panelTemplate) {
          const templateId = item.panelTemplateId || item.panelTemplate;
          const moduleName = templateId
            .replace(".json", "")
            .replace("Panel", "")
            .replace("panel", "")
            .replace(/^\w/, c => c.toUpperCase());

          const panelType = item.panelType || "InfoPanel";
          createPanel(moduleName, panelType, item.defaultInstanceVars || {});
        }

        runToolbarItemCallback(item);
      });

      container.appendChild(btn);
    });
  }


  // === Show sub-toolbar ===
  function showSubToolbar(panelHeading, options = {}) {
    if (!getContainer()) return;
    const { force = false, toggle = true } = options || {};
    const state = window.NodevisionState || {};

    if (
      !force &&
      getHeading() === panelHeading &&
      getContainer().style.display !== "none" &&
      getContainer().childElementCount > 0
    ) {
      return;
    }

    if (toggle && !force && getHeading() === panelHeading) {
      getContainer().style.display = "none";
      cleanupToolbarWidgets(getContainer());
      getContainer().innerHTML = "";
      setHeading(null);
      return;
    }

    // Find all matching sub-items
    let items = [];
    for (const key in toolbarDataCache) {
      const set = toolbarDataCache[key];
      if (!Array.isArray(set)) continue;
      const matches = set.filter(i => i.parentHeading === panelHeading);
      if (matches.length) items.push(...matches);
    }
    items = items.filter((item) => checkToolbarConditions(item, state));

    if (!items.length) {
      getContainer().style.display = "none";
      cleanupToolbarWidgets(getContainer());
      getContainer().innerHTML = "";
      setHeading(null);
      return;
    }

    cleanupToolbarWidgets(getContainer());
    ensureSingleContextualToolbarRender(getContainer(), panelHeading, () => buildSubToolbar(items), { force: true });
    setHeading(panelHeading);
  }

  return { showSubToolbar };
}
