// Nodevision/scripts/control-mapping-test-server.mjs
// Run a disposable production application process for the persisted-mapping browser test.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import createApp from '../ApplicationSystem/server.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = await createApp({ runtimeRoot: process.env.NODEVISION_ROOT, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host:'127.0.0.1', port:Number(process.env.NV_MAPPING_TEST_PORT) });
const server = http.createServer(app);
server.listen(Number(process.env.NV_MAPPING_TEST_PORT), '127.0.0.1', () => console.log('NV_MAPPING_SERVER_READY'));
process.on('SIGTERM', () => { server.closeAllConnections(); server.close(() => process.exit(0)); });
