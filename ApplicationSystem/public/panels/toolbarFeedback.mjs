// Nodevision/ApplicationSystem/public/panels/toolbarFeedback.mjs
// This module owns toolbar highlight audio, optional activation probes, and global toolbar height observation. It keeps shared feedback resources outside toolbar construction while retaining a single observer and resize listener.
import { svgClickTraceMark } from '../SvgClickFeedbackTrace.mjs';

// Reuse throttling and observers across toolbar rebuilds.
const TOOLBAR_HIGHLIGHT_SOUND_URLS = [
  "/soundEffects/Tic.wav",
  "/soundEffects/Tic.mp3"
];
let lastToolbarHighlightSoundAt = 0;

export function recordToolbarLineProbe(label, detail = {}) {
  if (window.NodevisionSvgClickFeedbackTrace) svgClickTraceMark(label, detail);
  const probe = window.__nvSvgLinePointerProbe;
  if (!Array.isArray(probe)) return;
  try {
    probe.push({ label, time: performance.now(), ...detail });
  } catch {}
}


export function playToolbarHighlightSound() {
  const now = Date.now();
  if (now - lastToolbarHighlightSoundAt < 55) return;
  lastToolbarHighlightSoundAt = now;

  const tryUrl = (url) => {
    if (!url) return Promise.resolve(false);
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.volume = 0.95;
    try {
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        return playPromise.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  };

  tryUrl(TOOLBAR_HIGHLIGHT_SOUND_URLS[0]).then((ok) => {
    if (ok) return;
    return tryUrl(TOOLBAR_HIGHLIGHT_SOUND_URLS[1]);
  }).catch(() => {});
}


let globalToolbarResizeObserver = null;
let globalToolbarResizeListenerInstalled = false;

export function updateGlobalToolbarHeightVar() {
  const toolbar = document.querySelector("#global-toolbar");
  if (!toolbar) return;
  const height = Math.ceil(toolbar.getBoundingClientRect().height || toolbar.offsetHeight || 0);
  document.documentElement.style.setProperty("--nv-global-toolbar-height", `${height}px`);
}

export function ensureGlobalToolbarHeightObserver() {
  const toolbar = document.querySelector("#global-toolbar");
  if (!toolbar || typeof ResizeObserver === "undefined") {
    updateGlobalToolbarHeightVar();
    return;
  }

  if (globalToolbarResizeObserver) {
    globalToolbarResizeObserver.disconnect();
  }

  globalToolbarResizeObserver = new ResizeObserver(() => updateGlobalToolbarHeightVar());
  // The published height includes padding and borders, so observe that same box.
  try { globalToolbarResizeObserver.observe(toolbar, { box: "border-box" }); }
  catch { globalToolbarResizeObserver.observe(toolbar); }
  updateGlobalToolbarHeightVar();

  if (!globalToolbarResizeListenerInstalled) {
    globalToolbarResizeListenerInstalled = true;
    window.addEventListener("resize", updateGlobalToolbarHeightVar, { passive: true });
  }
}

