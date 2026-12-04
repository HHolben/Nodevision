// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameDocument.test.mjs
// This module tests canonical frame-session coordination and asynchronous saving using surface and source doubles.

import assert from 'node:assert/strict';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';

const original = '<!doctype html><html><head><script>authored()</script></head><body>first</body></html>';
const render = state => `<!doctype html><html><head><script>authored()</script>${state.title ? `<meta content="${state.title}">` : ''}${state.style ? `<meta style="${state.style}">` : ''}</head><body>${state.text}</body></html>`;
function fixture(selection = null, initialStyle = null) {
  let active = true, disposed = 0, observer, saved, finishSave, rejectSave, notifications = 0, digestCount = 0, serializationFails = false;
  const listeners = new Map(), root = { text: 'first' };
  if (initialStyle !== null) root.style = initialStyle;
  const textNode = { nodeType: 3, parentElement: { closest: () => null }, get data() { return root.text; }, set data(value) { root.text = value; } };
  const element = { nodeType: 1, closest: () => null, getAttribute: name => root[name] ?? null,
    setAttribute(name, value) { root[name] = value; }, removeAttribute(name) { delete root[name]; },
    style: { getPropertyValue(name) { return (root.style || '').includes('/*blocked') ? '' : [...(root.style || '').matchAll(/([\w-]+)\s*:\s*([\w-]+)\s*(!important)?/g)].filter(match => match[1] === name).at(-1)?.[2] || ''; },
      getPropertyPriority() { return (root.style || '').includes('!important') ? 'important' : ''; } } };
  root.contains = node => node === textNode || node === element;
  const surface = { ready: Promise.resolve(), assertCurrent() { if (!active) throw Error('frame invalid'); },
    root: () => root, head: () => ({}), hidden: () => ({}), setBase() {},
    listen(_target, type, handler) { listeners.set(type, handler); } };
  class Observer {
    constructor(callback) { this.callback = callback; this.records = []; observer = this; }
    observe() {}
    takeRecords() { return this.records.splice(0); }
    disconnect() { this.disconnected = true; }
    mutate(record) { this.records.push(record); }
    deliver() { this.callback(this.takeRecords()); }
  }
  let canonical;
  const model = createHtmlFrameDocument(surface, 'page.html', {
    request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
    digest: async () => `test-revision-${++digestCount}`, cloneBody: value => ({ ...value }), MutationObserver: Observer,
    createCanonical: null, createSource: options => {
      assert.equal(options.canonical, true);
      const state = { text: 'first' };
      if (initialStyle !== null) state.style = initialStyle;
      canonical = { html: () => render(state), idForProjection: node => node === textNode ? 'text' : node === element ? 'element' : null,
        transact(operation, synchronize, validate) {
          const key = operation.type === 'text' ? 'text' : operation.name || 'title', before = state[key] ?? null;
          if (operation.expected !== undefined && operation.expected !== before) throw Error('preimage');
          state[key] = operation.value;
          try { validate(render(state)); synchronize(); } catch (error) { state[key] = before; throw error; }
          return before !== operation.value;
        } };
      return { originalContent: original, canonical, load() {}, serialize(value) {
        if (serializationFails) throw Error('projection serialization failed');
        return render(value);
      }, dispose() { disposed++; } };
    },
    saveRevision: async (payload, expected) => { saved = { payload, expected }; return new Promise((resolve, reject) => { finishSave = resolve; rejectSave = reject; }); },
    onChange: () => notifications++, getSelection: () => selection
  });
  function nativeEdit(value, inputType = 'insertText') {
    const range = { startContainer: textNode, endContainer: textNode, startOffset: 0, endOffset: textNode.data.length };
    let prevented = false;
    listeners.get('beforeinput')({ isTrusted: true, inputType, data: value, cancelable: true, getTargetRanges: () => [range], preventDefault() { prevented = true; } });
    if (!prevented) { root.text = value; observer.mutate({ type: 'characterData', target: textNode }); listeners.get('input')({ isTrusted: true }); }
    return prevented;
  }
  return { model, root, textNode, element, listeners, nativeEdit, get observer() { return observer; }, get saved() { return saved; },
    finish: value => finishSave(value), fail: error => rejectSave(error), invalidate: () => { active = false; },
    breakSerialization: () => { serializationFails = true; }, get disposed() { return disposed; }, get notifications() { return notifications; } };
}
const f = fixture();
await f.model.open();
assert.equal(f.model.isDirty, false);
await assert.rejects(f.model.open(), /already been opened/);
f.model.setText(f.textNode, 'edited'); f.model.setTitle(f.element, 'edited title');
assert.match(f.model.html(), /edited title/);
assert.equal(f.model.isDirty, true);
const revision = f.model.revision;
assert.throws(() => f.model.setText(f.textNode, ''), /empty document/);
assert.equal(f.root.text, 'edited'); assert.equal(f.model.revision, revision);
assert.throws(() => f.model.setText({ nodeType: 3 }, 'outside'), /text node/);
assert.equal(f.nativeEdit('native edit'), false);
assert.match(f.model.html(), /native edit/);
assert.equal(f.model.history.undo(), true); assert.match(f.model.html(), /edited<\/body>/);
assert.equal(f.model.history.redo(), true); assert.match(f.model.html(), /native edit/);
assert.equal(f.nativeEdit('ignored', 'insertFromPaste'), true);
assert.match(f.model.html(), /native edit/);
await assert.rejects(f.model.save('other.html'), /different document/);
const saving = f.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(f.saved.expected, 'test-revision-1'); assert.match(f.saved.payload.content, /native edit/);
await assert.rejects(f.model.save(), /already in progress/);
f.model.setText(f.textNode, 'later'); f.finish({ success: true }); await saving;
assert.equal(f.model.isDirty, true); assert.match(f.model.recoveryHtml(), /later/);
const secondSave = f.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(f.saved.expected, 'test-revision-2'); f.finish({ notSaved: true }); await secondSave;
assert.equal(f.model.isDirty, true, 'a refused save preserves the newer canonical change');
f.invalidate(); assert.match(f.model.html(), /later/);
const afterNavigation = f.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
assert.match(f.saved.payload.content, /later/); f.finish({ success: true }); await afterNavigation;
assert.match(f.model.recoveryHtml(), /later/);
f.model.dispose(); f.model.dispose(); assert.equal(f.disposed, 1); assert.equal(f.observer.disconnected, true);
assert.throws(() => f.model.recoveryHtml(), /No canonical/);

