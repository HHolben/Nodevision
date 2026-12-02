// Nodevision/scripts/build-html-canonical-parser.mjs
// This tool regenerates the pinned browser HTML parser and its third-party license notices.

import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve('ApplicationSystem/public/vendor/html-canonical-parser');
const parserEntry = require.resolve('parse5');
const parser = path.resolve(path.dirname(parserEntry), '../..');
const entityEntry = createRequire(parserEntry).resolve('entities');
const entity = path.resolve(path.dirname(entityEntry), '../..');
const versions = await Promise.all([parser, entity].map(async directory => JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8')).version));
if (versions[0] !== '7.3.0' || versions[1] !== '6.0.1') throw new Error(`Unexpected HTML parser dependency versions: ${versions.join(', ')}`);
await mkdir(root, { recursive: true });
await build({ entryPoints: ['scripts/html-canonical-parser-entry.mjs'], bundle: true, format: 'esm', platform: 'browser',
  target: 'es2020', outfile: path.join(root, 'parse5.mjs'), legalComments: 'none',
  banner: { js: '// Generated from parse5 and entities; see LICENSES.txt and scripts/build-html-canonical-parser.mjs.' } });
const notices = await Promise.all([parser, entity].map(directory => readFile(path.join(directory, 'LICENSE'), 'utf8')));
await writeFile(path.join(root, 'LICENSES.txt'), `parse5 7.3.0 (MIT)\n\n${notices[0]}\n\nentities 6.0.1 (BSD-2-Clause)\n\n${notices[1]}`);
