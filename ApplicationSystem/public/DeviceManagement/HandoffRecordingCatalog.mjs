// Nodevision/ApplicationSystem/public/DeviceManagement/HandoffRecordingCatalog.mjs
// This module submits recording proposals and receives released microphone data.
const base = '/api/instrumentation/handoff';
async function request(path, { method = 'GET', body, keepalive = false } = {}) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 10000);
  try {
    const response = await fetch(`${base}${path}`, { method, credentials: 'same-origin', cache: 'no-store', keepalive, signal: abort.signal, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    let value; try { value = await response.json(); } catch { throw Error('Protected recording handoff is unavailable.'); }
    if (!response.ok) throw Error(value?.error || 'Protected recording handoff failed.'); return value;
  } catch (error) { if (abort.signal.aborted) throw Error('Workspace handoff request timed out.'); throw error; }
  finally { clearTimeout(timer); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const globalRequest = request;
const choice = Object.freeze({ id: 'protected-microphone', instanceId: 'protected-microphone-v1', name: 'Protected microphone (choose on protected desktop)', origin: 'unknown', availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', adapterImplemented: true, channels: Object.freeze(['input-1', 'input-2']), channelUnits: Object.freeze(['normalized', 'normalized']) });

export function createHandoffRecordingProvider(document, { request: requestOverride, waitForCancellation, statusMessages, checkProtocolStates = false, deviceName = choice.name, metadataSource = 'Protected microphone', metadataNote = 'Released from the protected instrumentation session.' } = {}) {
  const request = requestOverride || globalRequest;
  let metadata;
  return Object.freeze({
    prepare({ settings, frames, onUpdate, onSamples }) {
      const target = { documentId: document.id, revision: document.revision }, proposal = { ...target, sampleRate: settings.sampleRate, duration: settings.duration, channels: settings.channels, mode: settings.mode, startFrame: settings.startFrame, destination: settings.destination };
      let reviewState = 'pending', session;
      return Object.freeze({ get state() { return reviewState; }, description: { device: deviceName, channels: settings.channelIds, sampleRate: settings.sampleRate, maxFrames: frames, unit: 'normalized', access: 'separate acquisition and release review required', lifetime: 'once' },
        decide(decision) {
          if (reviewState !== 'pending' || !['approve', 'deny'].includes(decision)) throw Error('Recording proposal is unavailable.'); reviewState = decision === 'approve' ? 'approved' : 'denied'; if (decision === 'deny') return null;
          let state = 'created', reason = '', cleanupStatus = 'not-started', authorized = false, cancelled = false, cancellation, token, remoteState, result, taken = false, done;
          const closed = new Promise(resolve => { done = resolve; });
          const report = (count = 0) => onUpdate?.({ state, reason, frames: count, cleanupStatus });
          async function cancelRemote() { if (token) return request(`/requests/${token}/cancel`, { method: 'POST', keepalive: true }); }
          async function run() {
            try {
              reason = statusMessages?.submitting || ''; report();
              const submitted = await request('/requests', { method: 'POST', body: proposal }); token = submitted.id;
              if (!/^[a-f0-9]{48}$/.test(token || '')) throw Error(checkProtocolStates ? 'The microphone service returned an incompatible response. Update Nodevision and reload the page.' : 'Invalid handoff request identity.');
              if (cancelled) { await cancelRemote(); return; }
              reason = statusMessages?.submitted || ''; report();
              for (;;) {
                const status = await request(`/requests/${token}`); remoteState = status?.state;
                if (cancelled) return;
                if (checkProtocolStates && !['pending', 'reviewing', 'waiting-desktop', 'acquiring', 'releasing', 'transferring', 'completed', 'failed', 'cancelled', 'expired'].includes(remoteState)) throw Error('The microphone service returned an incompatible recording state. Update Nodevision and reload the page.');
                if (['failed', 'cancelled', 'expired'].includes(remoteState)) throw Error(checkProtocolStates ? (remoteState === 'expired' ? 'Recording request expired. Start a new recording; authorize the microphone again if needed.' : remoteState === 'cancelled' ? 'Recording request was cancelled. Start a new recording when ready.' : `Recording request failed${status.reason ? `: ${status.reason}` : '.'} Check the microphone panel and try again.`) : status.reason || 'Protected recording was denied or interrupted.');
                reason = (statusMessages || { pending: 'Waiting for protected companion', reviewing: 'Waiting for protected approval', 'waiting-desktop': 'Switch to the protected desktop and unlock it', acquiring: 'Protected acquisition in progress', releasing: 'Waiting for protected result release', transferring: 'Receiving released result' })[remoteState] || '';
                report(); if (remoteState === 'completed') break; await sleep(200);
              }
              const header = await request(`/requests/${token}/result`, { method: 'POST' });
              if (header?.documentId !== target.documentId || header?.revision !== target.revision || header?.sampleRate !== settings.sampleRate || header?.channels !== settings.channels || !Number.isSafeInteger(header?.frames) || header.frames < 1 || header.frames > frames || !/^[a-f0-9]{64}$/.test(header.sha256 || '')) throw Error('Released recording does not match its owning document.');
              const channels = Array.from({ length: header.channels }, () => new Float32Array(header.frames)), digestBytes = new Uint8Array(header.frames * header.channels * 4); let digestOffset = 0;
              for (let offset = 0; offset < header.frames; offset += 8192) {
                if (cancelled) return; const count = Math.min(8192, header.frames - offset), part = await request(`/requests/${token}/result/${offset}/${count}`);
                if (part?.offset !== offset || !Array.isArray(part.channels) || part.channels.length !== channels.length || part.channels.some(channel => !Array.isArray(channel) || channel.length !== count || channel.some(value => !Number.isFinite(value) || Math.abs(value) > 1))) throw Error('Released recording transfer is incomplete or malformed.');
                for (const channel of part.channels) { const view = new DataView(digestBytes.buffer, digestOffset, channel.length * 4); channel.forEach((value, index) => view.setFloat32(index * 4, value, true)); digestOffset += channel.length * 4; }
                part.channels.forEach((channel, index) => channels[index].set(channel, offset));
              }
              const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', digestBytes))].map(value => value.toString(16).padStart(2, '0')).join('');
              if (digest !== header.sha256) throw Error('Released recording failed its transfer integrity check.');
              if (cancelled || document.revision !== target.revision) throw Error('The owning WAV changed during transfer.');
              result = { frames: header.frames, sampleRate: header.sampleRate, unit: 'normalized', channelIds: [...settings.channelIds], channels };
              metadata = { version: 1, kind: 'nodevision.microphone-wav-acquisition', acquisition: { source: metadataSource, sampleRate: header.sampleRate, channels: header.channels, frames: header.frames, origin: 'unknown' }, note: metadataNote };
              authorized = true; state = 'completed'; reason = ''; cleanupStatus = 'adapter-stop-completed'; onSamples?.({ sequence: 0, startFrame: 0, sampleRate: header.sampleRate, unit: 'normalized', channelIds: [...settings.channelIds], channels }); report(header.frames);
            } catch (error) { if (!cancelled) { await cancelRemote().catch(() => {}); state = 'faulted'; reason = String(error?.message || error); cleanupStatus = 'adapter-stop-failed'; report(); } }
            finally { done(); }
          }
          session = Object.freeze({ get state() { return state; }, get reason() { return reason; }, get cleanupStatus() { return cleanupStatus; }, get authorizationCurrent() { return authorized && !cancelled; }, releasedForDocument: true, requiresFreshAuthorization: false, closed,
            async start() { if (state !== 'created') throw Error('Recording proposal already started.'); state = 'starting'; report(); void run(); },
            async stop() {
              if (!token) return this.cancel();
              if (['releasing', 'transferring', 'completed'].includes(remoteState)) return closed;
              try { await request(`/requests/${token}/stop`, { method: 'POST' }); }
              catch { const current = await request(`/requests/${token}`).catch(() => null); if (!['releasing', 'transferring', 'completed'].includes(current?.state)) return this.cancel(); }
              return closed;
            },
            cancel() { if (cancellation) return cancellation; cancelled = true; authorized = false; result = null; state = 'cancelling'; cleanupStatus = 'pending'; report();
              cancellation = (async () => { try { const response = await cancelRemote().catch(error => { if (waitForCancellation) throw error; }); if (response?.cleanupRequired && waitForCancellation) await waitForCancellation(token); state = 'cancelled'; cleanupStatus = 'adapter-stop-completed'; }
                catch (error) { state = 'faulted'; cleanupStatus = 'adapter-stop-failed'; reason = 'Microphone cleanup could not be confirmed.'; report(); throw error; }
                finally { done(); } })(); return cancellation; },
            dispose() { if (state !== 'completed') void this.cancel().catch(() => {}); },
            takeResult() { if (!authorized || cancelled || !result || taken) throw Error('Released recording is unavailable.'); taken = true; return result; }
          }); return session;
        },
        revoke() { if (session) void session.cancel().catch(() => {}); }, dispose() { session?.dispose(); }
      });
    }, captureMetadata: () => metadata
  });
}

export function createHandoffRecordingCatalog() {
  let available = false, disposed = false, generation = 0, timer, activeRefresh, status = 'Protected instrumentation status has not been checked.'; const listeners = new Set();
  const notify = () => { for (const listener of [...listeners]) { try { listener(); } catch {} } };
  const catalog = Object.freeze({ list: () => !disposed && available ? [choice] : [], subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('Active catalog and listener required.'); listeners.add(listener); return () => listeners.delete(listener); } });
  async function refresh() {
    if (disposed) throw Error('Recording handoff is disposed.');
    if (!timer) timer = setInterval(() => { if (!disposed) void refresh().catch(() => {}); }, 3000);
    if (activeRefresh) return activeRefresh;
    const token = ++generation;
    activeRefresh = (async () => {
      try { const value = await request('/status'); if (!disposed && token === generation) { const next = value?.available === true; status = ({ 'not-configured': 'Protected instrumentation is not configured for this workspace.', 'invalid-policy': 'Protected instrumentation policy is invalid or inaccessible.', 'wrong-workspace-identity': 'Protected instrumentation is configured for a different workspace account.', 'listener-unavailable': 'The workspace handoff listener could not start; it will retry.', 'waiting-for-companion': 'Waiting for the protected companion to connect.', 'companion-connected': 'Protected companion connected; the native service is checked when recording starts.', starting: 'Protected instrumentation is starting.' })[value?.state] || (next ? 'Protected companion connected.' : 'Protected instrumentation handoff is unavailable.'); if (available !== next) { available = next; notify(); } } return catalog.list(); }
      catch (error) { if (!disposed && token === generation) { status = 'The workspace handoff status could not be reached.'; if (available) { available = false; notify(); } } throw error; }
      finally { activeRefresh = null; }
    })();
    return activeRefresh;
  }
  return Object.freeze({ catalog, refresh, get status() { return status; },
    resolve(id, instanceId) {
      if (disposed || !available || id !== choice.id || instanceId !== choice.instanceId) return null;
      return Object.freeze({ mode: 'reviewed', kind: 'microphone', defaultChannels: [0], createProvider: (_selected, document) => createHandoffRecordingProvider(document),
        configure(settings, selected) { if (!Array.isArray(selected.channels) || ![1, 2].includes(selected.channels.length) || selected.channels.some((value, index) => value !== index)) throw Error('Choose the first input channel or both channels in order.'); return { ...settings, channels: selected.channels.length, channelIds: selected.channels.map(index => choice.channels[index]), unit: 'normalized' }; } });
    },
    dispose() { disposed = true; generation++; clearInterval(timer); available = false; notify(); listeners.clear(); }
  });
}
