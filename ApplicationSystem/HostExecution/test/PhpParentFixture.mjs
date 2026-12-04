// Nodevision/ApplicationSystem/HostExecution/test/PhpParentFixture.mjs
// This disposable parent reports its confined PHP child so tests can simulate abrupt parent death.

import { startConfinedPhp } from '../ConfinedPhpRuntime.mjs';

const runtime = await startConfinedPhp({ docRoot: process.argv[2], host: '127.0.0.1', port: 0, phpCommand: 'php', logger: {} });
process.send({ pid: runtime.child.pid, port: runtime.port, bridgeDir: runtime.bridgeDir });
await new Promise(() => {});