const changed = fixture(); await changed.model.open();
changed.root.text = 'unauthorized'; changed.observer.mutate({ type: 'characterData', target: changed.textNode }); changed.observer.deliver();
assert.equal(changed.model.isDirty, true); assert.throws(() => changed.model.html(), /uncommitted/);
assert.equal(changed.nativeEdit('laundered'), true);
assert.match(changed.model.recoveryHtml(), /first/); assert.doesNotMatch(changed.model.recoveryHtml(), /unauthorized/);
changed.model.dispose();

const dirtyNavigation = fixture(); await dirtyNavigation.model.open();
dirtyNavigation.root.text = 'uncommitted'; dirtyNavigation.observer.mutate({ type: 'characterData', target: dirtyNavigation.textNode });
dirtyNavigation.invalidate();
assert.throws(() => dirtyNavigation.model.html(), /uncommitted/);
await assert.rejects(dirtyNavigation.model.save(), /uncommitted/);
dirtyNavigation.model.dispose();

const brokenProjection = fixture(); await brokenProjection.model.open(); brokenProjection.breakSerialization();
assert.throws(() => brokenProjection.model.html(), /projection serialization failed/);
assert.equal(brokenProjection.model.isDirty, true);
assert.match(brokenProjection.model.recoveryHtml(), /first/);
brokenProjection.model.dispose();

const history = fixture(); await history.model.open();
history.model.setText(history.textNode, 'second'); history.model.setTitle(history.element, 'tip');
assert.equal(history.model.history.undo(), true); assert.doesNotMatch(history.model.html(), /content="tip"/);
assert.equal(history.model.history.undo(), true); assert.equal(history.model.isDirty, false);
assert.equal(history.model.history.redo(), true); assert.equal(history.model.isDirty, true);
history.model.setText(history.textNode, 'third'); assert.equal(history.model.history.canRedo(), false);
history.root.text = 'external'; history.observer.mutate({ type: 'characterData', target: history.textNode });
assert.throws(() => history.model.history.undo(), /target has changed/);
assert.equal(history.model.history.canUndo(), true);
history.model.dispose();

