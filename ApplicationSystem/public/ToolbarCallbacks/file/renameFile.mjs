// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/renameFile.mjs
// This file defines browser-side rename File logic for the Nodevision UI. It renders interface components and handles user interactions.
import { maybePromptLinkMoveImpact } from "./linkMoveImpact.mjs";
import { showInputDialog, showMessageDialog } from "/ui/modals/InputDialog.mjs";

function normalizePath(value = "") {
  return String(value).replace(/^\/+/, "").replace(/\/+/g, "/");
}

function dirname(pathValue = "") {
  const parts = normalizePath(pathValue).split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

export default async function renameFile() {
  const selectedPath = normalizePath(window.selectedFilePath || "");
  if (!selectedPath) {
    await showMessageDialog("No file or directory selected.", { title: "Rename" });
    return;
  }

  const oldPath = selectedPath;
  const currentName = selectedPath.split("/").pop();
  const parentDir = dirname(selectedPath);
  const nextName = await showInputDialog({
    title: "Rename file",
    description: "Enter the new file or directory name.",
    defaultValue: currentName,
    placeholder: currentName,
    confirmText: "Rename",
    cancelText: "Cancel",
    emptyMessage: "A name is required.",
  });
  if (!nextName || !nextName.trim()) return;
  if (normalizePath(window.selectedFilePath || "") !== selectedPath) {
    await showMessageDialog("The selection changed. Select the item again before renaming.", { title: "Rename cancelled" });
    return;
  }

  const trimmedName = nextName.trim();
  const newPath = parentDir ? `${parentDir}/${trimmedName}` : trimmedName;

  try {
    const response = await fetch("/api/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        oldPath: selectedPath,
        newPath
      })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success === false) {
      throw new Error(payload?.error || `Rename failed (${response.status})`);
    }

    window.selectedFilePath = newPath;
    if (typeof window.refreshFileManager === "function") {
      await window.refreshFileManager(window.currentDirectoryPath || "");
    }
    if (typeof window.refreshGraphManager === "function") {
      await window.refreshGraphManager({ fit: true, reason: "file-rename" });
    }

    await maybePromptLinkMoveImpact({ oldPath, newPath });
  } catch (err) {
    console.error("Failed to rename file or directory:", err);
    await showMessageDialog(`Failed to rename: ${err.message}`, { title: "Rename failed" });
  }
}
