// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Provenance.mjs
// This module snapshots JSON-like waveform metadata and records the source and transformation of a derived waveform without maintaining an editing history.

export function snapshotMetadata(value, seen = new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (!value || typeof value !== "object" || seen.has(value)) throw new TypeError("Metadata must be finite, acyclic JSON-like data");
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("Metadata must contain plain objects");
  seen.add(value);
  const result = Array.isArray(value) ? [] : Object.create(null);
  for (const key of Object.keys(value)) result[key] = snapshotMetadata(value[key], seen);
  seen.delete(value);
  return Object.freeze(result);
}
export function createProvenance(data = {}) {
  return snapshotMetadata(data);
}
export function derivedProvenance(sourceDocumentId, sourceChannelId, transformation, metadata = {}) {
  if (typeof sourceDocumentId !== "string" || !sourceDocumentId.trim() || typeof sourceChannelId !== "string" || !sourceChannelId.trim() || typeof transformation !== "string" || !transformation.trim()) throw new TypeError("Derived provenance requires source identifiers and transformation");
  return createProvenance({ kind: "derived", sourceDocumentId, sourceChannelId, transformation, metadata });
}
