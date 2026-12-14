// Nodevision/scripts/build-instrumentation-native-rpm.mjs
// Build and inspect an unsigned, unactivated RPM in disposable unprivileged staging.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildPhysicalNativeInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs';

const destination = process.argv[2];
if (process.argv.length !== 3 || !isAbsolute(destination)) throw Error('Usage: build-instrumentation-native-rpm.mjs NEW_ABSOLUTE_OUTPUT_DIRECTORY');
const execute = promisify(execFile), temporary = await mkdtemp('/tmp/nv-physical-rpm-');
try {
  const version = '0.15.0', name = `nodevision-instrumentation-physical-native-${version}`, source = join(temporary, 'source'), top = join(temporary, 'rpm');
  await mkdir(source);
  for (const directory of ['SOURCES', 'SPECS', 'BUILD', 'BUILDROOT', 'RPMS', 'SRPMS']) await mkdir(join(top, directory), { recursive: true });
  await buildPhysicalNativeInstrumentationRelease(join(source, name));
  await execute('tar', ['-czf', join(top, 'SOURCES', `${name}.tar.gz`), '-C', source, name]);
  const spec = fileURLToPath(new URL('../ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-physical-native.spec', import.meta.url));
  await execute('rpmbuild', ['-bb', '--nodeps', '--define', `_topdir ${top}`, '--define', `_tmppath ${temporary}`, spec], { maxBuffer: 2 * 1024 * 1024 });
  const directory = join(top, 'RPMS', 'noarch'), packages = (await readdir(directory)).filter(item => item.endsWith('.rpm'));
  if (packages.length !== 1) throw Error('Expected one native-candidate RPM.');
  const rpm = join(directory, packages[0]);
  const [scripts, triggers, fileTriggers, listing] = await Promise.all([
    execute('rpm', ['-qp', '--scripts', rpm]), execute('rpm', ['-qp', '--triggers', rpm]),
    execute('rpm', ['-qp', '--filetriggers', rpm]), execute('rpm', ['-qpl', rpm])
  ]);
  const metadata = await execute('rpm', ['-qp', '--dump', rpm]);
  for (const line of metadata.stdout.trim().split('\n')) {
    const fields = line.split(/\s+/);
    if (fields.length < 7 || !['040755', '0100644'].includes(fields[4]) || fields[5] !== 'root' || fields[6] !== 'root') throw Error('Unexpected package file ownership or mode.');
  }
  if (scripts.stdout.trim() || triggers.stdout.trim() || fileTriggers.stdout.trim()) throw Error('Native-candidate RPM unexpectedly contains scriptlets or triggers.');
  const allowed = ['/opt/nodevision-instrumentation', '/opt/nodevision-instrumentation/physical', '/opt/nodevision-instrumentation/physical/releases'];
  if (listing.stdout.trim().split('\n').some(path => !allowed.includes(path) && !path.startsWith(`/opt/nodevision-instrumentation/physical/releases/${version}/`) && path !== `/opt/nodevision-instrumentation/physical/releases/${version}`)) throw Error('Unexpected RPM payload path.');
  const unpacked = join(temporary, 'unpacked'); await mkdir(unpacked);
  await execute('/bin/bash', ['-o', 'pipefail', '-c', 'rpm2cpio "$1" | cpio -id --quiet', 'rpm-inspection', rpm], { cwd: unpacked });
  const report = await verifyInstrumentationRelease(join(unpacked, 'opt/nodevision-instrumentation/physical/releases', version), { purpose: 'physical-native-candidate' });
  await mkdir(destination, { mode: 0o700 });
  const packagePath = join(destination, packages[0]); await copyFile(rpm, packagePath, constants.COPYFILE_EXCL);
  await writeFile(join(destination, 'rpm-file-manifest.txt'), metadata.stdout, { flag: 'wx', mode: 0o600 });
  console.log('NV_NATIVE_CANDIDATE_RPM ' + JSON.stringify({ packagePath, files: report.files, scriptlets: false, authenticity: 'unsigned package', physicalEligible: false }));
} finally { await rm(temporary, { recursive: true, force: true }); }
