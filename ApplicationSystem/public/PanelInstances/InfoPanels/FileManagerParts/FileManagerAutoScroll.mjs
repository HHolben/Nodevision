// Nodevision/ApplicationSystem/public/PanelInstances/InfoPanels/FileManagerParts/FileManagerAutoScroll.mjs
// This module manages drag-triggered scrolling and listener cleanup for the File Manager.

const FILE_MANAGER_AUTO_SCROLL_EDGE_RATIO = 0.05;
const FILE_MANAGER_AUTO_SCROLL_MIN_EDGE_PX = 18;
const FILE_MANAGER_AUTO_SCROLL_MAX_SPEED = 22;
let fileManagerAutoScrollState = null;

function hasScrollableOverflow(element) {
  return Boolean(element && element.scrollHeight > element.clientHeight + 1);
}

function getFileManagerScrollContainer(fromElement = null) {
  const manager = fromElement?.closest?.(".file-manager") || document.querySelector(".file-manager");
  const list = manager?.querySelector?.("#file-list") || document.getElementById("file-list");
  const candidates = [
    list,
    manager,
    fromElement?.closest?.(".panel-content"),
    fromElement?.closest?.(".panel-cell"),
  ].filter(Boolean);

  return candidates.find(hasScrollableOverflow) || list || null;
}

function refreshFileManagerAutoScrollSpeed() {
  const state = fileManagerAutoScrollState;
  if (!state?.active || !state.container || state.pointerY === null) return 0;
  if (!hasScrollableOverflow(state.container)) {
    state.speed = 0;
    return 0;
  }

  const rect = state.container.getBoundingClientRect();
  const edgeSize = Math.max(FILE_MANAGER_AUTO_SCROLL_MIN_EDGE_PX, rect.height * FILE_MANAGER_AUTO_SCROLL_EDGE_RATIO);
  const y = state.pointerY;
  let nextSpeed = 0;

  if (y >= rect.bottom - edgeSize && state.container.scrollTop < state.container.scrollHeight - state.container.clientHeight) {
    const intensity = Math.min(1, Math.max(0, (y - (rect.bottom - edgeSize)) / edgeSize));
    nextSpeed = Math.max(2, Math.ceil(FILE_MANAGER_AUTO_SCROLL_MAX_SPEED * intensity));
  } else if (y <= rect.top + edgeSize && state.container.scrollTop > 0) {
    const intensity = Math.min(1, Math.max(0, ((rect.top + edgeSize) - y) / edgeSize));
    nextSpeed = -Math.max(2, Math.ceil(FILE_MANAGER_AUTO_SCROLL_MAX_SPEED * intensity));
  }

  state.speed = nextSpeed;
  return nextSpeed;
}

function runFileManagerAutoScrollFrame() {
  const state = fileManagerAutoScrollState;
  if (!state?.active) return;

  state.frame = 0;
  const speed = refreshFileManagerAutoScrollSpeed();
  if (!speed) return;

  const maxScrollTop = Math.max(0, state.container.scrollHeight - state.container.clientHeight);
  const nextTop = Math.max(0, Math.min(maxScrollTop, state.container.scrollTop + speed));
  if (nextTop !== state.container.scrollTop) {
    state.container.scrollTop = nextTop;
  }

  if (refreshFileManagerAutoScrollSpeed()) {
    state.frame = window.requestAnimationFrame(runFileManagerAutoScrollFrame);
  }
}

function scheduleFileManagerAutoScroll() {
  const state = fileManagerAutoScrollState;
  if (!state?.active || state.frame) return;
  if (!refreshFileManagerAutoScrollSpeed()) return;
  state.frame = window.requestAnimationFrame(runFileManagerAutoScrollFrame);
}

function handleFileManagerAutoScrollDragOver(event) {
  const state = fileManagerAutoScrollState;
  if (!state?.active) return;
  state.pointerY = event.clientY;
  scheduleFileManagerAutoScroll();
}

export function stopFileManagerAutoScroll() {
  const state = fileManagerAutoScrollState;
  if (!state) return;
  state.active = false;
  if (state.frame) {
    window.cancelAnimationFrame(state.frame);
  }
  state.container?.classList?.remove("nv-file-manager-auto-scroll-active");
  document.removeEventListener("dragover", handleFileManagerAutoScrollDragOver, true);
  document.removeEventListener("drop", stopFileManagerAutoScroll, true);
  document.removeEventListener("dragend", stopFileManagerAutoScroll, true);
  fileManagerAutoScrollState = null;
}

export function startFileManagerAutoScroll(fromElement = null) {
  stopFileManagerAutoScroll();
  const container = getFileManagerScrollContainer(fromElement);
  if (!container) return;

  fileManagerAutoScrollState = {
    active: true,
    container,
    pointerY: null,
    speed: 0,
    frame: 0,
  };

  container.classList?.add("nv-file-manager-auto-scroll-active");
  document.addEventListener("dragover", handleFileManagerAutoScrollDragOver, true);
  document.addEventListener("drop", stopFileManagerAutoScroll, true);
  document.addEventListener("dragend", stopFileManagerAutoScroll, true);
}

