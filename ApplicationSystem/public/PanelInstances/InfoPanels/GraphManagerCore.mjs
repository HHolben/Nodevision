import { installGraphResourceDrag } from '/ResourceDrop/GraphResourceDrag.mjs';
// Nodevision/ApplicationSystem/public/PanelInstances/InfoPanels/GraphManagerCore.mjs
// This file defines browser-side Graph Manager Core logic for the Nodevision UI. It renders interface components and handles user interactions.
import { requestNodevisionFileSelection } from '/EditorSwitchGuard.mjs';
import { alertWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { scanFileForLinkRecords } from './GraphManagerDependencies/ScanForLinks.mjs';
import { buildSelectedGraphLink, linkRecordTargetId, makeEdgeLabel, setSelectedGraphLink as publishSelectedGraphLink, summarizeLinkRecord } from './GraphManagerDependencies/LinkRecords.mjs';
import {
    brokenPlaceholderId,
    makeBrokenPlaceholderRecord,
    retargetGraphLinkRecord
} from './GraphManagerDependencies/BrokenLinkPlaceholders.mjs';
import { saveFoundEdge, saveFoundEdgesBatch } from './GraphManagerDependencies/SaveFoundEdge.mjs';
import { buildEdgeBucketHydrationPlan } from './GraphManagerDependencies/EdgeBucketHydrationPlan.mjs';
import { getVisibleNodeId } from './GraphManagerDependencies/GetVisibleNodeID.mjs';
import { normalizePath } from './GraphManagerDependencies/NormalizePath.mjs';
import {
    DIRECTORY_APPEARANCE_CHANGED_EVENT,
    getCachedDirectoryAppearance,
    loadDirectoryAppearancesForPaths,
    resolveDirectoryAppearanceGraphColors,
} from '/GraphManagement/DirectoryAppearanceClient.mjs';
import { fetchDirectoryContents as fetchDirectoryContentsAPI, moveFileOrDirectory } from '/PanelInstances/InfoPanels/FileManagerDependencies.mjs/FileManagerAPI.mjs';
import { maybePromptLinkMoveImpact } from '/ToolbarCallbacks/file/linkMoveImpact.mjs';
import { getNodevisionNavigationState } from '/NodevisionNavigationState.mjs';
import { installExternalFileDropTarget } from '/FileInterop/NotebookExternalFileInterop.mjs';
import { createPerformanceOperation, incrementPerformanceCounter } from '/PerformanceDiagnostics.mjs';
import { attachMqttGraphLayer, MQTT_GRAPH_STYLE } from './GraphManagerDependencies/MQTTGraphAdapter.mjs';
import { attachThingDescriptionGraphLayer, THING_DESCRIPTION_GRAPH_STYLE } from './GraphManagerDependencies/ThingDescriptionGraphAdapter.mjs';
import {
    isExternalNotebookReference,
    normalizeNotebookFilePath,
    resolveNotebookReference,
} from '../../utils/notebookPath.mjs';

import { installGraphSemanticZoom } from './GraphManagerDependencies/GraphSemanticZoom.mjs';

import { registerGraphManager, activeGraphManager, noteGraphManagerNavigation, callActiveGraphManager } from './GraphManagerDependencies/GraphManagerInstances.mjs';

// One closure per panel: all graph caches, callbacks and pending work below are instance-owned.
export function createGraphManagerInstance({ root, container, linkInspector = null, mqttInspector = null, statusElem = null }) {
    let disposed = false;
    let suspended = false;
    let needsRefresh = false;
    let appearanceDirty = false;
    let resizeObserver = null;
    let cancelDialog = null;
    let dialogFocusTimer = null;
    let localLinkSelection = null;
    let heldBatch = false;
    let pendingWork = Promise.resolve();
    function enqueue(operation) {
        const result = pendingWork.then(() => disposed ? undefined : operation());
        pendingWork = result.catch(reportError);
        return result.catch(error => { if (!disposed) throw error; });
    }
    const lifetime = new AbortController();
    const cleanups = [];
    const nativeNavigation = getNodevisionNavigationState();
    // Loading an inactive graph must not steal the shared navigation/toolbar context.
    const navigationState = new Proxy(nativeNavigation, { get(target, key) {
        const value = target[key];
        return typeof value === 'function' ? (...args) => {
            if (String(key).startsWith('set') && activeGraphManager() !== instance) return;
            return value.apply(target, args);
        } : value;
    } });
    const fetch = (url, options = {}) => {
        if (disposed) return Promise.reject(new DOMException('Graph disposed', 'AbortError'));
        return globalThis.fetch(url, { ...options, signal: lifetime.signal });
    };
    async function alive(promise) {
        const value = await promise;
        if (disposed) throw new DOMException('Graph disposed', 'AbortError');
        return value;
    }
    function isVisible() {
        return !disposed && !suspended && root?.isConnected && !root.closest('[hidden], [aria-hidden="true"]') && root.getClientRects().length > 0;
    }
    function reportError(error) { if (!disposed && error?.name !== 'AbortError') console.error('[GraphManager]', error); }
    function onGraph(...args) {
        const handler = args.pop();
        cy.on(...args, (...events) => {
            if (disposed || suspended) return;
            try { Promise.resolve(handler(...events)).catch(reportError); } catch (error) { reportError(error); }
        });
    }
    function setSelectedGraphLink(selection) {
        localLinkSelection = selection ? { ...selection, graphInstanceId: instance.id } : null;
        if (!disposed && activeGraphManager() === instance) publishSelectedGraphLink(localLinkSelection);
    }
let cy;
let mqttGraphLayer = null;
let tdGraphLayer = null;
let currentRootPath = '';
const discoveredLinks = new Map(); // sourcePath -> Set(targetPath)
const linkRecordsBySourceTarget = new Map(); // sourcePath + targetPath -> link records[]
let linkInspectorElem = null;
const brokenLinksBySource = new Map(); // sourcePath -> Set(brokenTargetPath)
const brokenLinkRecordsBySourceTarget = new Map(); // sourcePath + brokenTargetPath -> link records[]
let layoutHasInitialized = false;
let activeLayout = null;
let layoutDebounceTimer = null;
let layoutPendingFit = false;
let layoutPendingReasons = new Set();
let dragMoveState = null;
let expandedDirectoryCollisionFrame = null;
let expandedDirectoryCollisionNodeId = null;
const htmlPreviewCache = new Map(); // path -> url | null
const hydratedEdgeBucketSymbols = new Set();
let externalNodesLoaded = false;
let externalLinkedFilesVisible = true;
let graphAbstractionFilter = null;
let graphAbstractionVisibleNodeIds = null;
const graphAbstractionOriginalParents = new Map();
let graphViewportResizeFrame = 0;
let graphViewportResizeShouldFit = false;
let graphViewportEventCleanup = null;
let activeGraphRenderPerf = null;
let activeGraphRenderExistenceCache = null;
let activeGraphEdgePersistenceBatch = null;
let activeGraphLinkScanCache = null;
let placeholderRetargetState = null;
let linkEndpointEditState = null;
const GRAPH_ABSTRACTION_MAX_LEVEL = 20;
function graphPathsFromDirectoryEntries(files = [], parentPath = "") {
    const cleanParent = normalizePath(parentPath || "");
    const paths = [cleanParent];
    for (const entry of Array.isArray(files) ? files : []) {
        if (!entry?.name) continue;
        paths.push(normalizePath(cleanParent ? cleanParent + "/" + entry.name : entry.name));
    }
    return [...new Set(paths)];
}

function graphDirectoryPathsFromDirectoryEntries(files = [], parentPath = "") {
    const cleanParent = normalizePath(parentPath || "");
    const paths = [cleanParent];
    for (const entry of Array.isArray(files) ? files : []) {
        if (!entry?.isDirectory || !entry?.name) continue;
        paths.push(normalizePath(cleanParent ? cleanParent + "/" + entry.name : entry.name));
    }
    return [...new Set(paths)];
}
const DIRECTORY_IMAGE_CANDIDATES = [
    '.directory.svg',
    'directory.svg',
    '.directory.png',
    'directory.png',
];
const BROKEN_LINK_BADGE_URL =
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="%23fbc02d" d="M1 21h22L12 2 1 21z"/><path fill="%23000" d="M12 8.5c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1s1-.45 1-1v-4c0-.55-.45-1-1-1zm0 7c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z"/></svg>';
const DIRECTORY_DEFAULT_COLOR = "#e5e7eb";
const DIRECTORY_DEFAULT_FILL_COLOR = "#f8fafc";
const DIRECTORY_DEFAULT_BORDER_COLOR = "#6b7280";
const EXPANDED_DIRECTORY_PARENT_MARGIN = 20;
const EXPANDED_DIRECTORY_COLLISION_GAP = 36;
const EXPANDED_DIRECTORY_COLLISION_MAX_PASSES = 6;
const CLIPBOARD_SHORTCUTS = {
    c: "copyFile",
    v: "pasteFile",
    x: "cutFile"
};


async function fetchDirectoryContents(path, callback, errorElem, loadingElem) {
    if (disposed) return;
    try {
        if (loadingElem) loadingElem.style.display = "block";
        const cleanPath = normalizePath(path || "");
        const data = await alive(fetchDirectoryContentsAPI(cleanPath, { signal: lifetime.signal }));

        if (typeof callback === "function") {
            await alive(callback(data, cleanPath));
        }

        navigationState.setLastOpenedDirectory(cleanPath, "GraphManager");
        return data;
    } catch (err) {
        if (disposed) return;
        console.error("[GraphManager] Failed to fetch directory:", path, err);
        if (errorElem) {
            errorElem.textContent = err?.message || String(err);
        }
        return null;
    } finally {
        if (loadingElem) loadingElem.style.display = "none";
    }
}

async function loadGraphStylesJson() {
    if (disposed) return;
    const candidates = [
        '/GraphStyles.json',
        '/GraphManagement/GraphStyles.json',
        'GraphStyles.json'
    ];

    for (const url of candidates) {
        try {
            const res = await alive(fetch(url, { cache: 'no-store' }));
            if (!res.ok) continue;
            const json = await alive(res.json());
            if (json && typeof json === 'object') return json;
        } catch (_) {
        if (disposed) return;
            // ignore and try next candidate
        }
    }
    return null;
}

async function loadEdgeStyleOverrides() {
    if (disposed) return;
    const styles = await alive(loadGraphStylesJson());
    const edge = styles?.edge;
    return edge && typeof edge === 'object' ? edge : null;
}

function isHttpLink(link = '') {
    // Match http:// or https:// (escape each slash once so the regex literal parses correctly)
    return /^https?:\/\//i.test(String(link || ''));
}

function makeExternalNodeFromUrl(rawUrl) {
    try {
        const url = String(rawUrl || '').trim();
        if (!isHttpLink(url)) return null;
        const parsed = new URL(url);
        const label = parsed.hostname || url;
        const id = `external:${encodeURIComponent(url)}`;
        return {
            id,
            label,
            url,
            type: 'external',
            category: 'website',
            description: `External link to ${label}`,
            createdAt: new Date().toISOString(),
            source: 'link-scan'
        };
    } catch (_) {
        return null;
    }
}

async function persistExternalNodes(nodes = []) {
    if (disposed) return;
    try {
        const res = await alive(fetch('/api/graph/external/nodes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nodes)
        }));
        if (!res.ok) {
            console.warn('[GraphManager] Failed to persist external nodes:', res.statusText);
        }
    } catch (err) {
        if (disposed) return;
        console.warn('[GraphManager] Error persisting external nodes:', err);
    }
}

async function fetchExternalNodes() {
    if (disposed) return;
    try {
        const res = await alive(fetch('/api/graph/external/nodes', { cache: 'no-store' }));
        if (!res.ok) return [];
        const json = await alive(res.json());
        return Array.isArray(json) ? json : [];
    } catch (err) {
        if (disposed) return;
        console.warn('[GraphManager] Failed to fetch external nodes:', err);
        return [];
    }
}

function edgeTouchesExternalLinkedFile(edge) {
    if (!edge) return false;
    const sourcePath = String(edge.data?.("sourcePath") || "");
    const targetPath = String(edge.data?.("targetPath") || "");
    const targetKind = String(edge.data?.("targetKind") || "");
    if (targetKind === "external") return true;
    if (sourcePath.startsWith("external:") || targetPath.startsWith("external:")) return true;
    try {
        return edge.source?.().data?.("type") === "external" || edge.target?.().data?.("type") === "external";
    } catch (_) {
        return false;
    }
}

function externalLinkedFileEdges() {
    if (!cy) return null;
    return cy.edges().filter(edgeTouchesExternalLinkedFile);
}

function notifyExternalLinkedFilesVisibility() {
    if (disposed || activeGraphManager() !== instance) return;
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("graphManagerExternalLinkedFilesVisibilityChanged", {
        detail: { visible: externalLinkedFilesVisible }
    }));
}

function graphScopeAllowsNodeId(nodeId = "") {
    if (!graphAbstractionFilter || !graphAbstractionVisibleNodeIds) return true;
    return graphAbstractionVisibleNodeIds.has(String(nodeId || ""));
}

function graphScopeAllowsEdge(edge) {
    if (!graphAbstractionFilter || !graphAbstractionVisibleNodeIds || !edge) return true;
    const source = typeof edge.source === "function" ? edge.source() : null;
    const target = typeof edge.target === "function" ? edge.target() : null;
    const sourceId = String(edge.data?.("source") || source?.id?.() || "");
    const targetId = String(edge.data?.("target") || target?.id?.() || "");
    return graphScopeAllowsNodeId(sourceId) && graphScopeAllowsNodeId(targetId);
}

function graphAbstractionAllowsLinkEndpoint(pathValue = "") {
    if (!graphAbstractionFilter) return true;

    const endpoint = graphEndpointId(pathValue);
    if (!endpoint) return false;
    if (endpoint.startsWith("external:")) return graphScopeAllowsNodeId(endpoint);

    if (graphAbstractionFilter.rootType === "directory") {
        const endpointNode = cy?.getElementById?.(endpoint);
        if (endpointNode && !endpointNode.empty() && endpointNode.data("type") === "directory") {
            return directoryIsWithinGraphScope(endpoint, graphAbstractionFilter.rootPath, graphAbstractionFilter.level);
        }
        return directoryIsWithinGraphScope(dirname(endpoint), graphAbstractionFilter.rootPath, graphAbstractionFilter.level);
    }

    return graphScopeAllowsNodeId(endpoint);
}

function applyExternalLinkedFilesVisibility() {
    if (!cy) {
        notifyExternalLinkedFilesVisibility();
        return;
    }

    const externalNodes = cy.nodes("node[type=\"external\"]");
    const externalEdges = externalLinkedFileEdges();
    externalNodes.forEach((node) => {
        if (externalLinkedFilesVisible && graphScopeAllowsNodeId(node.id())) {
            node.show();
        } else {
            node.hide();
        }
    });

    externalEdges?.forEach?.((edge) => {
        if (externalLinkedFilesVisible && graphScopeAllowsEdge(edge)) {
            edge.show();
        } else {
            edge.hide();
        }
    });
    notifyExternalLinkedFilesVisibility();
}

function getGraphManagerExternalLinkedFilesVisible() {
    return externalLinkedFilesVisible;
}

function setGraphManagerExternalLinkedFilesVisible(visible = true) {
    const nextVisible = visible !== false;
    const changed = nextVisible !== externalLinkedFilesVisible;
    externalLinkedFilesVisible = nextVisible;
    applyExternalLinkedFilesVisibility();
    if (changed) {
        queueRelayout({ fit: true, reason: nextVisible ? "show-external-linked-files" : "hide-external-linked-files" });
    }
    return externalLinkedFilesVisible;
}


function addExternalNodesToGraph(nodes = []) {
    if (!cy) return;
    const elements = [];
    nodes.forEach((node) => {
        if (!node || typeof node !== 'object') return;
        const id = String(node.id || '').trim();
        const label = String(node.label || id || '').trim();
        const url = String(node.url || '').trim();
        if (!id || !label || !url) return;

        if (cy.getElementById(id).empty()) {
            elements.push({
                group: 'nodes',
                data: {
                    id,
                    label,
                    type: 'external',
                    url,
                    category: node.category || 'website',
                    description: node.description || '',
                    createdAt: node.createdAt || '',
                    source: node.source || ''
                }
            });
        } else {
            const existing = cy.getElementById(id);
            existing.data('label', label);
            existing.data('url', url);
            existing.data('category', node.category || 'website');
            existing.data('description', node.description || '');
            existing.data('createdAt', node.createdAt || '');
            existing.data('source', node.source || '');
        }
    });

    if (elements.length) {
        cy.add(elements);
        applyExternalLinkedFilesVisibility();
        queueRelayout({ fit: true, reason: 'external-nodes' });
    }
}

async function loadExternalNodes() {
    if (disposed) return;
    if (externalNodesLoaded) return;
    const nodes = await alive(fetchExternalNodes());
    addExternalNodesToGraph(nodes);
    externalNodesLoaded = true;
}

function toNotebookAssetUrl(relativePath) {
  const parts = String(relativePath)
      .split(/[\\/]+/)
        .filter(Boolean)
        .map(encodeURIComponent);
    return `/Notebook/${parts.join('/')}`;
}

async function findFirstImageInHtml(path) {
    if (disposed) return;
    if (htmlPreviewCache.has(path)) return htmlPreviewCache.get(path);
    try {
        const res = await alive(fetch(toNotebookAssetUrl(path), { cache: 'no-store' }));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await alive(res.text());
        const match = text.match(/<img[^>]+src=["']([^"']+)["']/i);
        if (!match) {
            htmlPreviewCache.set(path, null);
            return null;
        }
        const rawSrc = match[1];
        const resolved = resolveNotebookLink(path, rawSrc);
        const url = resolved ? toNotebookAssetUrl(resolved) : null;
        htmlPreviewCache.set(path, url);
        return url;
    } catch (_) {
        if (disposed) return;
        htmlPreviewCache.set(path, null);
        return null;
    }
}

