// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs
// Fixed-path Fedora microphone deployment gate. Administrator review supplements live checks; it does not replace them.
import { createHash } from 'node:crypto';
import { lstat, readFile, readlink, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectFedoraPreflight } from './FedoraPreflight.mjs';
import { inspectReleaseOwnership } from './ReleaseOwnership.mjs';
import { verifySignedInstrumentationRelease } from './SignedReleaseVerifier.mjs';
import { verifyPhysicalDeploymentReview } from './PhysicalDeploymentReview.mjs';
import { inspectPhysicalLogindSession } from './PhysicalLogindSession.mjs';
import { watchPhysicalSession } from './PhysicalSessionMonitor.mjs';
import { hashRootControlledExecutable, inspectPrivateDirectory, readPrivateFile, readRootControlledFile } from './PhysicalTrustedFiles.mjs';
import { assertPhysicalUsbAudioPolicy, readPhysicalUsbAudioPolicy } from './PhysicalUsbAudioPolicy.mjs';
import { assertQualificationAudio, readQualificationAudio } from './PhysicalQualificationAudio.mjs';

const base = '/etc/nodevision-instrumentation', policyPath = `${base}/microphone-policy.json`;
const policyKeys = ['version', 'purpose', 'protectedUid', 'ordinaryUid', 'profileRoot', 'recordingDirectory', 'reviewKeySha256', 'releaseKeySha256'];
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const nested = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

export function parsePhysicalDeploymentPolicy(bytes) {
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw Error('Physical deployment policy is invalid.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== policyKeys.length || !policyKeys.every(key => Object.hasOwn(value, key)) ||
      value.version !== 1 || value.purpose !== 'physical-microphone' || !Number.isSafeInteger(value.protectedUid) || value.protectedUid < 1 || !Number.isSafeInteger(value.ordinaryUid) || value.ordinaryUid < 1 || value.ordinaryUid === value.protectedUid ||
      typeof value.profileRoot !== 'string' || typeof value.recordingDirectory !== 'string' || !value.profileRoot.startsWith('/') || !value.recordingDirectory.startsWith('/') || resolve(value.profileRoot) !== value.profileRoot || resolve(value.recordingDirectory) !== value.recordingDirectory || nested(value.profileRoot, value.recordingDirectory) ||
      !hash(value.reviewKeySha256) || !hash(value.releaseKeySha256) || value.reviewKeySha256 === value.releaseKeySha256) throw Error('Physical deployment policy is malformed.');
  return Object.freeze(value);
}

async function hostNamespaces() {
  for (const name of ['user', 'pid', 'mnt']) if (await readlink(`/proc/self/ns/${name}`) !== await readlink(`/proc/1/ns/${name}`)) throw Error('The launcher must run in the host namespaces.');
  for (const name of ['uid_map', 'gid_map']) if (!/^\s*0\s+0\s+4294967295\s*$/.test(await readFile(`/proc/self/${name}`, 'utf8'))) throw Error('The launcher requires the host identity mapping.');
}
async function socketIdentities(runtime, wayland) {
  const output = [];
  for (const name of [wayland, 'pipewire-0', 'bus']) { const info = await lstat(join(runtime, name), { bigint: true }); output.push(`${info.dev}:${info.ino}:${info.uid}:${info.mode}`); }
  return output.join('|');
}
async function currentDesktop(uid, environment, options) {
  const report = await inspectFedoraPreflight({ uid, environment });
  if (report.platform !== 'linux' || report.fedoraReported !== true || report.sessionTypeReported !== 'wayland' || environment.XDG_CURRENT_DESKTOP !== 'GNOME' ||
      report.session.runtime !== 'observed' || report.session.waylandSocket !== 'observed' || report.session.pipewireSocket !== 'observed' || report.session.sessionBus !== 'observed' || report.session.selinux !== 'enforcing' ||
      ['node', 'chromium', 'python', 'systemctl', 'pipewire', 'wireplumber', 'portal'].some(name => report.programs[name]?.status !== 'observed')) throw Error('The protected Fedora Wayland, audio, portal or SELinux prerequisites are incomplete.');
  return inspectPhysicalLogindSession(uid, options);
}

