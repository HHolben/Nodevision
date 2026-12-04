// Nodevision/ApplicationSystem/public/panels/workspaceParts/ModeLayoutData.mjs
// This module validates declarative user mode layouts without evaluating user-controlled JavaScript.

import { isPanelIdentifier } from '../PanelModulePolicy.mjs';

const fields = new Set(['id', 'type', 'direction', 'children', 'role', 'panelType', 'instanceName', 'panelClass', 'displayName', 'flex', 'panelVars', 'forceReload']);
const classes = new Set(['InfoPanel', 'EditorPanel', 'ControlPanel', 'ViewPanel']);
const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);

function checkValues(value, depth = 0) {
  if (depth > 5) throw new TypeError('Layout panel variables are too deeply nested');
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return;
  if (typeof value === 'string' && value.length <= 4096) return;
  if (Array.isArray(value) && value.length <= 64) { for (const item of value) checkValues(item, depth + 1); return; }
  if (value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length <= 64) {
    for (const [key, item] of Object.entries(value)) {
      if (!isPanelIdentifier(key) || unsafeKeys.has(key)) throw new TypeError('Invalid layout panel variable');
      checkValues(item, depth + 1);
    }
    return;
  }
  throw new TypeError('Invalid layout panel variables');
}

export function validateModeLayout(layout) {
  let count = 0, activeEditors = 0; const ids = new Set();
  function visit(node, depth) {
    if (!node || Object.getPrototypeOf(node) !== Object.prototype || depth > 8 || ++count > 64 || Object.keys(node).some(key => !fields.has(key))) throw new TypeError('Invalid or oversized mode layout');
    for (const key of ['id', 'panelType', 'instanceName']) if (node[key] !== undefined && !isPanelIdentifier(node[key])) throw new TypeError('Invalid mode layout identifier');
    if (node.id) { if (ids.has(node.id)) throw new TypeError('Duplicate mode layout identifier'); ids.add(node.id); }
    if (node.panelClass !== undefined && !classes.has(node.panelClass)) throw new TypeError('Invalid mode layout panel class');
    if (node.displayName !== undefined && (typeof node.displayName !== 'string' || node.displayName.length > 256)) throw new TypeError('Invalid mode layout display name');
    if (node.flex !== undefined && (typeof node.flex !== 'string' || node.flex.length > 80 || !/^[\da-z.%\s-]+$/i.test(node.flex))) throw new TypeError('Invalid mode layout size');
    if (node.forceReload !== undefined && typeof node.forceReload !== 'boolean') throw new TypeError('Invalid mode layout reload option');
    if (node.panelVars !== undefined) {
      if (!node.panelVars || Object.getPrototypeOf(node.panelVars) !== Object.prototype) throw new TypeError('Invalid layout panel variables');
      checkValues(node.panelVars);
    }
    if (node.role !== undefined && node.role !== 'activeEditor') throw new TypeError('Invalid mode layout role');
    if (node.role === 'activeEditor') activeEditors++;
    const container = node.children !== undefined;
    if (container) {
      if (!Array.isArray(node.children) || !node.children.length || node.role || !['row', 'column', 'vertical'].includes(node.type)) throw new TypeError('Invalid mode layout container');
      if (node.direction !== undefined && !['row', 'column'].includes(node.direction)) throw new TypeError('Invalid mode layout direction');
      for (const child of node.children) visit(child, depth + 1);
    } else if (node.type !== 'cell' || (!node.role && !node.panelType && !node.instanceName && !node.id) || node.direction !== undefined) throw new TypeError('Invalid mode layout cell');
  }
  visit(layout, 0);
  if (!Array.isArray(layout.children) || activeEditors !== 1) throw new TypeError('Mode layout must contain exactly one active editor');
  return layout;
}

export async function readUserModeLayout(path, request = fetch) {
  if (typeof path !== 'string' || !/^\/UserSettings\/ModeLayouts\/[A-Za-z][A-Za-z0-9_-]*\.json$/.test(path)) throw new TypeError('Invalid user mode layout path');
  const response = await request(path, { cache: 'no-store', redirect: 'error' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Mode layout could not be loaded (HTTP ${response.status})`);
  const length = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(length) && length > 262144) throw new RangeError('Mode layout is too large');
  let source;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), decoder = new TextDecoder(); let bytes = 0; source = '';
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        bytes += value.byteLength; if (bytes > 262144) throw new RangeError('Mode layout is too large');
        source += decoder.decode(value, { stream: true });
      }
      source += decoder.decode();
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
  } else source = await response.text();
  if (source.length > 262144) throw new RangeError('Mode layout is too large');
  return validateModeLayout(JSON.parse(source));
}
