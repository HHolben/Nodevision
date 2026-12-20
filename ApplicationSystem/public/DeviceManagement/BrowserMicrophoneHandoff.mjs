// Nodevision/ApplicationSystem/public/DeviceManagement/BrowserMicrophoneHandoff.mjs
// This module opens an isolated microphone window and binds reviewed results to one workspace editor.
import { createHandoffRecordingProvider } from './HandoffRecordingCatalog.mjs';

const base = '/api/instrumentation/browser-microphone/sessions';
async function json(path, { method = 'GET', body, keepalive = false } = {}) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 10000);
  try {
    let response;
    try { response = await fetch(`${base}${path}`, { method, credentials: 'same-origin', cache: 'no-store', keepalive, signal: abort.signal,
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); }
    catch { throw Error('Microphone service connection lost. Check that Nodevision is running, then authorize the microphone again.'); }
    let value;
    try { value = await response.json(); } catch {
      const error = Error('The microphone service returned an unexpected response. The browser and server may be incompatible; reload Nodevision after updating the installation.'); error.status = response.status; throw error;
    }
    if (!response.ok) {
      const detail = typeof value?.error === 'string' ? value.error.slice(0, 256) : '';
      const message = [401, 403].includes(response.status) ? 'Workspace access was denied or expired. Sign in again and authorize the microphone.'
        : [404, 405, 501].includes(response.status) ? 'The microphone service endpoint is unavailable or incompatible. Update Nodevision, reload the page, and authorize the microphone again.'
        : response.status === 409 ? `Microphone request rejected${detail ? `: ${detail}` : '.'} Check the recording settings and authorize the microphone again if the session has ended.`
        : 'Microphone service unavailable. Check that Nodevision is running, then authorize the microphone again.';
      const error = Error(message); error.status = response.status; throw error;
    }
    return value;
  } finally { clearTimeout(timer); }
}

