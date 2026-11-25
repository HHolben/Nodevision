// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Channel.mjs
// This module constructs independent waveform channels and provides access to their raw and calibrated samples while retaining timing and provenance.

import { createSamples, rawSample, copySamples } from "./Samples.mjs";
import { createTiming } from "./Timing.mjs";
import { createCalibration, physicalValue } from "./Calibration.mjs";
import { createProvenance, derivedProvenance, snapshotMetadata } from "./Provenance.mjs";

const channels = new WeakSet();
export function isChannel(value) { return channels.has(value); }

export function createChannel({ id, name = "", label = "", samples, ownership = "copy", timing, calibration, provenance = {}, metadata = {} } = {}) {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Invalid channel identifier");
  if (typeof name !== "string" || typeof label !== "string") throw new TypeError("Invalid channel name or label");
  const sampleStore = createSamples(samples, { ownership });
  const channel = Object.freeze({ id, name, label, samples: sampleStore, count: sampleStore.length,
    timing: createTiming(timing), calibration: createCalibration(calibration),
    provenance: createProvenance(provenance), metadata: snapshotMetadata(metadata) });
  channels.add(channel);
  return channel;
}
export function channelRaw(channel, index) { return rawSample(channel.samples, index); }
export function channelPhysical(channel, index) { return physicalValue(channel.calibration, channelRaw(channel, index)); }
export function deriveChannel(sourceDocumentId, source, { id, transformation, samples, timing, calibration, name = source.name, label = source.label, metadata = source.metadata } = {}) {
  return createChannel({ id, name, label, samples: samples ?? copySamples(source.samples), ownership: samples == null ? "transfer" : "copy",
    timing: timing ?? { interval: source.timing.interval, origin: source.timing.origin, trigger: source.timing.trigger },
    calibration: calibration ?? source.calibration, metadata,
    provenance: derivedProvenance(sourceDocumentId, source.id, transformation) });
}
