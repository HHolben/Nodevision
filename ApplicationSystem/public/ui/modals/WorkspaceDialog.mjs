// Explicit application call sites use in-document dialogs inside the sandboxed shell.
// Authored browser dialog calls are not intercepted or sent to the trusted shell.
import { showConfirmationDialog, showInputDialog, showMessageDialog } from './InputDialog.mjs';

function isSandboxedWorkspace() {
  try {
    if (!globalThis.window || window.parent === window) return false;
    const current = new URL(window.location.href), shell = new URL(current.searchParams.get('nodevisionShell'));
    return shell.protocol === 'http:' && shell.hostname === current.hostname && shell.port && shell.origin !== current.origin && shell.origin === current.searchParams.get('nodevisionShell');
  } catch { return false; }
}
export async function confirmWorkspace(message, options = {}) {
  const host = globalThis.window || globalThis;
  return isSandboxedWorkspace() ? showConfirmationDialog(message, options) : Boolean((host.confirm || globalThis.confirm)?.call(host, message));
}
export async function promptWorkspace(message, defaultValue = '', options = {}) {
  const host = globalThis.window || globalThis;
  return isSandboxedWorkspace() ? showInputDialog({ title: options.title || 'Enter value', description: message, defaultValue, allowEmpty: true, returnTrimmed: false }) : ((host.prompt || globalThis.prompt)?.call(host, message, defaultValue) ?? null);
}
export async function alertWorkspace(message, options = {}) {
  const host = globalThis.window || globalThis;
  if (isSandboxedWorkspace()) await showMessageDialog(message, options); else (host.alert || globalThis.alert)?.call(host, message);
}
