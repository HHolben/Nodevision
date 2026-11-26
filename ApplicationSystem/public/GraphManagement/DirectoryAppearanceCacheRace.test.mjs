// Nodevision/ApplicationSystem/public/GraphManagement/DirectoryAppearanceCacheRace.test.mjs
// This test verifies directory appearance cache ordering when reads, full refreshes and saves finish out of order.
import test from 'node:test';
import assert from 'node:assert/strict';

const response = payload => ({ok: true, json: async () => payload});
const record = color => ({appearance: {fillColor: color}});

test('a delayed per-directory read does not overwrite a completed save', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?save-race');
  const oldFetch = globalThis.fetch, oldWindow = globalThis.window, oldEvent = globalThis.CustomEvent;
  let resolveRead;
  globalThis.window = {dispatchEvent() {}};
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => options.method === 'POST'
    ? response({success: true, appearance: {fillColor: '#00FF00'}})
    : new Promise(resolve => { resolveRead = resolve; });
  try {
    const pending = client.readDirectoryAppearance('sample');
    await client.saveDirectoryAppearance('sample', {fillColor: '#00FF00'});
    resolveRead(response({directories: {sample: record('#FF0000')}}));
    await pending;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#00FF00');
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
    globalThis.CustomEvent = oldEvent;
  }
});

test('a delayed full refresh does not overwrite a completed save', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?full-save-race');
  const oldFetch = globalThis.fetch, oldWindow = globalThis.window, oldEvent = globalThis.CustomEvent;
  let resolveRead;
  globalThis.window = {dispatchEvent() {}};
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => options.method === 'POST'
    ? response({success: true, appearance: {fillColor: '#00FF00'}})
    : new Promise(resolve => { resolveRead = resolve; });
  try {
    const pending = client.loadDirectoryAppearanceMap({force: true});
    await client.saveDirectoryAppearance('sample', {fillColor: '#00FF00'});
    resolveRead(response({directories: {sample: record('#FF0000')}}));
    await pending;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#00FF00');
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
    globalThis.CustomEvent = oldEvent;
  }
});

test('a save does not mark unrelated directory metadata as already loaded', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?save-other-path');
  const oldFetch = globalThis.fetch, oldWindow = globalThis.window, oldEvent = globalThis.CustomEvent;
  let reads = 0;
  globalThis.window = {dispatchEvent() {}};
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') return response({success: true, appearance: {fillColor: '#00FF00'}});
    reads++;
    return response({directories: {other: record('#123456')}});
  };
  try {
    await client.saveDirectoryAppearance('sample', {fillColor: '#00FF00'});
    const other = await client.readDirectoryAppearance('other');
    assert.equal(reads, 1);
    assert.equal(other.fillColor, '#123456');
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
    globalThis.CustomEvent = oldEvent;
  }
});

test('an older full refresh cannot overwrite a newer completed refresh', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?full-order');
  const oldFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  try {
    const first = client.loadDirectoryAppearanceMap({force: true});
    const second = client.loadDirectoryAppearanceMap({force: true});
    requests[1](response({directories: {sample: record('#00FF00')}}));
    await second;
    requests[0](response({directories: {sample: record('#FF0000')}}));
    await first;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#00FF00');
  } finally { globalThis.fetch = oldFetch; }
});

test('an old full refresh cannot resurrect a directory appearance removed by a save', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?full-delete-race');
  const oldFetch = globalThis.fetch, oldWindow = globalThis.window, oldEvent = globalThis.CustomEvent;
  let resolveRead;
  globalThis.window = {dispatchEvent() {}};
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => options.method === 'POST'
    ? response({success: true, appearance: {}})
    : new Promise(resolve => { resolveRead = resolve; });
  try {
    const pending = client.loadDirectoryAppearanceMap({force: true});
    await client.saveDirectoryAppearance('sample', {});
    resolveRead(response({directories: {sample: record('#FF0000'), other: record('#123456')}}));
    await pending;
    assert.deepEqual(client.getCachedDirectoryAppearance('sample'), {});
    assert.equal(client.getCachedDirectoryAppearance('other').fillColor, '#123456');
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
    globalThis.CustomEvent = oldEvent;
  }
});

test('full and per-directory reads preserve the newer request for each path', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?mixed-order');
  const oldFetch = globalThis.fetch, requests = [];
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  try {
    const oldFull = client.loadDirectoryAppearanceMap({force: true});
    const newerPath = client.readDirectoryAppearance('sample');
    requests[1](response({directories: {sample: record('#00FF00')}}));
    await newerPath;
    requests[0](response({directories: {sample: record('#FF0000'), other: record('#123456')}}));
    await oldFull;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#00FF00');
    assert.equal(client.getCachedDirectoryAppearance('other').fillColor, '#123456');
    const oldPath = client.loadDirectoryAppearancesForPaths(['sample'], {force: true});
    const newerFull = client.loadDirectoryAppearanceMap({force: true});
    requests[3](response({directories: {sample: record('#0000FF')}}));
    await newerFull;
    requests[2](response({directories: {sample: record('#FF0000')}}));
    await oldPath;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#0000FF');
  } finally { globalThis.fetch = oldFetch; }
});

test('overlapping batches keep newer results only for the paths they share', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?overlapping-batches');
  const oldFetch = globalThis.fetch, requests = [];
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  try {
    const first = client.loadDirectoryAppearancesForPaths(['a', 'b']);
    const second = client.loadDirectoryAppearancesForPaths(['b', 'c'], {force: true});
    requests[1](response({directories: {b: record('#00FF00'), c: record('#0000FF')}}));
    await second;
    requests[0](response({directories: {a: record('#123456'), b: record('#FF0000')}}));
    await first;
    assert.equal(client.getCachedDirectoryAppearance('a').fillColor, '#123456');
    assert.equal(client.getCachedDirectoryAppearance('b').fillColor, '#00FF00');
    assert.equal(client.getCachedDirectoryAppearance('c').fillColor, '#0000FF');
  } finally { globalThis.fetch = oldFetch; }
});

test('a failed newer read does not restore a superseded result and permits retry', async () => {
  const client = await import('./DirectoryAppearanceClient.mjs?failed-newer');
  const oldFetch = globalThis.fetch, requests = [];
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  try {
    const older = client.readDirectoryAppearance('sample');
    const newer = client.loadDirectoryAppearancesForPaths(['sample'], {force: true});
    requests[1]({ok: false});
    await assert.rejects(newer, /Failed to load/);
    requests[0](response({directories: {sample: record('#FF0000')}}));
    await older;
    assert.deepEqual(client.getCachedDirectoryAppearance('sample'), {});
    const retry = client.readDirectoryAppearance('sample');
    requests[2](response({directories: {sample: record('#00FF00')}}));
    await retry;
    assert.equal(client.getCachedDirectoryAppearance('sample').fillColor, '#00FF00');
  } finally { globalThis.fetch = oldFetch; }
});