export function createBrowserMicrophoneHandoff({ notify = () => {}, environment = globalThis } = {}) {
  let current, disposed = false, timer, generation = 0;
  const shellOrigin = (() => {
    try {
      if (!environment.location || !environment.parent || environment.parent === environment) return '';
      const origin = new URL(environment.location.href).searchParams.get('nodevisionShell');
      const shell = new URL(origin), workspace = new URL(environment.location.href);
      return shell.protocol === 'http:' && shell.hostname === workspace.hostname && shell.port && shell.origin === origin && shell.origin !== workspace.origin ? shell.origin : '';
    } catch { return ''; }
  })();
  function shellMessage(type, extra = {}) { if (shellOrigin) environment.parent.postMessage({ type, ...extra }, shellOrigin); }
  function verifyShell() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { environment.removeEventListener('message', receive); reject(Error('Trusted microphone interface is unavailable.')); }, 3000);
      function receive(event) {
        if (event.source !== environment.parent || event.origin !== shellOrigin || event.data?.type !== 'nodevision-shell-ready') return;
        clearTimeout(timer); environment.removeEventListener('message', receive); resolve();
      }
      environment.addEventListener('message', receive); shellMessage('nodevision-shell-hello');
    });
  }
  function openShell(url, nonce) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { environment.removeEventListener('message', receive); reject(Error('Trusted microphone interface did not open.')); }, 3000);
      function receive(event) {
        if (event.source !== environment.parent || event.origin !== shellOrigin || event.data?.type !== 'nodevision-shell-open-result' || event.data.nonce !== nonce) return;
        clearTimeout(timer); environment.removeEventListener('message', receive);
        if (event.data.accepted === true) resolve(); else reject(Error('Close the current microphone panel before authorizing another input.'));
      }
      environment.addEventListener('message', receive); shellMessage('nodevision-shell-open-microphone', { url, nonce });
    });
  }
  function announce() { try { notify(); } catch { /* Observer failures do not grant access. */ } }
  function stopPolling() { if (timer) clearInterval(timer); timer = undefined; }
  async function close(item) { if (!item || item.closed) return; item.closed = true; if (current === item) { current = null; stopPolling(); } announce(); if (item.id && !item.terminal) await json(`/${item.id}/close`, { method: 'POST', keepalive: true }).catch(() => {}); }
  async function refresh() {
    const item = current; if (!item?.id || item.closed || item.terminal || disposed || item.polling) return;
    item.polling = true;
    try { const status = await json(`/${item.id}/status`); if (current === item && !item.closed) { item.failureSince = null; const ended = status.state === 'window-disconnected'; if (ended) { item.terminal = true; stopPolling(); } const ready = !ended && status.available === true && [1, 2].includes(status.outputChannels), outputChannels = ready ? status.outputChannels : null; if (item.ready !== ready || item.status !== status.state || item.selectedLabel !== status.selectedLabel || item.outputChannels !== outputChannels) { item.ready = ready; item.status = status.state; item.selectedLabel = status.selectedLabel; item.outputChannels = outputChannels; announce(); } } }
    catch (error) { if (current === item && !item.closed) { item.failureSince ??= Date.now(); const expired = [403, 404, 409].includes(error.status); const interrupted = Date.now() - item.failureSince >= 15000; if (expired || interrupted) { item.terminal = true; stopPolling(); } const ready = !expired && !interrupted && item.ready; const state = expired ? 'expired' : 'connection-interrupted'; if (item.ready !== ready || item.status !== state) { item.ready = ready; item.status = state; announce(); } } }
    finally { item.polling = false; }
  }
  return Object.freeze({
    async authorize(event, source) {
      if (disposed || event?.isTrusted !== true || !source?.discoveryOnly || !source.id || !source.instanceId) throw Error('Select a discovered microphone and use the authorization button.');
      const popup = shellOrigin ? null : environment.open('about:blank', '_blank'); if (!shellOrigin && !popup) throw Error('Allow pop-up windows to authorize the microphone.');
      const previous = current; if (previous) await close(previous);
      const item = { source: source.id, instance: source.instanceId, generation: ++generation, ready: false, closed: false, label: source.name }; current = item; announce();
      try {
        if (shellOrigin) await verifyShell();
        const created = await json('', { method: 'POST', body: { label: source.name, ...(shellOrigin ? { embedded: true } : {}) } });
        if (!/^[a-f0-9]{48}$/.test(created.id || '') || !/^http:\/\/nodevision-microphone-[a-f0-9]{32}\.localhost:[0-9]+\/launch\/[a-f0-9]{64}$/.test(created.launchUrl || '')) throw Error('Invalid isolated microphone launch.');
        item.id = created.id;
        if (disposed || current !== item || item.closed) { await json(`/${item.id}/close`, { method: 'POST', keepalive: true }).catch(() => {}); throw Error('Microphone authorization was cancelled.'); }
        if (shellOrigin) await openShell(created.launchUrl, `${item.generation}-${created.id}`);
        else popup.location.replace(created.launchUrl);
        if (disposed || current !== item || item.closed) throw Error('Microphone authorization was cancelled.');
        if (!timer) timer = setInterval(() => { void refresh(); }, 1000);
        return shellOrigin ? 'Complete microphone authorization in the recording panel.' : 'Complete microphone selection and authorization in the isolated window.';
      } catch (error) { try { popup?.close(); } catch {} await close(item); throw error; }
    },
    project(item) {
      if (!current || current.source !== item.id || current.instance !== item.instanceId) return item;
      if (!current.ready) return Object.freeze({ ...item, authorization: current.status === 'permission-denied' ? 'browser permission denied' : current.status === 'waiting-permission' ? 'waiting for browser permission' : 'authorization pending', diagnostic: current.status === 'permission-denied' ? `Browser microphone permission denied ${shellOrigin ? 'in the recording panel' : 'in the isolated window'}.` : ['window-disconnected', 'expired'].includes(current.status) ? (shellOrigin ? 'The microphone session ended. Click Authorize Microphone to reconnect.' : 'The isolated microphone session ended. Click Authorize Microphone to open a new window.') : current.status === 'connection-interrupted' ? (current.terminal ? 'The microphone connection failed. Click Authorize Microphone to reconnect.' : 'The microphone connection was interrupted. If it does not recover, click Authorize Microphone again.') : `Complete microphone authorization ${shellOrigin ? 'in the recording panel' : 'in the isolated window'}.` });
      return Object.freeze({ ...item, availability: 'available', discoveryOnly: false, adapterImplemented: true, authorization: `authorized ${shellOrigin ? 'in recording panel' : 'in isolated window'} as ${current.selectedLabel}`,
        channels: Object.freeze(Array.from({ length: current.outputChannels }, (_, i) => `input-${i + 1}`)), channelUnits: Object.freeze(Array.from({ length: current.outputChannels }, () => 'normalized')), diagnostic: shellOrigin ? 'Microphone ready.' : 'Ready; the microphone was selected in the isolated window.' });
    },
    resolve(id, instanceId) {
      const item = current; if (!item || item.closed || !item.ready || item.source !== id || item.instance !== instanceId) return null;
      const request = async (path, options) => { const result = await json(`/${item.id}${path}`, options); if (shellOrigin && path === '/requests' && options?.method === 'POST') shellMessage('nodevision-shell-show-microphone'); if (result?.state === 'failed') result.reason = 'Microphone acquisition or result release was declined or interrupted.'; return result; };
      const waitForCancellation = async token => { for (let i = 0; i < 30; i++) { const result = await request(`/requests/${token}/cleanup`); if (result.confirmed) return; await new Promise(resolve => setTimeout(resolve, 200)); } throw Error('Microphone cleanup could not be confirmed.'); };
      const authorizedChannels = item.outputChannels;
      return Object.freeze({ mode: 'reviewed', kind: 'microphone', embedded: Boolean(shellOrigin), startLabel: 'Record', defaultChannels: Array.from({ length: authorizedChannels }, (_, index) => index), recordingSessionKey: item.generation,
        createProvider: (_selected, document) => createHandoffRecordingProvider(document, { request, waitForCancellation, deviceName: item.selectedLabel, metadataSource: 'Browser microphone', metadataNote: 'Explicitly released from the trusted browser microphone interface.', checkProtocolStates: true, statusMessages: shellOrigin ? { submitting: 'Submitting recording request', submitted: 'Recording request submitted; waiting for the recording panel', pending: 'Waiting for microphone approval in the recording panel', reviewing: 'Recording request received; review and start recording in the recording panel', acquiring: 'Microphone recording in progress', releasing: 'Approve the recording in the recording panel', transferring: 'Preparing recording preview' } : { submitting: 'Submitting recording request', submitted: 'Recording request submitted; waiting for the microphone window', pending: 'Waiting for microphone approval in the isolated window', reviewing: 'Recording request received; review and start recording in the isolated window', acquiring: 'Microphone recording in progress', releasing: 'Approve result release in the isolated window', transferring: 'Receiving released recording' } }),
        configure(settings, selected) { if (current !== item || item.closed || !item.ready || item.outputChannels !== authorizedChannels || !Array.isArray(selected.channels) || selected.channels.length !== authorizedChannels || selected.channels.some((value, index) => value !== index)) throw Error('Choose the channels matching the authorized microphone output.'); return { ...settings, channels: selected.channels.length, channelIds: selected.channels.map(index => `input-${index + 1}`), unit: 'normalized' }; } });
    },
    async closeOther(id, instanceId) { if (current && (current.source !== id || current.instance !== instanceId)) await close(current); },
    dispose() { if (disposed) return; disposed = true; clearInterval(timer); void close(current); }
  });
}