export async function inspectPhysicalDeploymentPrerequisites() {
  if (process.platform !== 'linux' || process.argv.length !== 2 || process.execArgv.length || typeof process.getuid !== 'function' || process.getuid() < 1 || process.geteuid() !== process.getuid() || process.getegid() !== process.getgid() ||
      Object.keys(process.env).some(name => name === 'NODE_OPTIONS' || name === 'NODE_PATH' || name.startsWith('LD_') || name.startsWith('DYLD_'))) throw Error('The protected launcher requires a clean, unprivileged Linux process.');
  await hostNamespaces();
  const uid = process.getuid(), policyBytes = await readRootControlledFile(policyPath, 16384), policy = parsePhysicalDeploymentPolicy(policyBytes);
  if (policy.protectedUid !== uid) throw Error('This is not the configured protected identity.');
  const runtime = `/run/user/${uid}`, env = process.env;
  if (env.XDG_RUNTIME_DIR !== runtime || env.DBUS_SESSION_BUS_ADDRESS !== `unix:path=${runtime}/bus` || (env.PIPEWIRE_REMOTE && env.PIPEWIRE_REMOTE !== 'pipewire-0')) throw Error('Protected session credentials differ from the local session.');
  const session = await currentDesktop(uid, env), reviewDirectory = `${runtime}/nodevision-instrumentation`, runtimeInfo = await inspectPrivateDirectory(runtime, uid);
  const profile = await inspectPrivateDirectory(policy.profileRoot, uid), recordings = await inspectPrivateDirectory(policy.recordingDirectory, uid);
  await inspectPrivateDirectory(reviewDirectory, uid);
  const release = resolve(fileURLToPath(new URL('../../../', import.meta.url))), ownership = await inspectReleaseOwnership(release);
  if (ownership.problems.length) throw Error('The installed release is not root-controlled.');
  let purpose;
  try { purpose = JSON.parse((await readRootControlledFile(join(release, 'manifest.json'), 1024 * 1024)).toString('utf8')).purpose; } catch { throw Error('The installed release manifest is invalid.'); }
  if (!['physical-candidate', 'physical-native-candidate'].includes(purpose)) throw Error('The installed release is not a physical candidate.');
  const [releaseKey, releaseSignature, reviewKey, node, browser, python, bootId] = await Promise.all([
    readRootControlledFile(`${base}/release-key.pem`, 4096), readRootControlledFile(`${base}/release.sig`, 64), readRootControlledFile(`${base}/review-key.pem`, 4096),
    hashRootControlledExecutable('/usr/bin/node'), hashRootControlledExecutable('/usr/bin/chromium'), hashRootControlledExecutable('/usr/bin/python3'), readFile('/proc/sys/kernel/random/boot_id', 'utf8')
  ]);
  if (await realpath('/proc/self/exe') !== node.path) throw Error('The launcher is not running with the reviewed Node executable.');
  const releaseCheck = await verifySignedInstrumentationRelease({ release, publicKey: releaseKey, signature: releaseSignature, expectedKeySha256: policy.releaseKeySha256, purpose });
  const socketSnapshot = await socketIdentities(runtime, env.WAYLAND_DISPLAY);
  const usbAudio = purpose === 'physical-native-candidate' ? await readPhysicalUsbAudioPolicy() : null;
  const qualificationAudio = purpose === 'physical-native-candidate' ? await readQualificationAudio() : null;
  if (usbAudio && qualificationAudio) throw Error('Physical and qualification audio cannot be enabled together.');
  const runtimeSha256 = digest(Buffer.from(JSON.stringify({ runtime: runtimeInfo, profile, recordings, wayland: env.WAYLAND_DISPLAY, sockets: socketSnapshot,
    ...(purpose === 'physical-native-candidate' ? { usbAudio: usbAudio ? { policy: usbAudio.policyDigest, config: usbAudio.configDigest } : null, qualificationAudio } : {}) })));
  const expected = { bootId: bootId.trim(), sessionId: session.sessionId, protectedUid: uid, ordinaryUid: policy.ordinaryUid, manifestSha256: releaseCheck.manifestSha256, nodeSha256: node.sha256, browserSha256: browser.sha256, pythonSha256: python.sha256, runtimeSha256 };
  return Object.freeze({ uid, runtime, runtimeInfo, env, session, reviewDirectory, profile, recordings, release, purpose, policy, policyBytes, releaseKey, releaseSignature, reviewKey, node, browser, socketSnapshot, expected, usbAudio, qualificationAudio });
}

