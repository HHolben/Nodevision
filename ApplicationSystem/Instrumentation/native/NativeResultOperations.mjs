// Nodevision/ApplicationSystem/Instrumentation/native/NativeResultOperations.mjs
// This module enforces native acquisition result delivery and optional protected release.
import { createNativeResultRelease } from './NativeResultRelease.mjs';

export function createNativeResultOperations({ principal, check, current, isCurrent, releasePolicy } = {}) {
  const release = releasePolicy && createNativeResultRelease({ principal, review: releasePolicy.review, authorizeNow: releasePolicy.authorizeNow, isCurrent });
  const operations = Object.freeze({
    cancel() { release?.cancel(); }, dispose() { release?.dispose(); },
    async readSamples() {
      await check('samples'); const r = current();
      if (r.deliveryFault || !r.session?.authorizationCurrent) throw Error('Acquisition authorization or sample delivery unavailable.');
      if (release) return [];
      const batches = r.batches.splice(0); r.queued = 0; return batches;
    },
    async takeResult() {
      if (release) throw Error('Protected result requires explicit release.');
      await check('result'); const r = current();
      if (r.deliveryFault || r.taken || r.session?.state !== 'completed' || r.session.cleanupStatus !== 'adapter-stop-completed' || !r.session.authorizationCurrent) throw Error('Completed authorized result unavailable.');
      const result = r.session.takeResult(); r.taken = true; r.batches.length = 0; r.queued = 0;
      return { result, metadata: r.provider.captureMetadata?.(r.session, r.config) || null };
    },
    async releaseResult(destination) {
      if (!release) throw Error('Protected result release is unavailable.');
      await check('release'); const r = current();
      const output = await release.release(r, destination);
      if (!isCurrent(r)) throw Error('Acquisition changed during release.');
      r.transfer = output.result; r.releaseMetadata = output.metadata; r.destination = output.destination; r.released = true;
      return true;
    },
    async openResult() {
      let output, r;
      if (release) {
        await check('released-result'); r = current();
        if (!r.released || !r.transfer || r.opened) throw Error('Released result unavailable.');
        r.opened = true; output = { result: r.transfer, metadata: r.releaseMetadata };
      } else { output = await operations.takeResult(); r = current(); r.transfer = output.result; }
      return { frames: output.result.frames, sampleRate: output.result.sampleRate, unit: output.result.unit,
        channelIds: [...output.result.channelIds], ...(output.result.timing ? { timing: { ...output.result.timing } } : {}), metadata: output.metadata, ...(release ? { destination: r.destination } : {}) };
    },
    async readResult({ offset, frames }) {
      await check(release ? 'released-result' : 'result'); const r = current(), result = r.transfer;
      if (!result || (release ? !r.released || !r.opened : !r.session?.authorizationCurrent) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(frames) || frames < 1 || frames > 8192 || offset + frames > result.frames) throw Error('Invalid or unauthorized result range.');
      return { offset, channels: result.channels.map(channel => channel.slice(offset, offset + frames)) };
    },
    async verifyResult() {
      if (release) throw Error('Released results do not use device authorization at Apply.');
      await check('apply'); const r = current();
      if (!r.transfer || r.deliveryFault || r.session?.state !== 'completed' || r.session.cleanupStatus !== 'adapter-stop-completed' || !r.session.authorizationCurrent) throw Error('Result authorization unavailable.');
      return true;
    }
  });
  return operations;
}
