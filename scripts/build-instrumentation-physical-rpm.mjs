// Build and inspect an unsigned, unactivated RPM in disposable unprivileged staging.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdtemp, mkdir, readdir, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildPhysicalInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs';

const destination = process.argv[2];
if (process.argv.length !== 3 || !isAbsolute(destination)) throw Error('Usage: build-instrumentation-physical-rpm.mjs NEW_ABSOLUTE_OUTPUT_DIRECTORY');
const execute = promisify(execFile), temporary = await mkdtemp('/tmp/nv-physical-rpm-');
try {
  const version = '0.15.0', name = `nodevision-instrumentation-physical-${version}`, source = join(temporary, 'source'), top = join(temporary, 'rpm');
  await mkdir(source);
  for (const directory of ['SOURCES', 'SPECS', 'BUILD', 'BUILDROOT', 'RPMS', 'SRPMS']) await mkdir(join(top, directory), { recursive: true });
  await buildPhysicalInstrumentationRelease(join(source, name));
  await execute('tar', ['-czf', join(top, 'SOURCES', `${name}.tar.gz`), '-C', source, name]);
  const spec = fileURLToPath(new URL('../ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-physical.spec', import.meta.url));
  await execute('rpmbuild', ['-bb', '--define', `_topdir ${top}`, spec], { maxBuffer: 2 * 1024 * 1024 });
  const directory = join(top, 'RPMS', 'noarch'), packages = (await readdir(directory)).filter(item => item.endsWith('.rpm'));
  if (packages.length !== 1) throw Error('Expected one physical-candidate RPM.');
  const rpm = join(directory, packages[0]), scripts = await execute('rpm', ['-qp', '--scripts', rpm]), listing = await execute('rpm', ['-qpl', rpm]);
  if (scripts.stdout.trim()) throw Error('Physical-candidate RPM unexpectedly contains scriptlets.');
  const allowed = ['/opt/nodevision-instrumentation', '/opt/nodevision-instrumentation/physical', '/opt/nodevision-instrumentation/physical/releases'];
  if (listing.stdout.trim().split('\n').some(path => !allowed.includes(path) && !path.startsWith(`/opt/nodevision-instrumentation/physical/releases/${version}/`) && path !== `/opt/nodevision-instrumentation/physical/releases/${version}`)) throw Error('Unexpected RPM payload path.');
  const unpacked = join(temporary, 'unpacked'); await mkdir(unpacked);
  await execute('/bin/bash', ['-o', 'pipefail', '-c', 'rpm2cpio "$1" | cpio -id --quiet', 'rpm-inspection', rpm], { cwd: unpacked });
  const report = await verifyInstrumentationRelease(join(unpacked, 'opt/nodevision-instrumentation/physical/releases', version), { purpose: 'physical-candidate' });
  await mkdir(destination, { mode: 0o700 });
  const packagePath = join(destination, packages[0]); await copyFile(rpm, packagePath, constants.COPYFILE_EXCL);
  console.log('NV_PHYSICAL_CANDIDATE_RPM ' + JSON.stringify({ packagePath, files: report.files, scriptlets: false, authenticity: 'unsigned package', physicalEligible: false }));
} finally { await rm(temporary, { recursive: true, force: true }); }