function inferCurrentDirectoryImage(files, parentPath) {
    if (!Array.isArray(files)) return '';

    for (const candidate of DIRECTORY_IMAGE_CANDIDATES) {
        const hit = files.find((entry) => {
            if (!entry || entry.isDirectory) return false;
            const name = String(entry.name || '').toLowerCase();
            return name === candidate.toLowerCase();
        });
        if (!hit) continue;

        const actualName = hit.name || candidate;
        const relBase = normalizePath(parentPath);
        const rel = relBase ? `${relBase}/${actualName}` : actualName;

        if (typeof hit.path === 'string' && hit.path) {
            return toNotebookAssetUrl(hit.path);
        }
        return toNotebookAssetUrl(rel);
    }

    return '';
}

function isExternalOrAnchorLink(link) {
    return isExternalNotebookReference(link);
}

function normalizeNotebookRelativePath(path) {
    return normalizeNotebookFilePath(path);
}

function resolveNotebookLink(sourceFilePath, rawLink) {
    return resolveNotebookReference({ sourcePath: sourceFilePath, reference: rawLink });
}

function directoryDepth(pathValue = "") {
    const clean = normalizePath(pathValue || "");
    if (!clean) return 0;
    return clean.split("/").filter(Boolean).length;
}

function directoryVisualData(pathValue = "") {
    const appearance = getCachedDirectoryAppearance(pathValue);
    return resolveDirectoryAppearanceGraphColors({
        appearance,
        directoryColor: DIRECTORY_DEFAULT_COLOR,
        directoryFillColor: DIRECTORY_DEFAULT_FILL_COLOR,
        directoryBorderColor: DIRECTORY_DEFAULT_BORDER_COLOR,
        directoryExpandedBorderColor: DIRECTORY_DEFAULT_BORDER_COLOR,
    });
}

function applyDirectoryVisualDataToNode(node) {
    if (!node || (typeof node.empty === "function" && node.empty())) return;
    const visual = directoryVisualData(node.data("fullPath") ?? node.id());
    node.data("directoryColor", visual.directoryColor);
    node.data("directoryFillColor", visual.directoryFillColor);
    node.data("directoryBorderColor", visual.directoryBorderColor);
    node.data("directoryExpandedBorderColor", visual.directoryExpandedBorderColor);
    node.data("directoryFillOpacity", visual.directoryFillOpacity);
    node.data("directoryBorderOpacity", visual.directoryBorderOpacity);
    node.data("directoryExpandedBorderOpacity", visual.directoryExpandedBorderOpacity);
}

function updateDirectoryVisualData() {
    if (!cy) return;
    const directories = cy.nodes('node[type="directory"]');
    if (!directories.length) return;

    directories.forEach((node) => {
        applyDirectoryVisualDataToNode(node);
    });
}

function updateGraphDirectoryAppearance(targetPath) {
    if (!cy) return;
    const hasTarget = arguments.length > 0;
    const cleanTarget = normalizePath(targetPath || "");
    cy.nodes('node[type="directory"]').forEach((node) => {
        const nodePath = normalizePath(node.data("fullPath") ?? node.id());
        if (hasTarget && nodePath !== cleanTarget) return;
        applyDirectoryVisualDataToNode(node);
    });
}

function bindDirectoryAppearanceEvents() {

    const appearanceChanged = (event) => {
        if (disposed) return;
        if (!isVisible()) { appearanceDirty = true; return; }
        if (event?.detail && Object.prototype.hasOwnProperty.call(event.detail, "path")) {
            updateGraphDirectoryAppearance(event.detail.path);
            return;
        }
        updateGraphDirectoryAppearance();
    };
    window.addEventListener(DIRECTORY_APPEARANCE_CHANGED_EVENT, appearanceChanged);
    cleanups.push(() => window.removeEventListener(DIRECTORY_APPEARANCE_CHANGED_EVENT, appearanceChanged));
}

function basename(pathValue = '') {
    const clean = normalizePath(pathValue);
    const parts = clean.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
}

function dirname(pathValue = '') {
    const clean = normalizePath(pathValue);
    if (!clean.includes('/')) return '';
    return clean.slice(0, clean.lastIndexOf('/'));
}

function isDirectoryMoveIntoSelfOrDescendant({ sourcePath, destinationDir }) {
    const src = normalizePath(sourcePath);
    const dest = normalizePath(destinationDir);
    if (!src || !dest) return false;
    return dest === src || dest.startsWith(`${src}/`);
}

function renderedPointInBox(pos, box) {
    if (!pos || !box) return false;
    return pos.x >= box.x1 && pos.x <= box.x2 && pos.y >= box.y1 && pos.y <= box.y2;
}

function findDirectoryAtRenderedPoint(renderedPos, { excludeIds } = {}) {
    if (!cy || !renderedPos) return null;

    let best = null;
    let bestArea = Infinity;
    let bestDepth = -1;

    cy.nodes().forEach((node) => {
        if (!node || node.empty()) return;
        if (node.data('type') !== 'directory') return;
        if (!node.visible()) return;
        if (excludeIds && excludeIds.has(node.id())) return;

        const box = node.renderedBoundingBox({ includeLabels: false });
        if (!renderedPointInBox(renderedPos, box)) return;

        const area = Math.max(1, (box.x2 - box.x1) * (box.y2 - box.y1));
        const id = String(node.id() || '');
        const depth = id === 'Root' ? 0 : id.split('/').filter(Boolean).length;

        // Prefer the smallest bounding box; tie-break toward deeper directories.
        if (area < bestArea || (area === bestArea && depth > bestDepth)) {
            best = node;
            bestArea = area;
            bestDepth = depth;
        }
    });

    return best;
}

function clearDropTargetHighlight() {
    if (!cy || !dragMoveState?.dropTargetId) return;
    const node = cy.getElementById(dragMoveState.dropTargetId);
    if (!node.empty()) node.removeClass('nv-drop-target');
    dragMoveState.dropTargetId = null;
}

function setDropTargetHighlight(node) {
    if (!cy) return;
    const nextId = node?.id?.() || null;
    if (dragMoveState?.dropTargetId === nextId) return;
    clearDropTargetHighlight();
    if (!nextId) return;
    node.addClass('nv-drop-target');
    dragMoveState.dropTargetId = nextId;
}


function findFileAtRenderedPoint(renderedPos, { excludeIds } = {}) {
    if (!cy || !renderedPos) return null;

    let best = null;
    let bestArea = Infinity;
    cy.nodes().forEach((node) => {
        if (!node || node.empty()) return;
        if (node.data('type') !== 'file') return;
        if (!node.visible()) return;
        if (excludeIds && excludeIds.has(node.id())) return;

        const box = node.renderedBoundingBox({ includeLabels: false });
        if (!renderedPointInBox(renderedPos, box)) return;

        const area = Math.max(1, (box.x2 - box.x1) * (box.y2 - box.y1));
        if (area < bestArea) {
            best = node;
            bestArea = area;
        }
    });

    return best;
}

function clearLinkDropTargetHighlight(state) {
    if (!cy || !state?.dropTargetId) return;
    const node = cy.getElementById(state.dropTargetId);
    if (!node.empty()) node.removeClass('nv-link-drop-target');
    state.dropTargetId = null;
}

function setLinkDropTargetHighlight(state, node) {
    if (!cy || !state) return;
    const nextId = node?.id?.() || null;
    if (state.dropTargetId === nextId) return;
    clearLinkDropTargetHighlight(state);
    if (!nextId) return;
    node.addClass('nv-link-drop-target');
    state.dropTargetId = nextId;
}

function linkRecordsFromData(data = {}) {
    return Array.isArray(data.linkRecords) ? data.linkRecords.filter(Boolean) : [];
}

function firstEditableTargetRecord(records = []) {
    return records.find((record) => record?.editableTarget) || records[0] || null;
}

function graphLinkSelectionFromData(data = {}) {
    return buildSelectedGraphLink(data, Number(data.occurrenceIndex) || 0);
}

async function retargetGraphLinkData(data, destinationPath, selection = null) {
    if (disposed) return;
    const record = firstEditableTargetRecord(linkRecordsFromData(data));
    if (!record) throw new Error("This graph edge has no source-backed link record to edit.");
    const result = await alive(retargetGraphLinkRecord(record, destinationPath, {
        selection: selection || graphLinkSelectionFromData(data),
        signal: lifetime.signal,
        isCurrent: () => !disposed,
        publishSelection: setSelectedGraphLink,
    }));
    if (result.changed) {
        await alive(refreshGraphView({ fit: false, reason: "link-retarget" }));
    }
    return result;
}

function restoreDraggedNodePosition(node, position) {
    if (!node || node.empty?.() || !position) return;
    try { node.position(position); } catch (_) { /* ignore */ }
}

function clearLinkEndpointEdit() {
    if (cy) {
        cy.edges().removeClass("nv-link-endpoint-edit");
        cy.nodes().removeClass("nv-link-endpoint-source nv-link-endpoint-target nv-link-endpoint-dragging nv-link-drop-target");
    }
    linkEndpointEditState = null;
}

function selectGraphLinkFromData(data = {}) {
    if (cy) {
        cy.edges().removeClass("nv-selected-link");
        const edgeId = data.id || data.edgeId || "";
        const edge = edgeId ? cy.getElementById(edgeId) : null;
        if (edge && !edge.empty()) edge.addClass("nv-selected-link");
    }
    const selection = graphLinkSelectionFromData(data);
    setSelectedGraphLink(selection);
    renderGraphLinkInspector(selection);
    return selection;
}

function enableLinkEndpointEdit(edge) {
    if (!edge || edge.empty?.()) return;
    clearLinkEndpointEdit();
    edge.addClass("nv-link-endpoint-edit nv-selected-link");
    const source = edge.source?.();
    const target = edge.target?.();
    source?.addClass?.("nv-link-endpoint-source");
    target?.addClass?.("nv-link-endpoint-target");
    const selection = selectGraphLinkFromData(edge.data());
    linkEndpointEditState = {
        edgeId: edge.id(),
        selection,
        dropTargetId: null,
        draggingNodeId: null,
        sourcePosition: null,
    };
}

function placeholderEdgeDataFromNode(node) {
    if (!node || node.empty?.()) return null;
    const data = node.data();
    const records = linkRecordsFromData(data);
    return {
        id: data.edgeId || node.id(),
        source: data.sourceId || data.sourcePath || "",
        target: node.id(),
        sourcePath: data.sourcePath || "",
        targetPath: data.brokenTargetPath || data.targetPath || "",
        targetKind: "placeholder",
        linkRecords: records,
        occurrenceCount: records.length,
        edgeLabel: data.edgeLabel || "broken",
        linkKind: data.linkKind || "link",
        linkProperty: data.linkProperty || "",
        linkText: data.linkText || "",
        label: data.label || "",
        displayText: data.displayText || ""
    };
}


function collectionContainsNode(collection, targetNode) {
    if (!collection || !targetNode || typeof targetNode.empty !== "function" || targetNode.empty()) return false;
    const targetId = targetNode.id();
    let found = false;
    collection.forEach((node) => {
        if (node?.id?.() === targetId) found = true;
    });
    return found;
}

function isAncestorOfNode(ancestor, node) {
    if (!ancestor || !node || ancestor.empty?.() || node.empty?.()) return false;
    return collectionContainsNode(node.ancestors?.(), ancestor);
}

function isDescendantOfNode(descendant, node) {
    if (!descendant || !node || descendant.empty?.() || node.empty?.()) return false;
    return collectionContainsNode(node.descendants?.(), descendant);
}

function isExpandedDirectoryNode(node) {
    if (!node || typeof node.empty !== "function" || node.empty()) return false;
    if (node.data("type") !== "directory") return false;
    const descendants = typeof node.descendants === "function" ? node.descendants() : null;
    return Boolean(descendants && !descendants.empty());
}

function parentNodeOf(node) {
    const parent = typeof node?.parent === "function" ? node.parent() : null;
    if (!parent || typeof parent.empty !== "function" || parent.empty()) return null;
    return parent;
}

function nodeCollisionBox(node) {
    if (!node || typeof node.boundingBox !== "function") return null;
    try {
        const box = node.boundingBox({ includeLabels: false, includeOverlays: false });
        if (!box || !Number.isFinite(box.x1) || !Number.isFinite(box.x2) || !Number.isFinite(box.y1) || !Number.isFinite(box.y2)) return null;
        return {
            x1: box.x1,
            x2: box.x2,
            y1: box.y1,
            y2: box.y2,
            w: box.x2 - box.x1,
            h: box.y2 - box.y1,
        };
    } catch (_) {
        return null;
    }
}

function paddedBox(box, padding = 0) {
    return {
        x1: box.x1 - padding,
        x2: box.x2 + padding,
        y1: box.y1 - padding,
        y2: box.y2 + padding,
        w: box.w + padding * 2,
        h: box.h + padding * 2,
    };
}

