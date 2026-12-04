// Nodevision/ApplicationSystem/HostExecution/ConfinedPhpBridge.mjs
// This process runs inside the PHP namespace and forwards one private Unix socket to PHP's private listener.

import net from 'node:net';
import { spawn } from 'node:child_process';

const php = spawn(process.argv[2], ['-S', '127.0.0.1:18080', '-t', '/notebook'], { stdio: ['ignore', 'ignore', 'inherit'] });
const server = net.createServer(client => {
  const upstream = net.connect(18080, '127.0.0.1');
  client.on('error', () => upstream.destroy()); upstream.on('error', () => client.destroy());
  client.pipe(upstream).pipe(client);
});
let ending = false;
let readinessTimer, deadline;
function stop(code) {
  if (ending) return; ending = true;
  clearInterval(readinessTimer); clearTimeout(deadline);
  server.close(); php.kill('SIGTERM');
  setTimeout(() => process.exit(code), 100).unref();
}
php.once('error', error => { console.error(error.message); stop(1); });
php.once('exit', code => stop(code || 1));
server.once('error', error => { console.error(error.message); stop(1); });
readinessTimer = setInterval(() => {
  const probe = net.connect(18080, '127.0.0.1');
  probe.once('error', () => probe.destroy());
  probe.once('connect', () => {
    probe.destroy();
    if (ending || !readinessTimer) return;
    clearInterval(readinessTimer); readinessTimer = undefined; clearTimeout(deadline);
    server.listen('/bridge/php.sock', () => process.stdout.write('READY\n'));
  });
}, 50);
deadline = setTimeout(() => { console.error('Private PHP listener did not start.'); stop(1); }, 4000);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => stop(0));
