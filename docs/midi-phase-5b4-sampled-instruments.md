# Phase 5B.4 — sampled MIDI instruments

Phase 5B.4 is **partially implemented**. Nodevision can import and play user-supplied multisample instruments through the actual graphical MIDI editor. Direct SoundFont (`.sf2`) import and playback are not implemented; selecting one returns an explicit error. No recorded instrument assets or SoundFont are bundled.

## Using a multisample library

Open **View → MIDI Instrument Mixer → Instrument Libraries**. Choose **Import files** for a manifest and its audio files in one directory, or **Import folder** to retain subdirectory paths. Then choose the imported library next to the desired program. The choices affect playback resources only; they do not edit MIDI program events or mark the MIDI file dirty. The panel lists installed names, available programs, browser-local storage, license and attribution fields, and offers removal and the synthesized fallback. Mixer and Layers instrument selectors expose provider status in their tooltips.

The version 1 manifest is UTF-8 JSON. Program values are zero-based MIDI program bytes. Sample paths are relative to the manifest, and only explicitly selected files are imported. Absolute paths, parent or current-directory components, backslashes, URL syntax, percent escapes and unsupported extensions are rejected. A standalone WAV is not treated as a complete instrument. The package limit is 128 MB and manifests are limited to 1 MB.

```json
{
  "format": "nodevision-multisample",
  "version": 1,
  "name": "My cello",
  "attribution": "Sample author",
  "license": "License identifier or terms",
  "instruments": [{
    "name": "Cello",
    "program": 42,
    "samples": [{
      "file": "cello/C3.wav",
      "rootNote": 48,
      "lowNote": 43,
      "highNote": 52,
      "velocityMin": 1,
      "velocityMax": 127,
      "tuneCents": 0,
      "loop": true,
      "loopStart": 0.5,
      "loopEnd": 1.5,
      "attack": 0.04,
      "release": 0.3,
      "oneShot": false
    }]
  }]
}
```

Loop positions and envelope durations are in seconds. Non-looped struck instruments can set `oneShot` to preserve their natural decay after note-off; transport stop and mute still work. Stereo files are passed through Web Audio's decoded buffer channels. WAV, OGG, MP3, FLAC and M4A are accepted by extension, subject to the browser's decoder. A single-instrument manifest may instead place `program` and `samples` at the top level. If several zones cover a note and velocity, the nearest root pitch wins deterministically. An uncovered zone, missing sound, decode failure or invalid decoded loop uses the synthesized fallback. The initial keyboard press may use fallback while a sample loads; later notes use the decoded buffer.

## Architecture and ownership

`MidiInstrumentProvider.mjs` resolves scheduled notes without replacing the Phase 5B.3 transport. The same resolver is used by playback and virtual-keyboard audition. Each sample voice owns a single-use AudioBufferSourceNode and envelope; note velocity affects amplitude, pitch uses root-note and cents tuning, and validated loop boundaries sustain notes. CC7, CC11, sustain, mute, solo and local track gain remain in the existing playback engine. Running voices retain the provider and buffer chosen at note-on when a library or program changes.

`MidiInstrumentLibraries.mjs` stores imported blobs and manifests in same-origin IndexedDB and program preferences in localStorage. These are shared across open MIDI documents in the same browser profile, not stored in the MIDI file or a server-side Notebook directory. `MidiSampleCache.mjs` deduplicates asynchronous decoding and uses a 64 MiB least-recently-used decoded-buffer budget. A decoded sample larger than that limit falls back. Evicted buffers remain alive if a playing source references them. In-flight invalidation does not repopulate removed libraries. Encoded packages are limited on import, but decoding a compressed file can temporarily consume more memory than its encoded size. Library preparation runs asynchronously, sequentially, and the transport waits at most two seconds before continuing with fallback. First-load decode and large program sets can therefore cause fallback notes, and preloading a library larger than the cache can evict earlier zones.

## SoundFont investigation and licensing

The existing repository had no SF2 parser or browser SoundFont synthesizer. The [soundfont2 project](https://github.com/Mrtenz/soundfont2) describes an MIT-licensed browser/Node SF2 parser, while [SpessaSynth's browser library](https://github.com/spessasus/spessasynth_lib) describes an Apache-2.0 SF2/SF3/DLS synthesizer that uses a separate AudioWorklet processor. Neither has been integrated: mapping SoundFont preset generators, stereo, looping, bank selection and per-track routing into the existing scheduler requires further implementation and validation. No claim of partial or full SF2 compatibility is made.

For local testing only, the already installed TimGM6mb SoundFont was rendered through the system FluidSynth library into disposable WAV files. The installed Debian package identifies Tim Brechbill and David Bolton and labels the SoundFont GPL-2; Debian's [package announcement](https://bugs.debian.org/cgi-bin/bugreport.cgi?bug=781263) identifies the same license. Neither the SoundFont nor the rendered files are included in the repository. The generated test manifest explicitly labeled the source; redistribution or reuse of other libraries is the importer's responsibility. No license claim is made for user-provided samples.

## Validation and performance

- Component tests cover schema and path validation, pitch/velocity zones, cache reuse, eviction, oversized buffers and invalidation during decoding, alongside the existing MIDI model, history, scheduler and track tests.
- `scripts/test-midi-samples.mjs` uses a disposable authenticated Chromium workspace and generated WAV data. It tests import, IndexedDB and preference storage, program selection, unchanged MIDI bytes, actual sample playback, looping, pitch shift, keyboard audition, live mixer volume and mute, Layers status, multiple MIDI documents, cache reuse, unsupported SF2 errors, invalid loop fallback and removal. Offline Web Audio checks velocity, loop release and one-shot behavior.
- An additional local run used `scripts/generate-midi-sf2-fixture.py` with the installed SoundFont and set `NV_MIDI_REAL_SAMPLE_DIR` for the same browser test. SoundFont-derived WAVs for piano, glockenspiel, marimba, cello and choir each played through the actual editor. These were single rendered test notes, not a complete multisampled library or evidence of realistic timbre. No speaker-output or subjective listening assessment was performed.
- One run imported a generated test package in about 44 ms and reached its first sample source about 94 ms after Play. The generated sample decoded once and was reused; five local SoundFont-derived fixtures occupied about 1.92 MB of decoded cache. These are individual headless measurements, not a CPU, latency, memory-growth or quality guarantee.
- Existing MIDI cursor, mixer, Layers, application, workspace, playback and browser suites were run, as were component tests and `git diff --check`.

## Remaining work

Integrate and validate an established SF2 parser/synthesizer and actual SF2 import, preset/bank and generator support. Add a portable server or user-settings library location and File Manager integration if browser-profile storage is insufficient. Validate velocity-layer transitions, loop click behavior and dense chords with real, properly licensed multisamples, and measure decode, scheduler jitter, CPU and memory under larger libraries. The five priority programs have been exercised with local SoundFont-derived test clips, but no complete sampled instrument library ships with Nodevision. The pre-existing oversized MIDI editor and toolbar modules remain over the project line limit; new application modules are below it.