export async function verifyPhysicalDeployment() {
  const { uid, runtime, runtimeInfo, env, session, reviewDirectory, profile, recordings, purpose, policy, policyBytes, releaseKey, releaseSignature, reviewKey, browser, socketSnapshot, expected, usbAudio, qualificationAudio } = await inspectPhysicalDeploymentPrerequisites();
  const [document, signature] = await Promise.all([readPrivateFile(reviewDirectory, 'deployment-review.json', uid, 16384), readPrivateFile(reviewDirectory, 'deployment-review.sig', uid, 64)]);
  const review = verifyPhysicalDeploymentReview({ document, signature, publicKey: reviewKey, pinnedKeySha256: policy.reviewKeySha256, expected });
  const policyHash = digest(policyBytes), reviewHash = digest(document), signatureHash = digest(signature), keyHash = digest(reviewKey), releaseKeyHash = digest(releaseKey), releaseSignatureHash = digest(releaseSignature);
  const environment = Object.freeze({ HOME: policy.profileRoot, PATH: '/usr/bin:/bin', LANG: 'C', XDG_RUNTIME_DIR: runtime, XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'GNOME', WAYLAND_DISPLAY: env.WAYLAND_DISPLAY, DBUS_SESSION_BUS_ADDRESS: `unix:path=${runtime}/bus`, PIPEWIRE_REMOTE: 'pipewire-0' });
  async function assertCurrent({ allowInactive = false } = {}) {
    await hostNamespaces();
    if (Date.now() >= review.expiresAt || digest(await readRootControlledFile(policyPath, 16384)) !== policyHash || digest(await readRootControlledFile(`${base}/review-key.pem`, 4096)) !== keyHash ||
        digest(await readRootControlledFile(`${base}/release-key.pem`, 4096)) !== releaseKeyHash || digest(await readRootControlledFile(`${base}/release.sig`, 64)) !== releaseSignatureHash ||
        digest(await readPrivateFile(reviewDirectory, 'deployment-review.json', uid, 16384)) !== reviewHash || digest(await readPrivateFile(reviewDirectory, 'deployment-review.sig', uid, 64)) !== signatureHash ||
        (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim() !== expected.bootId || (await currentDesktop(uid, environment, { allowInactive })).sessionId !== session.sessionId ||
        await socketIdentities(runtime, environment.WAYLAND_DISPLAY) !== socketSnapshot) throw Error('The reviewed physical deployment changed or expired.');
    if (purpose === 'physical-native-candidate') { await assertPhysicalUsbAudioPolicy(usbAudio); await assertQualificationAudio(qualificationAudio); }
    const currentRuntime = await inspectPrivateDirectory(runtime, uid), currentProfile = await inspectPrivateDirectory(policy.profileRoot, uid), currentRecordings = await inspectPrivateDirectory(policy.recordingDirectory, uid);
    if (currentRuntime.dev !== runtimeInfo.dev || currentRuntime.ino !== runtimeInfo.ino || currentProfile.dev !== profile.dev || currentProfile.ino !== profile.ino || currentRecordings.dev !== recordings.dev || currentRecordings.ino !== recordings.ino) throw Error('Protected runtime or storage changed.');
  }
  return Object.freeze({ browser: browser.path, profileRoot: profile.path, recordingDirectory: recordings.path, protectedUid: uid, ordinaryUid: policy.ordinaryUid, releasePurpose: purpose, environment, expiresAt: review.expiresAt, ...(usbAudio ? { usbAudioPolicy: usbAudio.policy } : {}), ...(qualificationAudio ? { qualificationAudio: true } : {}), assertCurrent, watchSession: watchPhysicalSession });
}
