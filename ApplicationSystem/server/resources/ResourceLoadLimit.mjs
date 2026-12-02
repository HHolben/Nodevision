// Nodevision/ApplicationSystem/server/resources/ResourceLoadLimit.mjs
// Bound resource delivery concurrency while allowing queued work to be cancelled.

export function createResourceLoadLimit(limit = 8, maxWaiting = 128) {
  let active = 0;
  const waiting = [];
  function release() {
    let next;
    while ((next = waiting.shift())) {
      next.signal?.removeEventListener('abort', next.abort);
      clearTimeout(next.timer);
      if (!next.signal?.aborted) { next.resolve(makeRelease()); return; }
    }
    active--;
  }
  function makeRelease() { let released = false; return () => { if (!released) { released = true; release(); } }; }
  function acquire(signal) {
    if (signal?.aborted) return Promise.reject(new Error('Resource request was cancelled.'));
    if (active < limit) { active++; return Promise.resolve(makeRelease()); }
    if (waiting.length >= maxWaiting) return Promise.reject(new Error('Too many pending resources.'));
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, signal };
      const cancel = message => {
        const index = waiting.indexOf(entry);
        if (index < 0) return;
        waiting.splice(index, 1); clearTimeout(entry.timer); signal?.removeEventListener('abort', entry.abort); reject(new Error(message));
      };
      entry.abort = () => cancel('Resource request was cancelled.');
      entry.timer = setTimeout(() => cancel('Resource request timed out.'), 15000);
      signal?.addEventListener('abort', entry.abort, { once: true });
      waiting.push(entry);
    });
  }
  return Object.freeze({ acquire });
}
