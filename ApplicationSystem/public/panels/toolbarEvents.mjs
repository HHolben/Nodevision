// Nodevision/ApplicationSystem/public/panels/toolbarEvents.mjs
// This module initializes toolbar state and installs the shared user-preference and contextual toolbar listeners. It delegates state publication and sub-toolbar behavior to the active toolbar owner without duplicating listeners.

// Bind each global listener only once for the lifetime of the page.
export function installToolbarEvents({ toolbarDataCache, updateToolbarState, showSubToolbar, clearStaleNavigatorSubToolbar }) {
  window.NodevisionState = window.NodevisionState || {
    activePanelType: null,
    fileIsDirty: false,
    selectedFile: null,
    currentMode: "Default",
    virtualWorldMode: "survival",
    activeActionHandler: null,
  };

  if (!window.__nvToolbarUserPreferencesBound) {
    window.addEventListener("nodevision-user-preferences-changed", (evt) => {
      const preferences = evt?.detail?.preferences;
      if (!preferences || typeof preferences !== "object") return;
      window.NodevisionUserPreferences = {
        ...(window.NodevisionUserPreferences || {}),
        ...preferences,
      };
      if (toolbarDataCache["defaultToolbar.json"]) {
        updateToolbarState({ userPreferences: window.NodevisionUserPreferences });
      }
    });
    window.__nvToolbarUserPreferencesBound = true;
  }


  if (!window.__nvShowSubToolbarEventBound) {
    window.addEventListener("nv-show-subtoolbar", (evt) => {
      const detail = evt?.detail || {};
      const heading = detail.heading || "";
      if (!heading) return;
      showSubToolbar(heading, {
        force: Boolean(detail.force),
        toggle: detail.toggle !== false,
      });
    });
    window.__nvShowSubToolbarEventBound = true;
  }

  if (!window.__nvSubToolbarActivePanelPruneBound) {
    window.addEventListener("activePanelChanged", () => clearStaleNavigatorSubToolbar());
    window.__nvSubToolbarActivePanelPruneBound = true;
  }

}
