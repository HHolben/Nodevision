// Nodevision/ApplicationSystem/server/routes/htmlLocalImage.mjs
// Read an already resolved Notebook image with bounded memory and symlink checks.

import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function readLocalImage({ real, realRoot }, maxBytes, signal) {
  const file = await fs.open(real, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    // On Linux validate the opened object, closing the realpath/open symlink race.
    if (process.platform === 'linux') {
      const opened = await fs.realpath(`/proc/self/fd/${file.fd}`);
      const relative = path.relative(realRoot, opened);
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw Error('Image escapes the Notebook.');
    }
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes || stat.size < 1) throw Error('Invalid image size.');
    const buffer = Buffer.alloc(Math.min(stat.size + 1, maxBytes + 1));
    let offset = 0;
    while (offset < buffer.length) {
      if (signal.aborted) throw Error('Image request cancelled.');
      const result = await file.read(buffer, offset, buffer.length - offset, offset);
      if (!result.bytesRead) break;
      offset += result.bytesRead;
    }
    return buffer.subarray(0, offset);
  } finally { await file.close(); }
}
