// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/insertMediaWidget.mjs
// This file populates the Insert → Media subtoolbar using ModuleMap families and delegates to family-specific renderers.
import { openIframeInsertion } from './insertMediaIframe.mjs';
import { openMidiScoreInsertion } from './insertMediaMidiScore.mjs';
import { captureAssetEditorContext } from '/AssetDownloads/AssetEditorContext.mjs';
import { appendOnlineMediaButton, supportsOnlineMedia } from './insertMediaOnline.mjs';
import { loadModuleMapFamilies } from "./insertMediaCommon.mjs";
import { renderInsertModel } from "./insertMediaModel.mjs";
import { button, renderGenericLink } from "./insertMediaFamiliesBasic.mjs";
import { renderVideo } from "./insertMediaVideo.mjs";
import { renderSound } from "./insertMediaSound.mjs";
import { renderSpreadsheet } from "./insertMediaSpreadsheet.mjs";
import { renderImage } from "./insertMediaImage.mjs";
import { renderCircuit } from "./insertMediaCircuit.mjs";
import { openEquationMediaPanel } from "./insertMediaEquation.mjs";
import { captureInsertMediaOriginContext, openInsertMediaPanel } from "./insertMediaPanel.mjs";

export async function initToolbarWidget(hostElement) {
  if (!hostElement || hostElement.dataset.nvInsertMediaBound === "true") return;
  const mount = hostElement.querySelector("#nv-insert-media-widget") || hostElement;
  hostElement.dataset.nvInsertMediaBound = "true";

  mount.innerHTML = "";
  const familyRow = document.createElement("div");
  Object.assign(familyRow.style, { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" });
  const detail = document.createElement("div");
  Object.assign(detail.style, { padding: "6px 0 0 0" });
  mount.appendChild(familyRow);
  mount.appendChild(detail);

  let moduleMap;
  try {
    moduleMap = await loadModuleMapFamilies();
  } catch (err) {
    if (hostElement.__nvToolbarDiscarded) return;
    console.warn("[insertMediaWidget] ModuleMap.csv load failed:", err);
    detail.textContent = "Failed to load ModuleMap.csv";
    return;
  }

  if (hostElement.__nvToolbarDiscarded) return;
  const currentMode = window.NodevisionState?.currentMode || "";
  const inVirtualWorld = currentMode === "Virtual World Editing" || currentMode === "VR World Editing";
  const virtualWorldModelExts = new Set(["stl", "obj", "scad", "gltf", "glb", "gox"]);
  const virtualWorldMediaFamilies = new Set(["Image", "Model", "Sound"]);
  const families = inVirtualWorld
    ? (moduleMap.families || []).filter((family) => virtualWorldMediaFamilies.has(family))
    : (moduleMap.families || []);
  const byFamily = moduleMap.extensionsByFamily || new Map();

  const show = async (family) => {
    const originContext = captureInsertMediaOriginContext({ familyKey: family, mediaFamily: family });
    const bookmark = family === "Image" ? await captureAssetEditorContext(originContext.originCell) : null;
    if (hostElement.__nvToolbarDiscarded) return;
    detail.innerHTML = "";
    let exts = Array.from(byFamily.get(family) || []);
    if (inVirtualWorld && family === "Model") exts = exts.filter((ext) => virtualWorldModelExts.has(ext));

    if (family === "Image") {
      const open = async () => {
        const panel = await openInsertMediaPanel("Insert Image", "Image", { originContext });
        return renderImage(panel.mount, exts, { originContext: panel.originContext || originContext, bookmark });
      };
      open().then(() => {
        detail.textContent = "Opened Insert Image panel.";
      }).catch((err) => {
        console.warn("[insertMediaWidget] open image panel failed:", err);
        detail.textContent = "Failed to open Insert Image panel.";
      });
      return;
    }
    if (family === "Equation") {
      openEquationMediaPanel(exts).then(() => {
        detail.textContent = "Opened Insert Equation panel.";
      }).catch((err) => {
        console.warn("[insertMediaWidget] open equation panel failed:", err);
        detail.textContent = "Failed to open Insert Equation panel.";
      });
      return;
    }
    const open = async () => {
      const panel = await openInsertMediaPanel(`Insert ${family}`, family, { originContext });
      if (family === "Video") return renderVideo(panel.mount, exts);
      if (family === "Sound") return renderSound(panel.mount, exts, { target: inVirtualWorld ? "virtualWorld" : "html" });
      if (family === "Spreadsheet") return renderSpreadsheet(panel.mount, exts);
      if (family === "Circuit") return renderCircuit(panel.mount, exts);
      if (family === "Model") return renderInsertModel(panel.mount, exts, { target: inVirtualWorld ? "virtualWorld" : "html", originContext: panel.originContext || originContext });
      return renderGenericLink(panel.mount, family, exts);
    };
    open().then(() => {
      detail.textContent = `Opened Insert ${family} panel.`;
    }).catch((err) => {
      console.warn("[insertMediaWidget] open panel failed:", err);
      detail.textContent = `Failed to open Insert ${family} panel.`;
    });
  };

  if (['HTMLediting', 'PHPediting', 'Virtual World Editing', 'VR World Editing'].includes(currentMode)) {
    const iframeButton = button('Insert iframe');
    iframeButton.addEventListener('click', () => openIframeInsertion().catch(error => { detail.textContent = error.message; }));
    familyRow.append(iframeButton);
  }
  if (currentMode === 'HTMLediting') {
    const scoreButton = button('Insert MIDI Score');
    scoreButton.addEventListener('click', () => openMidiScoreInsertion().catch(error => { detail.textContent = error.message; }));
    familyRow.append(scoreButton);
  }
  for (const fam of families) {
    const b = button(`Insert ${fam}`);
    b.addEventListener("click", () => show(fam));
    familyRow.appendChild(b);
  }
  const onlineOrigin = await captureAssetEditorContext(captureInsertMediaOriginContext().originCell);
  if (hostElement.__nvToolbarDiscarded) return;
  if (supportsOnlineMedia(onlineOrigin)) appendOnlineMediaButton(familyRow, () => ({ cell: onlineOrigin.cell }), message => { detail.textContent = message; });
}
