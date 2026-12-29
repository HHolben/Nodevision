// Nodevision/ApplicationSystem/public/panels/toolbarBuilders.mjs
// This module builds global toolbar buttons and their nested dropdown entries from toolbar configuration. It delegates context state, callbacks, widget loading, and menu lifecycle to the owning toolbar.
import { getToolbarItemState, checkToolbarConditions, applyToolbarButtonState } from './toolbarItemState.mjs';
import { toolbarLogicalHeading, isUserToolbarItem, addMainToolbarWrapperClasses, createToolbarIconElement } from './toolbarMainItems.mjs';
import { applyToolbarTooltip } from './toolbarPresentation.mjs';
import { attachToolbarScript } from './toolbarWidgets.mjs';

// Construct the two mutually dependent builders with the existing shared toolbar context.
export function createToolbarBuilders({ toolbarDataCache, prebuiltDropdowns, toolbarChildrenForHeading,
  playToolbarHighlightSound, toolbarDropdownForAnchor, showToolbarDropdown, scheduleToolbarDropdownClose,
  hideUnrelatedDropdowns, runToolbarItemCallback, hasSubToolbarContainer, showSubToolbar }) {
  function buildToolbar(container, items, parentHeading = null) {
    const state = window.NodevisionState;
    const isDropdownContainer = container?.dataset?.toolbarDropdown === "true";

    items.forEach(item => {
      if (item.parentHeading && !parentHeading) return;
      const itemState = getToolbarItemState(item, state);
      if (!itemState.visible) return;
      if (isDropdownContainer && item.separatorBefore && container.childElementCount) {
        const separator = document.createElement("div");
        separator.setAttribute("role", "separator");
        separator.className = "toolbar-dropdown-separator";
        container.appendChild(separator);
      }
      const menuHeading = toolbarLogicalHeading(item);

      // Inline custom content widget (e.g., search bar)
      if (item.content) {
        const contentWrapper = document.createElement("div");
        contentWrapper.className = "toolbar-inline-widget";
        contentWrapper.dataset.heading = menuHeading || item.heading || "";
        if (!isDropdownContainer) addMainToolbarWrapperClasses(contentWrapper, item);
        applyToolbarTooltip(contentWrapper, item);
        contentWrapper.innerHTML = item.content;
        container.appendChild(contentWrapper);
        attachToolbarScript(item, contentWrapper);
        return;
      }

      const btnWrapper = document.createElement("div");
      btnWrapper.className = isDropdownContainer
        ? "toolbar-button toolbar-button--dropdown-item"
        : "toolbar-button toolbar-button--main-item";
      btnWrapper.dataset.heading = menuHeading || item.heading || "";
      if (!isDropdownContainer) addMainToolbarWrapperClasses(btnWrapper, item);

      const btn = document.createElement("button");
      btn.className = isDropdownContainer ? "toolbar-dropdown-button" : "toolbar-main-button";
      btn.textContent = item.heading;
      applyToolbarTooltip(btn, item, { aria: true });
      applyToolbarTooltip(btnWrapper, item);
      applyToolbarButtonState(btn, itemState);

      // Dropdown entries are icon + text; selected main toolbar items can opt in.
      if (isDropdownContainer || item.showIconOnMainToolbar === true || isUserToolbarItem(item)) {
        const iconEl = createToolbarIconElement(item, { allowFallback: true });
        if (iconEl) btn.prepend(iconEl);
      }

      btnWrapper.appendChild(btn);
      btn.addEventListener("mouseenter", playToolbarHighlightSound);

      // Categories own a final submenu containing Blockly's rendered flyout.
      const logicPreview = item.logicCategory ? document.createElement('div') : null;
      if (logicPreview) {
        logicPreview.className = 'toolbar-dropdown-panel';
        logicPreview.dataset.nvLogicPreview = 'true';
        logicPreview.setAttribute('role', 'menu');
        logicPreview.setAttribute('aria-label', `${item.logicCategory} blocks`);
        logicPreview.style.cssText = 'display:none;overflow:auto;min-width:220px;max-width:calc(100vw - 16px)';
        btnWrapper.appendChild(logicPreview);
        btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
        const showPreview = () => {
          showToolbarDropdown(logicPreview, btnWrapper);
          if (window.NodevisionIoTContext?.openLogicCategory?.(item.logicCategory, logicPreview)) showToolbarDropdown(logicPreview, btnWrapper);
        };
        btnWrapper.addEventListener('mouseenter', showPreview);
        btnWrapper.addEventListener('mouseleave', () => scheduleToolbarDropdownClose(logicPreview, btnWrapper));
        logicPreview.addEventListener('mouseenter', () => showToolbarDropdown(logicPreview, btnWrapper));
        logicPreview.addEventListener('mouseleave', () => scheduleToolbarDropdownClose(logicPreview, btnWrapper));
        logicPreview.addEventListener('nv-toolbar-menu-dismiss', () => hideUnrelatedDropdowns(null));
        logicPreview.addEventListener('keydown', event => {
          if (event.key === 'Escape') { event.preventDefault(); logicPreview.dispatchEvent(new Event('nv-toolbar-close')); logicPreview.style.display='none'; btn.setAttribute('aria-expanded','false'); btn.focus(); }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const options=[...logicPreview.querySelectorAll('[role="menuitem"]')];
            if (!options.length) return;
            event.preventDefault(); const index=options.indexOf(document.activeElement), delta=event.key==='ArrowDown'?1:-1;
            options[index<0 ? (delta>0?0:options.length-1) : (index+delta+options.length)%options.length].focus();
          }
        });
        btn.addEventListener('keydown', event => {
          if (event.key !== 'ArrowRight') return;
          event.preventDefault(); showPreview(); logicPreview.querySelector('[role="menuitem"]')?.focus();
        });
        btn.addEventListener('click', event => { event.stopPropagation(); if (!btn.disabled) showPreview(); });
        container.appendChild(btnWrapper);
        return;
      }

      // Dropdown handling
      // Parent menus may be constructed before their nested menus are cached.
      // Resolve on interaction rather than capturing an absent child dropdown.
      const currentDropdown = () => {
        const dropdown = prebuiltDropdowns[menuHeading];
        return dropdown ? toolbarDropdownForAnchor(btnWrapper, menuHeading, dropdown) : null;
      };
      const hasDropdown = item.preventDropdown !== true && toolbarDropdownItems(item, state, { firstOnly: true }).length > 0;
      if (hasDropdown) {
        btn.setAttribute("aria-haspopup", "menu");
        btn.setAttribute("aria-expanded", "false");
        btnWrapper.addEventListener("mouseenter", () => {
          playToolbarHighlightSound();
          showToolbarDropdown(currentDropdown(), btnWrapper);
        });
        btnWrapper.addEventListener("mouseleave", () => {
          scheduleToolbarDropdownClose(currentDropdown(), btnWrapper);
        });
      }

      // Click
      btn.addEventListener("click", e => {
        e.stopPropagation();
        if (btn.disabled || btn.getAttribute("aria-disabled") === "true") return;

        const activeDropdown = currentDropdown();

        // Close other dropdowns
        hideUnrelatedDropdowns(activeDropdown);

  // === Panel handling ===
  if (item.panelTemplateId || item.panelTemplate) {
    const templateId = item.panelTemplateId || item.panelTemplate;
    const panelType = item.panelType || "ViewPanels"; // Default for top-level panels

    const event = new CustomEvent("toolbarAction", {
      detail: {
        id: templateId,
        type: panelType,
        replaceActive: item.replaceActive === true,
        panelVars: { ...(item.defaultInstanceVars || {}) }
      }
    });
    window.dispatchEvent(event);
  }


        // Script import
        if (item.script) attachToolbarScript(item, btnWrapper);

        runToolbarItemCallback(item);

        // Sub-toolbar
        // Priority rule:
        // If this item HAS a dropdown, do NOT open a sub-toolbar.
        // Some actions (like Draw -> Color) render their own custom sub-toolbar.
        if (hasDropdown) {
          showToolbarDropdown(activeDropdown, btnWrapper);
        } else if (item.preventAutoSubToolbar !== true) {
          if (hasSubToolbarContainer()) showSubToolbar(menuHeading);
        }

      });

      container.appendChild(btnWrapper);
    });
  }

  // Compute current availability without constructing hidden dropdown DOM.
  function toolbarDropdownItems(item, state, { firstOnly = false } = {}) {
    const heading = toolbarLogicalHeading(item);
    if (!heading || item.preventDropdown === true) return [];
    if (heading === 'Logic Blocks' && state.currentMode === 'IoTFirmwareEditing') {
      const owner=window.NodevisionIoTContext;
      if (!owner?.canInsertLogic || !owner.isActive?.()) return [];
      const categories=owner.getLogicCategories?.() || [];
      const items=categories.map(category=>({ToolbarCategory:'Insert',parentHeading:'Logic Blocks',heading:category.name,callbackKey:'iotShowLogicCategory',routeToContext:'NodevisionIoTContext',logicCategory:category.name,modes:['IoTFirmwareEditing'],conditions:{activeArduinoLogicEditor:true},preventAutoSubToolbar:true}));
      return firstOnly ? items.slice(0,1) : items;
    }
    const normalizedHeading = heading.toLowerCase();
    const jsonName = normalizedHeading + "Toolbar.json";
    const fileItems = toolbarDataCache[jsonName] || [];
    const nestedChildren = fileItems.length ? [] : toolbarChildrenForHeading(heading);
    const subItems = fileItems.length ? fileItems : nestedChildren;

    const directChildren = subItems.filter((i) => i.parentHeading === heading);
    const rootItems = subItems.filter((i) => !i.parentHeading);
    const filterByState = (items) => items.filter((subItem) => checkToolbarConditions(subItem, state));

    // Toolbar files can mix root-level menu entries with direct children of the
    // main toolbar heading. Preserve JSON order so legacy sections such as
    // Insert Text and Media stay visible beside newer direct Insert tools.
    const hasRootItems = rootItems.length > 0;
    const hasDirectChildren = directChildren.length > 0;
    let candidateTopItems = [];

    if (hasRootItems && hasDirectChildren) {
      candidateTopItems = subItems.filter((subItem) => {
        return !subItem.parentHeading || subItem.parentHeading === heading;
      });
    } else if (hasDirectChildren) {
      candidateTopItems = directChildren;
    } else {
      candidateTopItems = rootItems;
    }

    // Main buttons need only prove that one current-context item can open a menu.
    if (firstOnly) {
      const restrictedMode = heading === "Insert" && ["MIDIediting", "ArduinoBlockEditing"].includes(state.currentMode)
        ? state.currentMode : null;
      const findFirst = (items) => {
        let anyVisible = false;
        for (const subItem of items) {
          if (!checkToolbarConditions(subItem, state)) continue;
          anyVisible = true;
          const modes = Array.isArray(subItem?.modes) ? subItem.modes : (subItem?.modes ? [subItem.modes] : []);
          if (!restrictedMode || modes.includes(restrictedMode)) return { item: subItem, anyVisible };
        }
        return { item: null, anyVisible };
      };
      const result = findFirst(candidateTopItems);
      if (result.item) return [result.item];
      if (!result.anyVisible && hasDirectChildren) {
        const fallback = findFirst(rootItems);
        if (fallback.item) return [fallback.item];
      }
      return [];
    }

    let topItems = filterByState(candidateTopItems);
    if (!topItems.length && hasDirectChildren) {
      topItems = filterByState(rootItems);
    }

    // MIDI Insert menu should only show MIDI-scoped actions.
    if (state.currentMode === "MIDIediting" && heading === "Insert") {
      topItems = topItems.filter((subItem) => {
        const modes = Array.isArray(subItem?.modes) ? subItem.modes : (subItem?.modes ? [subItem.modes] : []);
        return modes.includes("MIDIediting");
      });
    }

    if (state.currentMode === "ArduinoBlockEditing" && heading === "Insert") {
      topItems = topItems.filter((subItem) => {
        const modes = Array.isArray(subItem?.modes) ? subItem.modes : (subItem?.modes ? [subItem.modes] : []);
        return modes.includes("ArduinoBlockEditing");
      });
    }

    return topItems;

  }

  // === Build dropdown from toolbar item ===
  function buildDropdownFromItem(item) {
    const topItems = toolbarDropdownItems(item, window.NodevisionState || {});
    if (!topItems.length) return null;
    const dropdown = document.createElement("div");
    dropdown.className = "toolbar-dropdown-panel";
    dropdown.dataset.toolbarDropdown = "true";

    buildToolbar(dropdown, topItems, item.heading);

    return dropdown;
  }




  return { buildToolbar, buildDropdownFromItem };
}
