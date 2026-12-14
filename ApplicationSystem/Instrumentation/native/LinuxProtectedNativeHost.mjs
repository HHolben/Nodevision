// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeHost.mjs
// This module composes the Linux microphone host with protected review and native framing.
import { createLinuxNativeTekUsbTmc } from './LinuxNativeTekUsbTmc.mjs';
import { createLinuxNativeUsbAudio } from './LinuxNativeUsbAudio.mjs';
import { createLinuxQualificationPortAudio } from './LinuxQualificationPortAudio.mjs';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { attachNativeAcquisitionChannel } from './NativeAcquisitionChannel.mjs';
import { createLinuxTrustedReview } from '../deployment/LinuxTrustedReview.mjs';

// Peer handles must come from the separately authenticated protected transport.
// This host is not an HTTP endpoint and must never be attached to the ordinary
// workspace or activated merely by installing it.
export async function createLinuxProtectedNativeHost({ gate, authenticatePeer, authorizePeer, authorizeReleaseNow, provider, usbProvider, reviewFactory = createLinuxTrustedReview } = {}) {
  if (typeof gate?.assertCurrent !== 'function' || !gate.environment || typeof authenticatePeer !== 'function' || typeof authorizePeer !== 'function' || typeof authorizeReleaseNow !== 'function' || typeof reviewFactory !== 'function') throw TypeError('A protected deployment, authenticated transport and host policy are required.');
  await gate.assertCurrent();
  // PortAudio's index and display name do not bind an endpoint to a reviewed
  // physical device. Until a restricted backend and verifiable binding exist,
  // the installed host must not enumerate or open physical microphones.
  const microphone = provider || (gate.qualificationAudio ? createLinuxQualificationPortAudio({ gate }) : gate.usbAudioPolicy ? createLinuxNativeUsbAudio({ gate }) : Object.freeze({ catalog: Object.freeze({ list: () => [] }),
    async refresh() {
      if (usbProvider || gate.capabilities?.includes('usb-tektronix')) return [];
      throw Error('Microphone discovery is disabled: a trusted audio device binding is not configured.');
    },
    createProvider() { throw Error('Microphone acquisition is unavailable.'); },
    configure() { throw Error('Microphone acquisition is unavailable.'); }, dispose() {} }));
  let failed = false, stopped = false, checking = false, service;
  // A microphone-only deployment review is not authority to access USB.
  const usb = usbProvider || (!provider && gate.capabilities?.includes('usb-tektronix') ? createLinuxNativeTekUsbTmc({ active: () => !failed && !stopped }) : null);
  const providers = [microphone, ...(usb ? [usb] : [])];
  const disposeProviders = () => Promise.all(providers.map(item => Promise.resolve().then(() => item.dispose())));
  let dialogs;
  try { dialogs = await reviewFactory({ gate }); } catch (error) { await disposeProviders(); throw error; }
  if (!dialogs || !['enrollment', 'acquisition', 'release', 'dispose'].every(name => typeof dialogs[name] === 'function')) { await disposeProviders(); throw Error('Protected review interface is unavailable.'); }
  const fail = () => { if (failed) return; failed = true; if (service) void service.shutdown().catch(() => {}); };
  const verify = async () => { if (failed || stopped) return false; try { await gate.assertCurrent(); return !failed && !stopped; } catch { fail(); return false; } };
  let unwatch;
  try {
    if (gate.watchSession) unwatch = await gate.watchSession(fail);
    if (!await verify()) throw Error('Protected session changed during host startup.');
    service = createNativeAcquisitionService({ providers,
      authenticate: async peer => await verify() ? authenticatePeer(peer) : null,
      authorize: async request => await verify() && await authorizePeer(request) === true,
      review: request => dialogs.acquisition(request), async reviewEnrollment(request) {
        const source = providers.find(item => item.catalog.list().some(choice => choice.id === request.candidate.id && choice.instanceId === request.candidate.instanceId));
        const identity = source?.describeCandidate ? await source.describeCandidate(request.candidate) : null;
        if (!await verify() || request.signal?.aborted) return false;
        return dialogs.enrollment({ ...request, identity });
      },
      enrollDevice({ provider: candidateProvider, candidate, signal }) {
        if (!providers.includes(candidateProvider) || typeof candidateProvider.enroll !== 'function') throw Error('Input enrollment is unavailable.');
        return candidateProvider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal });
      },
      releasePolicy: { review: request => dialogs.release({ ...request, ordinaryUid: gate.ordinaryUid }), authorizeNow(request) {
        if (failed || stopped) return false;
        const decision = authorizeReleaseNow(request);
        if (decision && typeof decision.then === 'function') Promise.resolve(decision).catch(() => {});
        return decision === true;
      } }
    });
  } catch (error) { unwatch?.(); dialogs.dispose(); await disposeProviders(); throw error; }
  const timer = setInterval(() => { if (checking) return fail(); checking = true; void verify().finally(() => { checking = false; }); }, 2000); timer.unref?.();
  let closing;
  return Object.freeze({
    async attach(stream, authenticatedPeer) { if (!await verify()) throw Error('Protected native host is unavailable.'); return attachNativeAcquisitionChannel(stream, service, authenticatedPeer); },
    close() { if (closing) return closing; stopped = true; clearInterval(timer); unwatch?.(); dialogs.dispose(); closing = service.shutdown().finally(disposeProviders); return closing; }
  });
}