function boxesOverlap(a, b) {
    return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

function boxCenter(box) {
    return {
        x: (box.x1 + box.x2) / 2,
        y: (box.y1 + box.y2) / 2,
    };
}

function separationVector(activeBox, targetBox, gap = EXPANDED_DIRECTORY_COLLISION_GAP) {
    const active = paddedBox(activeBox, gap / 2);
    const target = paddedBox(targetBox, gap / 2);
    if (!boxesOverlap(active, target)) return null;

    const activeCenter = boxCenter(active);
    const targetCenter = boxCenter(target);
    const pushRight = targetCenter.x >= activeCenter.x;
    const pushDown = targetCenter.y >= activeCenter.y;
    const shiftX = pushRight ? active.x2 - target.x1 : active.x1 - target.x2;
    const shiftY = pushDown ? active.y2 - target.y1 : active.y1 - target.y2;
    const nudgeX = pushRight ? 0.5 : -0.5;
    const nudgeY = pushDown ? 0.5 : -0.5;

    if (Math.abs(shiftX) <= Math.abs(shiftY)) {
        return { x: shiftX + nudgeX, y: 0 };
    }
    return { x: 0, y: shiftY + nudgeY };
}

function collisionRootForNode(node, movingNode) {
    if (!node || !movingNode || node.empty?.() || movingNode.empty?.()) return null;
    if (!node.visible?.()) return null;
    if (node.id() === movingNode.id()) return null;
    if (isAncestorOfNode(node, movingNode) || isDescendantOfNode(node, movingNode)) return null;

    let root = node;
    while (true) {
        const parent = parentNodeOf(root);
        if (!parent) break;
        if (parent.id() === movingNode.id() || isDescendantOfNode(parent, movingNode)) return null;
        if (isAncestorOfNode(parent, movingNode)) break;
        root = parent;
    }

    if (root.id() === movingNode.id()) return null;
    if (isAncestorOfNode(root, movingNode) || isDescendantOfNode(root, movingNode)) return null;
    return root.visible?.() ? root : null;
}

function collectCollisionRoots(movingNode) {
    const roots = new Map();
    cy.nodes().forEach((node) => {
        const root = collisionRootForNode(node, movingNode);
        if (root) roots.set(root.id(), root);
    });
    roots.delete(movingNode.id());
    return [...roots.values()];
}

function shiftNodeCluster(node, dx, dy) {
    if (!node || node.empty?.() || (!dx && !dy)) return;
    const movableNodes = [];
    const descendants = typeof node.descendants === "function" ? node.descendants() : null;

    if (descendants && !descendants.empty()) {
        descendants.forEach((child) => {
            const children = typeof child.children === "function" ? child.children() : null;
            if (!children || children.empty()) movableNodes.push(child);
        });
    } else {
        movableNodes.push(node);
    }

    movableNodes.forEach((item) => {
        if (typeof item.locked === "function" && item.locked()) return;
        if (typeof item.position !== "function") return;
        const pos = item.position();
        item.position({ x: pos.x + dx, y: pos.y + dy });
    });
}

function resolveExpandedDirectoryCollisions(movingNode, { maxPasses = EXPANDED_DIRECTORY_COLLISION_MAX_PASSES } = {}) {
    if (!cy || !isExpandedDirectoryNode(movingNode)) return;
    const movingId = movingNode.id();

    for (let pass = 0; pass < maxPasses; pass += 1) {
        const activeNode = cy.getElementById(movingId);
        if (!isExpandedDirectoryNode(activeNode)) return;
        const activeBox = nodeCollisionBox(activeNode);
        if (!activeBox) return;

        let movedAny = false;
        collectCollisionRoots(activeNode).forEach((candidate) => {
            const targetBox = nodeCollisionBox(candidate);
            if (!targetBox) return;
            const vector = separationVector(activeBox, targetBox);
            if (!vector) return;
            shiftNodeCluster(candidate, vector.x, vector.y);
            movedAny = true;
        });

        if (!movedAny) break;
    }
}

function scheduleExpandedDirectoryCollisionResolution(node) {
    if (!isVisible()) return;
    if (!isExpandedDirectoryNode(node)) return;
    expandedDirectoryCollisionNodeId = node.id();
    if (expandedDirectoryCollisionFrame) return;

    const schedule = typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame.bind(window)
        : (callback) => window.setTimeout(callback, 16);

    expandedDirectoryCollisionFrame = schedule(() => {
        const nodeId = expandedDirectoryCollisionNodeId;
        expandedDirectoryCollisionFrame = null;
        expandedDirectoryCollisionNodeId = null;
        if (!cy || !nodeId) return;
        const activeNode = cy.getElementById(nodeId);
        resolveExpandedDirectoryCollisions(activeNode);
    });
}

async function refreshGraphView({ fit = true, reason = "refresh" } = {}) {
    if (disposed || !cy) return;
    if (!isVisible()) { needsRefresh = true; return; }
    const perf = createPerformanceOperation("GraphManager refresh", { rootPath: currentRootPath, reason });

    resetGraphAbstractionFilterState({ restoreParents: false });

    // Reset layout bookkeeping.
    if (layoutDebounceTimer) {
        window.clearTimeout(layoutDebounceTimer);
        layoutDebounceTimer = null;
    }
    layoutPendingFit = false;
    layoutPendingReasons.clear();
    layoutHasInitialized = false;
    brokenLinksBySource.clear();
    brokenLinkRecordsBySourceTarget.clear();
    if (activeLayout && typeof activeLayout.stop === 'function') {
        try { activeLayout.stop(); } catch (_) {
        if (disposed) return; /* ignore */ }
        activeLayout = null;
    }

    discoveredLinks.clear();
    linkRecordsBySourceTarget.clear();
    brokenLinkRecordsBySourceTarget.clear();
    hydratedEdgeBucketSymbols.clear();
    cy.elements().not('.mqtt-live, .td-live').remove();
    externalNodesLoaded = false;

    await alive(loadExternalNodes());
    perf.mark("external-nodes");

    await alive(fetchDirectoryContents(currentRootPath, (data) => renderGraphData(data, currentRootPath), null, null));
    perf.mark("directory-fetch");

    queueRelayout({ fit: Boolean(fit), reason });
    perf.end({ success: true });
}


async function ensureDirectoryChainExpanded(targetDirPath) {
    if (disposed) return;
    const cleanTarget = normalizePath(targetDirPath);
    if (!cleanTarget) {
        navigationState.setLastOpenedDirectory("", "GraphManager");
        return;
    }

    const parts = cleanTarget.split('/').filter(Boolean);
    let cumulative = '';
    for (const part of parts) {
        cumulative = cumulative ? `${cumulative}/${part}` : part;
        // Render this directory's children so moved nodes remain reachable in the graph.
        await alive(fetchDirectoryContents(cumulative, (data) => renderGraphData(data, cumulative), null, null));
    }

    navigationState.setLastOpenedDirectory(cleanTarget, "GraphManager");
}

async function openDirectoryInGraphManager(targetDirectoryPath = "") {
    if (disposed) return;
    if (!cy) return false;

    const targetDir = normalizePath(targetDirectoryPath || "");
    const cleanRoot = normalizePath(currentRootPath || "");

    if (!targetDir && cleanRoot) {
        currentRootPath = "";
        await alive(refreshGraphView({ fit: true, reason: "open-directory-root-reset" }));
    } else if (targetDir && cleanRoot && targetDir !== cleanRoot && !targetDir.startsWith(`${cleanRoot}/`)) {
        currentRootPath = targetDir;
        await alive(refreshGraphView({ fit: true, reason: "open-directory-root-switch" }));
    } else if (targetDir) {
        await alive(ensureDirectoryChainExpanded(targetDir));
        queueRelayout({ fit: true, reason: "open-directory-expand" });
    }

    navigationState.setLastOpenedDirectory(targetDir, "GraphManager");

    const targetNodeId = targetDir || normalizePath(currentRootPath || "") || "Root";
    const targetNode = cy.getElementById(targetNodeId);
    if (targetNode && !targetNode.empty()) {
        try { cy.center(targetNode); } catch (_) {
        if (disposed) return; /* ignore */ }
    }
    return true;
}

async function revealPathInGraphManager(path, options = {}) {
    if (disposed) return;
    const cleanPath = normalizePath(path || "");
    if (!cleanPath) return false;

    const isDirectory = Boolean(options?.isDirectory);
    const targetDir = isDirectory ? cleanPath : dirname(cleanPath);
    await alive(openDirectoryInGraphManager(targetDir));

    const node = cy?.getElementById(cleanPath);
    if (node && !node.empty()) {
        try { cy.nodes().unselect(); node.select(); } catch (_) {
        if (disposed) return; /* ignore */ }
        selectSingleGraphNodeFile(node);
        try { cy.center(node); } catch (_) {
        if (disposed) return; /* ignore */ }
    }

    if (!isDirectory && options?.selectFile !== false) {
        requestNodevisionFileSelection(cleanPath);
    }

    return true;
}

function graphPasteDestinationDirectory() {
    if (graphSelectionEntriesFromState().length > 1) return normalizePath(currentRootPath || "");
    const selectedPath = selectedPathForGraphRootAction();
    if (selectedPath) return selectedPathIsDirectory(selectedPath) ? selectedPath : dirname(selectedPath);
    return normalizePath(currentRootPath || "");
}

function graphDropDestinationDirectory(event, container) {
    if (!cy || !container || !event) return graphPasteDestinationDirectory();
    const rect = container.getBoundingClientRect();
    const directoryNode = findDirectoryAtRenderedPoint({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
    });
    return normalizePath(directoryNode?.data?.("fullPath") || currentRootPath || "");
}

async function refreshAfterExternalGraphImport(destinationDir = "") {
    if (disposed) return;
    const cleanDestination = normalizePath(destinationDir || "");
    await alive(refreshGraphView({ fit: true, reason: "external-file-import" }));
    if (cleanDestination) await alive(ensureDirectoryChainExpanded(cleanDestination));
    if (typeof window.refreshFileManager === "function") {
        try { await alive(window.refreshFileManager(window.currentDirectoryPath || "")); } catch (_) {
        if (disposed) return; /* ignore */ }
    }
}

function bindExternalFileDropOnGraphContainer(container) {
    if (!container) return;
    if (typeof container.__nvExternalFileDropCleanup === "function") {
        container.__nvExternalFileDropCleanup();
    }
    container.__nvExternalFileDropCleanup = installExternalFileDropTarget(container, {
        getDestinationDirectory: (event) => graphDropDestinationDirectory(event, container),
        onImported: async (_result, destinationDir) => { if (!disposed) await refreshAfterExternalGraphImport(destinationDir); },
        onError: (err) => {
            if (disposed) return;
            console.error("Graph Manager external file import failed:", err);
            void alertWorkspace("Failed to import files: " + (err.message || err));
        },
    });
}




function selectedGraphNodeForScopeAction() {
    if (!cy) return null;
    const selectedNodes = cy.nodes(":selected").filter((node) => {
        const type = node.data("type");
        return type === "file" || type === "directory";
    });
    const node = selectedNodes && selectedNodes.length ? selectedNodes[0] : null;
    return node && !node.empty() ? node : null;
}

function selectedPathForGraphRootAction() {
    const selectedNode = selectedGraphNodeForScopeAction();
    const selectedNodePath = normalizePath(selectedNode?.data?.("fullPath") || "");
    if (selectedNodePath) return selectedNodePath;

    const state = window.NodevisionState || {};
    return normalizePath(window.selectedFilePath || state.selectedFile || "");
}

function selectedPathIsDirectory(path = "") {
    const cleanPath = normalizePath(path);
    const selectedNode = selectedGraphNodeForScopeAction();
    const selectedNodePath = normalizePath(selectedNode?.data?.("fullPath") || "");
    if (cleanPath && cleanPath === selectedNodePath) return selectedNode.data("type") === "directory";

    const state = window.NodevisionState || {};
    const stateSelectedPath = normalizePath(window.selectedFilePath || state.selectedFile || "");
    const stateFlag = state.selectedFileIsDirectory;
    if (cleanPath && cleanPath === stateSelectedPath && typeof stateFlag === "boolean") return stateFlag;

    const node = cy?.getElementById?.(cleanPath);
    if (node && typeof node.empty === "function" && !node.empty()) {
        return node.data("type") === "directory";
    }

    return false;
}

function graphSelectionEntryFromNode(node) {
    if (!node || (typeof node.empty === "function" && node.empty())) return null;
    const type = node.data("type");
    if (type !== "file" && type !== "directory") return null;
    const pathValue = normalizePath(node.data("fullPath") ?? "");
    if (!pathValue) return null;
    return { path: pathValue, isDirectory: type === "directory" };
}

function uniqueGraphSelectionEntries(entries = []) {
    const byPath = new Map();
    for (const entry of entries) {
        const pathValue = normalizePath(entry?.path || "");
        if (!pathValue) continue;
        byPath.set(pathValue, { path: pathValue, isDirectory: Boolean(entry?.isDirectory) });
    }
    return [...byPath.values()];
}

function graphSelectionEntriesFromState() {
    const state = window.NodevisionState || {};
    if (state.selectedFilesOwner && state.selectedFilesOwner !== "GraphManager") return graphSelectionEntriesFromCy();
    if (Array.isArray(state.selectedFiles)) return uniqueGraphSelectionEntries(state.selectedFiles);
    if (Array.isArray(window.selectedFilePaths)) {
        return uniqueGraphSelectionEntries(window.selectedFilePaths.map((pathValue) => ({ path: pathValue })));
    }
    return [];
}

function graphSelectionEntriesFromCy() {
    if (!cy) return [];
    return uniqueGraphSelectionEntries(
        cy.nodes(":selected")
            .map((node) => graphSelectionEntryFromNode(node))
            .filter(Boolean)
    );
}

function publishGraphSelectedFileEntries(entries = [], primaryEntry = null) {
    if (disposed || activeGraphManager() !== instance) return;
    noteGraphManagerNavigation(instance);
    const cleanEntries = uniqueGraphSelectionEntries(entries);
    const primary = primaryEntry?.path ? primaryEntry : cleanEntries[cleanEntries.length - 1] || null;
    window.NodevisionState = window.NodevisionState || {};
    window.NodevisionState.selectedFiles = cleanEntries;
    window.NodevisionState.selectedFileCount = cleanEntries.length;
    window.NodevisionState.selectedFilesOwner = "GraphManager";
    window.selectedFilePaths = cleanEntries.map((entry) => entry.path);
    window.NodevisionState.selectedFile = primary?.path || null;
    window.NodevisionState.selectedFileIsDirectory = Boolean(primary?.isDirectory);
    try {
        updateToolbarState({ selectedFile: primary?.path || null });
    } catch (err) {
        console.warn("Failed to update toolbar state for graph selection set:", err);
    }
    window.dispatchEvent(new CustomEvent("nodevision-file-selection-set-changed", {
        detail: {
            entries: cleanEntries,
            paths: cleanEntries.map((entry) => entry.path),
            primaryPath: primary?.path || null,
        },
    }));
}

function applyGraphSelectedFileEntries(entries = []) {
    if (!cy) return;
    const selectedPaths = new Set(uniqueGraphSelectionEntries(entries).map((entry) => entry.path));
    cy.nodes().forEach((node) => {
        const entry = graphSelectionEntryFromNode(node);
        const shouldSelect = entry ? selectedPaths.has(entry.path) : false;
        try {
            if (shouldSelect) node.select();
            else node.unselect();
        } catch (_) {
            // Ignore selection errors from transient Cytoscape nodes.
        }
    });
}

function toggleGraphNodeFileSelection(node) {
    const entry = graphSelectionEntryFromNode(node);
    if (!entry) return;
    const state = window.NodevisionState || {};
    const existingEntries = state.selectedFilesOwner && state.selectedFilesOwner !== "GraphManager"
        ? []
        : graphSelectionEntriesFromState();
    const byPath = new Map(existingEntries.map((selected) => [selected.path, selected]));
    if (byPath.has(entry.path)) byPath.delete(entry.path);
    else byPath.set(entry.path, entry);

    const nextEntries = [...byPath.values()];
    const primary = byPath.has(entry.path) ? entry : nextEntries[nextEntries.length - 1] || null;
    publishGraphSelectedFileEntries(nextEntries, primary);
    applyGraphSelectedFileEntries(nextEntries);
}

function selectSingleGraphNodeFile(node) {
    const entry = graphSelectionEntryFromNode(node);
    const entries = entry ? [entry] : [];
    publishGraphSelectedFileEntries(entries, entry);
    applyGraphSelectedFileEntries(entries);
}

function filterNestedGraphSelectionEntries(entries = []) {
    const cleanEntries = uniqueGraphSelectionEntries(entries);
    return cleanEntries.filter((entry) => {
        return !cleanEntries.some((candidateParent) => {
            return candidateParent.isDirectory
                && candidateParent.path !== entry.path
                && isDirectoryMoveIntoSelfOrDescendant({ sourcePath: candidateParent.path, destinationDir: entry.path });
        });
    });
}

function directoryRootForSelectedPath(path = "") {
    const cleanPath = normalizePath(path || "");
    if (!cleanPath) return null;
    return selectedPathIsDirectory(cleanPath) ? cleanPath : dirname(cleanPath);
}

function graphElementIsDisplayed(element) {
    if (!element || (typeof element.empty === "function" && element.empty())) return false;

    try {
        if (typeof element.visible === "function" && !element.visible()) return false;
    } catch (_) {
        return false;
    }

    try {
        if (typeof element.style === "function" && element.style("display") === "none") return false;
    } catch (_) {
        // ignore
    }

    const ancestors = typeof element.ancestors === "function" ? element.ancestors() : null;
    if (ancestors && typeof ancestors.forEach === "function") {
        let displayed = true;
        ancestors.forEach((ancestor) => {
            if (!displayed) return;
            try {
                if (typeof ancestor.visible === "function" && !ancestor.visible()) displayed = false;
                if (typeof ancestor.style === "function" && ancestor.style("display") === "none") displayed = false;
            } catch (_) {
                displayed = false;
            }
        });
        if (!displayed) return false;
    }

    return true;
}

function clampGraphAbstractionLevel(value, fallback = 1) {
    const parsed = Number.parseInt(String(value ?? fallback), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.min(GRAPH_ABSTRACTION_MAX_LEVEL, parsed));
}

function directoryIsWithinGraphScope(pathValue = "", rootPath = "", level = 0) {
    const cleanPath = normalizePath(pathValue || "");
    const cleanRoot = normalizePath(rootPath || "");
    const maxLevel = clampGraphAbstractionLevel(level, 0);

    if (cleanRoot) {
        if (cleanPath !== cleanRoot && !cleanPath.startsWith(cleanRoot + "/")) return false;
        const relativePath = cleanPath === cleanRoot ? "" : cleanPath.slice(cleanRoot.length + 1);
        const relativeDepth = relativePath ? relativePath.split("/").filter(Boolean).length : 0;
        return relativeDepth <= maxLevel;
    }

    return directoryDepth(cleanPath) <= maxLevel;
}

function directoryScopeVisibleNodeIds(rootPath = "", level = 0) {
    const visibleIds = new Set();
    if (!cy) return visibleIds;

    cy.nodes().not(".mqtt-live, .td-live").forEach((node) => {
        const type = node.data("type");
        if (type !== "directory" && type !== "file") return;

        const rawPath = node.data("fullPath");
        const path = normalizePath(rawPath === undefined ? node.id() : rawPath);
        if (type === "directory") {
            if (directoryIsWithinGraphScope(path, rootPath, level)) visibleIds.add(node.id());
            return;
        }

        if (directoryIsWithinGraphScope(dirname(path), rootPath, level)) {
            visibleIds.add(node.id());
        }
    });

    return visibleIds;
}

function graphEndpointId(value = "") {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (raw.startsWith("external:")) return raw;
    return normalizePath(raw);
}

function addGraphAdjacencyEdge(adjacency, sourceValue, targetValue) {
    const source = graphEndpointId(sourceValue);
    const target = graphEndpointId(targetValue);
    if (!source || !target) return;
    if (!adjacency.has(source)) adjacency.set(source, new Set());
    if (!adjacency.has(target)) adjacency.set(target, new Set());
    adjacency.get(source).add(target);
    adjacency.get(target).add(source);
}

function buildGraphLinkAdjacency() {
    const adjacency = new Map();
    for (const [sourcePath, targets] of discoveredLinks.entries()) {
        for (const targetPath of targets || []) {
            addGraphAdjacencyEdge(adjacency, sourcePath, targetPath);
        }
    }
    return adjacency;
}

function fileScopeVisibleNodeIds(rootPath = "", linkDistance = 0) {
    const visibleIds = new Set();
    if (!cy) return visibleIds;

    const rootId = graphEndpointId(rootPath);
    if (!rootId) return visibleIds;

    const maxDistance = clampGraphAbstractionLevel(linkDistance, 0);
    const adjacency = buildGraphLinkAdjacency();
    const allowedEndpoints = new Set([rootId]);
    const queue = [{ id: rootId, distance: 0 }];

    for (let index = 0; index < queue.length; index += 1) {
        const current = queue[index];
        if (current.distance >= maxDistance) continue;
        const neighbors = adjacency.get(current.id);
        if (!neighbors) continue;

        for (const neighbor of neighbors) {
            if (allowedEndpoints.has(neighbor)) continue;
            allowedEndpoints.add(neighbor);
            queue.push({ id: neighbor, distance: current.distance + 1 });
        }
    }

    cy.nodes().not(".mqtt-live, .td-live").forEach((node) => {
        const type = node.data("type");
        if (type !== "file" && type !== "external") return;
        const rawPath = node.data("fullPath");
        const path = graphEndpointId(rawPath === undefined ? node.id() : rawPath);
        const id = graphEndpointId(node.id());
        if (allowedEndpoints.has(id) || allowedEndpoints.has(path)) visibleIds.add(node.id());
    });

    return visibleIds;
}

function graphAbstractionVisibleIdsForFilter(filter) {
    if (!filter) return null;
    if (filter.rootType === "directory") {
        return directoryScopeVisibleNodeIds(filter.rootPath, filter.level);
    }
    return fileScopeVisibleNodeIds(filter.rootPath, filter.level);
}

function rememberGraphAbstractionParent(node) {
    if (!node || !node.id || graphAbstractionOriginalParents.has(node.id())) return;
    const parent = typeof node.parent === "function" ? node.parent() : null;
    const parentId = parent && typeof parent.empty === "function" && !parent.empty() ? parent.id() : null;
    graphAbstractionOriginalParents.set(node.id(), parentId || null);
}

function restoreGraphAbstractionParents() {
    if (!cy || graphAbstractionOriginalParents.size === 0) {
        graphAbstractionOriginalParents.clear();
        return;
    }

    cy.batch(() => {
        for (const [nodeId, parentId] of graphAbstractionOriginalParents.entries()) {
            const node = cy.getElementById(nodeId);
            if (!node || node.empty()) continue;
            if (parentId && cy.getElementById(parentId).empty()) continue;
            try {
                node.move({ parent: parentId || null });
            } catch (_) {
                // ignore
            }
        }
    });
    graphAbstractionOriginalParents.clear();
}

function detachScopedNodesFromHiddenParents(visibleIds) {
    if (!cy || !visibleIds) return;
    cy.nodes().not(".mqtt-live, .td-live").forEach((node) => {
        if (!visibleIds.has(node.id())) return;
        const parent = typeof node.parent === "function" ? node.parent() : null;
        if (!parent || typeof parent.empty !== "function" || parent.empty()) return;
        if (visibleIds.has(parent.id())) return;

        rememberGraphAbstractionParent(node);
        try {
            node.move({ parent: null });
        } catch (_) {
            // ignore
        }
    });
}

function setScopedGraphDisplay(visibleIds) {
    cy.nodes().not(".mqtt-live, .td-live").forEach((node) => {
        node.removeClass("nv-abstraction-root");
        if (visibleIds.has(node.id())) {
            node.show();
        } else {
            node.hide();
        }
    });
    detachScopedNodesFromHiddenParents(visibleIds);
}

function applyGraphAbstractionFilter({ fit = true, reason = "graph-abstraction-filter" } = {}) {
    if (!cy || !graphAbstractionFilter) return false;

    restoreGraphAbstractionParents();
    const visibleIds = graphAbstractionVisibleIdsForFilter(graphAbstractionFilter) || new Set();
    graphAbstractionVisibleNodeIds = visibleIds;

    cy.batch(() => {
        setScopedGraphDisplay(visibleIds);
        const rootNodeId = graphAbstractionFilter.rootNodeId || graphAbstractionFilter.rootPath;
        const rootNode = rootNodeId ? cy.getElementById(rootNodeId) : null;
        if (rootNode && !rootNode.empty() && visibleIds.has(rootNode.id())) {
            rootNode.show();
            rootNode.addClass("nv-abstraction-root");
            try {
                cy.nodes().unselect();
                rootNode.select();
            } catch (_) {
                // ignore
            }
        }
    });

    rebuildVisibleEdges();
    tdGraphLayer?.refresh?.();
    queueRelayout({ fit: Boolean(fit), reason });
    return true;
}

function resetGraphAbstractionFilterState({ restoreParents = true } = {}) {
    graphAbstractionFilter = null;
    graphAbstractionVisibleNodeIds = null;
    if (restoreParents) {
        restoreGraphAbstractionParents();
    } else {
        graphAbstractionOriginalParents.clear();
    }
    try { cy?.nodes?.().removeClass?.("nv-abstraction-root"); } catch (_) { /* ignore */ }
}

function clearGraphAbstractionFilter({ fit = true, relayout = true } = {}) {
    if (!cy) {
        resetGraphAbstractionFilterState({ restoreParents: false });
        return false;
    }

    resetGraphAbstractionFilterState({ restoreParents: true });
    cy.batch(() => {
        cy.elements().not(".mqtt-live, .td-live").removeClass("nv-abstraction-root").show();
    });
    rebuildVisibleEdges();
    tdGraphLayer?.refresh?.();
    if (relayout) queueRelayout({ fit: Boolean(fit), reason: "clear-abstraction-filter" });
    return true;
}

async function ensureGraphDirectoryLevelsLoaded(rootPath = "", level = 0) {
    if (disposed) return;
    const maxLevel = clampGraphAbstractionLevel(level, 0);
    const visited = new Set();

    async function loadDirectory(directoryPath, remainingLevels) {
    if (disposed) return;
        const cleanDir = normalizePath(directoryPath || "");
        if (visited.has(cleanDir)) return;
        visited.add(cleanDir);

        const data = await alive(fetchDirectoryContents(cleanDir, null, null, null));
        if (!Array.isArray(data)) return;

        await alive(renderGraphData(data, cleanDir));
        if (remainingLevels <= 0) return;

        for (const entry of data) {
            if (!entry?.isDirectory || !entry?.name) continue;
            const childPath = normalizePath(cleanDir ? cleanDir + "/" + entry.name : entry.name);
            await alive(loadDirectory(childPath, remainingLevels - 1));
        }
    }

    await alive(loadDirectory(rootPath, maxLevel));
    navigationState.setLastOpenedDirectory(normalizePath(rootPath || ""), "GraphManager");
}

function styleGraphScopeDialogButton(button, variant = "secondary") {
    button.style.cssText = "border:1px solid rgb(203,213,225);background:rgb(255,255,255);color:rgb(15,23,42);border-radius:6px;padding:7px 12px;font:600 12px system-ui,sans-serif;cursor:pointer;min-width:72px;";
    if (variant === "primary") {
        button.style.background = "rgb(37,99,235)";
        button.style.borderColor = "rgb(37,99,235)";
        button.style.color = "rgb(255,255,255)";
    } else if (variant === "danger") {
        button.style.color = "rgb(185,28,28)";
        button.style.borderColor = "rgb(252,165,165)";
    }
}

function showGraphAbstractionDialog({ rootPath = "", rootType = "directory" } = {}) {
    return new Promise((resolve) => {
        cancelDialog?.();
        const existing = root.querySelector("[data-graph-abstraction-dialog]");
        if (existing) existing.remove();

        const overlay = document.createElement("div");
        overlay.dataset.graphAbstractionDialog = "true";
        overlay.style.cssText = "position:fixed;inset:0;z-index:32000;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.34);padding:16px;box-sizing:border-box;";

        const form = document.createElement("form");
        form.style.cssText = "width:min(360px,100%);background:rgb(255,255,255);border:1px solid rgb(203,213,225);border-radius:8px;box-shadow:0 18px 45px rgba(15,23,42,0.22);padding:14px;box-sizing:border-box;color:rgb(15,23,42);font:13px system-ui,sans-serif;";

        const title = document.createElement("div");
        title.textContent = "Graph Scope";
        title.style.cssText = "font-weight:700;font-size:14px;margin:0 0 10px 0;";

        const pathLine = document.createElement("div");
        pathLine.textContent = rootPath || "Notebook";
        pathLine.title = rootPath || "Notebook";
        pathLine.style.cssText = "border:1px solid rgb(226,232,240);background:rgb(248,250,252);border-radius:6px;padding:7px 8px;margin-bottom:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:rgb(51,65,85);";

        const label = document.createElement("label");
        label.textContent = rootType === "directory" ? "Directory levels" : "Link distance";
        label.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;font-weight:600;";

        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = String(GRAPH_ABSTRACTION_MAX_LEVEL);
        input.step = "1";
        input.value = String(graphAbstractionFilter?.rootPath === rootPath && graphAbstractionFilter?.rootType === rootType ? graphAbstractionFilter.level : 1);
        input.style.cssText = "width:84px;border:1px solid rgb(148,163,184);border-radius:6px;padding:6px 8px;font:13px system-ui,sans-serif;";
        label.appendChild(input);

        const footer = document.createElement("div");
        footer.style.cssText = "display:flex;gap:8px;justify-content:flex-end;align-items:center;";

        if (graphAbstractionFilter) {
            const clearButton = document.createElement("button");
            clearButton.type = "button";
            clearButton.textContent = "Clear";
            styleGraphScopeDialogButton(clearButton, "danger");
            clearButton.style.marginRight = "auto";
            clearButton.addEventListener("click", () => finish({ clear: true }));
            footer.appendChild(clearButton);
        }

        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.textContent = "Cancel";
        styleGraphScopeDialogButton(cancelButton);
        cancelButton.addEventListener("click", () => finish(null));

        const applyButton = document.createElement("button");
        applyButton.type = "submit";
        applyButton.textContent = "Apply";
        styleGraphScopeDialogButton(applyButton, "primary");

        footer.appendChild(cancelButton);
        footer.appendChild(applyButton);
        form.appendChild(title);
        form.appendChild(pathLine);
        form.appendChild(label);
        form.appendChild(footer);
        overlay.appendChild(form);
        root.appendChild(overlay);

        let settled = false;
        cancelDialog = () => finish(null);
        function finish(result) {
            if (settled) return;
            settled = true;
            cancelDialog = null;
            clearTimeout(dialogFocusTimer);
            dialogFocusTimer = null;
            window.removeEventListener("keydown", handleKeyDown);
            overlay.remove();
            resolve(result);
        }

        function handleKeyDown(event) {
            if (event.key === "Escape") finish(null);
        }

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const level = clampGraphAbstractionLevel(input.value, 1);
            input.value = String(level);
            finish({ level });
        });

        overlay.addEventListener("pointerdown", (event) => {
            if (event.target === overlay) finish(null);
        });
        window.addEventListener("keydown", handleKeyDown);
        dialogFocusTimer = window.setTimeout(() => {
            try { input.focus(); input.select(); } catch (_) { /* ignore */ }
        }, 0);
    });
}