const styled = fixture(); await styled.model.open();
styled.model.setStyle(styled.element, 'font-weight', 'bold');
assert.match(styled.model.html(), /font-weight: bold;/);
assert.equal(styled.model.revision, 1); assert.equal(styled.model.isDirty, true);
assert.equal(styled.model.setStyle(styled.element, 'font-weight', 'bold'), false);
assert.equal(styled.model.revision, 1);
styled.model.setStyle(styled.element, 'text-align', 'center');
assert.match(styled.model.html(), /font-weight: bold;.*text-align: center;/);
assert.equal(styled.model.history.undo(), true); assert.doesNotMatch(styled.model.html(), /text-align/);
assert.equal(styled.model.history.redo(), true); assert.match(styled.model.html(), /text-align: center/);
const beforeInvalidStyle = styled.model.html(), beforeInvalidRevision = styled.model.revision;
assert.throws(() => styled.model.setStyle(styled.element, 'font-weight', 'url(evil)'), /not supported/);
assert.throws(() => styled.model.setAttribute(styled.element, 'style', 'color: red'), /supported attribute/);
assert.equal(styled.model.html(), beforeInvalidStyle); assert.equal(styled.model.revision, beforeInvalidRevision);
styled.model.dispose();

const failedStyle = fixture(); await failedStyle.model.open();
failedStyle.breakSerialization();
assert.throws(() => failedStyle.model.setStyle(failedStyle.element, 'font-weight', 'bold'), /serialization failed/);
assert.equal(failedStyle.element.getAttribute('style'), null);
assert.equal(failedStyle.model.revision, 0); assert.equal(failedStyle.model.history.canUndo(), false);
failedStyle.model.dispose();

for (const initial of ['font-weight: normal !important', '/*blocked']) {
  const blockedStyle = fixture(null, initial); await blockedStyle.model.open();
  const before = blockedStyle.model.html();
  assert.throws(() => blockedStyle.model.setStyle(blockedStyle.element, 'font-weight', 'bold'), /prevents this style/);
  assert.equal(blockedStyle.model.html(), before); assert.equal(blockedStyle.element.getAttribute('style'), initial);
  assert.equal(blockedStyle.model.revision, 0); assert.equal(blockedStyle.model.isDirty, false);
  blockedStyle.model.dispose();
}

const restored = [];
const selected = fixture({ capture() {}, bookmark: () => ({ element: [0], range: null }), restore: mark => restored.push(mark) });
await selected.model.open(); selected.model.setText(selected.textNode, 'selected'); selected.model.history.undo();
assert.deepEqual(restored, [{ element: [0], range: null }]); selected.model.dispose();

const saveUndo = fixture(); await saveUndo.model.open(); saveUndo.model.setText(saveUndo.textNode, 'being saved');
const inflight = saveUndo.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
saveUndo.model.history.undo();
assert.equal(saveUndo.model.isDirty, true, 'a pending write keeps the editor guarded after undo to the prior baseline');
saveUndo.finish({ success: true }); await inflight;
assert.equal(saveUndo.model.isDirty, true, 'the undone content differs from the completed write'); saveUndo.model.dispose();

const late = fixture(); await late.model.open(); late.model.setText(late.textNode, 'unsaved');
const pending = late.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
late.model.dispose(); const count = late.notifications; late.finish({ success: true }); await pending;
assert.equal(late.notifications, count);

const failed = fixture(); await failed.model.open(); failed.model.setText(failed.textNode, 'unsaved');
const rejected = failed.model.save(); await new Promise(resolve => setTimeout(resolve, 0));
failed.fail(Error('disk unavailable')); await assert.rejects(rejected, /disk unavailable/);
assert.equal(failed.model.isDirty, true); assert.match(failed.model.html(), /unsaved/);
failed.model.dispose();

let resolveFetch, created = false;
const opening = createHtmlFrameDocument({ ready: Promise.resolve(), assertCurrent() {} }, 'late.html', {
  request: () => new Promise(resolve => { resolveFetch = resolve; }), digest: async () => 'revision',
  createCanonical: null, createSource: () => { created = true; return {}; }
});
const open = opening.open(); await new Promise(resolve => setTimeout(resolve, 0)); opening.dispose();
resolveFetch({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) });
await assert.rejects(open, /disposed/); assert.equal(created, false);

let finishResources, resourcesStarted, frameStarts = 0, resourceDisposals = 0;
const preparing = new Promise(resolve => { resourcesStarted = resolve; });
const delayed = createHtmlFrameDocument({ start() { frameStarts++; }, ready: Promise.resolve(), assertCurrent() {} }, 'late-resources.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }), digest: async () => 'revision',
  createImageResources: () => ({ prepare() { resourcesStarted(); return new Promise(resolve => { finishResources = resolve; }); }, dispose() { resourceDisposals++; } })
});
const delayedOpen = delayed.open(); await preparing; delayed.dispose(); finishResources();
await assert.rejects(delayedOpen, /disposed/);
assert.equal(frameStarts, 0, 'a disposed document cannot create a late editing frame');
assert.equal(resourceDisposals, 1);
