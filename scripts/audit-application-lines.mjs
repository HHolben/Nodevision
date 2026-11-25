// Audit native application source files against the documented fewer-than-200-code-lines limit.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { tokenizer } = require('acorn');
const root = 'ApplicationSystem';
const skippedDirectories = new Set(['node_modules', '.git', 'vendor', 'third_party', 'third-party', 'dist', 'build']);
const sourceExtensions = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx', '.css', '.scss', '.html', '.xml', '.svg', '.sh', '.py', '.cpp', '.h', '.ino', '.scad']);
const scriptExtensions = new Set(['.mjs', '.js', '.cjs']);
const files = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name) && name !== 'ApplicationSystem/public/lib') walk(name);
    } else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name).toLowerCase())) files.push(name);
  }
}

// Acorn tokens include multiline strings and template contents, but never comments.
function javascriptLines(source) {
  const lines = source.split(/\r?\n/);
  const occupied = new Set();
  const tokens = tokenizer(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  for (;;) {
    const token = tokens.getToken();
    if (token.type.label === 'eof') break;
    for (let line = token.loc.start.line; line <= token.loc.end.line; line++) {
      if (lines[line - 1]?.trim()) occupied.add(line);
    }
  }
  return occupied.size;
}

// Other source types use their conventional block and line comment markers.
function otherLines(source, extension) {
  const markup = ['.html', '.xml', '.svg'].includes(extension);
  const shell = ['.sh', '.py'].includes(extension);
  let block = false, count = 0;
  for (const line of source.split(/\r?\n/)) {
    let text = '', index = 0;
    while (index < line.length) {
      if (block) {
        const end = line.indexOf(markup ? '-->' : '*/', index);
        if (end < 0) break;
        block = false; index = end + (markup ? 3 : 2);
      } else {
        const marker = markup ? '<!--' : '/*';
        if (line.startsWith(marker, index)) { block = true; index += marker.length; }
        else if (shell && line[index] === '#' && !text.trim()) break;
        else if (!markup && !shell && line.startsWith('//', index) && !text.trim()) break;
        else text += line[index++];
      }
    }
    if (text.trim()) count++;
  }
  return count;
}

walk(root);
const results = files.map(file => {
  const source = fs.readFileSync(file, 'utf8'), extension = path.extname(file).toLowerCase();
  let count, fallback = false;
  try { count = scriptExtensions.has(extension) ? javascriptLines(source) : otherLines(source, extension); }
  catch { fallback = true; count = otherLines(source, extension); }
  return { file, count, ...(fallback ? { fallback: true } : {}) };
});
const violations = results.filter(entry => entry.count >= 200).sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
console.log(JSON.stringify({ examined: results.length, compliant: results.length - violations.length, violating: violations.length,
  scope: 'Native application source extensions; JSON/YAML/CSV, assets, documentation and third-party public/lib or dependencies excluded.',
  fallback: results.filter(entry => entry.fallback).map(entry => entry.file), violations }, null, 2));