async function setGraphAbstractionRootFromSelection() {
    if (disposed) return;
    if (!cy) {
        void alertWorkspace("Graph Manager is not ready yet.");
        return false;
    }

    const selectedNode = selectedGraphNodeForScopeAction();
    const selectedPath = selectedPathForGraphRootAction();
    const selectedNodeIsNotebookRoot = selectedNode?.data?.("type") === "directory" &&
        normalizePath(selectedNode?.data?.("fullPath") || "") === "";
    if (!selectedPath && !selectedNodeIsNotebookRoot) {
        void alertWorkspace("Select a file or folder first.");
        return false;
    }

    const rootPath = selectedNodeIsNotebookRoot ? "" : selectedPath;
    const rootType = selectedNodeIsNotebookRoot || selectedPathIsDirectory(rootPath) ? "directory" : "file";
    const rootNodeId = selectedNode?.id?.() || rootPath;
    const result = await alive(showGraphAbstractionDialog({ rootPath, rootType }));
    if (!result) return false;
    if (result.clear) return clearGraphAbstractionFilter({ fit: true, relayout: true });

    const level = clampGraphAbstractionLevel(result.level, 1);
    if (graphAbstractionFilter) clearGraphAbstractionFilter({ fit: false, relayout: false });

    if (rootType === "directory") {
        await alive(ensureGraphDirectoryLevelsLoaded(rootPath, level));
    } else {
        if (cy.getElementById(rootPath).empty()) {
            await alive(ensureDirectoryChainExpanded(dirname(rootPath)));
        }
        await alive(handleLinkDiscovery(rootPath));
    }

    graphAbstractionFilter = {
        rootPath,
        rootType,
        level,
        rootNodeId
    };

    const applied = applyGraphAbstractionFilter({ fit: true, reason: "set-abstraction-filter" });
    const rootNode = cy.getElementById(rootNodeId);
    if (rootNode && !rootNode.empty()) {
        try { cy.center(rootNode); } catch (_) {
        if (disposed) return; /* ignore */ }
    }
    return applied;
}



async function reopenGraphRootFromSelection() {
    if (disposed) return;
    if (!cy) {
        void alertWorkspace("Graph Manager is not ready yet.");
        return false;
    }

    const selectedPath = selectedPathForGraphRootAction();
    if (!selectedPath) {
        void alertWorkspace("Select a file or folder first.");
        return false;
    }

    const nextRoot = directoryRootForSelectedPath(selectedPath);
    if (nextRoot === null) {
        void alertWorkspace("Select a file or folder first.");
        return false;
    }

    currentRootPath = normalizePath(nextRoot);
    navigationState.setLastOpenedDirectory(currentRootPath, "GraphManager");
    await alive(refreshGraphView({ fit: true, reason: "selection-as-root" }));

    const rootNodeId = currentRootPath || "Root";
    const rootNode = cy.getElementById(rootNodeId);
    if (rootNode && !rootNode.empty()) {
        try { cy.nodes().unselect(); rootNode.select(); } catch (_) {
        if (disposed) return; /* ignore */ }
        try { cy.center(rootNode); } catch (_) {
        if (disposed) return; /* ignore */ }
    }

    return true;
}


function setupCtrlDragMoveHandlers() {
    if (!cy) return;
    dragMoveState = {
        active: false,
        sourceId: null,
        sourcePath: null,
        sourceType: null,
        sourceParentId: null,
        sourcePosition: null,
        sourceEntries: [],
        dropTargetId: null,
    };

    onGraph('grab', 'node', (evt) => {
        const original = evt?.originalEvent;
        const moveKey = Boolean(original?.ctrlKey || original?.metaKey);
        if (!moveKey) return;

        const node = evt.target;
        if (!node || node.empty()) return;

        const type = node.data('type');
        if (type !== 'file' && type !== 'directory') return;

        const fullPath = normalizePath(node.data('fullPath') ?? '');
        if (!fullPath) return; // do not move Root / empty

        const nodeEntry = graphSelectionEntryFromNode(node) || { path: fullPath, isDirectory: type === 'directory' };
        const selectedEntries = graphSelectionEntriesFromCy();
        const sourceEntries = node.selected() && selectedEntries.some((entry) => entry.path === nodeEntry.path)
            ? filterNestedGraphSelectionEntries(selectedEntries)
            : [nodeEntry];

        dragMoveState.active = true;
        dragMoveState.sourceId = node.id();
        dragMoveState.sourcePath = fullPath;
        dragMoveState.sourceType = type;
        dragMoveState.sourceEntries = sourceEntries;
        const parent = typeof node.parent === 'function' ? node.parent() : null;
        dragMoveState.sourceParentId = parent && typeof parent.id === 'function' ? parent.id() : null;
        dragMoveState.sourcePosition = typeof node.position === 'function'
            ? { ...node.position() }
            : null;

        cy.batch(() => {
            node.addClass('nv-move-source');
            // When ctrl/meta is held, the user is intending to *remove* the node from its current compound
            // directory. Detach immediately so the source compound doesn't keep resizing while dragging.
            if (dragMoveState.sourceParentId && typeof node.move === 'function') {
                try {
                    node.move({ parent: null });
                } catch (_) {
                    // Fallback: attempt to clear parent data (older Cytoscape builds/plugins).
                    try { node.data('parent', null); } catch (_) { /* ignore */ }
                }
            }
        });
    });

    onGraph('drag', 'node', (evt) => {
        if (!dragMoveState?.active) return;
        const node = evt.target;
        if (!node || node.empty()) return;
        if (node.id() !== dragMoveState.sourceId) return;

        const renderedPos = typeof node.renderedPosition === 'function'
            ? node.renderedPosition()
            : evt?.renderedPosition;

        const excludeIds = new Set();
        if (dragMoveState.sourceParentId) excludeIds.add(dragMoveState.sourceParentId);
        for (const entry of dragMoveState.sourceEntries || []) {
            if (entry.isDirectory && entry.path) excludeIds.add(entry.path);
        }
        if (dragMoveState.sourceType === 'directory' && dragMoveState.sourceId) excludeIds.add(dragMoveState.sourceId);

        const targetDir = findDirectoryAtRenderedPoint(renderedPos, { excludeIds });
        if (!targetDir || targetDir.empty()) {
            // Allow dropping onto the graph root by releasing over empty canvas.
            const sourceParent = dirname(dragMoveState.sourcePath || '');
            if (sourceParent) {
                const rootId = normalizePath(currentRootPath) || 'Root';
                const rootNode = cy.getElementById(rootId);
                if (!rootNode.empty()) {
                    setDropTargetHighlight(rootNode);
                    return;
                }
            }

            setDropTargetHighlight(null);
            return;
        }

        // Avoid suggesting moving into itself/descendant.
        const destinationDir = normalizePath(targetDir.data('fullPath') ?? '');
        const movingDirectoryIntoSelf = (dragMoveState.sourceEntries || []).some((entry) => {
            return entry.isDirectory && isDirectoryMoveIntoSelfOrDescendant({ sourcePath: entry.path, destinationDir });
        });
        if (movingDirectoryIntoSelf) {
            setDropTargetHighlight(null);
            return;
        }

        // If dropping onto the current parent directory, allow but don't emphasize.
        setDropTargetHighlight(targetDir);
    });

    onGraph('free', 'node', async (evt) => {
        const node = evt.target;
        if (!dragMoveState?.active) return;
        if (!node || node.empty()) return;
        if (node.id() !== dragMoveState.sourceId) return;

        node.removeClass('nv-move-source');
        const sourcePath = dragMoveState.sourcePath;
        const sourceType = dragMoveState.sourceType;
        const dropTargetId = dragMoveState.dropTargetId;
        const sourceParentId = dragMoveState.sourceParentId;
        const sourcePosition = dragMoveState.sourcePosition;
        const sourceEntries = dragMoveState.sourceEntries?.length
            ? filterNestedGraphSelectionEntries(dragMoveState.sourceEntries)
            : [{ path: sourcePath, isDirectory: sourceType === 'directory' }];

        dragMoveState.active = false;
        dragMoveState.sourceId = null;
        dragMoveState.sourcePath = null;
        dragMoveState.sourceType = null;
        dragMoveState.sourceParentId = null;
        dragMoveState.sourcePosition = null;
        dragMoveState.sourceEntries = [];
        clearDropTargetHighlight();

        if (!sourcePath) return;
        if (!dropTargetId) {
            // Cancelled move: restore the original compound parent + position.
            try {
                if (sourceParentId && typeof node.move === 'function') node.move({ parent: sourceParentId });
                if (sourcePosition && typeof node.position === 'function') node.position(sourcePosition);
            } catch (_) {
        if (disposed) return; /* ignore */ }
            return;
        }

        const targetNode = cy.getElementById(dropTargetId);
        if (!targetNode || targetNode.empty()) {
            try {
                if (sourceParentId && typeof node.move === 'function') node.move({ parent: sourceParentId });
                if (sourcePosition && typeof node.position === 'function') node.position(sourcePosition);
            } catch (_) {
        if (disposed) return; /* ignore */ }
            return;
        }

        const destinationDir = normalizePath(targetNode.data('fullPath') ?? '');
        const moveErrors = [];
        let movedCount = 0;

        for (const entry of sourceEntries) {
            const entryPath = normalizePath(entry.path || '');
            if (!entryPath) continue;
            const destinationPath = destinationDir ? destinationDir + '/' + basename(entryPath) : basename(entryPath);
            if (!destinationPath || destinationPath === entryPath) continue;

            if (entry.isDirectory && isDirectoryMoveIntoSelfOrDescendant({ sourcePath: entryPath, destinationDir })) {
                moveErrors.push(entryPath + ': cannot move a folder into itself or one of its subfolders');
                continue;
            }

            try {
                await alive(moveFileOrDirectory(entryPath, destinationDir));
                movedCount += 1;
                await alive(maybePromptLinkMoveImpact({ oldPath: entryPath, newPath: destinationPath }));
            } catch (err) {
        if (disposed) return;
                console.error('[GraphManager] Move failed:', err);
                moveErrors.push(entryPath + ': ' + (err?.message || err));
            }
        }

        if (!movedCount) {
            try {
                if (sourceParentId && typeof node.move === 'function') node.move({ parent: sourceParentId });
                if (sourcePosition && typeof node.position === 'function') node.position(sourcePosition);
            } catch (_) {
        if (disposed) return; /* ignore */ }
            if (moveErrors.length) {
                void alertWorkspace('Move failed:' + String.fromCharCode(10) + moveErrors.join(String.fromCharCode(10)));
            }
            return;
        }

        if (moveErrors.length) {
            void alertWorkspace('Some files could not be moved:' + String.fromCharCode(10) + moveErrors.join(String.fromCharCode(10)));
        }

        // Refresh the graph so the moved node appears in the right place.
        try {
            await alive(refreshGraphView({ fit: true, reason: 'move' }));
            if (destinationDir) {
                await alive(ensureDirectoryChainExpanded(destinationDir));
            }
        } catch (err) {
        if (disposed) return;
            console.warn('[GraphManager] Refresh after move failed:', err);
        }

        // Also refresh File Manager if present.
        if (typeof window.refreshFileManager === 'function') {
            try { await alive(window.refreshFileManager(window.currentDirectoryPath || '')); } catch (_) {
        if (disposed) return; /* ignore */ }
        } else {
            document.dispatchEvent(new CustomEvent('refreshFileManager'));
        }
    });
}

