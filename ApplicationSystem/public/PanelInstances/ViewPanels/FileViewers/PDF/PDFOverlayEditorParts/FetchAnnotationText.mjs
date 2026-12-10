// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/PDF/PDFOverlayEditorParts/FetchAnnotationText.mjs
// This module implements fetch annotation text operations for PDFOverlayEditor, preserving the existing document and instance ownership contracts.

import { annotationPathForPdf, notebookUrl, normalizeNotebookPath, setDirty, UI_ATTR } from "./SVG_NS.mjs";
import { installSvgContext } from "./InstallSvgContext.mjs";
import { ensureSelectionBox } from "./CreatePageShell.mjs";
import { documentRevision } from '/utils/documentRevision.mjs';
import { inspectFamilyTextBytes } from '/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextEncoding.mjs';

export async function fetchAnnotationText(workspace) {
  const sidecarPath = annotationPathForPdf(workspace.filePath);
  const url = `${notebookUrl(sidecarPath)}?t=${Date.now()}`;
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) { workspace.annotationRevision = null; workspace.annotationFormat = inspectFamilyTextBytes(null); return ""; }
  if (!res.ok) throw Error(`Annotation load failed (HTTP ${res.status}).`);
  const bytes = await res.arrayBuffer();
  const format = inspectFamilyTextBytes(bytes);
  if (format.error) throw Error(format.error);
  const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  workspace.annotationRevision = await documentRevision(bytes);
  workspace.annotationFormat = format;
  workspace.annotationDeclaration = text.match(/^\s*(<\?xml\b[^?]*\?>)/i)?.[1] || '';
  return text;
}

export function parseAnnotationGroups(text = "", filePath = "") {
  if (!String(text || "").trim()) return new Map();
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, "image/svg+xml");
  if (doc.querySelector("parsererror")) throw Error('Invalid annotation XML.');
  if ([...doc.childNodes].some(node => node.nodeType !== Node.ELEMENT_NODE && !(node.nodeType === Node.TEXT_NODE && !node.textContent.trim()))) throw Error('Unsupported annotation document metadata.');
  const root = doc.documentElement;
  if (!root || root.localName?.toLowerCase() !== "svg" || root.namespaceURI !== 'http://www.w3.org/2000/svg' || root.getAttribute('data-nodevision-pdf-annotations') !== '1') throw Error('Invalid annotation document.');
  if ([...root.attributes].some(attr => !['xmlns','data-nodevision-pdf-annotations','data-source-pdf'].includes(attr.name))) throw Error('Unsupported annotation metadata.');
  if (filePath && normalizeNotebookPath(root.getAttribute('data-source-pdf') || '') !== normalizeNotebookPath(filePath)) throw Error('Annotation document belongs to another PDF.');

  const groups = new Map();
  groups.dimensions = new Map();
  [...root.childNodes].forEach(group => {
    if (group.nodeType === Node.TEXT_NODE && !group.textContent.trim()) return;
    if (group.nodeType !== Node.ELEMENT_NODE || group.localName !== 'g' || [...group.attributes].some(attr => !['data-page','data-width','data-height'].includes(attr.name))) throw Error('Unsupported annotation structure.');
    const pageNumber = Number.parseInt(group.getAttribute("data-page") || "0", 10);
    if (!/^[1-9]\d*$/.test(group.getAttribute('data-page') || '') || !Number.isSafeInteger(pageNumber) || groups.has(pageNumber) || [...group.childNodes].some(node => ![Node.ELEMENT_NODE,Node.TEXT_NODE].includes(node.nodeType))) throw Error('Invalid annotation page.');
    const width = group.getAttribute('data-width'), height = group.getAttribute('data-height');
    if ([width,height].some(value => value !== null && (!Number.isFinite(Number(value)) || Number(value) <= 0))) throw Error('Invalid annotation dimensions.');
    groups.dimensions.set(pageNumber, {width,height});
    groups.set(pageNumber, Array.from(group.childNodes).map((node) => node.cloneNode(true)));
  });
  return groups;
}

export function loadAnnotationsIntoPages(workspace, groups) {
  workspace.pages.forEach((page) => {
    const nodes = groups.get(page.pageNumber) || [];
    nodes.forEach((node) => {
      const imported = document.importNode(node, true);
      if (imported.nodeType === Node.ELEMENT_NODE) {
        imported.removeAttribute?.("data-selected");
        imported.classList?.remove("nv-pdf-annotation-selected");
      }
      page.annotationLayer.appendChild(imported);
    });
  });
}

