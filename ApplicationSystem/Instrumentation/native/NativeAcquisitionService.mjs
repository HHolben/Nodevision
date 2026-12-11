// Trusted-host acquisition coordinator. No device discovery or OS authority is built in.
// Providers, peer authentication, per-operation policy and the review UI are injected by
// the host. A client cannot supply a provider, approval decision, callback or command.
export function createNativeAcquisitionService({ providers, authenticate, authorize, review, reviewEnrollment, enrollDevice, maxQueuedValues = 131072, maxConnections = 8, cleanupTimeoutMs = 2000 } = {}) {
  if (!Array.isArray(providers) || !providers.length || providers.some(p => typeof p?.catalog?.list !== 'function' || typeof p.createProvider !== 'function' || typeof p.configure !== 'function') ||
      typeof authenticate !== 'function' || typeof authorize !== 'function' || typeof review !== 'function' || ((reviewEnrollment !== undefined || enrollDevice !== undefined) && (typeof reviewEnrollment !== 'function' || typeof enrollDevice !== 'function')) || !Number.isSafeInteger(maxQueuedValues) || maxQueuedValues < 1 || maxQueuedValues > 4000000 || !Number.isSafeInteger(maxConnections) || maxConnections < 1 || maxConnections > 64 || !Number.isSafeInteger(cleanupTimeoutMs) || cleanupTimeoutMs < 1 || cleanupTimeoutMs > 60000) throw TypeError('Invalid native acquisition service configuration.');
  let shutdown = false, cleanupFault = false, cleaning = 0, connecting = 0, owned = 0, enrolling = 0, enrolled = 0, discovering = false; const connections = new Set();
  return Object.freeze({
    async connect(peer) {
      if (shutdown || connections.size + connecting >= maxConnections) throw Error('Service unavailable.');
      connecting++; let principal;
      try { principal = await authenticate(peer); } finally { connecting--; }
      if (shutdown || !principal || typeof principal !== 'object') throw Error('Peer authentication failed.');
      let closed = false, item, generation = 0, closeTask, lease, enrollmentAbort;
      const visibleProviders = () => lease?.ready === true ? [...providers, lease.provider] : providers;
      const check = async (operation, details = {}) => {
        if (closed || shutdown || !await authorize({ principal, operation, ...(item ? { selection: item.selection } : {}), ...details }) || closed || shutdown) throw Error('Acquisition operation unavailable or denied.');
      };
      const current = () => { if (!item) throw Error('No acquisition session.'); return item; };
      const disposeLease = async () => {
        enrollmentAbort?.abort();
        const old = lease; lease = null;
        if (!old) return;
        // A host that has not finished opening may still produce late resources.
        // Do not permit further acquisitions without restarting the trusted host.
        if (!old.ready) cleanupFault = true;
        enrolled--; cleaning++; let timer;
        try { await Promise.race([Promise.resolve().then(() => old.dispose()), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Enrollment cleanup timed out.')), cleanupTimeoutMs); })]); }
        catch (error) { cleanupFault = true; throw error; }
        finally { clearTimeout(timer); cleaning--; }
      };
      const disposeItem = async () => {
        const old = item; item = null; generation++; if (old) owned--;
        if (!old) return;
        cleaning++;
        old.batches.length = 0;
        try {
          let fault;
          try { old.review?.revoke?.(); } catch (error) { fault = error; }
          let timer;
          try {
            if (old.session) await Promise.race([Promise.resolve().then(() => old.session.cancel()), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Acquisition cleanup timed out.')), cleanupTimeoutMs); })]);
            if (old.session && old.session.cleanupStatus !== 'adapter-stop-completed') cleanupFault = true;
          }
          catch (error) { fault ||= error; }
          finally { clearTimeout(timer); }
          try { old.review?.dispose(); } catch (error) { fault ||= error; }
          if (fault) { cleanupFault = true; throw fault; }
        } finally { cleaning--; }
      };
      const connection = Object.freeze({
        async inventory() {
          await check('inventory');
          return visibleProviders().flatMap(provider => provider.catalog.list().map(choice => structuredClone(choice)));
        },
        async discover() {
          await check('discover');
          if (owned || cleaning || cleanupFault || discovering || enrolling || enrolled) throw Error('Finish acquisition and cleanup before refreshing devices.');
          discovering = true;
          try {
            for (const provider of providers) if (typeof provider.refresh === 'function') { await provider.refresh(); await check('discover'); }
            await check('inventory');
            return providers.flatMap(provider => provider.catalog.list().map(choice => structuredClone(choice)));
          } finally { discovering = false; }
        },
        async enroll({ source, instanceId }) {
          await check('enroll', { source, instanceId });
          if (!reviewEnrollment || !enrollDevice || cleanupFault || cleaning || discovering || owned || enrolling || lease || typeof source !== 'string' || typeof instanceId !== 'string') throw Error('Trusted enrollment is unavailable.');
          const matches = providers.filter(provider => typeof provider.resolveCandidate === 'function' && provider.catalog.list().some(choice => choice.id === source && choice.instanceId === instanceId && choice.availability === 'needs-enrollment'));
          if (matches.length !== 1) throw Error('USB candidate unavailable or ambiguous.');
          const provider = matches[0], candidate = provider.catalog.list().find(choice => choice.id === source && choice.instanceId === instanceId);
          const abort = new AbortController(); enrollmentAbort = abort; enrolling++;
          try {
            const aborted = new Promise((_, reject) => abort.signal.addEventListener('abort', () => reject(Error('Enrollment cancelled.')), { once: true }));
            const approved = await Promise.race([Promise.resolve().then(() => reviewEnrollment({ principal, candidate: structuredClone(candidate), signal: abort.signal })), aborted]);
            await check('enroll', { source, instanceId });
            if (approved !== true || abort.signal.aborted || !provider.catalog.list().some(choice => choice.id === source && choice.instanceId === instanceId)) throw Error('Enrollment denied or candidate changed.');
            // The trusted host returns a disposer immediately, before opening resources.
            const handle = enrollDevice({ principal, candidate: structuredClone(candidate), provider, signal: abort.signal });
            if (!handle || typeof handle.then === 'function' || typeof handle.dispose !== 'function' || typeof handle.ready?.then !== 'function') throw Error('Invalid trusted enrollment handle.');
            lease = { dispose: () => handle.dispose(), ready: false, provider: null }; enrolled++;
            const registered = await Promise.race([handle.ready, aborted]);
            await check('enroll', { source, instanceId });
            if (abort.signal.aborted || !registered || typeof registered.catalog?.list !== 'function' || typeof registered.createProvider !== 'function' || typeof registered.configure !== 'function') throw Error('Enrollment did not provide a recording provider.');
            lease.provider = registered; lease.ready = true;
            await check('inventory');
            return registered.catalog.list().map(choice => structuredClone(choice));
          } catch (error) { if (lease) await disposeLease(); throw error; }
          finally { enrolling--; if (enrollmentAbort === abort) enrollmentAbort = null; }
        },
        async unenroll() { await check('enroll'); if (item) throw Error('Finish acquisition before releasing the device.'); await disposeLease(); },
        async prepare({ source, instanceId, channels, settings }) {
          await check('prepare', { source, instanceId });
          if (cleanupFault || cleaning || discovering || enrolling || item || typeof source !== 'string' || typeof instanceId !== 'string' || !Array.isArray(channels) || channels.length < 1 || channels.length > 32 || !settings || typeof settings !== 'object') throw Error('Invalid selection, active session or unconfirmed cleanup.');
          const matches = visibleProviders().filter(provider => provider.catalog.list().some(choice => choice.id === source && choice.instanceId === instanceId && choice.availability === 'available'));
          if (matches.length !== 1) throw Error('Device identity unavailable or ambiguous.');
          const provider = matches[0], choice = provider.catalog.list().find(entry => entry.id === source && entry.instanceId === instanceId && entry.availability === 'available');
          if (!choice) throw Error('Device identity became unavailable.');
          const selection = Object.freeze({ source, instanceId, channels: Object.freeze([...channels]) });
          const config = provider.configure(structuredClone(settings), selection), frames = Math.round(config.sampleRate * config.duration);
          if (!Number.isSafeInteger(frames) || frames < 1 || !Number.isSafeInteger(config.channels) || config.channels < 1 || frames * config.channels > 4000000) throw Error('Invalid acquisition bound.');
          const record = { selection, provider: provider.createProvider(choice), config, batches: [], queued: 0, state: 'preparing', frames: 0, reason: null, deliveryFault: false, metadata: null, session: null, review: null, taken: false };
          item = record; owned++;
          try {
            record.review = record.provider.prepare({ settings: config, frames,
              onUpdate(update) { if (item === record) { record.state = update.state; record.frames = update.frames; if (!record.deliveryFault) record.reason = update.reason || null; record.cleanupStatus = update.cleanupStatus; } },
              onSamples(batch) {
                if (item !== record) return;
                const values = batch.channels.reduce((sum, channel) => sum + channel.length, 0);
                if (record.queued + values > maxQueuedValues) {
                  record.deliveryFault = true; record.reason = 'Sample delivery queue exceeded its bound.'; record.batches.length = 0; record.queued = 0;
                  // DMS listeners cannot mutate permissions reentrantly while delivering a batch.
                  queueMicrotask(() => { if (item === record) { try { record.review?.revoke(); } catch { cleanupFault = true; }
                    Promise.resolve(record.session?.cancel()).catch(() => { cleanupFault = true; }); } }); return;
                }
                record.batches.push({ ...batch, channelIds: [...batch.channelIds], channels: batch.channels.map(channel => channel.slice()) }); record.queued += values;
              } });
            if (record.review?.state !== 'pending' || !record.review.description) throw Error('Provider did not prepare a review.');
            record.state = 'awaiting-review'; return structuredClone(record.review.description);
          } catch (error) { await disposeItem(); throw error; }
        },
        async start() {
          const record = current(), token = generation;
          await check('start');
          if (cleanupFault || cleaning || record !== item || record.state !== 'awaiting-review') throw Error('No pending review or cleanup is unconfirmed.');
          record.state = 'reviewing';
          let approved;
          try { approved = await review({ principal, description: structuredClone(record.review.description) }); }
          catch (error) { if (item === record) await disposeItem(); throw error; }
          if (closed || shutdown || generation !== token || record !== item) throw Error('Review cancelled.');
          try {
            await check('start');
            if (cleanupFault || cleaning || closed || generation !== token || record !== item) throw Error('Review cancelled or cleanup is unconfirmed.');
            if (approved !== true) { record.review.decide('deny'); await disposeItem(); throw Error('Acquisition review denied.'); }
            record.session = record.review.decide('approve');
            if (!record.session) throw Error('Acquisition approval failed.');
            // Do not await startup: cancellation must be possible while an adapter opens.
            record.startTask = Promise.resolve().then(() => record.session.start()).catch(error => { record.reason = String(error?.message || error); });
          } catch (error) { if (item === record) await disposeItem(); throw error; }
        },
        async status() { await check('status'); const r = current(); return { state: r.state, frames: r.frames, reason: r.reason, cleanupStatus: r.cleanupStatus || 'not-started' }; },
        async readSamples() { await check('samples'); const r = current(); if (r.deliveryFault || !r.session?.authorizationCurrent) throw Error('Acquisition authorization or sample delivery unavailable.'); const batches = r.batches.splice(0); r.queued = 0; return batches; },
        async stop() { await check('stop'); const r = current(); if (!r.session) throw Error('Acquisition has not started.'); await r.session.stop(); },
        async cancel() { await check('cancel'); await disposeItem(); },
        async takeResult() {
          await check('result'); const r = current();
          if (r.deliveryFault || r.taken || r.session?.state !== 'completed' || r.session.cleanupStatus !== 'adapter-stop-completed' || !r.session.authorizationCurrent) throw Error('Completed authorized result unavailable.');
          const result = r.session.takeResult(); r.taken = true; r.batches.length = 0; r.queued = 0;
          return { result, metadata: r.provider.captureMetadata?.(r.session, r.config) || null };
        },
        async openResult() {
          const output = await connection.takeResult(), r = current();
          r.transfer = output.result;
          return { frames: output.result.frames, sampleRate: output.result.sampleRate, unit: output.result.unit,
            channelIds: [...output.result.channelIds], ...(output.result.timing ? { timing: { ...output.result.timing } } : {}), metadata: output.metadata };
        },
        async readResult({ offset, frames }) {
          await check('result'); const r = current(), result = r.transfer;
          if (!result || !r.session?.authorizationCurrent || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(frames) || frames < 1 || frames > 8192 || offset + frames > result.frames) throw Error('Invalid or unauthorized result range.');
          return { offset, channels: result.channels.map(channel => channel.slice(offset, offset + frames)) };
        },
        async verifyResult() {
          await check('apply'); const r = current();
          if (!r.transfer || r.deliveryFault || r.session?.state !== 'completed' || r.session.cleanupStatus !== 'adapter-stop-completed' || !r.session.authorizationCurrent) throw Error('Result authorization unavailable.');
          return true;
        },
        async disposeSession() { await disposeItem(); },
        close() { if (closeTask) return closeTask; closed = true; enrollmentAbort?.abort(); closeTask = (async () => { try { await disposeItem(); } finally { await disposeLease(); } })().finally(() => connections.delete(connection)); return closeTask; }
      });
      connections.add(connection); return connection;
    },
    async shutdown() { shutdown = true; await Promise.all([...connections].map(connection => connection.close())); }
  });
}
