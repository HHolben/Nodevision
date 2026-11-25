# Waveform core: Phase W2

The format-independent browser-compatible core lives in `ApplicationSystem/public/PanelInstances/Common/Waveform/`. It is not a file format and is not wired to the existing audio editor or viewer. It has no DOM, Canvas, Web Audio, Electron, Node or hardware dependency. Tests use Node's built-in test runner; runtime modules use standard JavaScript only.

## Modules and public interfaces

- `Samples.mjs`: `createSamples(typedArray, {ownership})`, `rawSample(store, index)`, `copySamples(store)`. Supports Int8/16/32, Uint8/16/32, Float32 and Float64 arrays; rejects clamped, BigInt, ordinary and missing arrays. Floating arrays are scanned once at construction and NaN/infinities are rejected. Reads also reject nonfinite values, including changes made in violation of transfer ownership.
- `Timing.mjs`: `createTiming({interval | rate, origin, trigger})`, `timeAt`, `fractionalIndex`, `nearestIndex`, `firstAtOrAfter`, `lastAtOrBefore`, and `timingExtent`. Times are seconds relative to a chosen origin. Trigger is an optional time coordinate in that same frame, not an array index. Nearest clamps to the first or last sample; directional searches return null when no sample exists. Index-to-time and fractional conversion accept finite fractional indices and do not clamp. Extents are null endpoints and zero span/duration for empty data.
- `Ranges.mjs`: `sampleRange(count, start, end)` validates `[start, end)` without clipping. `timeRange(timing, count, startTime, endTime)` returns samples whose timestamps fall in `[startTime, endTime)`; out-of-data time intervals are clamped to the sample bounds. Equal endpoints yield an empty range.
- `Calibration.mjs`: `createCalibration`, `physicalValue`, `physicalRange`. Physical amplitude is `(raw - rawOffset) * multiplier + physicalOffset`, with a free-form `unit` string. Defaults are identity and an empty dimensionless unit. Negative and zero multipliers are supported; physical ranges are ordered. No clipping or normalization occurs. Display coordinates belong to a future renderer.
- `Channel.mjs`: `createChannel`, `channelRaw`, `channelPhysical`, `deriveChannel`, and `isChannel`. Channels have stable caller-supplied nonempty IDs, optional name and label, sample store and count, uniform timing, calibration, optional provenance and metadata. `deriveChannel(sourceDocumentId, source, {id, transformation, samples?, ...})` makes independent data and records source IDs and description; supplied derived samples are copied.
- `Document.mjs`: `createDocument({id, title?, channels, provenance?, metadata?})` requires at least one constructed channel with unique IDs. Channel timing, units and calibration are independent. IDs are caller-managed; no global ID generator is implied.
- `Provenance.mjs`: `createProvenance`, `derivedProvenance`, and `snapshotMetadata` snapshot and recursively freeze finite, acyclic JSON-like plain objects and arrays. Suggested optional acquisition keys include `sourceType`, `sourceFormat`, `instrument` (manufacturer, model, identifier), `acquiredAt`, `channelIdentifier`, and `settings`. Calibration is separately present on the channel. Derived provenance stores source document/channel identifiers and a transformation description, not a durable object link or history database.
- `Reduction.mjs`: `reduceWaveform(channel, {range?, time?, buckets})` returns `range`, `count`, and typed arrays `starts`, `ends`, `minimum`, `maximum`. Bucket intervals are half-open sample indices; minima and maxima are calibrated physical values. Provide either a sample range or a time range, or omit both for the entire channel.

Dependency direction is document → channel → samples/timing/calibration/provenance; reduction consumes channel, ranges and calibration. Format and hardware adapters should depend on this core, never the reverse.

## Ownership and preservation

By default, sample constructors copy the typed array once and keep it in private storage. No API exposes that stored array: `copySamples` returns an independent mutable copy. Channel/document objects and their metadata are frozen, but freezing a typed array wrapper would not make its buffer immutable. The `ownership: "transfer"` option stores the supplied view without copying or detaching it. It is a **caller obligation** to relinquish every alias, including its underlying buffer; JavaScript cannot enforce this and external writes can change an acquisition. Use default copying at untrusted boundaries. Shared memory and cross-realm typed arrays are not supported as special ownership mechanisms. Derived channels use a new independent sample buffer and preserve their source; operations return numbers or new output arrays and never change source samples. Returned reduction arrays are mutable results, not source storage.

## Timing and numerical precision

For N samples at interval dt, first time is origin, last is `origin + (N - 1) * dt`, span is `(N - 1) * dt`, and nominal duration is `N * dt` (both zero for an empty channel). Uniform samples do not allocate timestamp arrays. Explicit nonuniform timestamps are deferred: a future distinct timing kind and range-search implementation can coexist with `kind: "uniform"`; current utilities accept uniform timing only.

JavaScript numbers use binary64: 2 ns and 1 ns intervals are useful for short relative acquisitions but generally are not represented exactly. Rounding affects boundary calculations; searches compare computed sample timestamps around their candidate to mitigate normal round-trip errors. At sufficiently large origins or indices, adjacent times can collapse to the same number, and sub-sample distinctions become impossible. Store absolute acquisition timestamps as separate provenance strings or structured metadata, never add Unix-epoch seconds to nanosecond coordinates. Applications needing guaranteed ordering at extreme time spans must use a future integer/rational representation. Floating sample storage retains only its own Float32/Float64 precision; affine calculation is binary64 and overflow is rejected.

## Reduction and complexity

The reducer partitions the visible N samples into `min(N, buckets)` nonempty contiguous intervals using floor-divided boundaries. Every requested sample appears exactly once, including the last partial interval. Positive and negative extrema are retained; when pixels outnumber samples each result represents one sample and the renderer decides how to spread it. Empty ranges return zero buckets. A negative calibration multiplier swaps the physical extrema correctly. Work is O(N + B), and output is O(min(N, B)); no full sample copy or per-sample object is made. No cache, worker, incremental update or GPU implementation is included. Repeated full scans can block the UI for large captures; a multiresolution min/max cache or worker is a future optimization.

## Examples

```js
import { createChannel } from '/PanelInstances/Common/Waveform/Channel.mjs';
import { createDocument } from '/PanelInstances/Common/Waveform/Document.mjs';
const left = createChannel({ id: 'left', samples: new Float32Array([0, 0.5]), timing: { rate: 44100 } });
const audio = createDocument({ id: 'audio-1', title: 'Mono', channels: [left] });

const voltage = createChannel({
  id: 'ch1', name: 'CH1', samples: new Int16Array([-10, 0, 10]),
  timing: { interval: 2e-9, origin: -20e-6, trigger: 0 },
  calibration: { rawOffset: 0, multiplier: 0.1, physicalOffset: 2, unit: 'V' },
  provenance: { sourceType: 'acquisition', instrument: { manufacturer: 'Tektronix', model: 'DPO2004B' } }
});
const capture = createDocument({ id: 'capture-1', channels: [voltage], provenance: { acquiredAt: '2026-01-01T00:00:00Z' } });
```

Future WAV, CSV, ISF and instrument adapters should validate input, construct channels with appropriate sample ownership, timing and calibration, and construct a document with source provenance. WAV decoding and export need explicit audio conversions; CSV needs user-selected column mapping and timing when missing; ISF needs verified preamble and binary variants; instrument adapters need separate transport and safety controls. None is implemented here.