function setupPlaceholderRetargetHandlers() {
    if (!cy) return;

    onGraph('grab', 'node[type="placeholder"]', (evt) => {
        const node = evt.target;
        if (!node || node.empty()) return;
        const data = placeholderEdgeDataFromNode(node);
        if (!data) return;
        placeholderRetargetState = {
            active: true,
            nodeId: node.id(),
            edgeData: data,
            selection: graphLinkSelectionFromData(data),
            sourcePosition: typeof node.position === 'function' ? { ...node.position() } : null,
            dropTargetId: null,
        };
        node.addClass('nv-link-endpoint-dragging');
        selectGraphLinkFromData(data);
    });

    onGraph('drag', 'node[type="placeholder"]', (evt) => {
        const state = placeholderRetargetState;
        if (!state?.active) return;
        const node = evt.target;
        if (!node || node.empty() || node.id() !== state.nodeId) return;
        const renderedPos = typeof node.renderedPosition === 'function' ? node.renderedPosition() : evt?.renderedPosition;
        const fileNode = findFileAtRenderedPoint(renderedPos, { excludeIds: new Set([state.nodeId]) });
        setLinkDropTargetHighlight(state, fileNode);
    });

    onGraph('free', 'node[type="placeholder"]', async (evt) => {
        const state = placeholderRetargetState;
        const node = evt.target;
        if (!state?.active || !node || node.empty() || node.id() !== state.nodeId) return;

        placeholderRetargetState = null;
        node.removeClass('nv-link-endpoint-dragging');
        const dropTargetId = state.dropTargetId;
        clearLinkDropTargetHighlight(state);

        if (!dropTargetId) {
            restoreDraggedNodePosition(node, state.sourcePosition);
            return;
        }

        const targetNode = cy.getElementById(dropTargetId);
        const destinationPath = normalizePath(targetNode?.data?.('fullPath') || '');
        if (!destinationPath) {
            restoreDraggedNodePosition(node, state.sourcePosition);
            return;
        }

        try {
            await alive(retargetGraphLinkData(state.edgeData, destinationPath, state.selection));
        } catch (err) {
        if (disposed) return;
            console.error('[GraphManager] Placeholder retarget failed:', err);
            void alertWorkspace(`Could not repair link: ${err?.message || err}`);
            restoreDraggedNodePosition(node, state.sourcePosition);
        }
    });
}

function setupLinkEndpointRetargetHandlers() {
    if (!cy) return;

    onGraph('grab', 'node.nv-link-endpoint-target', (evt) => {
        const state = linkEndpointEditState;
        if (!state?.edgeId) return;
        const node = evt.target;
        if (!node || node.empty() || node.data('type') === 'placeholder') return;
        const edge = cy.getElementById(state.edgeId);
        if (!edge || edge.empty()) return;
        state.draggingNodeId = node.id();
        state.sourcePosition = typeof node.position === 'function' ? { ...node.position() } : null;
        state.edgeData = edge.data();
        node.addClass('nv-link-endpoint-dragging');
    });

    onGraph('drag', 'node.nv-link-endpoint-target', (evt) => {
        const state = linkEndpointEditState;
        if (!state?.draggingNodeId) return;
        const node = evt.target;
        if (!node || node.empty() || node.id() !== state.draggingNodeId) return;
        const renderedPos = typeof node.renderedPosition === 'function' ? node.renderedPosition() : evt?.renderedPosition;
        const excludeIds = new Set([state.draggingNodeId, state.edgeData?.source].filter(Boolean));
        const fileNode = findFileAtRenderedPoint(renderedPos, { excludeIds });
        setLinkDropTargetHighlight(state, fileNode);
    });

    onGraph('free', 'node.nv-link-endpoint-target', async (evt) => {
        const state = linkEndpointEditState;
        const node = evt.target;
        if (!state?.draggingNodeId || !node || node.empty() || node.id() !== state.draggingNodeId) return;

        const dropTargetId = state.dropTargetId;
        const edgeData = state.edgeData;
        const selection = state.selection;
        const sourcePosition = state.sourcePosition;
        node.removeClass('nv-link-endpoint-dragging');
        state.draggingNodeId = null;
        state.sourcePosition = null;
        state.edgeData = null;
        clearLinkDropTargetHighlight(state);
        restoreDraggedNodePosition(node, sourcePosition);

        if (!dropTargetId || dropTargetId === edgeData?.targetPath || dropTargetId === edgeData?.target) return;
        const targetNode = cy.getElementById(dropTargetId);
        const destinationPath = normalizePath(targetNode?.data?.('fullPath') || '');
        if (!destinationPath) return;

        try {
            await alive(retargetGraphLinkData(edgeData, destinationPath, selection));
        } catch (err) {
        if (disposed) return;
            console.error('[GraphManager] Endpoint retarget failed:', err);
            void alertWorkspace(`Could not retarget link: ${err?.message || err}`);
        }
    });
}


function edgeRecordKey(sourcePath, targetPath) {
    return normalizePath(sourcePath) + "->" + normalizePath(targetPath);
}

function rememberLink(sourcePath, targetPath, record = null) {
    const source = normalizePath(sourcePath);
    const target = normalizePath(targetPath);
    if (!source || !target) return;

    let targets = discoveredLinks.get(source);
    if (!targets) {
        targets = new Set();
        discoveredLinks.set(source, targets);
    }
    targets.add(target);

    if (record && typeof record === "object") {
        const key = edgeRecordKey(source, target);
        const records = linkRecordsBySourceTarget.get(key) || [];
        const duplicate = records.some((item) => item.id === record.id);
        if (!duplicate) records.push(record);
        linkRecordsBySourceTarget.set(key, records);
    }
}

function clearLinkRecordsForSource(sourcePath) {
    const source = normalizePath(sourcePath);
    if (!source) return;
    for (const key of [...linkRecordsBySourceTarget.keys()]) {
        if (key.startsWith(source + "->")) linkRecordsBySourceTarget.delete(key);
    }
    discoveredLinks.delete(source);
}


function makePersistedLinkRecord(edge) {
    if (!edge || typeof edge !== "object") return null;
    const hasMetadata = Boolean(
        edge.linkKind ||
        edge.linkProperty ||
        edge.linkText ||
        edge.label ||
        edge.displayText ||
        edge.edgeLabel ||
        (Array.isArray(edge.tags) && edge.tags.length) ||
        (Array.isArray(edge.symbols) && edge.symbols.length)
    );
    if (!hasMetadata) return null;
    const target = normalizePath(edge.target || "");
    const record = {
        id: "persisted:" + normalizePath(edge.source || "") + "->" + target,
        recordIndex: 0,
        sourcePath: normalizePath(edge.source || ""),
        sourceFormat: "persisted",
        linkKind: edge.linkKind || "link",
        linkProperty: edge.linkProperty || "",
        targetRaw: target,
        targetKind: target.startsWith("external:") ? "external" : "internal",
        targetPath: target,
        linkText: edge.linkText || "",
        tags: Array.isArray(edge.tags) ? edge.tags : [],
        symbols: Array.isArray(edge.symbols) ? edge.symbols : [],
        label: edge.label || edge.displayText || "",
        displayText: edge.displayText || edge.label || "",
        edgeLabel: edge.edgeLabel || "",
        editableTarget: false,
        editableText: false,
        editableMetadata: false,
        ranges: {}
    };
    record.edgeLabel = makeEdgeLabel(record);
    return record;
}

function ingestPersistedEdgeData(data) {
    if (!data) return;

    // Current bucket format: [{ source, target }, ...]
    if (Array.isArray(data)) {
        for (const edge of data) {
            if (edge && typeof edge === 'object') {
                rememberLink(edge.source, edge.target, makePersistedLinkRecord(edge));
            }
        }
        return;
    }

    // Backward compatibility with keyed object formats.
    if (typeof data === 'object') {
        for (const [source, rec] of Object.entries(data)) {
            if (!rec || typeof rec !== 'object') continue;
            const outgoing = rec.edgesFrom || rec.sources || [];
            if (Array.isArray(outgoing)) {
                for (const target of outgoing) {
                    rememberLink(source, target);
                }
            }
        }
    }
}

async function hydrateDiscoveredLinksFromBuckets(paths = null, options = {}) {
    if (disposed) return;
    const plan = buildEdgeBucketHydrationPlan(paths, {
        all: options.all === true,
        force: options.force === true,
        loaded: hydratedEdgeBucketSymbols,
        normalizePath,
    });
    const stats = {
        requested: plan.requests.length,
        loaded: 0,
        bytes: 0,
        targeted: plan.targeted,
        targetBucketRequests: plan.requests.filter((request) => request.kind === "target").length,
        sourceBucketRequests: plan.requests.filter((request) => request.kind === "source").length,
    };
    if (!plan.requests.length) return stats;

    const fetches = plan.requests.map(async (request) => {
        try {
            const res = await alive(fetch(request.url));
            hydratedEdgeBucketSymbols.add(request.cacheKey);
            if (!res.ok) return;
            const text = await alive(res.text());
            stats.loaded += 1;
            stats.bytes += text.length;
            if (!text.trim()) return;
            const json = JSON.parse(text);
            ingestPersistedEdgeData(json);
        } catch (err) {
        if (disposed) return;
            console.warn(`[GraphManager] Failed to hydrate ${request.kind} bucket ${request.symbol}:`, err);
        }
    });

    await alive(Promise.all(fetches));
    incrementPerformanceCounter("GraphManager.edgeBucketsRequested", stats.requested);
    incrementPerformanceCounter("GraphManager.edgeTargetBucketsRequested", stats.targetBucketRequests);
    incrementPerformanceCounter("GraphManager.edgeSourceBucketsRequested", stats.sourceBucketRequests);
    incrementPerformanceCounter("GraphManager.edgeBucketsLoaded", stats.loaded);
    incrementPerformanceCounter("GraphManager.edgeBucketBytes", stats.bytes);
    return stats;
}

function isExpandedDirectory(nodeId) {
    const node = cy.getElementById(nodeId);
    if (node.empty()) return false;
    if (node.data('type') !== 'directory') return false;
    return !node.descendants().empty();
}

function resolveVisibleTargetNode(targetPath) {
    // If the target is directly visible, anchor directly to it.
    const directTarget = cy ? cy.getElementById(targetPath) : null;
    if (directTarget && !directTarget.empty() && graphElementIsDisplayed(directTarget)) {
        return targetPath;
    }

    const visibleTarget = getVisibleNodeId(cy, targetPath);
    if (!visibleTarget) return null;

    // Never anchor an edge on an expanded directory.
    // Prefer the closest visible descendant along targetPath.
    if (!isExpandedDirectory(visibleTarget)) return visibleTarget;
    const cleanTarget = normalizePath(targetPath);
    const prefix = `${visibleTarget}/`;
    if (!cleanTarget.startsWith(prefix)) return null;

    const parts = cleanTarget.split('/');
    for (let i = parts.length; i > 0; i--) {
        const candidate = parts.slice(0, i).join('/');
        const node = cy.getElementById(candidate);
        if (!node.empty() && graphElementIsDisplayed(node)) {
            if (node.data("type") !== "directory" || node.descendants().empty()) {
                return candidate;
            }
        }
    }

    return null;
}

function edgeLabelFromRecords(records = []) {
    return [...new Set(records.map((record) => makeEdgeLabel(record)).filter(Boolean))].join(" | ");
}

function explicitLabelFromRecords(records = []) {
    for (const record of records) {
        const label = String(record?.label || "").trim();
        if (label) return label;
    }
    return "";
}

function rebuildVisibleEdges() {
    if (!cy) return;

    clearLinkEndpointEdit();
    const edgeMap = new Map();
    const placeholderNodes = new Map();
    for (const [sourcePath, targets] of discoveredLinks.entries()) {
        if (!graphAbstractionAllowsLinkEndpoint(sourcePath)) continue;
        const visibleSource = getVisibleNodeId(cy, sourcePath);
        if (!visibleSource) continue;

        for (const targetPath of targets) {
            if (!graphAbstractionAllowsLinkEndpoint(targetPath)) continue;
            const visibleTarget = resolveVisibleTargetNode(targetPath);
            if (!visibleTarget) continue;
            if (visibleSource === visibleTarget) continue;

            const key = visibleSource + "->" + visibleTarget;
            const records = [...(linkRecordsBySourceTarget.get(edgeRecordKey(sourcePath, targetPath)) || [])];
            const existing = edgeMap.get(key);
            if (existing) {
                existing.data.linkRecords.push(...records);
                existing.data.occurrenceCount = existing.data.linkRecords.length;
                existing.data.edgeLabel = edgeLabelFromRecords(existing.data.linkRecords);
                existing.data.label = explicitLabelFromRecords(existing.data.linkRecords);
                continue;
            }

            const edgeLabel = edgeLabelFromRecords(records);
            const primary = records[0] || null;
            edgeMap.set(key, {
                group: "edges",
                data: {
                    id: "edge-" + visibleSource + "-" + visibleTarget,
                    source: visibleSource,
                    target: visibleTarget,
                    sourcePath,
                    targetPath,
                    linkRecords: records,
                    occurrenceCount: records.length,
                    edgeLabel,
                    linkKind: primary?.linkKind || "link",
                    linkProperty: primary?.linkProperty || "",
                    linkText: primary?.linkText || "",
                    targetKind: primary?.targetKind || (String(targetPath).startsWith("external:") ? "external" : "internal"),
                    tags: primary?.tags || [],
                    symbols: primary?.symbols || [],
                    label: primary?.label || "",
                    displayText: primary?.displayText || primary?.label || ""
                }
            });
        }
    }


    for (const [sourcePath, targets] of brokenLinksBySource.entries()) {
        if (!graphAbstractionAllowsLinkEndpoint(sourcePath)) continue;
        const visibleSource = getVisibleNodeId(cy, sourcePath);
        if (!visibleSource) continue;

        for (const targetPath of targets) {
            if (!graphAbstractionAllowsLinkEndpoint(targetPath)) continue;
            const records = [...(brokenLinkRecordsBySourceTarget.get(edgeRecordKey(sourcePath, targetPath)) || [])];
            const placeholderRecords = records.length ? records : [null];
            placeholderRecords.forEach((record, index) => {
                const recordIndex = record?.recordIndex ?? index;
                const placeholderId = brokenPlaceholderId(sourcePath, targetPath, recordIndex);
                const edgeId = "broken-edge-" + visibleSource + "-" + placeholderId;
                const linkRecords = record ? [record] : [];
                const edgeLabel = edgeLabelFromRecords(linkRecords) || "broken";
                const primary = record || null;

                placeholderNodes.set(placeholderId, {
                    group: "nodes",
                    classes: "nv-broken-placeholder",
                    data: {
                        id: placeholderId,
                        label: "",
                        type: "placeholder",
                        sourcePath,
                        sourceId: visibleSource,
                        targetPath,
                        brokenTargetPath: targetPath,
                        linkRecords,
                        occurrenceIndex: 0,
                        occurrenceCount: linkRecords.length,
                        edgeId,
                        edgeLabel,
                        linkKind: primary?.linkKind || "link",
                        linkProperty: primary?.linkProperty || "",
                        linkText: primary?.linkText || "",
                        labelText: primary?.label || "",
                        displayText: primary?.displayText || primary?.label || ""
                    }
                });

                edgeMap.set("broken:" + visibleSource + "->" + placeholderId, {
                    group: "edges",
                    classes: "nv-broken-link-edge",
                    data: {
                        id: edgeId,
                        source: visibleSource,
                        target: placeholderId,
                        sourcePath,
                        targetPath,
                        brokenTargetPath: targetPath,
                        targetKind: "placeholder",
                        linkRecords,
                        occurrenceCount: linkRecords.length,
                        edgeLabel,
                        linkKind: primary?.linkKind || "link",
                        linkProperty: primary?.linkProperty || "",
                        linkText: primary?.linkText || "",
                        tags: primary?.tags || [],
                        symbols: primary?.symbols || [],
                        label: primary?.label || "",
                        displayText: primary?.displayText || primary?.label || ""
                    }
                });
            });
        }
    }

    cy.batch(() => {
        cy.edges().not(".mqtt-live, .td-live").remove();
        cy.nodes('node[type="placeholder"]').remove();
        if (placeholderNodes.size > 0) {
            cy.add([...placeholderNodes.values()]);
        }
        if (edgeMap.size > 0) {
            cy.add([...edgeMap.values()]);
        }
    });
    applyExternalLinkedFilesVisibility();
}


