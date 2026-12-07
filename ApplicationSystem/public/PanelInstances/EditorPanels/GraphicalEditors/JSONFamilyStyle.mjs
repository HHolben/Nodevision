// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyStyle.mjs
// Load Cytoscape and define the JSON editor graph and presentation styles.
const STYLE_ID = "nodevision-json-graphical-editor-styles";
const CYTOSCAPE_SCRIPT_SOURCES = ["/vendor/cytoscape/cytoscape.min.js", "/cytoscape-bundle.js"];
let cytoscapeLoadPromise = null;

export function treeLayout(rootId) {
  return { name: "breadthfirst", directed: true, roots: `#${rootId}`, padding: 42, spacingFactor: 1.15, avoidOverlap: true, animate: false };
}

export function cytoscapeStyle() {
  return [
    {
      selector: "node",
      style: {
        label: "data(label)",
        shape: "round-rectangle",
        width: "128px",
        height: "46px",
        padding: "8px",
        "background-color": "#ffffff",
        "border-width": 1,
        "border-color": "#96a5b8",
        color: "#182230",
        "font-size": "11px",
        "font-family": "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
        "font-weight": 600,
        "text-wrap": "wrap",
        "text-max-width": "112px",
        "text-valign": "center",
        "text-halign": "center",
        "overlay-padding": "5px",
      },
    },
    { selector: "node:selected", style: { "border-width": 3, "border-color": "#1e5f99", "background-color": "#eaf4ff" } },
    { selector: "node.json-root", style: { width: "156px", height: "54px", "background-color": "#1f3146", "border-color": "#111923", color: "#ffffff", "font-size": "12px" } },
    { selector: "node.json-object", style: { "background-color": "#e9f3ff", "border-color": "#70a7db" } },
    { selector: "node.json-array", style: { "background-color": "#edf8ed", "border-color": "#72ac70" } },
    { selector: "node.json-string", style: { "background-color": "#fff7e7", "border-color": "#d29b35" } },
    { selector: "node.json-number, node.json-boolean, node.json-null", style: { "background-color": "#f6edff", "border-color": "#a87bd8" } },
    { selector: "node.json-empty, node.json-truncated", style: { "background-color": "#f3f5f8", "border-style": "dashed", "border-color": "#9aa8b7", color: "#536273" } },
    { selector: "edge", style: { width: 2, "line-color": "#aeb9c6", "target-arrow-color": "#aeb9c6", "target-arrow-shape": "triangle", "curve-style": "bezier", "arrow-scale": 0.8 } },
  ];
}

export function ensureStylesheet() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .nv-json-editor-body [data-tone="ok"] { color: #17693a !important; }
    .nv-json-editor-body [data-tone="warn"] { color: #8a5200 !important; }
    .nv-json-editor-body [data-tone="error"] { color: #b00020 !important; }
    .nv-json-editor { width: 100%; height: 100%; min-height: 420px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 340px); border: 1px solid #c8d2df; border-radius: 8px; overflow: hidden; background: #fff; color: #182230; font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .nv-json-editor-graph-wrap { position: relative; min-width: 0; min-height: 0; background: #fff; }
    .nv-json-editor-graph-wrap::before { content: ""; position: absolute; inset: 0; pointer-events: none; background-image: linear-gradient(#eef2f6 1px, transparent 1px), linear-gradient(90deg, #eef2f6 1px, transparent 1px); background-size: 24px 24px; opacity: 0.72; }
    .nv-json-editor-graph { position: absolute; inset: 0; z-index: 1; }
    .nv-json-editor-inspector { min-width: 0; overflow: auto; border-left: 1px solid #c8d2df; background: #fbfcfe; padding: 12px; }
    .nv-json-editor-inspector h3 { margin: 0 0 10px; font-size: 1rem; color: #102030; }
    .nv-json-editor-field { display: grid; gap: 4px; margin: 0 0 10px; color: #526173; font-weight: 650; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .nv-json-editor-field input, .nv-json-editor-field select, .nv-json-editor-field textarea, .nv-json-source-panel textarea { width: 100%; box-sizing: border-box; border: 1px solid #b7c4d3; border-radius: 6px; background: #fff; color: #17202c; font: 13px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 7px 8px; text-transform: none; letter-spacing: 0; font-weight: 400; }
    .nv-json-editor-field input[readonly], .nv-json-editor-field input:disabled { background: #f0f3f7; color: #667485; }
    .nv-json-editor-value-field textarea { min-height: 92px; resize: vertical; }
    .nv-json-editor-summary, .nv-json-editor-help { margin: 8px 0 12px; color: #536273; font-size: 0.86rem; }
    .nv-json-source-panel { margin-top: 12px; padding-top: 12px; border-top: 1px solid #d8e0ea; }
    .nv-json-source-panel span { display: block; margin-bottom: 6px; color: #526173; font-weight: 650; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .nv-json-source-panel textarea { min-height: 220px; resize: vertical; }
    .nv-json-editor-error { padding: 14px; border: 1px solid #f0b4b4; border-radius: 8px; background: #fff6f6; color: #8c1d18; font: 13px/1.5 system-ui, sans-serif; }
    .nv-json-editor-error h3 { margin: 0 0 6px; font-size: 1rem; }
    @media (max-width: 820px) { .nv-json-editor { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(320px, 1fr) auto; } .nv-json-editor-inspector { border-left: 0; border-top: 1px solid #c8d2df; max-height: 300px; } }
  `;
  document.head.appendChild(style);
}

export function ensureCytoscape() {
  if (typeof window.cytoscape === "function") return Promise.resolve(window.cytoscape);
  if (!cytoscapeLoadPromise) cytoscapeLoadPromise = loadCytoscapeFromSources(0);
  return cytoscapeLoadPromise;
}

function loadCytoscapeFromSources(index) {
  const src = CYTOSCAPE_SCRIPT_SOURCES[index];
  if (!src) return Promise.reject(new Error("Cytoscape could not be loaded"));
  return loadScript(src).then(() => {
    if (typeof window.cytoscape === "function") return window.cytoscape;
    throw new Error(`Cytoscape script loaded without exposing window.cytoscape: ${src}`);
  }).catch((error) => {
    if (index + 1 < CYTOSCAPE_SCRIPT_SOURCES.length) return loadCytoscapeFromSources(index + 1);
    throw error;
  });
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-nodevision-json-editor-cytoscape="${src}"]`);
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.nodevisionJsonEditorCytoscape = src;
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
    document.head.appendChild(script);
  });
}
