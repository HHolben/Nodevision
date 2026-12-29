// Nodevision/ApplicationSystem/public/panels/toolbarDropdownCache.mjs
// This module owns toolbar dropdown generations and rebuilds only a requested stale heading when opened.
export function createToolbarDropdownCache({ toolbarDataCache, prebuiltDropdowns, build, clearTimer }) {
  let generation = 0;
  const versions = new Map();
  function remove(heading) {
    const old = prebuiltDropdowns[heading];
    if (old) { clearTimer(old); old.querySelectorAll?.('[data-nv-logic-preview="true"]').forEach(panel => panel.dispatchEvent(new Event('nv-toolbar-close'))); old.remove?.(); delete prebuiltDropdowns[heading]; }
  }
  function rebuild(heading) {
    const single = typeof heading === 'string' && heading.length > 0;
    if (single) remove(heading);
    else { for (const key of Object.keys(prebuiltDropdowns)) remove(key); versions.clear(); }
    for (const items of Object.values(toolbarDataCache)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!item.heading || (single && item.heading !== heading)) continue;
        if (!prebuiltDropdowns[item.heading]) {
          const dropdown = build(item);
          if (dropdown) prebuiltDropdowns[item.heading] = dropdown;
        }
        if (!single) versions.set(item.heading, generation);
      }
    }
    if (single) versions.set(heading, generation);
  }
  function invalidate() {
    generation++;
    for (const dropdown of Object.values(prebuiltDropdowns)) { clearTimer(dropdown); dropdown?.querySelectorAll?.('[data-nv-logic-preview="true"]').forEach(panel => panel.dispatchEvent(new Event('nv-toolbar-close'))); if (dropdown?.style) dropdown.style.display = 'none'; }
  }
  return { rebuild, invalidate, invalidateHeading(heading) { versions.delete(heading); },
    isDirty(heading) { return versions.get(heading) !== generation; } };
}
