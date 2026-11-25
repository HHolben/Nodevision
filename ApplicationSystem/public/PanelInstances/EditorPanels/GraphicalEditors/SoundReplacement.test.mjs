// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundReplacement.test.mjs
// This module verifies that the sound editor rejects non-WAV replacement bytes before exposing them to its save pathway.

import { test } from "node:test";
import assert from "node:assert/strict";
import { setupSoundReplacement } from "./SoundReplacement.mjs";

test("WAV replacement validates bytes and clears previous selection", async () => {
  const previousDocument = globalThis.document, previousReader = globalThis.FileReader;
  const elements = []; globalThis.document = { createElement: () => { const e = { style: {}, addEventListener(type, fn) { this[type] = fn; } }; elements.push(e); return e; } };
  globalThis.FileReader = class { readAsDataURL() { this.result = "data:audio/wav;base64,AAAA"; this.onload(); } };
  const panel = { appendChild() {} }, status = {};
  try {
    const state = setupSoundReplacement(panel, status, "wav"), input = elements[0];
    input.files = [{ name: "bad.wav", size: 4, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer }];
    await input.change(); assert.match(status.textContent, /rejected/); assert.throws(() => state.get("a.wav"));
    const data = new Uint8Array(46), v = new DataView(data.buffer);
    data.set([82,73,70,70,38,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0]); v.setUint16(20,1,true); v.setUint16(22,1,true); v.setUint32(24,48000,true); v.setUint32(28,96000,true); v.setUint16(32,2,true); v.setUint16(34,16,true); data.set([100,97,116,97,2,0,0,0],36);
    input.files = [{ name: "valid.wav", size: 46, type: "audio/wav", arrayBuffer: async () => data.buffer }];
    await input.change(); assert.equal(state.get("a.wav").base64, "AAAA");
    input.files = [{ name: "bad.wav", size: 4, arrayBuffer: async () => new ArrayBuffer(4) }]; await input.change();
    assert.throws(() => state.get("a.wav")); state.setRecorded("AAAA", "audio/webm"); assert.throws(() => state.get("a.wav"), /validated WAV/);
  } finally { globalThis.document = previousDocument; globalThis.FileReader = previousReader; }
});