function buildGraphLayoutOptions({ fit = true } = {}) {
    // Use fcose for better compound-node packing and reduced wasted space.
    // First run uses random initialization for fast, non-overlapping placement.
    // Subsequent runs use proof quality + deterministic initialization (randomize: false)
    // so relayouts (expand/collapse) are stable and labels are considered.
    const proof = layoutHasInitialized === true;
    const hasFcose = typeof cytoscape === 'function' && !!cytoscape('layout', 'fcose');
    if (!hasFcose) {
        // Fallback (should be rare): keep cose but still disable animation and fit.
        return {
            name: 'cose',
            fit: Boolean(fit),
            padding: 14,
            animate: false,
        };
    }

    return {
        name: 'fcose',
        fit: Boolean(fit),
        padding: 14,
        animate: false,
        quality: proof ? 'proof' : 'default',
        randomize: proof ? false : true,
        nodeDimensionsIncludeLabels: proof ? true : false,
        packComponents: true,
        tile: true,
        tilingPaddingVertical: 12,
        tilingPaddingHorizontal: 12,

        // Compact but readable spacing.
        nodeSeparation: 40,
        idealEdgeLength: () => 80,
        nodeRepulsion: () => 4200,
        edgeElasticity: () => 0.35,
        nestingFactor: 0.45,

        // Pull components together to minimize empty space; keep compounds readable.
        gravity: 0.55,
        gravityCompound: 1.2,
        gravityRangeCompound: 1.25,
        gravityRange: 2.2,

        // Reasonable iteration cap for medium graphs.
        numIter: proof ? 1600 : 1000,
    };
}

function queueRelayout({ fit = true, reason = 'update' } = {}) {
    if (disposed || !cy) return;
    layoutPendingFit = layoutPendingFit || Boolean(fit);
    if (reason) layoutPendingReasons.add(String(reason));
    if (!isVisible() || layoutDebounceTimer) return;

    layoutDebounceTimer = window.setTimeout(() => {
        layoutDebounceTimer = null;
        const doFit = layoutPendingFit;
        const reasons = [...layoutPendingReasons.values()];
        layoutPendingFit = false;
        layoutPendingReasons.clear();
        runRelayout({ fit: doFit, reasons });
    }, 60);
}

function runRelayout({ fit = true, reasons = [] } = {}) {
    if (disposed || !cy) return;
    if (!isVisible()) { queueRelayout({ fit, reason: reasons.join(",") }); return; }
    const perf = createPerformanceOperation("GraphManager layout", { fit, reasons });
    try {
        cy.resize();
    } catch (_) {
        // ignore
    }

    if (activeLayout && typeof activeLayout.stop === 'function') {
        try { activeLayout.stop(); } catch (_) { /* ignore */ }
    }

    const opts = buildGraphLayoutOptions({ fit });
    if (reasons.length > 0) {
        console.debug('[GraphManager] relayout', reasons.join(', '), opts.quality, opts.randomize ? '(random)' : '(stable)');
    }

    activeLayout = cy.layout(opts);
    activeLayout.one('layoutstop', () => {
        if (disposed || suspended) return;
        layoutHasInitialized = true;
        if (fit) {
            try { cy.fit(undefined, opts.padding || 14); } catch (_) { /* ignore */ }
        }
        activeLayout = null;
        perf.end({ success: true, quality: opts.quality, randomize: opts.randomize, numIter: opts.numIter });
    });
    activeLayout.run();
}

async function scanGraphFileForLinkRecords(sourcePath) {
    if (disposed) return;
    const cleanSource = normalizePath(sourcePath);
    if (!activeGraphLinkScanCache) return scanFileForLinkRecords(cleanSource, { signal: lifetime.signal });
    if (activeGraphLinkScanCache.has(cleanSource)) return activeGraphLinkScanCache.get(cleanSource);
    const scanPromise = scanFileForLinkRecords(cleanSource, { signal: lifetime.signal });
    activeGraphLinkScanCache.set(cleanSource, scanPromise);
    const records = await alive(scanPromise);
    activeGraphLinkScanCache.set(cleanSource, records);
    return records;
}

async function persistGraphEdge(edgeData) {
    if (disposed) return;
    if (!edgeData?.source || !edgeData?.target) return;
    if (activeGraphEdgePersistenceBatch) {
        activeGraphEdgePersistenceBatch.push(edgeData);
        activeGraphRenderPerf?.count("edgeSaveQueued");
        incrementPerformanceCounter("GraphManager.edgeSaveQueued");
        return;
    }
    activeGraphRenderPerf?.count("edgeSaveRequests");
    incrementPerformanceCounter("GraphManager.edgeSaveRequests");
    await alive(saveFoundEdge(edgeData));
}

async function flushGraphEdgePersistenceBatch() {
    if (disposed) return;
    const batch = activeGraphEdgePersistenceBatch;
    if (!batch?.length) return;
    activeGraphEdgePersistenceBatch = [];
    activeGraphRenderPerf?.count("edgeSaveRequests");
    activeGraphRenderPerf?.count("edgeSaveBatchRequests");
    activeGraphRenderPerf?.count("edgeSaveEdges", batch.length);
    incrementPerformanceCounter("GraphManager.edgeSaveRequests");
    incrementPerformanceCounter("GraphManager.edgeSaveBatchRequests");
    incrementPerformanceCounter("GraphManager.edgeSaveEdges", batch.length);
    await alive(saveFoundEdgesBatch(batch));
}


async function notebookAssetExists(relativePath) {
    if (disposed) return;
    const cleanPath = normalizePath(relativePath || "");
    if (!cleanPath) return false;

    if (activeGraphRenderExistenceCache?.has(cleanPath)) {
        return Boolean(await alive(activeGraphRenderExistenceCache.get(cleanPath)));
    }

    const existencePromise = (async () => {
        activeGraphRenderPerf?.count("existenceRequests");
        incrementPerformanceCounter("GraphManager.existenceRequests");
        const url = toNotebookAssetUrl(cleanPath);
        try {
            const headRes = await alive(fetch(url, { method: "HEAD", cache: "no-store" }));
            if (headRes.ok) return true;
            // Some servers may not support HEAD; fall back to GET without reading body.
            if (headRes.status === 405 || headRes.status === 501) {
                const getRes = await alive(fetch(url, { method: "GET", cache: "no-store" }));
                return getRes.ok;
            }
            return false;
        } catch (_) {
        if (disposed) return;
            return false;
        }
    })();

    activeGraphRenderExistenceCache?.set(cleanPath, existencePromise);
    const exists = await alive(existencePromise);
    activeGraphRenderExistenceCache?.set(cleanPath, exists);
    return exists;
}

function rememberBrokenLink(sourcePath, targetPath, record = null) {
    const source = normalizePath(sourcePath);
    const target = normalizePath(targetPath);
    if (!source || !target) return;

    let targets = brokenLinksBySource.get(source);
    if (!targets) {
        targets = new Set();
        brokenLinksBySource.set(source, targets);
    }
    targets.add(target);

    if (record && typeof record === "object") {
        const key = edgeRecordKey(source, target);
        const records = brokenLinkRecordsBySourceTarget.get(key) || [];
        const duplicate = records.some((item) => item.id === record.id && item.recordIndex === record.recordIndex);
        if (!duplicate) records.push(makeBrokenPlaceholderRecord(record, target));
        brokenLinkRecordsBySourceTarget.set(key, records);
    }
}

function clearBrokenLinksForSource(sourcePath) {
    const source = normalizePath(sourcePath);
    if (!source) return;
    brokenLinksBySource.delete(source);
    for (const key of [...brokenLinkRecordsBySourceTarget.keys()]) {
        if (key.startsWith(source + "->")) brokenLinkRecordsBySourceTarget.delete(key);
    }
    const node = cy?.getElementById(source);
    if (node && !node.empty()) {
        node.data('brokenLinkCount', 0);
        node.data('hasBrokenLinks', 0);
    }
}

function applyBrokenLinkBadge(sourcePath) {
    const source = normalizePath(sourcePath);
    if (!source) return;
    const node = cy?.getElementById(source);
    if (!node || node.empty()) return;
    const brokenSet = brokenLinksBySource.get(source);
    const count = brokenSet ? brokenSet.size : 0;
    node.data('brokenLinkCount', count);
    node.data('hasBrokenLinks', count > 0 ? 1 : 0);
}


