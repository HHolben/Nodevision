// Nodevision/scripts/build-instrumentation-rpm.mjs
// Build and inspect an unsigned simulation RPM without installing it or running privileged commands.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs';

const destination = process.argv[2];
if (process.argv.length > 3 || (destination !== undefined && !isAbsolute(destination))) throw Error('Usage: build-instrumentation-rpm.mjs [NEW_ABSOLUTE_OUTPUT_DIRECTORY]');
const execute = promisify(execFile), temporary = await mkdtemp('/tmp/nv-rpm-test-');
try {
  const version = '0.11.0', name = `nodevision-instrumentation-${version}`, source = join(temporary, 'source'), top = join(temporary, 'rpm'), release = join(source, name);
  await mkdir(source); for (const directory of ['SOURCES', 'SPECS', 'BUILD', 'BUILDROOT', 'RPMS', 'SRPMS']) await mkdir(join(top, directory), { recursive: true });
  await buildInstrumentationRelease(release); await verifyInstrumentationRelease(release);
  await execute('tar', ['-czf', join(top, 'SOURCES', `${name}.tar.gz`), '-C', source, name]);
  const spec = fileURLToPath(new URL('../ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.spec', import.meta.url));
  await execute('rpmbuild', ['-bb', '--define', `_topdir ${top}`, spec], { maxBuffer: 2 * 1024 * 1024 });
  const directory = join(top, 'RPMS', 'noarch'), packages = (await readdir(directory)).filter(name => name.endsWith('.rpm'));
  if (packages.length !== 1) throw Error('Expected one simulation RPM.');
  const rpm = join(directory, packages[0]), scripts = await execute('rpm', ['-qp', '--scripts', rpm]), listing = await execute('rpm', ['-qpl', rpm]);
  if (scripts.stdout.trim()) throw Error('Simulation RPM unexpectedly contains scriptlets.');
  if (listing.stdout.trim().split('\n').some(path => !path.startsWith('/opt/nodevision-instrumentation') || path.includes('/../'))) throw Error('Unexpected RPM payload path.');
  const unpacked = join(temporary, 'unpacked'); await mkdir(unpacked);
  await execute('/bin/bash', ['-o', 'pipefail', '-c', 'rpm2cpio "$1" | cpio -id --quiet', 'rpm-inspection', rpm], { cwd: unpacked });
  const extracted = join(unpacked, 'opt/nodevision-instrumentation/releases', version), report = await verifyInstrumentationRelease(extracted);
  if (!(await readFile(join(extracted, 'ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs'), 'utf8')).includes('simulation-only')) throw Error('Unexpected launcher payload.');
  let packagePath;
  if (destination) { await mkdir(destination, { mode: 0o700 }); packagePath = join(destination, packages[0]); await copyFile(rpm, packagePath, constants.COPYFILE_EXCL); }
  console.log('NV_SIMULATION_RPM ' + JSON.stringify({ files: report.files, scriptlets: false, authenticity: 'unsigned package', physicalEligible: false, ...(packagePath ? { packagePath } : {}) }));
} finally { await rm(temporary, { recursive: true, force: true }); }
