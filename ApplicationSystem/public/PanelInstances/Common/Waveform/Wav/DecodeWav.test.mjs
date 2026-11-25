// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/DecodeWav.test.mjs
// This module tests WAV container validation, native sample fidelity, multichannel deinterleaving, extensible format handling, and reduction without browser audio APIs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeWav } from "./DecodeWav.mjs";
import { channelRaw, channelPhysical } from "../Channel.mjs";
import { reduceWaveform } from "../Reduction.mjs";

// Construct small WAV byte streams with independently controlled format fields.
function fixture({ bits = 16, format = 1, channels = 1, values = [0], rate = 48000, extensible = false, mask = 0, reverse = false } = {}) {
  const bytes = bits / 8, frames = values.length / channels, fmtSize = extensible ? 40 : 16;
  const raw = new Uint8Array(frames * channels * bytes), v = new DataView(raw.buffer);
  values.forEach((x, i) => { const p = i * bytes;
    if (format === 3) bits === 32 ? v.setFloat32(p, x, true) : v.setFloat64(p, x, true);
    else if (bits === 8) v.setUint8(p, x); else if (bits === 16) v.setInt16(p, x, true);
    else if (bits === 24) { v.setUint8(p, x & 255); v.setUint8(p + 1, x >> 8 & 255); v.setUint8(p + 2, x >> 16 & 255); }
    else v.setInt32(p, x, true);
  });
  const fmt = new Uint8Array(fmtSize), f = new DataView(fmt.buffer);
  f.setUint16(0, extensible ? 0xfffe : format, true); f.setUint16(2, channels, true); f.setUint32(4, rate, true);
  f.setUint32(8, rate * channels * bytes, true); f.setUint16(12, channels * bytes, true); f.setUint16(14, bits, true);
  if (extensible) { f.setUint16(16, 22, true); f.setUint16(18, bits, true); f.setUint32(20, mask, true); f.setUint32(24, format, true); fmt.set([0,0,16,0,128,0,0,170,0,56,155,113], 28); }
  const chunk = (name, data) => { const result = new Uint8Array(8 + data.length + data.length % 2); result.set([...name].map(c => c.charCodeAt(0))); new DataView(result.buffer).setUint32(4, data.length, true); result.set(data, 8); return result; };
  const chunks = [chunk("JUNK", new Uint8Array([7])), ...(reverse ? [chunk("data", raw), chunk("fmt ", fmt)] : [chunk("fmt ", fmt), chunk("data", raw)])];
  const out = new Uint8Array(12 + chunks.reduce((n, x) => n + x.length, 0)); out.set([82,73,70,70,0,0,0,0,87,65,86,69]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true); let p = 12; for (const c of chunks) { out.set(c, p); p += c.length; } return out;
}

test("all uncompressed numeric representations retain samples and calibrate", () => {
  for (const [bits, format, values] of [[8,1,[0,128,255]], [16,1,[-32768,0,32767]], [24,1,[-8388608,-1,8388607]], [32,1,[-2147483648,0,2147483647]], [32,3,[-1.5,0,2]], [64,3,[-1.5,Math.PI,2]]]) {
    const doc = decodeWav(fixture({ bits, format, values, reverse: true }), { filename: "test.wav" }); const c = doc.channels[0];
    assert.equal(c.count, values.length); values.forEach((value, i) => assert.equal(channelRaw(c, i), value));
    assert.equal(c.timing.rate, 48000); assert.equal(doc.metadata.bitsPerSample, bits);
    if (format === 1) { assert.equal(channelPhysical(c, 0), -1); assert.ok(channelPhysical(c, 2) < 1); }
    else assert.equal(channelPhysical(c, 0), -1.5);
    reduceWaveform(c, { buckets: 2 }); values.forEach((value, i) => assert.equal(channelRaw(c, i), value));
  }
});

test("multichannel order and extensible speaker labels", () => {
  for (const channels of [2, 4]) {
    const values = Array.from({ length: channels * 2 }, (_, i) => i - 3);
    const doc = decodeWav(fixture({ channels, values, extensible: true, mask: (1 << channels) - 1 }));
    assert.equal(doc.channels.length, channels); assert.equal(doc.channels[0].name, "Front Left");
    for (let c = 0; c < channels; c++) { assert.equal(channelRaw(doc.channels[c], 0), values[c]); assert.equal(channelRaw(doc.channels[c], 1), values[channels + c]); }
  }
  assert.equal(decodeWav(fixture({ channels: 2, values: [0,1] })).channels[1].name, "Channel 2");
  assert.equal(channelPhysical(decodeWav(fixture({ bits: 32, format: 3, extensible: true, values: [1.25] })).channels[0], 0), 1.25);
});

test("malformed, unsupported and nonfinite input is rejected", () => {
  const base = fixture(); const mutate = fn => { const b = base.slice(); fn(new DataView(b.buffer), b); return b; };
  assert.throws(() => decodeWav(base.slice(0, 10))); assert.throws(() => decodeWav(base.slice(0, -1)));
  assert.throws(() => decodeWav(mutate(v => v.setUint32(4, 0xffffffff, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint16(30, 0, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint16(32, 0, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint32(34, 0, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint16(30, 6, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint16(42, 3, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint32(54, 1, true))));
  assert.throws(() => decodeWav(mutate(v => v.setUint32(54, 20, true))));
  assert.throws(() => decodeWav(fixture({ bits: 32, format: 3, values: [Infinity] })));
  const ext = fixture({ extensible: true }); const pos = 12 + 10 + 8; ext[pos + 18] = 12;
  assert.throws(() => decodeWav(ext), /valid bits/);
  const badGuid = fixture({ extensible: true }); badGuid[pos + 30] = 5; assert.throws(() => decodeWav(badGuid), /GUID/);
  const badMask = fixture({ channels: 2, values: [0, 1], extensible: true, mask: 1 }); assert.throws(() => decodeWav(badMask), /mask/);
});
