// Nodevision/ApplicationSystem/public/PanelInstances/InfoPanels/SVGLayersPanel.mjs
// This module renders a reusable Layers panel. The panel supports SVG and any editor or viewer that exposes an attachHost(host) API.

import { getActiveSvgLayersContext } from "../Common/Layers/svgLayersContext.mjs";

import { activeWaveformProvider } from "../Common/Waveform/Layers/WaveformLayerRegistry.mjs";
import { collectProviders } from "../Common/Layers/collectLayerProviders.mjs";

export async function setupPanel(panel, instanceVars = {}) {
  if (!panel) throw new Error("Panel container required.");
  panel.__nvCleanupLayersPanel?.();
  panel.cleanup = () => panel.__nvCleanupLayersPanel?.();
  panel.innerHTML = "";
  Object.assign(panel.style, {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    gap: "6px",
  });

  const providers = collectProviders(instanceVars);
  if (!providers.length) {
    const message = document.createElement("div");
    message.textContent = "Open an SVG, HTML, KML, GLB, SCAD, or MetaWorld document to show layers.";
    message.style.padding = "12px";
    message.style.color = "#b00020";
    panel.appendChild(message);
    const ready = () => { if (panel.isConnected) setupPanel(panel, instanceVars); };
    window.addEventListener("nv-svg-layers-provider-changed", ready);
    window.addEventListener("nv-svg-editor-context-ready", ready);
    window.addEventListener("nv-midi-layers-provider-changed", ready);
    window.addEventListener("nv-waveform-layers-provider-changed", ready);
    window.addEventListener("nv-html-layers-provider-changed", ready);
    window.addEventListener("activePanelChanged", ready);
    window.addEventListener("nv-arduino-context-changed", ready);
    panel.__nvCleanupLayersPanel = () => { window.removeEventListener("nv-svg-layers-provider-changed", ready); window.removeEventListener("nv-svg-editor-context-ready", ready); window.removeEventListener("nv-midi-layers-provider-changed", ready); window.removeEventListener("nv-waveform-layers-provider-changed", ready); window.removeEventListener("nv-html-layers-provider-changed", ready); window.removeEventListener("activePanelChanged", ready); window.removeEventListener("nv-arduino-context-changed", ready); };
    return;
  }

  const preferredProviderId = typeof instanceVars.providerId === "string"
    ? instanceVars.providerId.trim()
    : "";
  const preferredContext = typeof instanceVars.preferredContext === "string"
    ? instanceVars.preferredContext.trim().toLowerCase()
    : "";
  let activeProvider = providers.find(provider => provider.id === 'arduino') || providers.find(provider => provider.id === 'waveform') || providers.find(provider => provider.id === 'midi') || (getActiveSvgLayersContext() && providers.find(provider => provider.id === "svg")) || providers.find((provider) => provider.id === preferredProviderId)
    || providers.find((provider) => provider.id === preferredContext)
    || providers[0];
  let teardown = null;

  const header = document.createElement("div");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontWeight: "700",
    borderBottom: "1px solid #d0d0d0",
    paddingBottom: "4px",
  });

  const title = document.createElement("div");
  title.style.flex = "1";
  header.appendChild(title);

  let providerSelect = null;
  if (providers.length > 1) {
    providerSelect = document.createElement("select");
    providerSelect.style.fontSize = "12px";
    providers.forEach((p, idx) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title || `Layers ${idx + 1}`;
      providerSelect.appendChild(opt);
    });
    providerSelect.addEventListener("change", () => {
      const next = providers.find((p) => p.id === providerSelect.value);
      if (next) mountProvider(next);
    });
    header.appendChild(providerSelect);
  }

  const actionsContainer = document.createElement("div");
  actionsContainer.style.display = "flex";
  actionsContainer.style.gap = "6px";
  header.appendChild(actionsContainer);

  panel.appendChild(header);

  const host = document.createElement("div");
  Object.assign(host.style, {
    flex: "1",
    minHeight: "0",
    overflow: "auto",
  });
  panel.appendChild(host);

  function mountProvider(provider) {
    activeProvider = provider;
    title.textContent = provider.title || "Layers";
    if (providerSelect && providerSelect.value !== provider.id) {
      providerSelect.value = provider.id;
    }

    // Rebuild action buttons
    actionsContainer.innerHTML = "";
    (provider.actions || []).forEach((action) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = action.label;
      btn.addEventListener("click", () => action.handler?.());
      actionsContainer.appendChild(btn);
    });

    host.innerHTML = "";
    if (typeof teardown === "function") teardown();
    teardown = null;

    if (typeof provider.attachHost === "function") {
      const maybeCleanup = provider.attachHost(host);
      if (typeof maybeCleanup === "function") teardown = maybeCleanup;
    } else {
      const fallback = document.createElement("div");
      fallback.textContent = "Layer manager cannot attach to this panel.";
      fallback.style.padding = "12px";
      fallback.style.color = "#b00020";
      host.appendChild(fallback);
    }
  }

  mountProvider(activeProvider);

  const boundSvgContext = getActiveSvgLayersContext();
  const boundMidiContext = window.MIDILayersContext;
  const boundWaveformContext = activeWaveformProvider();
  const boundHtmlContext = window.HTMLLayersContext;
  const boundArduinoContext = window.NodevisionIoTContext;
  const onProviderChanged = () => { if (panel.isConnected && (getActiveSvgLayersContext() !== boundSvgContext || window.MIDILayersContext !== boundMidiContext || activeWaveformProvider() !== boundWaveformContext || window.HTMLLayersContext !== boundHtmlContext || window.NodevisionIoTContext !== boundArduinoContext)) setupPanel(panel, instanceVars); };
  const onActivation = () => queueMicrotask(onProviderChanged);
  window.addEventListener("activePanelChanged", onActivation);
  window.addEventListener("nv-svg-layers-provider-changed", onProviderChanged);
  window.addEventListener("nv-svg-editor-context-ready", onProviderChanged);
  window.addEventListener("nv-midi-layers-provider-changed", onProviderChanged);
  window.addEventListener("nv-waveform-layers-provider-changed", onProviderChanged);
  window.addEventListener("nv-html-layers-provider-changed", onProviderChanged);
  window.addEventListener("nv-arduino-context-changed", onProviderChanged);
  panel.__nvCleanupLayersPanel = () => {
    window.removeEventListener("activePanelChanged", onActivation);
    window.removeEventListener("nv-svg-layers-provider-changed", onProviderChanged);
    window.removeEventListener("nv-svg-editor-context-ready", onProviderChanged);
    window.removeEventListener("nv-midi-layers-provider-changed", onProviderChanged);
    window.removeEventListener("nv-waveform-layers-provider-changed", onProviderChanged);
    window.removeEventListener("nv-html-layers-provider-changed", onProviderChanged);
    window.removeEventListener("nv-arduino-context-changed", onProviderChanged);
    if (typeof teardown === "function") teardown();
  };
}
