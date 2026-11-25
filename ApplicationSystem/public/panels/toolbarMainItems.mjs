// Nodevision/ApplicationSystem/public/panels/toolbarMainItems.mjs
// This module prepares and decorates global toolbar items and manages their session identity. It constructs icon elements and classifies toolbar items without managing menus or global toolbar state publication.
import { toolbarTemporaryIconText, toolbarTooltipText } from './toolbarPresentation.mjs';

const TOOLBAR_SEARCH_HEADING = "SearchBar";
const TOOLBAR_USER_HEADING = "User";
const USER_TOOLBAR_ICON = "icons/UserIcon.svg";
let toolbarSessionIdentity = null;
let toolbarSessionIdentityLoaded = false;
let toolbarSessionIdentityPromise = null;

// Resolve stable logical headings and user-facing identity before rendering.
export function toolbarLogicalHeading(item) {
  return String(item?.toolbarHeading || item?.originalHeading || item?.menuHeading || item?.heading || "").trim();
}

function isSearchToolbarItem(item) {
  return toolbarLogicalHeading(item) === TOOLBAR_SEARCH_HEADING;
}

export function isUserToolbarItem(item) {
  return toolbarLogicalHeading(item) === TOOLBAR_USER_HEADING || item?.toolbarSlot === "user";
}

function isConditionalMainToolbarItem(item) {
  return !!item?.conditions && Object.keys(item.conditions).length > 0;
}

function humanizeUsername(value) {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const base = clean.split("@")[0] || clean;
  const words = base.split(/[^A-Za-z0-9]+/).map((part) => part.trim()).filter(Boolean);
  if (!words.length) return clean;
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

function resolveUserNickname(identity) {
  const candidates = [
    identity?.nickname,
    identity?.displayName,
    identity?.name,
    identity?.profile?.nickname,
    identity?.profile?.displayName,
    identity?.user?.nickname,
    identity?.user?.displayName,
    window.NodevisionUserPreferences?.nickname,
    window.NodevisionUserPreferences?.displayName,
    window.NodevisionUser?.nickname,
    window.NodevisionUser?.displayName,
  ];

  for (const candidate of candidates) {
    const label = String(candidate || "").trim();
    if (label) return label;
  }

  return humanizeUsername(identity?.username || identity?.user?.username || window.NodevisionUser?.username) || "User";
}

export async function ensureToolbarSessionIdentity() {
  if (toolbarSessionIdentityLoaded) return toolbarSessionIdentity;
  if (toolbarSessionIdentityPromise) return toolbarSessionIdentityPromise;

  toolbarSessionIdentityPromise = fetch("/api/session", {
    cache: "no-store",
    credentials: "include",
    headers: { Accept: "application/json" },
  })
    .then(async (res) => {
      const payload = await res.json().catch(() => ({}));
      toolbarSessionIdentityLoaded = true;
      toolbarSessionIdentity = payload?.loggedIn === false
        ? null
        : (payload?.identity || payload?.user || null);
      if (toolbarSessionIdentity) {
        window.NodevisionState = window.NodevisionState || {};
        window.NodevisionState.identity = toolbarSessionIdentity;
        window.NodevisionUser = toolbarSessionIdentity;
      }
      return toolbarSessionIdentity;
    })
    .catch((err) => {
      toolbarSessionIdentityLoaded = true;
      toolbarSessionIdentity = null;
      console.warn("Unable to load toolbar user identity:", err);
      return null;
    })
    .finally(() => {
      toolbarSessionIdentityPromise = null;
    });

  return toolbarSessionIdentityPromise;
}

function orderMainToolbarItems(items = []) {
  const standardItems = [];
  const searchItems = [];
  const conditionalItems = [];
  const userItems = [];

  items.forEach((item) => {
    if (isUserToolbarItem(item)) {
      userItems.push(item);
    } else if (isSearchToolbarItem(item)) {
      searchItems.push(item);
    } else if (isConditionalMainToolbarItem(item)) {
      conditionalItems.push(item);
    } else {
      standardItems.push(item);
    }
  });

  return [...standardItems, ...searchItems, ...conditionalItems, ...userItems];
}

function decorateMainToolbarItem(item) {
  if (!isUserToolbarItem(item)) return item;

  const nickname = resolveUserNickname(toolbarSessionIdentity || window.NodevisionState?.identity || null);
  return {
    ...item,
    heading: nickname,
    toolbarHeading: TOOLBAR_USER_HEADING,
    originalHeading: TOOLBAR_USER_HEADING,
    toolbarSlot: "user",
    icon: USER_TOOLBAR_ICON,
    showIconOnMainToolbar: true,
    tooltipText: "User: " + nickname,
  };
}

export function prepareMainToolbarItems(items = []) {
  return orderMainToolbarItems(items).map((item) => decorateMainToolbarItem(item));
}

export function addMainToolbarWrapperClasses(btnWrapper, item) {
  if (!btnWrapper) return;
  if (isSearchToolbarItem(item)) btnWrapper.classList.add("toolbar-button--search-anchor");
  if (isConditionalMainToolbarItem(item)) btnWrapper.classList.add("toolbar-button--conditional-action");
  if (isUserToolbarItem(item)) btnWrapper.classList.add("toolbar-button--user");
}

export function createToolbarIconElement(item, { allowFallback = true } = {}) {
  const makeFallback = () => {
    if (!allowFallback) return null;
    const fallback = document.createElement("span");
    const fallbackText = toolbarTemporaryIconText(item);
    fallback.setAttribute("aria-hidden", "true");
    fallback.className = "nv-toolbar-icon-fallback";
    fallback.dataset.temporaryIcon = "true";
    fallback.dataset.iconLength = String(fallbackText.length);
    fallback.textContent = fallbackText;
    fallback.title = toolbarTooltipText(item, fallbackText);
    return fallback;
  };

  if (item?.icon) {
    const icon = document.createElement("img");
    icon.src = item.icon;
    icon.alt = item.heading || "toolbar icon";
    icon.className = "nv-toolbar-icon";
    icon.addEventListener("error", () => {
      const fallback = makeFallback();
      if (fallback) icon.replaceWith(fallback);
    }, { once: true });
    return icon;
  }

  return makeFallback();
}

