// Nodevision/ApplicationSystem/public/PanelInstances/Common/Layers/collectLayerProviders.mjs
// This module collects the active editor and viewer providers used by the shared Layers panel. It preserves established provider selection rules while allowing the MIDI editor to supply its own track context.
import { activeWaveformProvider } from "../Waveform/Layers/WaveformLayerRegistry.mjs";
import { getActiveSvgLayersContext } from "./svgLayersContext.mjs";

export function collectProviders(instanceVars = {}) {
  // Session-owned providers avoid changing the active document’s global layer context.
  if (instanceVars.layerProvider?.attachHost) return [instanceVars.layerProvider];
  const providers = [];
  if (window.NodevisionState?.currentMode === 'IoTFirmwareEditing' && window.NodevisionIoTContext?.layers?.attachHost) providers.push(window.NodevisionIoTContext.layers);
  const waveform = activeWaveformProvider(); if (waveform) providers.push(waveform);
  if (window.NodevisionState?.currentMode === 'MIDIediting' && window.MIDILayersContext?.attachHost) providers.push(window.MIDILayersContext);
  if(window.NVMapLayersContext?.attachHost)providers.push(window.NVMapLayersContext);
  if (window.GOXLayersContext?.attachHost) providers.push({ id: "gox", title: "Voxel Layers", attachHost: window.GOXLayersContext.attachHost, actions: [] });
  const preferredContext = String(instanceVars.preferredContext || instanceVars.providerId || "").trim().toLowerCase();
  const inKMLMode = String(window.NodevisionState?.currentMode || "").toLowerCase().startsWith("kml");
  const shouldIncludeKML = preferredContext === "kml" || inKMLMode;

  if (shouldIncludeKML && window.KMLLayersContext?.attachHost) {
    providers.push({
      id: "kml",
      title: window.KMLLayersContext.title || "KML Layers",
      attachHost: window.KMLLayersContext.attachHost,
      actions: [],
    });
  }

  // MetaWorld editing context
  if (window.MetaWorldLayersContext?.attachHost) {
    providers.push({
      id: "metaworld",
      title: window.MetaWorldLayersContext.title || "MetaWorld Layers",
      attachHost: window.MetaWorldLayersContext.attachHost,
      actions: [],
    });
  }

  // GLB editing context
  if (window.GLBLayersContext?.attachHost) {
    providers.push({
      id: "glb",
      title: window.GLBLayersContext.title || "GLB Layers",
      attachHost: window.GLBLayersContext.attachHost,
      actions: [],
    });
  }

  // HTML editing context (from HTMLeditorImpl)
  if (window.HTMLLayersContext?.attachHost) {
    providers.push({
      id: "html-edit",
      title: window.HTMLLayersContext.title || "HTML Layers",
      attachHost: window.HTMLLayersContext.attachHost,
      actions: [],
    });
  }

  // HTML viewing context (from ViewHTML)
  if (window.HTMLViewLayersContext?.attachHost) {
    providers.push({
      id: "html-view",
      title: window.HTMLViewLayersContext.title || "HTML Layers (View)",
      attachHost: window.HTMLViewLayersContext.attachHost,
      actions: [],
    });
  }

  // SCAD graphical editing context
  if (window.SCADLayersContext?.attachHost) {
    providers.push({
      id: "scad",
      title: window.SCADLayersContext.title || "SCAD Variables & Meshes",
      attachHost: window.SCADLayersContext.attachHost,
      actions: [],
    });
  }

  // SVG editing context (original behavior)
  const svgCtx = getActiveSvgLayersContext();
  if (svgCtx?.layers?.attachHost) {
    providers.push({
      id: "svg",
      title: svgCtx.readOnly ? "SVG Layers (View)" : "SVG Layers",
      attachHost: svgCtx.layers.attachHost,
      actions: svgCtx.readOnly ? [] : [
        {
          label: "Properties",
          handler() {
            window.dispatchEvent(new CustomEvent("toolbarAction", {
              detail: {
                id: "SVGPropertiesPanel",
                type: "InfoPanel",
                replaceActive: true,
              }
            }));
          }
        }
      ]
    });
  }

  return providers;
}
