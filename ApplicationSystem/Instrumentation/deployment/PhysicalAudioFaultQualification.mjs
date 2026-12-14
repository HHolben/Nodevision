// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalAudioFaultQualification.mjs
// Verify that the installed gate rejects a changed guest-only ALSA configuration.
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';

if (process.argv.length !== 3 || !['incorrect-config', 'missing-plugin'].includes(process.argv[2])) throw Error('Choose an explicit guest audio fault.');
const mode = process.argv[2], plugin = '/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so';
// The production gate rejects process arguments. Consume the validated probe
// mode before entering it; never relax the launcher's argument restriction.
process.argv.splice(2);
let rejected = false;
try { await verifyPhysicalDeployment(); }
catch (error) {
  if (mode === 'incorrect-config' ? error?.message !== 'Clocked qualification audio files differ from their reviewed policy.' : error?.code !== 'ENOENT' || error?.path !== plugin) throw error;
  rejected = true;
}
if (!rejected) throw Error('The installed gate accepted the changed qualification audio configuration.');
process.stdout.write(`${JSON.stringify({ campaign: 'qualification-audio-fault', passed: true, protectedUid: process.getuid(), mode,
  checks: [mode === 'incorrect-config' ? 'installed deployment gate rejected changed ALSA configuration' : 'installed deployment gate rejected missing synthetic plugin'] })}\n`);
