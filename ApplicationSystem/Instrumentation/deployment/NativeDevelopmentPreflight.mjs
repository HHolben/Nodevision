// Nodevision/ApplicationSystem/Instrumentation/deployment/NativeDevelopmentPreflight.mjs
// Read-only observations for an optional native candidate; no devices are queried.
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { inspectFedoraPreflight } from './FedoraPreflight.mjs';
import { inspectReleaseOwnership } from './ReleaseOwnership.mjs';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';
import { readRootControlledFile } from './PhysicalTrustedFiles.mjs';
import { parsePhysicalDeploymentPolicy } from './PhysicalDeploymentGate.mjs';
import { readPhysicalUsbAudioPolicy } from './PhysicalUsbAudioPolicy.mjs';
import { readQualificationAudio } from './PhysicalQualificationAudio.mjs';

const run = promisify(execFile);
if (process.argv.length !== 3 || !isAbsolute(process.argv[2])) throw Error('Usage: node preflight.mjs ABSOLUTE_NATIVE_RELEASE');
const release = process.argv[2];
const check = async action => { try { return { status: 'observed', value: await action() }; } catch (error) { return { status: 'unavailable', reason: String(error.message).slice(0, 240) }; } };
const [desktop, contents, ownership, policy, zenity, sounddevice, usbAudio, qualificationAudio] = await Promise.all([
  inspectFedoraPreflight(),
  check(() => verifyInstrumentationRelease(release, { purpose: 'physical-native-candidate' })),
  check(() => inspectReleaseOwnership(release)),
  check(async () => parsePhysicalDeploymentPolicy(await readRootControlledFile('/etc/nodevision-instrumentation/microphone-policy.json', 16384))),
  check(async () => { const info = await stat('/usr/bin/zenity'); if (!info.isFile() || !(info.mode & 0o111)) throw Error('Zenity is not executable.'); return '/usr/bin/zenity'; }),
  check(async () => { await run('/usr/bin/python3', ['-I', '-c', "import importlib.util; assert importlib.util.find_spec('sounddevice') is not None"], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000 }); return 'python3-sounddevice module is present; it was not imported and audio was not queried'; }),
  check(() => readPhysicalUsbAudioPolicy()), check(() => readQualificationAudio())
]);
if (ownership.status === 'observed' && ownership.value.status === 'failed') ownership.status = 'failed';
const trustedKeys = await check(async () => {
  const files = ['/etc/nodevision-instrumentation/release-key.pem', '/etc/nodevision-instrumentation/release.sig', '/etc/nodevision-instrumentation/review-key.pem'];
  for (const file of files) await readRootControlledFile(file, 4096);
  return files;
});
let identities = { status: 'unavailable', reason: 'Valid policy required.' };
if (policy.status === 'observed') identities = await check(async () => {
  const result = [];
  for (const uid of [policy.value.ordinaryUid, policy.value.protectedUid]) {
    const { stdout } = await run('/usr/bin/getent', ['passwd', String(uid)], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000 });
    if (!stdout.trim()) throw Error(`Identity ${uid} is not present.`); result.push(uid);
  }
  return result;
});
const installedPrerequisites = [contents, ownership, policy, identities, trustedKeys].every(item => item.status === 'observed');
const readiness = {
  realUid: { status: 'not-established', prerequisitesObserved: installedPrerequisites, next: 'Run the three-identity campaign with the real signed deployment gate; the current campaign covers only a subset.' },
  protectedGraphical: { status: 'not-established', zenityObserved: zenity.status === 'observed', next: 'Verify the active protected Wayland session, reviewed evidence, lock transitions and SELinux on Fedora.' },
  syntheticAudio: { status: 'not-established', sounddeviceModuleObserved: sounddevice.status === 'observed', configurationObserved: qualificationAudio.status === 'observed' && Boolean(qualificationAudio.value), next: 'Run the clocked PortAudio and installed production-path campaigns in the hardware-free guest.' },
  installedChromium: { status: 'not-established', next: 'Complete and run the installed production-path positive and negative campaigns.' },
  physicalMicrophone: { status: 'not-established', configurationObserved: usbAudio.status === 'observed' && Boolean(usbAudio.value), next: 'Verify the signed review, restricted USB identity and permissions, ALSA backend and target behavior before physical acceptance.' }
};
process.stdout.write(`${JSON.stringify({ desktop, releaseContents: contents, releaseOwnership: ownership, policy, identities, trustedKeys, zenity, sounddevice, usbAudio, qualificationAudio, readiness,
  physicalEligible: false, limitation: 'Read-only observations only: not proof of signatures, ACLs, session isolation, audio permissions, systemd activation or Fedora acceptance.' }, null, 2)}\n`);
