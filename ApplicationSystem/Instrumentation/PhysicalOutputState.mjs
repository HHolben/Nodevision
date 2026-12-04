// Nodevision/ApplicationSystem/Instrumentation/PhysicalOutputState.mjs
// This passive state tracker never communicates with or energizes a physical instrument.

export function createPhysicalOutputState() {
  let observed = 'unknown', requested = null, acknowledged = false, fault = null, disposed = false;
  function active() { if (disposed) throw Error('Output state tracker disposed.'); }
  return Object.freeze({
    snapshot() { return Object.freeze({ observed, requested, acknowledged, fault, disposed }); },
    request(value) {
      active(); if (!['enabled', 'disabled'].includes(value) || requested !== null) throw Error('Invalid or overlapping physical output request.');
      requested = value; observed = 'unknown'; acknowledged = false; fault = null;
    },
    acknowledge(value) {
      active(); if (requested !== value) throw Error('Acknowledgment does not match the requested operation.');
      acknowledged = true; observed = 'unknown';
    },
    observe(value) {
      active(); if (!['enabled', 'disabled'].includes(value)) throw TypeError('Invalid observed output state.');
      observed = value; requested = null; acknowledged = false; fault = null;
    },
    communicationFailure(message = 'Communication failed.') { active(); observed = 'unknown'; requested = null; acknowledged = false; fault = String(message).slice(0, 256); },
    dispose() { if (disposed) return; disposed = true; observed = 'unknown'; requested = null; acknowledged = false; fault = 'Output state is unknown after session disposal.'; }
  });
}
