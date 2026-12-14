// Nodevision/ApplicationSystem/public/DeviceManagement/NativeRecordingProvider.mjs
// This module adapts an independently trusted native client to reviewed WAV acquisition.

// The client must belong to one editor and an authenticated host. This module does not
// establish peer identity, create a transport, grant device permission, or review a device.
export function createNativeRecordingProvider({ client, selection, getReleaseDestination, pollMs = 20, requestTimeoutMs = 10000 } = {}) {
  const methods = ['prepare', 'start', 'status', 'samples', 'cancel', 'stop', 'openResult', 'readResult', 'verifyResult', 'disposeSession', 'close'];
  if (!client || methods.some(name => typeof client[name] !== 'function') || (getReleaseDestination !== undefined && (typeof getReleaseDestination !== 'function' || typeof client.releaseResult !== 'function' || typeof client.releaseStatus !== 'function')) || !selection || typeof selection.source !== 'string' || typeof selection.instanceId !== 'string' || !Array.isArray(selection.channels) || !Number.isSafeInteger(pollMs) || pollMs < 1 || pollMs > 1000 || !Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs < 10 || requestTimeoutMs > 60000) throw TypeError('An editor-owned trusted native client and selection are required.');
  let outstanding = false, metadata, failed = false;
  let queue = Promise.resolve();
  const call = (method, ...args) => {
    const task = queue.then(async () => {
      if (failed) throw Error('Native recording connection is unavailable.');
      let timer; const timeout = new Promise((_, reject) => { timer = setTimeout(() => { failed = true; try { client.close(); } catch {} reject(Error('Native acquisition request timed out; cleanup is unconfirmed.')); }, requestTimeoutMs); });
      try { return await Promise.race([Promise.resolve().then(() => client[method](...args)), timeout]); } finally { clearTimeout(timer); }
    });
    queue = task.catch(() => {}); return task;
  };
  const validResult = (result, config) => result && Number.isSafeInteger(result.frames) && result.frames > 0 && result.frames <= config.maxFrames && result.sampleRate === config.sampleRate && result.unit === config.unit && Array.isArray(result.channelIds) && result.channelIds.length === config.channelIds.length && result.channelIds.every((id, i) => id === config.channelIds[i]);
  return Object.freeze({
    deferredConfiguration: true,
    async cancelPreparation() {
      if (!outstanding) return;
      let timer;
      try { await Promise.race([call('disposeSession'), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Native preparation cleanup timed out.')), 3000); })]); }
      catch (error) { failed = true; try { client.close(); } catch {} throw error; }
      finally { clearTimeout(timer); outstanding = false; }
    },
    async prepare({ settings, frames, onUpdate, onSamples }) {
      if (outstanding) throw Error('A native acquisition is already owned by this editor.');
      const target = getReleaseDestination?.();
      if (getReleaseDestination && (!target || typeof target.documentId !== 'string' || !target.documentId || !Number.isSafeInteger(target.revision) || target.revision < 0)) throw Error('An owning WAV document and revision are required.');
      const destination = target && Object.freeze({ documentId: target.documentId, revision: target.revision });
      outstanding = true; let description;
      try { description = await call('prepare', selection.source, selection.instanceId, [...selection.channels], settings); }
      catch (error) { outstanding = false; throw error; }
      const config = description?.configuration;
      if (!config || config.sampleRate !== settings.sampleRate || config.maxFrames !== frames || config.unit !== settings.unit || !Array.isArray(config.channelIds) || config.channelIds.length !== settings.channelIds.length || config.channelIds.some((id, i) => id !== settings.channelIds[i]) || (config.unit === 'V' && (!Number.isFinite(config.timing?.interval) || config.timing.interval <= 0 || !Number.isFinite(config.timing?.origin) || Math.abs(config.sampleRate * config.timing.interval - 1) > Number.EPSILON || (settings.timing && (config.timing.interval !== settings.timing.interval || config.timing.origin !== settings.timing.origin))))) {
        try { await call('disposeSession'); } catch (error) { failed = true; try { client.close(); } catch {} throw error; } finally { outstanding = false; }
        throw Error('Native acquisition configuration differs from the reviewed editor settings.');
      }
      let reviewState = 'pending', disposed = false, session, releaseTask;
      const release = () => {
        if (releaseTask) return releaseTask;
        if (!outstanding) return Promise.resolve();
        releaseTask = (async () => { try { await call('disposeSession'); } catch (error) { failed = true; try { client.close(); } catch {} throw error; } finally { outstanding = false; } })(); return releaseTask;
      };
      function makeSession() {
        let state = 'created', reason = '', cleanupStatus = 'not-started', authorized = false, result, taken = false, cancelled = false, closeResolve, nextSequence = 0, delivered = 0;
        const closed = new Promise(resolve => { closeResolve = resolve; });
        const report = frames => onUpdate?.({ state, reason, frames, cleanupStatus });
        async function complete() {
          if (destination) {
            await call('releaseResult', destination); const deadline = Date.now() + 60000;
            while (!cancelled) {
              const status = await call('releaseStatus');
              if (status?.state === 'completed') break;
              if (status?.state !== 'pending' || Date.now() >= deadline) throw Error('Protected result release was denied or timed out.');
              await new Promise(resolve => setTimeout(resolve, pollMs));
            }
            if (cancelled) return;
          }
          const header = await call('openResult');
          if (cancelled) return;
          if (!validResult(header, config) || (destination && (header.destination?.documentId !== destination.documentId || header.destination?.revision !== destination.revision))) throw Error('Native result does not match the reviewed acquisition or owning document.');
          const Type = config.unit === 'V' ? Float64Array : Float32Array;
          const channels = config.channelIds.map(() => new Type(header.frames));
          for (let offset = 0; offset < header.frames; offset += 8192) {
            if (cancelled) return;
            const count = Math.min(8192, header.frames - offset), part = await call('readResult', offset, count);
            if (part?.offset !== offset || !Array.isArray(part.channels) || part.channels.length !== channels.length || part.channels.some(channel => !Array.isArray(channel) || channel.length !== count || channel.some(value => !Number.isFinite(value)))) throw Error('Malformed or incomplete native result chunk.');
            part.channels.forEach((channel, i) => channels[i].set(channel, offset));
          }
          if (cancelled) return;
          if (destination) onSamples?.({ sequence: 0, startFrame: 0, sampleRate: header.sampleRate, unit: header.unit, channelIds: [...header.channelIds], channels });
          metadata = header.metadata; result = { ...header, channels }; authorized = true; state = 'completed'; cleanupStatus = 'adapter-stop-completed'; report(header.frames); closeResolve();
        }
        async function poll() {
          try {
            await call('start');
            while (!cancelled) {
              const status = await call('status');
              if (cancelled) return;
              if (status?.state === 'faulted') throw Error(status.reason || 'Native acquisition failed.');
              if (!status || typeof status.state !== 'string' || !Number.isSafeInteger(status.frames) || status.frames < 0 || status.frames > frames) throw Error('Malformed native acquisition status.');
              state = status.state; reason = status.reason || ''; cleanupStatus = status.cleanupStatus || 'not-started'; report(status.frames);
              if (['starting', 'active', 'completed'].includes(state)) {
                const batches = await call('samples');
                if (cancelled) return;
                if (!Array.isArray(batches)) throw Error('Malformed native sample batches.');
                if (destination && batches.length) throw Error('Protected samples arrived before release.');
                for (const batch of batches) {
                  if (cancelled) return;
                  if (batch.sequence !== nextSequence || batch.startFrame !== delivered || batch.sampleRate !== config.sampleRate || batch.unit !== config.unit || !Array.isArray(batch.channelIds) || batch.channelIds.length !== config.channelIds.length || batch.channelIds.some((id, i) => id !== config.channelIds[i]) || !Array.isArray(batch.channels) || batch.channels.length !== config.channelIds.length || !batch.channels[0]?.length || batch.channels.some(channel => !Array.isArray(channel) || channel.length !== batch.channels[0].length || channel.some(value => !Number.isFinite(value))) || delivered + batch.channels[0].length > frames) throw Error('Malformed native sample batch.');
                  nextSequence++; delivered += batch.channels[0].length;
                  const Type = config.unit === 'V' ? Float64Array : Float32Array;
                  onSamples?.({ ...batch, channels: batch.channels.map(channel => Type.from(channel)) });
                }
              }
              if (state === 'completed' && cleanupStatus === 'adapter-stop-completed') { await complete(); return; }
              if (['faulted', 'cancelled', 'disposed'].includes(state)) throw Error(reason || 'Native acquisition did not complete.');
              await new Promise(resolve => setTimeout(resolve, pollMs));
            }
          } catch (error) {
            if (!cancelled) { state = 'faulted'; reason = String(error?.message || error); cleanupStatus = 'adapter-stop-failed'; authorized = false; result = undefined; report(0); closeResolve(); }
          }
        }
        return Object.freeze({
          get state() { return state; }, get reason() { return reason; }, get cleanupStatus() { return cleanupStatus; }, get authorizationCurrent() { return authorized && !cancelled; }, requiresFreshAuthorization: !destination, releasedForDocument: Boolean(destination), closed,
          async start() { if (state !== 'created') throw Error('Native session already started.'); state = 'starting'; void poll(); },
          async stop() { if (['created', 'starting', 'awaiting-review', 'reviewing'].includes(state)) return this.cancel(); if (!cancelled && state !== 'completed') await call('stop'); return closed; },
          async cancel() { if (cancelled) return closed; cancelled = true; authorized = false; result = undefined; try { await call('cancel'); cleanupStatus = 'adapter-stop-completed'; state = 'cancelled'; } catch (error) { failed = true; try { client.close(); } catch {} cleanupStatus = 'adapter-stop-failed'; state = 'faulted'; reason = String(error?.message || error); throw error; } finally { outstanding = false; closeResolve(); } return closed; },
          dispose() { if (!cancelled && state !== 'completed') void this.cancel().catch(() => {}); else void release().catch(() => {}); },
          async verifyAuthorization() {
            if (!authorized || cancelled || state !== 'completed') throw Error('Native acquisition authorization is unavailable.');
            try {
              if (await call('verifyResult') !== true) throw Error('Native acquisition authorization was denied.');
              if (!authorized || cancelled) throw Error('Native acquisition was cancelled or invalidated.');
              return true;
            } catch (error) {
              // A failed policy check or lost connection permanently invalidates this result.
              authorized = false; result = undefined;
              throw error;
            }
          },
          takeResult() { if (!authorized || cancelled || !result || taken) throw Error('Native result is unavailable.'); taken = true; return result; }
        });
      }
      return Object.freeze({
        get state() { return reviewState; }, description, configuration: config,
        decide(decision) { if (reviewState !== 'pending' || !['approve', 'deny'].includes(decision)) throw Error('Native review is not pending.'); reviewState = decision === 'approve' ? 'approved' : 'denied'; if (decision === 'deny') return release(); session = makeSession(); return session; },
        revoke() { if (session) void session.cancel().catch(() => {}); else void release().catch(() => {}); },
        dispose() { if (disposed) return; disposed = true; if (session) session.dispose(); else void release().catch(() => {}); }
      });
    },
    captureMetadata() { return metadata; }
  });
}
