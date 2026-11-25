// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Document.mjs
// This module constructs format-independent waveform documents from independently timed channels and snapshots optional document metadata and acquisition provenance.

import { snapshotMetadata, createProvenance } from "./Provenance.mjs";
import { isChannel } from "./Channel.mjs";

export function createDocument({ id, title = "", channels, provenance = {}, metadata = {} } = {}) {
  if (typeof id !== "string" || !id.trim() || typeof title !== "string") throw new TypeError("Invalid document identifier or title");
  if (!Array.isArray(channels) || !channels.length) throw new TypeError("Document requires channels");
  const ids = new Set();
  for (const channel of channels) {
    if (!isChannel(channel)) throw new TypeError("Invalid channel");
    if (ids.has(channel.id)) throw new TypeError("Duplicate channel identifier");
    ids.add(channel.id);
  }
  return Object.freeze({ id, title, channels: Object.freeze([...channels]), provenance: createProvenance(provenance), metadata: snapshotMetadata(metadata) });
}