export async function loadPdfJs() {
  const candidates = [
    {
      module: "/vendor/pdfjs/build/pdf.mjs",
      worker: "/vendor/pdfjs/build/pdf.worker.mjs",
      label: "local PDF.js",
    },
    {
      module: "/vendor/pdfjs/legacy/build/pdf.mjs",
      worker: "/vendor/pdfjs/legacy/build/pdf.worker.mjs",
      label: "local legacy PDF.js",
    },
  ];

  for (const candidate of candidates) {
    try {
      const pdfjs = await import(candidate.module);
      pdfjs.GlobalWorkerOptions.workerSrc = candidate.worker;
      return { pdfjs, label: candidate.label };
    } catch (err) {
      console.warn("[PDFOverlayEditor] Failed to load", candidate.label, err);
    }
  }

  return { pdfjs: null, label: "" };
}

export function setActivePage(workspace, page) {
  if (!page) return;
  workspace.activePage = page;
  workspace.activeSvg = page.overlaySvg;
  workspace.activeAnnotationLayer = page.annotationLayer;
  if (workspace.editable) installSvgContext(workspace);
}

export function currentStyle(workspace) {
  return {
    fill: workspace.styleState.fill,
    stroke: workspace.styleState.stroke,
    strokeWidth: workspace.styleState.strokeWidth,
  };
}

export function appendAnnotation(workspace, node, page = workspace.activePage) {
  if (!page || !node) return null;
  if (workspace.activePage !== page) setActivePage(workspace, page);
  page.annotationLayer.appendChild(node);
  if (workspace.editable) ensureSelectionBox(workspace);
  selectElement(workspace, node);
  setDirty(workspace, true);
  return node;
}

export function clearSelection(workspace) {
  if (workspace.selectedElement) {
    workspace.selectedElement.removeAttribute?.("data-selected");
    workspace.selectedElement.classList?.remove("nv-pdf-annotation-selected");
  }
  workspace.selectedElement = null;
  if (workspace.selectionBox) workspace.selectionBox.setAttribute("display", "none");
}

export function updateSelectionBox(workspace) {
  const el = workspace.selectedElement;
  const box = workspace.selectionBox;
  if (!el || !box || !workspace.activeSvg) return;
  try {
    const bb = el.getBBox();
    box.setAttribute("x", String(bb.x - 4));
    box.setAttribute("y", String(bb.y - 4));
    box.setAttribute("width", String(bb.width + 8));
    box.setAttribute("height", String(bb.height + 8));
    box.setAttribute("display", "");
  } catch {
    box.setAttribute("display", "none");
  }
}

export function selectElement(workspace, element) {
  if (!element || element === workspace.activeSvg || element.hasAttribute?.(UI_ATTR)) {
    clearSelection(workspace);
    return null;
  }
  if (workspace.selectedElement && workspace.selectedElement !== element) {
    workspace.selectedElement.removeAttribute?.("data-selected");
    workspace.selectedElement.classList?.remove("nv-pdf-annotation-selected");
  }
  workspace.selectedElement = element;
  element.setAttribute?.("data-selected", "true");
  element.classList?.add("nv-pdf-annotation-selected");
  updateSelectionBox(workspace);
  return element;
}

export function getSelectableTarget(workspace, target) {
  let node = target instanceof SVGElement ? target : null;
  while (node && node !== workspace.activeSvg) {
    if (node.hasAttribute?.(UI_ATTR)) return null;
    if (node.parentNode === workspace.activeAnnotationLayer || node.getAttribute?.("data-nv-textbox") === "true") {
      return node;
    }
    node = node.parentNode instanceof SVGElement ? node.parentNode : null;
  }
  return null;
}

export function setTransformWithDelta(element, baseTransform, dx, dy) {
  const translate = `translate(${dx} ${dy})`;
  const base = String(baseTransform || "").trim();
  element.setAttribute("transform", base ? `${translate} ${base}` : translate);
}

export function deleteSelection(workspace) {
  const el = workspace.selectedElement;
  if (!el) return false;
  el.remove();
  clearSelection(workspace);
  setDirty(workspace, true);
  return true;
}