function escapeHtml(value = "") {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function renderGraphLinkInspector(selection) {
    if (!linkInspectorElem) return;
    const record = selection?.record || null;
    if (!record) {
        linkInspectorElem.style.display = "none";
        linkInspectorElem.innerHTML = "";
        return;
    }

    linkInspectorElem.style.display = "block";
    const countText = selection.occurrenceCount > 1 ? " (" + selection.occurrenceCount + " links)" : "";
    const isPlaceholder = record.targetKind === "placeholder" || record.isBrokenLink === true;
    const targetLabel = record.targetKind === "external" ? record.targetRaw : (record.targetPath || record.targetRaw);
    const guidance = isPlaceholder
        ? "Broken link: drag the blank red placeholder onto the file that should become this link target."
        : (typeof window.showGraphLinkInFileView === "function" ? "Shown in File Viewer" : "Open File View to inspect and edit this link");
    linkInspectorElem.innerHTML = "<div style=\"font-weight:700;margin-bottom:4px;\">" + escapeHtml(summarizeLinkRecord(record)) + escapeHtml(countText) + "</div>" +
        "<div style=\"color:#475569;margin-bottom:6px;\">" + escapeHtml(record.sourcePath) + " -> " + escapeHtml(targetLabel) + "</div>" +
        "<div style=\"color:#64748b;\">" + escapeHtml(guidance) + "</div>";
}

function parseCssPixelValue(value) {
    const n = Number.parseFloat(String(value || "").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function getGraphViewportSurface(container) {
    return container?.closest?.("[data-graph-manager-surface]") || container?.parentElement || null;
}

function getGraphPanelContent(container) {
    return container?.closest?.(".panel-content") || null;
}

function getGraphZoomLayer(container) {
    return container?.closest?.(".nv-panel-zoom-layer") || null;
}

function isGraphViewportEvent(container, event) {
    const panelContent = getGraphPanelContent(container);
    const graphPanel = container?.closest?.(".panel");
    const eventPanel = event?.detail?.panel || null;
    if (!eventPanel) return true;

    return eventPanel === panelContent ||
        eventPanel === graphPanel ||
        eventPanel.contains?.(container) ||
        panelContent?.contains?.(eventPanel) ||
        graphPanel?.contains?.(eventPanel);
}

function getGraphExpandedSurfaceSize(container) {
    const surface = getGraphViewportSurface(container);
    const layer = getGraphZoomLayer(container);
    const panelContent = getGraphPanelContent(container);
    const source = layer || surface || container;
    const styles = source ? window.getComputedStyle(source) : null;

    const contentWidth = parseCssPixelValue(styles?.getPropertyValue("--nv-panel-content-width"));
    const contentHeight = parseCssPixelValue(styles?.getPropertyValue("--nv-panel-content-height"));
    const visibleWidth = parseCssPixelValue(styles?.getPropertyValue("--nv-panel-visible-width"));
    const visibleHeight = parseCssPixelValue(styles?.getPropertyValue("--nv-panel-visible-height"));
    const layerWidth = layer ? Math.max(parseCssPixelValue(layer.style.width), layer.clientWidth || 0) : 0;
    const layerHeight = layer ? Math.max(parseCssPixelValue(layer.style.height), layer.clientHeight || 0) : 0;
    const surfaceParent = surface?.parentElement || null;
    const parentWidth = surfaceParent?.clientWidth || panelContent?.clientWidth || container?.clientWidth || 0;
    const parentHeight = surfaceParent?.clientHeight || panelContent?.clientHeight || container?.clientHeight || 0;

    return {
        width: Math.max(1, Math.ceil(contentWidth), Math.ceil(visibleWidth), Math.ceil(layerWidth), Math.ceil(parentWidth)),
        height: Math.max(1, Math.ceil(contentHeight), Math.ceil(visibleHeight), Math.ceil(layerHeight), Math.ceil(parentHeight)),
    };
}

function getGraphSurfaceReservedHeight(surface) {
    const manager = surface?.closest?.(".graph-manager");
    if (!manager?.children?.length) return 0;

    return Array.from(manager.children).reduce((total, child) => {
        if (child === surface) return total;
        const styles = window.getComputedStyle(child);
        if (styles.display === "none" || styles.position === "absolute" || styles.position === "fixed") return total;
        return total + (child.offsetHeight || 0);
    }, 0);
}

function applyGraphViewportSize(targetContainer = container) {
    const container = targetContainer;
    if (!isVisible()) return;
    if (!container) return;

    const surface = getGraphViewportSurface(container);
    const layer = getGraphZoomLayer(container);

    if (surface) {
        surface.style.minWidth = "0";
        surface.style.minHeight = "0";
        surface.style.boxSizing = "border-box";
    }

    if (layer) {
        const size = getGraphExpandedSurfaceSize(container);
        if (surface) {
            surface.style.width = size.width + "px";
            surface.style.height = Math.max(1, size.height - getGraphSurfaceReservedHeight(surface)) + "px";
        }
        container.style.width = "100%";
        container.style.height = "100%";
        container.style.minWidth = "100%";
        container.style.minHeight = "100%";
    } else {
        if (surface) {
            surface.style.width = "100%";
            surface.style.height = "";
        }
        container.style.width = "100%";
        container.style.height = "100%";
        container.style.minWidth = "0";
        container.style.minHeight = "0";
    }

    try { cy?.resize?.(); } catch (_) { /* ignore */ }
}

function scheduleGraphViewportResize(targetContainer = container, options = {}) {
    const container = targetContainer;
    if (!isVisible()) return;
    graphViewportResizeShouldFit = graphViewportResizeShouldFit || Boolean(options?.fit);
    if (graphViewportResizeFrame) return;

    graphViewportResizeFrame = window.requestAnimationFrame(() => {
        graphViewportResizeFrame = 0;
        const doFit = graphViewportResizeShouldFit;
        graphViewportResizeShouldFit = false;
        applyGraphViewportSize(container);
        if (doFit && cy && !activeLayout) {
            try { cy.fit(undefined, 14); } catch (_) { /* ignore */ }
        }
    });
}

function bindGraphViewportSizing(container) {
    if (!container) return;
    if (graphViewportEventCleanup) {
        graphViewportEventCleanup();
        graphViewportEventCleanup = null;
    }

    const panelContent = getGraphPanelContent(container);
    const handleBoundsChanged = (event) => {
        if (!isGraphViewportEvent(container, event)) return;
        scheduleGraphViewportResize(container);
    };
    const handleZoomPanUpdated = (event) => {
        if (event?.detail?.mode === "semantic") return;
        if (!isGraphViewportEvent(container, event)) return;
        scheduleGraphViewportResize(container);
    };

    panelContent?.addEventListener?.("nv-panel-content-bounds-changed", handleBoundsChanged);
    window.addEventListener("nv-panel-zoom-pan-updated", handleZoomPanUpdated);

    graphViewportEventCleanup = () => {
        panelContent?.removeEventListener?.("nv-panel-content-bounds-changed", handleBoundsChanged);
        window.removeEventListener("nv-panel-zoom-pan-updated", handleZoomPanUpdated);
        if (graphViewportResizeFrame) {
            window.cancelAnimationFrame(graphViewportResizeFrame);
            graphViewportResizeFrame = 0;
        }
        graphViewportResizeShouldFit = false;
    };

    applyGraphViewportSize(container);
}

function bindGraphManagerLayerControls(container) {
    const controlsEl = container || null;
    mqttGraphLayer?.setControlsElement?.(controlsEl);
    tdGraphLayer?.setControlsElement?.(controlsEl);
}

async function initGraphView({ rootPath = "" } = {}) {
    if (disposed) return;
    const perf = createPerformanceOperation("GraphManager init", { rootPath });
    currentRootPath = normalizePath(rootPath);
    resetGraphAbstractionFilterState({ restoreParents: false });
    navigationState.setLastOpenedDirectory(currentRootPath, "GraphManager");
    discoveredLinks.clear();
    linkRecordsBySourceTarget.clear();
    brokenLinksBySource.clear();
    brokenLinkRecordsBySourceTarget.clear();
    hydratedEdgeBucketSymbols.clear();
    linkInspectorElem = linkInspector;
    renderGraphLinkInspector(null);
    const edgeStyleOverrides = await alive(loadEdgeStyleOverrides());
    perf.mark("edge-styles");
    bindDirectoryAppearanceEvents();

    cy?.container()?.__nvGraphSemanticZoom?.();
    container?.__nvGraphSemanticZoom?.();
    cy = cytoscape({
        container: container,
        boxSelectionEnabled: false,
        selectionType: 'additive',
        style: [
            {
                selector: 'node',
                style: {
                    'label': 'data(label)',
                    'text-valign': 'center',
                    'color': '#333',
                    'background-color': '#0078d7',
                    'font-size': '10px',
                    'text-wrap': 'wrap',
                    'text-max-width': 110,
                    'z-index': 10
                }
            },
            {
                selector: 'node[type="directory"]',
                style: {
                    'background-color': 'data(directoryColor)',
                    'background-opacity': 'data(directoryFillOpacity)',
                    'shape': 'rectangle',
                    // Keep unexpanded directories compact while allowing expanded ones
                    // to size naturally around their children.
                    'min-width': 64,
                    'min-height': 64,
                    'border-width': 1,
                    'border-color': 'data(directoryBorderColor)',
                    'border-opacity': 'data(directoryBorderOpacity)'
                }
            },
            {
                selector: 'node[type="directory"]:childless',
                style: {
                    'width': 64,
                    'height': 64
                }
            },
            {
                selector: 'node[type="directory"][hasDirectoryImage = 1]',
                style: {
                    'background-image': 'data(directoryImageUrl)',
                    'background-fit': 'contain',
                    'background-position-x': '50%',
                    'background-position-y': '50%',
                    'background-repeat': 'no-repeat',
                    'background-opacity': 'data(directoryFillOpacity)',
                    'background-image-opacity': 1,
                    'border-width': 1,
                    'border-color': 'data(directoryBorderColor)',
                    'border-opacity': 'data(directoryBorderOpacity)'
                }
            },
            {
                selector: ':parent',
                style: {
                    'background-opacity': 'data(directoryFillOpacity)',
                    'background-color': 'data(directoryFillColor)',
                    'border-color': 'data(directoryExpandedBorderColor)',
                    'border-opacity': 'data(directoryExpandedBorderOpacity)',
                    'border-width': 3,
                    'text-valign': 'top',
                    'text-halign': 'center',
                    // Keep expanded directories visually nested instead of flush with the parent border.
                    'padding': EXPANDED_DIRECTORY_PARENT_MARGIN,
                    'text-margin-y': 4,
                    'compound-sizing-wrt-labels': 'include'
                }
            },
            {
                // Ensure directory preview stays visible even when it has children (compound node).
                selector: 'node[type="directory"][hasDirectoryImage = 1]:parent',
                style: {
                    'background-image': 'data(directoryImageUrl)',
                    'background-fit': 'contain',
                    'background-position-x': '50%',
                    'background-position-y': '50%',
                    'background-repeat': 'no-repeat',
                    'background-opacity': 'data(directoryFillOpacity)',
                    'background-image-opacity': 0.75
                }
            },
            {
                selector: 'node[type="directory"].nv-drop-target',
                style: {
                    'background-color': '#ffe79a',
                    'background-opacity': 0.32,
                    'border-color': '#fff1bf',
                    'border-width': 3
                }
            },
            {
                selector: 'node.nv-move-source',
                style: {
                    'border-color': '#0a84ff',
                    'border-width': 3,
                    'overlay-color': '#0a84ff',
                    'overlay-opacity': 0.08
                }
            },
            {
                selector: 'node:selected',
                style: {
                    'overlay-color': '#ffffff',
                    'overlay-opacity': 0.48,
                    'overlay-padding': 8,
                    'overlay-shape': 'ellipse',
                    'underlay-color': '#86efac',
                    'underlay-opacity': 0.95,
                    'underlay-padding': 12,
                    'underlay-shape': 'ellipse',
                    'border-color': '#86efac',
                    'border-width': 3,
                    'z-index': 40
                }
            },
            {
                selector: 'node[type="directory"]:selected',
                style: {
                    'overlay-shape': 'rectangle',
                    'underlay-shape': 'rectangle'
                }
            },
            {
                selector: 'node[type="external"]',
                style: {
                    'shape': 'diamond',
                    'width': 80,
                    'height': 80,
                    'background-color': '#4dd0e1',
                    'border-color': '#00838f',
                    'border-width': 2,
                    'label': 'data(label)',
                    'color': '#0b1021',
                    'font-weight': 'bold',
                    'text-valign': 'center',
                    'text-halign': 'center',
                    'text-outline-width': 2,
                    'text-outline-color': '#e0f7fa'
                }
            },
            {
                selector: 'node[type="file"]',
                style: {
                    'width': 72,
                    'height': 72,
                    'shape': 'ellipse',
                    'background-color': '#e1e7ef',
                    'border-width': 1,
                    'border-color': '#9aa7b8',
                    'text-valign': 'bottom',
                    'text-halign': 'center',
                    'text-margin-y': 6,
                    'padding': 4
                }
            },
            {
                selector: 'node[type="file"][hasPreview = 1]',
                style: {
                    'background-image': 'data(previewUrl)',
                    'background-fit': 'cover',
                    'background-position-x': '50%',
                    'background-position-y': '50%',
                    'background-repeat': 'no-repeat',
                    'background-opacity': 1,
                    'border-color': '#5a708c'
                }
            },
            {
                selector: 'node[type="file"][hasBrokenLinks = 1]',
                style: {
                    'border-color': '#d32f2f',
                    'border-width': 3,
                    'background-color': '#ffeaea',
                    'shadow-blur': 12,
                    'shadow-color': '#d32f2f',
                    'shadow-opacity': 0.75,
                    'shadow-offset-x': 0,
                    'shadow-offset-y': 0,
                    // Overlay warning badge without losing file preview/background.
                    'background-image': ['data(previewUrl)', BROKEN_LINK_BADGE_URL],
                    'background-fit': ['cover', 'contain'],
                    'background-clip': ['node', 'none'],
                    'background-repeat': ['no-repeat', 'no-repeat'],
                    'background-position-x': ['50%', '90%'],
                    'background-position-y': ['50%', '10%'],
                    'background-width': ['100%', '18px'],
                    'background-height': ['100%', '18px']
                }
            },
            {
                selector: 'node[type="placeholder"]',
                style: {
                    'width': 34,
                    'height': 34,
                    'shape': 'ellipse',
                    'background-color': '#ffffff',
                    'background-opacity': 0,
                    'border-color': '#d32f2f',
                    'border-style': 'dashed',
                    'border-width': 3,
                    'label': '',
                    'overlay-color': '#d32f2f',
                    'overlay-opacity': 0.08,
                    'z-index': 35
                }
            },
            {
                selector: 'node[type="placeholder"]:selected',
                style: {
                    'background-opacity': 0.15,
                    'background-color': '#ffebee',
                    'border-width': 4,
                    'underlay-color': '#d32f2f',
                    'underlay-opacity': 0.36,
                    'underlay-padding': 8
                }
            },
            {
                selector: 'node.nv-link-drop-target',
                style: {
                    'border-color': '#d32f2f',
                    'border-width': 4,
                    'overlay-color': '#d32f2f',
                    'overlay-opacity': 0.16,
                    'z-index': 45
                }
            },
            {
                selector: 'node.nv-link-endpoint-source, node.nv-link-endpoint-target',
                style: {
                    'border-color': '#2563eb',
                    'border-width': 4,
                    'underlay-color': '#2563eb',
                    'underlay-opacity': 0.22,
                    'underlay-padding': 8,
                    'z-index': 44
                }
            },
            {
                selector: 'node.nv-link-endpoint-target',
                style: {
                    'border-style': 'dashed'
                }
            },
            {
                selector: "node.nv-abstraction-root",
                style: {
                    "border-width": 4,
                    "border-color": "rgb(15,23,42)",
                    "underlay-color": "rgb(245,158,11)",
                    "underlay-opacity": 0.24,
                    "underlay-padding": 10,
                    "z-index": 50
                }
            },
            {
                selector: "edge",
                style: {
                    'width': 2,
                    'line-color': '#adadad',
                    'target-arrow-shape': 'triangle',
                    'target-arrow-color': '#adadad',
                    'curve-style': 'unbundled-bezier',
                    'control-point-distances': [20, -20],
                    'control-point-weights': [0.25, 0.75],
                    'opacity': 0.8,
                    'arrow-scale': 1.2,
                    'label': 'data(edgeLabel)',
                    'font-size': 10,
                    'font-weight': 600,
                    'color': '#253045',
                    'text-rotation': 'autorotate',
                    'text-background-color': '#ffffff',
                    'text-background-opacity': 0.86,
                    'text-background-padding': 2,
                    'text-margin-y': -8,
                    ...(edgeStyleOverrides || {})
                }
            },
            {
                selector: 'edge.nv-selected-link',
                style: {
                    'width': 4,
                    'line-color': '#2563eb',
                    'target-arrow-color': '#2563eb',
                    'opacity': 1,
                    'z-index': 30
                }
            },
            {
                selector: 'edge.nv-broken-link-edge',
                style: {
                    'line-color': '#d32f2f',
                    'target-arrow-color': '#d32f2f',
                    'line-style': 'dashed',
                    'width': 3,
                    'opacity': 0.95,
                    'label': 'data(edgeLabel)',
                    'color': '#991b1b',
                    'text-outline-color': '#ffffff',
                    'text-outline-width': 2
                }
            },
            ...MQTT_GRAPH_STYLE,
            ...THING_DESCRIPTION_GRAPH_STYLE
        ],
        layout: { name: 'preset' }
    });

    installGraphSemanticZoom(container, cy);
    if (!isVisible()) { cy.startBatch(); heldBatch = true; }
    bindGraphViewportSizing(container);
    bindExternalFileDropOnGraphContainer(container);

    // Keep Cytoscape renderer in sync with available panel space.
    if (container && typeof ResizeObserver !== "undefined") {
        try {
            if (container.__nvGraphResizeObserver) {
                container.__nvGraphResizeObserver.disconnect();
            }
            const ro = new ResizeObserver(() => {
                if (!cy) return;
                scheduleGraphViewportResize(container);
            });
            [container, getGraphViewportSurface(container), getGraphPanelContent(container)]
                .filter(Boolean)
                .forEach((element) => ro.observe(element));
            resizeObserver = ro;
            container.__nvGraphResizeObserver = ro;
        } catch (err) {
        if (disposed) return;
            console.warn("[GraphManager] ResizeObserver setup failed:", err);
        }
    }

    container.__nvResourceDragCleanup?.();
    const releaseResourceDrag = installGraphResourceDrag(cy, getGraphViewportSurface(container) || container);
    container.__nvResourceDragCleanup = releaseResourceDrag;


    onGraph('tap', 'node', (evt) => {
        const node = evt.target;
        const nodeType = node.data('type');
        if (nodeType === 'placeholder') {
            const data = placeholderEdgeDataFromNode(node);
            if (data) selectGraphLinkFromData(data);
            return;
        }

        const path = node.data('fullPath');
        const selectedIsDirectory = nodeType === 'directory';
        const isSelectionModifier = Boolean(evt?.originalEvent?.ctrlKey || evt?.originalEvent?.metaKey);

        if (path !== undefined && (nodeType === 'file' || nodeType === 'directory')) {
            navigationState.setLastInfoPanelType("GraphManager");
            navigationState.setLastFileSelectionPanelType?.("GraphManager");

            if (isSelectionModifier) {
                toggleGraphNodeFileSelection(node);
                return;
            }

            selectSingleGraphNodeFile(node);
            if (activeGraphManager() === instance) requestNodevisionFileSelection(path, {
                isDirectory: selectedIsDirectory,
                onSelected: (selectedPath) => {
                    if (selectedIsDirectory) {
                        navigationState.setLastOpenedDirectory(selectedPath, "GraphManager");
                    }
                },
            });
        }
        if (nodeType === 'external' && node.data('url')) {
            window.selectedExternalUrl = node.data('url');
        }
    });

    onGraph("tap", "edge", (evt) => {
        const edge = evt.target;
        cy.edges().removeClass("nv-selected-link");
        edge.addClass("nv-selected-link");
        if (evt?.originalEvent?.shiftKey) {
            enableLinkEndpointEdit(edge);
            return;
        }
        clearLinkEndpointEdit();
        const selection = buildSelectedGraphLink(edge.data(), 0);
        setSelectedGraphLink(selection);
        renderGraphLinkInspector(selection);
    });

    onGraph("tap", (evt) => {
        if (evt.target !== cy) return;
        publishGraphSelectedFileEntries([]);
        applyGraphSelectedFileEntries([]);
        cy.edges().removeClass("nv-selected-link");
        clearLinkEndpointEdit();
        setSelectedGraphLink(null);
        renderGraphLinkInspector(null);
    });

    onGraph('dblclick', 'node', async (evt) => {
        const node = evt.target;
        if (node.data('type') === 'directory') {
            await alive(enqueue(() => toggleCompoundDirectory(node)));
            navigationState.setLastOpenedDirectory(node.data('fullPath') || "", "GraphManager");
        }
    });


    onGraph("drag", "node[type=\"directory\"]", (evt) => {
        if (dragMoveState?.active) return;
        scheduleExpandedDirectoryCollisionResolution(evt.target);
    });

    onGraph("free", "node[type=\"directory\"]", (evt) => {
        if (dragMoveState?.active) return;
        resolveExpandedDirectoryCollisions(evt.target);
    });

    setupCtrlDragMoveHandlers();
    setupPlaceholderRetargetHandlers();
    setupLinkEndpointRetargetHandlers();

    mqttGraphLayer?.cleanup?.();
    tdGraphLayer?.cleanup?.();

    const layerControlsEl = null;
    mqttGraphLayer = attachMqttGraphLayer({
        cy,
        controlsEl: layerControlsEl,
        inspectorEl: mqttInspector,
        relayout: queueRelayout,
        isVisible,
    });

    tdGraphLayer = attachThingDescriptionGraphLayer({
        cy,
        controlsEl: layerControlsEl,
        relayout: queueRelayout,
        isVisible,
    });
    if (activeGraphManager() === instance) window.bindGraphManagerLayerControls(document.querySelector("[data-graph-manager-layer-controls]"));
    if (activeGraphManager() === instance) window.dispatchEvent(new CustomEvent("graphManagerLayersReady"));
    if (activeGraphManager() === instance) window.dispatchEvent(new CustomEvent("graphManagerExternalLinkedFilesReady", {
        detail: { visible: externalLinkedFilesVisible }
    }));

    await alive(loadExternalNodes());
    perf.mark("external-nodes");

    if (statusElem) statusElem.textContent = "Fetching Files...";
    await alive(fetchDirectoryContents(currentRootPath, async (data) => {
        await alive(renderGraphData(data, currentRootPath));
        if (statusElem) statusElem.textContent = "Ready";
    }, null, null));
    perf.mark("directory-fetch");
    perf.end({ success: true });
}

async function renderGraphData(files, parentPath) {
    if (disposed) return;
    if (!files) return;
    const perf = createPerformanceOperation("GraphManager render directory", { parentPath });
    const previousRenderPerf = activeGraphRenderPerf;
    const previousExistenceCache = activeGraphRenderExistenceCache;
    const previousEdgePersistenceBatch = activeGraphEdgePersistenceBatch;
    const previousLinkScanCache = activeGraphLinkScanCache;
    activeGraphRenderPerf = perf;
    const inputFiles = Array.isArray(files) ? files : [];
    perf.count("entries", inputFiles.length);
    perf.count("directories", inputFiles.filter((entry) => entry?.isDirectory).length);

    const normalizedParentPath = normalizePath(parentPath);
    const visibleGraphPaths = graphPathsFromDirectoryEntries(inputFiles, normalizedParentPath);
    const visibleDirectoryPaths = graphDirectoryPathsFromDirectoryEntries(inputFiles, normalizedParentPath);
    activeGraphRenderExistenceCache = new Map();
    activeGraphEdgePersistenceBatch = [];
    activeGraphLinkScanCache = new Map();
    for (const visiblePath of visibleGraphPaths) {
        activeGraphRenderExistenceCache.set(visiblePath, true);
    }

    try {
        await alive(loadDirectoryAppearancesForPaths(visibleDirectoryPaths));
        perf.mark("directory-appearance", { paths: visibleDirectoryPaths.length });
    } catch (err) {
        if (disposed) return;
        console.warn("[GraphManager] Failed to load visible directory appearance metadata:", err);
        perf.mark("directory-appearance", { paths: visibleDirectoryPaths.length, failed: true });
    }

    const bucketStats = await alive(hydrateDiscoveredLinksFromBuckets(visibleGraphPaths));
    perf.mark("edge-buckets", bucketStats);

    const parentId = normalizedParentPath || "Root";
    const currentDirectoryImage = inferCurrentDirectoryImage(files, normalizedParentPath);
    const previewFetches = [];

    if (cy.getElementById(parentId).empty()) {
        cy.add({
            group: 'nodes',
            data: {
                id: parentId,
                label: parentId === "Root" ? "🏠 Notebook" : parentId.split('/').pop(),
                type: 'directory',
                fullPath: normalizedParentPath,
                directoryImageUrl: currentDirectoryImage,
                hasDirectoryImage: currentDirectoryImage ? 1 : 0,
                ...directoryVisualData(normalizedParentPath)
            }
        });
    } else {
        const parentNode = cy.getElementById(parentId);
        parentNode.data('directoryImageUrl', currentDirectoryImage);
        parentNode.data('hasDirectoryImage', currentDirectoryImage ? 1 : 0);
        applyDirectoryVisualDataToNode(parentNode);
    }

    const filesToScan = [];

    cy.batch(() => {
        files.forEach(f => {
            const rawPath = parentPath ? `${parentPath}/${f.name}` : f.name;
            const fullPath = normalizePath(rawPath);
            const directoryImageUrl = f.isDirectory && typeof f.directoryImageUrl === 'string' ? f.directoryImageUrl : '';
            let previewUrl = '';
            let hasPreview = 0;
            if (!f.isDirectory) {
                const ext = f.name.split('.').pop().toLowerCase();
                if (ext === 'svg' || ext === 'png') {
                    previewUrl = toNotebookAssetUrl(fullPath);
                    hasPreview = 1;
                } else if (ext === 'html') {
                    previewFetches.push({ id: fullPath, path: fullPath });
                }
            }

            if (cy.getElementById(fullPath).empty()) {
                cy.add({
                    group: 'nodes',
                    data: {
                        id: fullPath,
                        label: f.name,
                        fullPath: fullPath,
                        type: f.isDirectory ? 'directory' : 'file',
                        parent: parentId,
                        directoryImageUrl,
                        hasDirectoryImage: directoryImageUrl ? 1 : 0,
                        ...(f.isDirectory ? directoryVisualData(fullPath) : {}),
                        previewUrl,
                        hasPreview,
                        hasBrokenLinks: 0,
                        brokenLinkCount: 0
                    }
                });
            } else if (f.isDirectory) {
                const existing = cy.getElementById(fullPath);
                existing.data('directoryImageUrl', directoryImageUrl);
                existing.data('hasDirectoryImage', directoryImageUrl ? 1 : 0);
                applyDirectoryVisualDataToNode(existing);
            } else {
                const existing = cy.getElementById(fullPath);
                if (!existing.empty()) {
                    existing.data('previewUrl', previewUrl);
                    existing.data('hasPreview', hasPreview);
                    existing.data('hasBrokenLinks', 0);
                    existing.data('brokenLinkCount', 0);
                }
            }

            if (!f.isDirectory) {
                const ext = f.name.split('.').pop().toLowerCase();
                if (["html", "htm", "xhtml", "php", "md", "markdown"].includes(ext)) {
                    filesToScan.push(fullPath);
                }
            }
        });
    });

    updateDirectoryVisualData();

    // Give newly added nodes a reasonable placement quickly.
    queueRelayout({ fit: false, reason: 'nodes-added' });

    perf.count("filesToScan", filesToScan.length);
    perf.count("htmlPreviewCandidates", previewFetches.length);

    // Scan for links AFTER nodes are added to the graph instance
    for (const filePath of filesToScan) {
        await alive(handleLinkDiscovery(filePath));
    }
    await alive(flushGraphEdgePersistenceBatch());

    for (const task of previewFetches) {
        const url = await alive(findFirstImageInHtml(task.path));
        if (url) {
            const node = cy.getElementById(task.id);
            if (!node.empty()) {
                node.data('previewUrl', url);
                node.data('hasPreview', 1);
            }
        }
    }

    rebuildVisibleEdges();
    tdGraphLayer?.refresh?.();
    // Final relayout after edges exist so connected structures pack better.
    queueRelayout({ fit: true, reason: 'edges-updated' });
    perf.end({ success: true });
    activeGraphRenderPerf = previousRenderPerf;
    activeGraphRenderExistenceCache = previousExistenceCache;
    activeGraphEdgePersistenceBatch = previousEdgePersistenceBatch;
    activeGraphLinkScanCache = previousLinkScanCache;
}

function referenceGroupKey(record = {}) {
    const source = normalizePath(record.sourcePath || "");
    const explicit = String(record.referenceGroupId || "").trim();
    if (explicit) return source + "::" + explicit;

    const isFallback = record?.referenceRole === "fallback";
    const primaryProperty = isFallback
        ? String(record.primaryLinkProperty || "").trim()
        : String(record.linkProperty || "").trim();
    const primaryTarget = isFallback
        ? String(record.primaryTargetRaw || "").trim()
        : String(record.targetRaw || "").trim();
    if (!source || !primaryProperty || !primaryTarget) return "";
    return source + "::" + primaryProperty + "::" + primaryTarget;
}

async function collectAvailableFallbackGroups(records = []) {
    if (disposed) return;
    const groups = new Set();
    const existsCache = new Map();
    for (const record of records) {
        if (record?.referenceRole !== "fallback") continue;
        const rawTarget = String(record.targetRaw || "").trim();
        if (!rawTarget || isHttpLink(rawTarget)) continue;
        const cleanTarget = normalizePath(linkRecordTargetId(record));
        if (!cleanTarget) continue;

        let exists = existsCache.get(cleanTarget);
        if (exists === undefined) {
            exists = await alive(notebookAssetExists(cleanTarget));
            existsCache.set(cleanTarget, exists);
        }
        if (!exists) continue;

        const key = referenceGroupKey(record);
        if (key) groups.add(key);
    }
    return groups;
}

function primaryReferenceHasAvailableFallback(record, availableFallbackGroups) {
    if (record?.referenceRole === "fallback") return false;
    const key = referenceGroupKey(record);
    return Boolean(key && availableFallbackGroups?.has?.(key));
}

async function handleLinkDiscovery(filePath) {
    if (disposed) return;
    const cleanSource = normalizePath(filePath);
    clearBrokenLinksForSource(cleanSource);
    clearLinkRecordsForSource(cleanSource);
    try {
        const records = await alive(scanGraphFileForLinkRecords(cleanSource));
        activeGraphRenderPerf?.count("filesScanned");
        activeGraphRenderPerf?.count("linkRecords", Array.isArray(records) ? records.length : 0);
        incrementPerformanceCounter("GraphManager.filesScanned");
        incrementPerformanceCounter("GraphManager.linkRecords", Array.isArray(records) ? records.length : 0);

        if (records && Array.isArray(records)) {
            const availableFallbackGroups = await alive(collectAvailableFallbackGroups(records));
            for (const record of records) {
                const rawTarget = record.targetRaw;
                if (!rawTarget) continue;

                if (isHttpLink(rawTarget)) {
                    const extNode = makeExternalNodeFromUrl(rawTarget);
                    if (!extNode) continue;
                    addExternalNodesToGraph([extNode]);
                    await alive(persistExternalNodes([extNode]));
                    rememberLink(cleanSource, extNode.id, record);
                    await alive(persistGraphEdge({
                        source: cleanSource,
                        target: extNode.id,
                        linkKind: record.linkKind,
                        linkProperty: record.linkProperty,
                        linkText: record.linkText,
                        tags: record.tags,
                        symbols: record.symbols,
                        label: record.label,
                        displayText: record.displayText,
                        edgeLabel: makeEdgeLabel(record)
                    }));
                    continue;
                }

                const cleanTarget = normalizePath(linkRecordTargetId(record));
                if (!cleanTarget) continue;

                const exists = await alive(notebookAssetExists(cleanTarget));
                if (!exists) {
                    if (primaryReferenceHasAvailableFallback(record, availableFallbackGroups)) continue;
                    rememberBrokenLink(cleanSource, cleanTarget, record);
                    applyBrokenLinkBadge(cleanSource);
                    continue;
                }

                rememberLink(cleanSource, cleanTarget, record);
                await alive(persistGraphEdge({
                    source: cleanSource,
                    target: cleanTarget,
                    linkKind: record.linkKind,
                    linkProperty: record.linkProperty,
                    linkText: record.linkText,
                    tags: record.tags,
                    symbols: record.symbols,
                    label: record.label,
                    displayText: record.displayText,
                    edgeLabel: makeEdgeLabel(record)
                }));
            }
        }
        applyBrokenLinkBadge(cleanSource);
    } catch (err) {
        if (disposed) return;
        console.error("Link discovery failed for " + cleanSource + ":", err);
    }
}


async function toggleCompoundDirectory(node) {
    if (disposed) return;
    const path = node.data('fullPath');
    const descendants = node.descendants();

    if (!descendants.empty()) {
        cy.remove(descendants);
    } else {
        await alive(fetchDirectoryContents(path, (data) => renderGraphData(data, path), null, null));
    }

    navigationState.setLastOpenedDirectory(path || "", "GraphManager");

    updateDirectoryVisualData();
    if (graphAbstractionFilter) {
        applyGraphAbstractionFilter({ fit: true, reason: "toggle-directory-scope" });
    } else {
        rebuildVisibleEdges();
        queueRelayout({ fit: true, reason: "toggle-directory" });
    }
}

function uniqueValues(values = []) {
    return [...new Set(values.filter(Boolean))];
}

function fileActionModuleCandidates(actionKey = "") {
    const key = String(actionKey || "").trim();
    if (!key) return [];

    const capitalized = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    const legacyAliases = {
        renameFile: ["RenameFile"],
        copyFile: ["CopyFIle", "CopyFile"],
        cutFile: ["CutFile"],
        pasteFile: ["PasteFile"]
    };
    const aliases = legacyAliases[key] || [];
    const names = uniqueValues([key, capitalized, ...aliases]);
    return names.map((name) => `/ToolbarCallbacks/file/${name}.mjs`);
}

async function handleGraphManagerAction(actionKey) {
    if (disposed) return;
    console.log(`GraphManagerCore: handling toolbar action "${actionKey}"`);

    if (actionKey === "setGraphAbstractionRootFromSelection") {
        await alive(enqueue(setGraphAbstractionRootFromSelection));
        return;
    }

    if (actionKey === "reopenGraphRootFromSelection") {
        await alive(enqueue(reopenGraphRootFromSelection));
        return;
    }

    const modulePaths = fileActionModuleCandidates(actionKey);
    const importErrors = [];

    for (const modulePath of modulePaths) {
        try {
            const callbackModule = await alive(import(modulePath));
            if (activeGraphManager() !== instance) return;
            if (typeof callbackModule.default === "function") {
                await alive(callbackModule.default());
                return;
            }
        } catch (err) {
        if (disposed) return;
            importErrors.push(err);
        }
    }

    const callbackFromWindow =
        window.fileCallbacks && typeof window.fileCallbacks[actionKey] === "function"
            ? window.fileCallbacks[actionKey]
            : null;

    if (callbackFromWindow) {
        try {
            await alive(callbackFromWindow());
            return;
        } catch (err) {
        if (disposed) return;
            console.error(`Error executing toolbar action ${actionKey}:`, err);
            void alertWorkspace(`Error executing toolbar action "${actionKey}": ${err.message}`);
            return;
        }
    }

    const rootCause = importErrors[0];
    const rootCauseMessage = rootCause?.message || "No matching callback module found.";
    console.error(`Error executing toolbar action ${actionKey}:`, rootCause || new Error(rootCauseMessage));
    void alertWorkspace(`Error executing toolbar action "${actionKey}": ${rootCauseMessage}`);
}


// ------------------------------
// Keyboard shortcuts (Copy / Paste / Cut)
// ------------------------------
function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (target.isContentEditable) return true;
    return Boolean(target.closest?.('[role="textbox"]'));
}

function shouldHandleGraphManagerShortcut() {
    if (activeGraphManager() !== instance) return false;
    const state = window.NodevisionState || {};
    const handlerMatches = state.activeActionHandler === window.handleGraphManagerAction;
    const panelMatches = state.activePanelType === "GraphManager";
    if (panelMatches) return true;
    if (typeof state.activePanelType === "string" && state.activePanelType.trim()) {
        return false;
    }
    return handlerMatches;
}

function registerGraphManagerClipboardShortcuts() {


    const listener = async (e) => {
        if (e.altKey || !(e.ctrlKey || e.metaKey) || e.repeat) return;
        const actionKey = CLIPBOARD_SHORTCUTS[e.key?.toLowerCase?.()] || null;
        if (!actionKey) return;
        if (!shouldHandleGraphManagerShortcut()) return;
        if (isEditableTarget(e.target)) return;
        if (typeof window.handleGraphManagerAction !== "function") return;

        e.preventDefault();
        try {
            await alive(window.handleGraphManagerAction(actionKey));
        } catch (err) {
        if (disposed) return;
            console.error("GraphManager clipboard shortcut failed:", err);
        }
    };

    document.addEventListener("keydown", listener);
    cleanups.push(() => document.removeEventListener("keydown", listener));
}

// Keyboard listener is owned by this instance and removed on close.
registerGraphManagerClipboardShortcuts();

function activate() {
    if (disposed) return;
    suspended = false;
    if (!isVisible()) return;
    if (cy && container && !container.__nvResourceDragCleanup) {
        container.__nvResourceDragCleanup = installGraphResourceDrag(cy, getGraphViewportSurface(container) || container);
    }
    if (heldBatch && cy) { heldBatch = false; cy.endBatch(); }
    mqttGraphLayer?.resume?.();
    tdGraphLayer?.resume?.();
    if (appearanceDirty) { appearanceDirty = false; updateGraphDirectoryAppearance(); }
    scheduleGraphViewportResize(container);
    if (needsRefresh) { needsRefresh = false; enqueue(() => refreshGraphView({ fit: false, reason: 'reactivate-dirty' })).catch(reportError); }
    else if (layoutPendingReasons.size) queueRelayout({ fit: layoutPendingFit, reason: 'reactivate-pending' });
    if (activeGraphManager() === instance) {
        noteGraphManagerNavigation(instance);
        updateToolbarState({ activePanelType: 'GraphManager', activeActionHandler: window.handleGraphManagerAction });
        window.bindGraphManagerLayerControls(document.querySelector('[data-graph-manager-layer-controls]'));
        notifyExternalLinkedFilesVisibility();
    }
}
function cancelScheduledWork() {
    clearTimeout(layoutDebounceTimer); layoutDebounceTimer = null;
    if (graphViewportResizeFrame) cancelAnimationFrame(graphViewportResizeFrame);
    graphViewportResizeFrame = 0; graphViewportResizeShouldFit = false;
    if (expandedDirectoryCollisionFrame) { cancelAnimationFrame(expandedDirectoryCollisionFrame); clearTimeout(expandedDirectoryCollisionFrame); }
    expandedDirectoryCollisionFrame = null; expandedDirectoryCollisionNodeId = null;
    activeLayout?.stop?.(); activeLayout = null;
}
function deactivate() {
    if (disposed) return;
    suspended = true;
    if (cy && !heldBatch) { cy.startBatch(); heldBatch = true; }
    cancelScheduledWork();
    bindGraphManagerLayerControls(null);
    container?.__nvResourceDragCleanup?.();
    if (container) delete container.__nvResourceDragCleanup;
    cancelDialog?.();
}
function destroy() {
    if (disposed) return;
    disposed = true;
    lifetime.abort();
    cancelDialog?.(); clearTimeout(dialogFocusTimer); dialogFocusTimer = null;
    cancelScheduledWork();
    layoutPendingReasons.clear(); layoutPendingFit = false; activeGraphRenderPerf = null;
    resizeObserver?.disconnect(); resizeObserver = null;
    graphViewportEventCleanup?.(); graphViewportEventCleanup = null;
    for (const cleanup of cleanups.splice(0)) cleanup();
    mqttGraphLayer?.cleanup?.(); mqttGraphLayer = null;
    tdGraphLayer?.cleanup?.(); tdGraphLayer = null;
    container?.__nvExternalFileDropCleanup?.();
    container?.__nvResourceDragCleanup?.();
    // Cytoscape batches notifications, including destroy. Release our held batch first
    // so renderer-owned DOM observers/listeners receive the destroy notification.
    if (heldBatch && cy) { heldBatch = false; cy.endBatch(); }
    cy?.destroy();
    container?.__nvGraphSemanticZoom?.();
    if (container) {
        delete container.__nvGraphResizeObserver;
        delete container.__nvExternalFileDropCleanup;
        delete container.__nvResourceDragCleanup;
    }
    discoveredLinks.clear(); linkRecordsBySourceTarget.clear(); brokenLinksBySource.clear();
    brokenLinkRecordsBySourceTarget.clear(); htmlPreviewCache.clear(); hydratedEdgeBucketSymbols.clear();
    graphAbstractionOriginalParents.clear(); graphAbstractionVisibleNodeIds = null; graphAbstractionFilter = null;
    activeGraphRenderExistenceCache?.clear(); activeGraphLinkScanCache?.clear();
    activeGraphRenderExistenceCache = null; activeGraphLinkScanCache = null; activeGraphEdgePersistenceBatch = null;
    localLinkSelection = null; linkInspectorElem = null; linkInspector = null; mqttInspector = null;
    dragMoveState = null; placeholderRetargetState = null; linkEndpointEditState = null;
    unregister();
    if (root) delete root.__nvGraphManager;
    root = null; container = null; statusElem = null; cy = null;
}
const instance = {
    get root() { return root; }, get graph() { return cy; }, get destroyed() { return disposed; }, get inactive() { return suspended; },
    init: options => enqueue(() => initGraphView(options)).catch(error => { if (!disposed) { destroy(); throw error; } }),
    activate, deactivate, destroy,
    invalidate() { if (!disposed) needsRefresh = true; },
    refreshGraphView: options => enqueue(() => refreshGraphView(options)).catch(reportError),
    openDirectoryInGraphManager: path => enqueue(() => openDirectoryInGraphManager(path)),
    revealPathInGraphManager: (path, options) => enqueue(() => revealPathInGraphManager(path, options)),
    graphPasteDestinationDirectory,
    // Generic file callbacks can await window.refreshGraphManager. Do not hold the load
    // queue while invoking them, or that refresh would wait on its own caller.
    handleGraphManagerAction: key => handleGraphManagerAction(key).catch(reportError),
    getGraphManagerExternalLinkedFilesVisible, setGraphManagerExternalLinkedFilesVisible,
    clearGraphAbstractionFilter,
    setGraphAbstractionRootFromSelection: () => enqueue(setGraphAbstractionRootFromSelection),
    reopenGraphRootFromSelection: () => enqueue(reopenGraphRootFromSelection),
    bindGraphManagerLayerControls,
};
const unregister = registerGraphManager(instance);
root.__nvGraphManager = instance;
return instance;
}

// Existing imported entry points resolve the active instance, never a module-global graph.
export const handleGraphManagerAction = (...args) => callActiveGraphManager('handleGraphManagerAction', ...args);
export const getGraphManagerExternalLinkedFilesVisible = (...args) => callActiveGraphManager('getGraphManagerExternalLinkedFilesVisible', ...args);
export const setGraphManagerExternalLinkedFilesVisible = (...args) => callActiveGraphManager('setGraphManagerExternalLinkedFilesVisible', ...args);
export const clearGraphAbstractionFilter = (...args) => callActiveGraphManager('clearGraphAbstractionFilter', ...args);
export const setGraphAbstractionRootFromSelection = (...args) => callActiveGraphManager('setGraphAbstractionRootFromSelection', ...args);
export const reopenGraphRootFromSelection = (...args) => callActiveGraphManager('reopenGraphRootFromSelection', ...args);
export async function initGraphView(options) {
    const instance = createGraphManagerInstance(options);
    await instance.init(options);
    return instance;
}
