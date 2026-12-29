// Nodevision/ApplicationSystem/public/panels/toolbarDropdowns.mjs
// This module manages toolbar dropdown hover, placement, and delayed closing. It shares the owning toolbar's cache and requests lazy reconstruction only when a stale dropdown is opened.

// Keep pointer tracking and pending close timers scoped to the toolbar instance.
export function createToolbarDropdowns({ prebuiltDropdowns, isDirty, rebuildPrebuiltDropdowns, invalidateHeading = () => {} }) {
  const TOOLBAR_DROPDOWN_VIEWPORT_MARGIN = 8;
  const TOOLBAR_DROPDOWN_CLOSE_DELAY_MS = 450;
  const TOOLBAR_DROPDOWN_SAFE_ZONE_PX = 14;
  const toolbarDropdownCloseTimers = new WeakMap();
  const toolbarDropdownPointer = { x: 0, y: 0, hasPosition: false };
  if (typeof window !== "undefined" && typeof document !== "undefined" && !window.__nvToolbarDropdownPointerBound) {
    document.addEventListener("pointermove", (event) => {
      toolbarDropdownPointer.x = event.clientX;
      toolbarDropdownPointer.y = event.clientY;
      toolbarDropdownPointer.hasPosition = true;
    }, { passive: true });
    window.__nvToolbarDropdownPointerBound = true;
  }


  function dropdownsAreRelated(a, b) {
    return !!(a && b && (a === b || a.contains?.(b) || b.contains?.(a)));
  }

  function toolbarDropdownElementIsHovered(dropdown, anchor) {
    return Boolean(
      dropdown?.matches?.(":hover") ||
      anchor?.matches?.(":hover")
    );
  }

  function pointInToolbarRect(rect, point, padding = 0) {
    if (!rect || !point?.hasPosition) return false;
    return point.x >= rect.left - padding
      && point.x <= rect.right + padding
      && point.y >= rect.top - padding
      && point.y <= rect.bottom + padding;
  }

  function toolbarDropdownPointerInSafeZone(dropdown, anchor) {
    if (!dropdown || !anchor || !toolbarDropdownPointer.hasPosition) return false;
    const dropdownRect = dropdown.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    if (pointInToolbarRect(dropdownRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX)) return true;
    if (pointInToolbarRect(anchorRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX)) return true;

    const bridgeRect = {
      left: Math.min(anchorRect.left, dropdownRect.left),
      right: Math.max(anchorRect.right, dropdownRect.right),
      top: Math.min(anchorRect.bottom, dropdownRect.top),
      bottom: Math.max(anchorRect.bottom, dropdownRect.top),
    };
    return pointInToolbarRect(bridgeRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX);
  }

  function clearToolbarDropdownCloseTimer(dropdown) {
    const timer = toolbarDropdownCloseTimers.get(dropdown);
    if (!timer) return;
    clearTimeout(timer);
    toolbarDropdownCloseTimers.delete(dropdown);
  }

  function closeToolbarDropdown(dropdown) {
    if (!dropdown) return;
    clearToolbarDropdownCloseTimer(dropdown);
    dropdown.querySelectorAll?.('[data-nv-logic-preview="true"]').forEach(panel => panel.dispatchEvent(new Event('nv-toolbar-close')));
    if (dropdown.dataset?.nvLogicPreview === 'true') dropdown.dispatchEvent(new Event('nv-toolbar-close'));
    if (dropdown.style.display === "block") invalidateHeading(dropdown.parentElement?.dataset?.heading);
    dropdown.style.display = "none";
    const trigger = dropdown.parentElement?.querySelector?.(":scope > .toolbar-main-button, :scope > .toolbar-dropdown-button");
    trigger?.setAttribute?.("aria-expanded", "false");
  }

  function scheduleToolbarDropdownClose(dropdown, anchor) {
    if (!dropdown) return;
    clearToolbarDropdownCloseTimer(dropdown);
    const timer = setTimeout(() => {
      toolbarDropdownCloseTimers.delete(dropdown);
      if (toolbarDropdownElementIsHovered(dropdown, anchor)) return;
      if (toolbarDropdownPointerInSafeZone(dropdown, anchor)) {
        scheduleToolbarDropdownClose(dropdown, anchor);
        return;
      }
      closeToolbarDropdown(dropdown);
    }, TOOLBAR_DROPDOWN_CLOSE_DELAY_MS);
    toolbarDropdownCloseTimers.set(dropdown, timer);
  }

  function hideUnrelatedDropdowns(activeDropdown) {
    Object.values(prebuiltDropdowns).forEach((dropdown) => {
      if (!dropdown?.isConnected) return;
      if (!dropdownsAreRelated(dropdown, activeDropdown)) closeToolbarDropdown(dropdown);
    });
  }

  function positionToolbarDropdown(dropdown, anchor = dropdown?.parentElement) {
    if (!dropdown || !anchor) return;
    const margin = TOOLBAR_DROPDOWN_VIEWPORT_MARGIN;
    const anchorRect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const nested = anchor.classList?.contains("toolbar-button--dropdown-item");
    dropdown.style.position = "fixed";
    dropdown.style.maxWidth = `calc(100vw - ${margin * 2}px)`;
    const availableHeight = nested ? viewportHeight - margin * 2 : viewportHeight - anchorRect.bottom - margin;
    dropdown.style.maxHeight = `${Math.max(0, availableHeight)}px`;
    dropdown.style.left = `${margin}px`;
    dropdown.style.top = `${margin}px`;
    const rect = dropdown.getBoundingClientRect();
    let left = nested ? anchorRect.right : anchorRect.left;
    if (nested && left + rect.width > viewportWidth - margin) left = anchorRect.left - rect.width;
    left = Math.max(margin, Math.min(left, viewportWidth - rect.width - margin));
    let top = nested ? anchorRect.top : anchorRect.bottom - 1;
    top = Math.max(margin, Math.min(top, viewportHeight - rect.height - margin));
    dropdown.style.left = `${Math.round(left)}px`;
    dropdown.style.top = `${Math.round(top)}px`;

  }

  function bindToolbarDropdownPanel(dropdown, anchor) {
    if (!dropdown) return;
    dropdown.__nvToolbarDropdownAnchor = anchor || dropdown.__nvToolbarDropdownAnchor || null;
    if (dropdown.__nvToolbarDropdownPanelBound) return;
    dropdown.__nvToolbarDropdownPanelBound = true;
    dropdown.addEventListener("mouseenter", () => clearToolbarDropdownCloseTimer(dropdown));
    dropdown.addEventListener("mouseleave", () => scheduleToolbarDropdownClose(dropdown, dropdown.__nvToolbarDropdownAnchor || anchor));
    // Fixed descendants must not remain at stale coordinates when this panel scrolls.
    dropdown.addEventListener("scroll", () => {
      Object.values(prebuiltDropdowns).forEach((child) => {
        if (child !== dropdown && dropdown.contains?.(child)) closeToolbarDropdown(child);
      });
    });
  }

  function refreshPrebuiltDropdownForAnchor(dropdown, anchor) {
    const heading = String(anchor?.dataset?.heading || "").trim();
    if (!heading || !isDirty(heading)) return dropdown;
    rebuildPrebuiltDropdowns(heading);
    const refreshed = heading ? prebuiltDropdowns[heading] : null;
    if (refreshed && refreshed !== dropdown) {
      dropdown?.remove?.();
      anchor?.appendChild?.(refreshed);
      bindToolbarDropdownPanel(refreshed, anchor);
      return refreshed;
    }
    if (!refreshed) dropdown?.remove?.();
    return refreshed || null;
  }

  function toolbarDropdownForAnchor(anchor, heading, fallback = null) {
    if (!anchor) return fallback;
    const attached = anchor.querySelector?.(":scope > .toolbar-dropdown-panel");
    if (attached) return attached;

    const cached = heading ? prebuiltDropdowns[heading] : null;
    const dropdown = cached || fallback;
    if (!dropdown) return null;

    anchor.appendChild(dropdown);
    bindToolbarDropdownPanel(dropdown, anchor);
    return dropdown;
  }

  function showToolbarDropdown(dropdown, anchor) {
    if (dropdown?.dataset?.nvLogicPreview !== 'true') dropdown = refreshPrebuiltDropdownForAnchor(dropdown, anchor);
    if (!dropdown) return;
    clearToolbarDropdownCloseTimer(dropdown);
    hideUnrelatedDropdowns(dropdown);
    dropdown.style.display = "block";
    positionToolbarDropdown(dropdown, anchor);
    const trigger = anchor?.querySelector?.(":scope > .toolbar-main-button, :scope > .toolbar-dropdown-button");
    trigger?.setAttribute?.("aria-expanded", "true");
  }


  // A resized viewport invalidates the measured placement of open panels.
  if (typeof window !== "undefined") {
    window.addEventListener?.("resize", () => {
      Object.values(prebuiltDropdowns).forEach(closeToolbarDropdown);
    });
  }

  // Expose lifecycle operations used by the toolbar builders and cache owner.
  return { clearToolbarDropdownCloseTimer, closeToolbarDropdown, scheduleToolbarDropdownClose, hideUnrelatedDropdowns,
    bindToolbarDropdownPanel, toolbarDropdownForAnchor, showToolbarDropdown };
}
