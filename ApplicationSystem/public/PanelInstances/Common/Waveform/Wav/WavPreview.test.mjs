// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavPreview.test.mjs
// This module tests waveform preview loading, channel selection, and stale asynchronous result rejection without an audio context or real browser.

import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { parseModuleMapCsv } from "../../../ModuleMapLoader.mjs";
import assert from "node:assert/strict";
import { createWavPreview } from "./WavPreview.mjs";
import { channelPhysical } from "../Channel.mjs";

function wav(left, right) {
  const b = new Uint8Array(48), v = new DataView(b.buffer);
  b.set([82,73,70,70,40,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0]);
  v.setUint16(20,1,true); v.setUint16(22,2,true); v.setUint32(24,48000,true); v.setUint32(28,192000,true);
  v.setUint16(32,4,true); v.setUint16(34,16,true); b.set([100,97,116,97,4,0,0,0],36);
  v.setInt16(44,left,true); v.setInt16(46,right,true); return b.buffer;
}
test("preview selects channels and rejects stale results without AudioContext", async () => {
  const savedFetch = globalThis.fetch, savedDocument = globalThis.document, savedAudio = globalThis.AudioContext;
  const requests = new Map(); globalThis.AudioContext = undefined;
  globalThis.fetch = url => new Promise(resolve => requests.set(url, resolve));
  globalThis.document = { createElement: () => ({}) };
  const lines = []; const ctx = { clearRect(){}, fillRect(){}, beginPath(){}, moveTo(x,y){ lines.push(y); }, lineTo(x,y){ lines.push(y); }, stroke(){} };
  const canvas = { width: 8, height: 100, getContext: () => ctx }, status = {}, host = { isConnected: true };
  const selector = { value: "0", children: [], replaceChildren(){ this.children = []; }, appendChild(x){ this.children.push(x); } };
  try {
    let layerSession, traceUpdates = 0;
    const viewportFactory = ({ channel }) => { let current = channel; return { setChannel(value) { current = value; }, setTraces(list) { traceUpdates++; current = list.find(item => item.selected)?.channel || current; }, draw() { ctx.moveTo(0, channelPhysical(current, 0)); ctx.lineTo(0, channelPhysical(current, 0)); }, dispose() {} }; };
    const preview = createWavPreview({ canvas, status, selector, host, viewportFactory, onLayers(value) { layerSession = value; } });
    const first = preview.load("first", "first.wav"), second = preview.load("second", "second.wav");
    requests.get("second")({ ok: true, arrayBuffer: async () => wav(0, 16384) }); await second;
    assert.equal(selector.children.length, 2); assert.equal(selector.hidden, false); assert.match(status.textContent, /static preview/);
    const beforeAssignment = traceUpdates; layerSession.assignDestination('layer-1', { destinationId: 'system-audio', channelId: 'left' });
    assert.equal(traceUpdates, beforeAssignment, 'destination assignment does not update waveform rendering');
    layerSession.assignSource('layer-1', layerSession.sourceReference('channel-2')); assert.equal(traceUpdates, beforeAssignment + 1);
    layerSession.assignSource('layer-1', layerSession.sourceReference('channel-1'));
    lines.length = 0; preview.draw(); const firstY = lines.at(-2);
    selector.value = "layer-2"; lines.length = 0; preview.draw(); assert.notEqual(lines.at(-2), firstY);
    requests.get("first")({ ok: true, arrayBuffer: async () => wav(32767, 0) }); await first;
    assert.match(status.textContent, /ready/); assert.equal(selector.children.length, 2);
    const pending = preview.load("third", "third.wav"); host.isConnected = false;
    requests.get("third")({ ok: true, arrayBuffer: async () => wav(0, 0) }); await pending;
    assert.notEqual(status.textContent, "Waveform ready (static preview; playback is separate; layers are temporary)"); preview.dispose();
  } finally { globalThis.fetch = savedFetch; globalThis.document = savedDocument; globalThis.AudioContext = savedAudio; }
});

test("existing WAV and CSV associations remain intact", async () => {
  const map = parseModuleMapCsv(await readFile(new URL("../../../ModuleMap.csv", import.meta.url), "utf8"));
  assert.equal(map.wav.editor, "SoundFamilyEditor.mjs"); assert.equal(map.wav.viewer, "ViewAudio.mjs");
  assert.equal(map.csv.editor, "CSVeditor.mjs"); assert.equal(map.csv.viewer, "ViewCSV.mjs");
});
