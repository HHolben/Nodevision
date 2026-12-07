// Nodevision/ApplicationSystem/Instrumentation/client/ProtectedRecordingUi.mjs
// Explicit controls for revision-aware private recordings on the protected session's bounded service.
export function createProtectedRecordingUi({ document, getDocument, canReplace, ready, replace, redraw, status, run }) {
  const el = id => document.getElementById(id), endpoint = new URL('recordings', location.href);
  let identity = null;
  const direct = event => { if (!event.isTrusted) throw Error('Private recording operations require a direct user action.'); };
  const failure = async response => { let value; try { value = await response.json(); } catch {} throw Error(value?.error || 'Private recording storage is unavailable.'); };
  const request = async (url, options) => { const response = await fetch(url, options); if (!response.ok) await failure(response); return response; };
  const identifier = () => [...crypto.getRandomValues(new Uint8Array(24))].map(value => value.toString(16).padStart(2, '0')).join('');
  async function refresh() {
    const ids = await (await request(endpoint)).json();
    if (!Array.isArray(ids) || ids.length > 10000 || ids.some(id => !/^[a-f0-9]{48}$/.test(id))) throw Error('Invalid private recording list.');
    const select = el('private-recordings'); select.replaceChildren();
    for (const id of ids) { const option = document.createElement('option'); option.value = id; option.textContent = `Recording ${id.slice(0, 12)}`; select.append(option); }
    if (identity && ids.includes(identity)) select.value = identity;
    el('private-info').textContent = `${ids.length} private recording(s) available.`;
  }
  async function save(asNew) {
    if (!ready()) throw Error('Finish the current acquisition before saving.');
    const current = getDocument(), wasNew = asNew || !identity, id = wasNew ? identifier() : identity;
    const clean = await current.save(async ({ bytes, expected }) => {
      const response = await request(`${endpoint}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'If-Match': wasNew ? 'new' : expected }, body: bytes });
      const result = await response.json();
      if (!/^[a-f0-9]{64}$/.test(result?.diskRevision || '')) throw Error('Invalid protected save response.');
      return result;
    });
    if (current === getDocument()) { identity = id; redraw(); status(clean ? 'Private recording saved.' : 'Private snapshot saved; newer edits remain unsaved.'); }
    await refresh();
  }
  el('private-refresh').addEventListener('click', run(async event => { direct(event); await refresh(); status('Private recordings refreshed.'); }));
  el('private-save').addEventListener('click', run(async event => { direct(event); await save(false); }));
  el('private-save-as').addEventListener('click', run(async event => { direct(event); await save(true); }));
  el('private-prune').addEventListener('click', run(async event => {
    direct(event); if (!ready() || getDocument().isSaving) throw Error('Finish the current acquisition or save before reviewing old revisions.');
    const id = el('private-recordings').value; if (!/^[a-f0-9]{48}$/.test(id)) throw Error('Select a private recording.');
    const url = `${endpoint}/${id}/revisions`, preview = await (await request(url)).json();
    if (!/^[a-f0-9]{64}$/.test(preview?.current || '') || !Array.isArray(preview.entries) || preview.entries.length > 1024 || preview.entries.some(item => !/^[a-f0-9]{64}$/.test(item.revision || '') || !Number.isSafeInteger(item.bytes) || item.bytes < 0)) throw Error('Invalid revision cleanup preview.');
    if (!preview.entries.length) { status('No old or orphaned revisions are available for cleanup.'); return; }
    const bytes = preview.entries.reduce((total, item) => total + item.bytes, 0);
    if (!window.confirm(`Permanently delete ${preview.entries.length} old or orphaned revision(s), freeing approximately ${bytes} bytes? The current saved revision will be kept. This cannot be undone.${preview.hasMore ? ' More revisions remain; review again after cleanup.' : ''}`)) { status('Revision cleanup cancelled.'); return; }
    const response = await request(url, { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'If-Match': preview.current }, body: JSON.stringify(preview.entries.map(item => item.revision)) });
    const result = await response.json(); if (result.removed !== preview.entries.length) throw Error('Revision cleanup result is unconfirmed; refresh and inspect the recording.');
    status(`Removed ${result.removed} old or orphaned revision(s); the current saved revision was kept.`);
  }));
  el('private-open').addEventListener('click', run(async event => {
    direct(event); if (!canReplace()) return;
    const id = el('private-recordings').value, current = getDocument(), revision = current.revision;
    if (!/^[a-f0-9]{48}$/.test(id)) throw Error('Select a private recording.');
    const response = await request(`${endpoint}/${id}`), diskRevision = response.headers.get('X-Recording-Revision'), bytes = await response.arrayBuffer();
    if (!/^[a-f0-9]{64}$/.test(diskRevision || '') || getDocument() !== current || current.revision !== revision || current.isSaving || !ready()) throw Error('The recording changed while opening the private copy.');
    replace(bytes, { id, diskRevision }); status('Opened a private recording.');
  }));
  return Object.freeze({ setIdentity(value) { identity = value?.id || null; } });
}
