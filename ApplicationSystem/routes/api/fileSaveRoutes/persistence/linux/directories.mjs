// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/directories.mjs
// This module opens Linux directories without following path component symlinks and keeps their descriptors available for subsequent Notebook persistence operations. It rejects unsafe relative names and closes every descriptor after its caller finishes.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

const directoryFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;

// Names are resolved one component at a time from an already opened directory.
export function entry(directory, name) {
  return `/proc/self/fd/${directory.fd}/${name}`;
}

export async function openRoot(root) {
  if (process.platform !== 'linux') throw Error('Notebook persistence requires Linux descriptor paths');
  return fs.open(root, directoryFlags);
}

export async function openDirectories(root, parts, create = false) {
  const canonicalRoot = await fs.realpath(root);
  const rootPath = /^\/proc\/self\/fd\/\d+\/\.$/.test(root) ? root : canonicalRoot;
  const handles = [await openRoot(rootPath)];
  const assertAnchored = async () => {
    for (let index = 0; index < handles.length; index++) {
      const actual = await fs.realpath(`/proc/self/fd/${handles[index].fd}`);
      if (actual !== path.join(canonicalRoot, ...parts.slice(0, index))) {
        throw Object.assign(new Error('Persistence directory moved during the save'), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
      }
    }
  };
  try {
    for (const part of parts) {
      await assertAnchored();
      const location = entry(handles.at(-1), part);
      if (create) {
        try { await fs.mkdir(location); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      }
      handles.push(await fs.open(location, directoryFlags));
    }
    await assertAnchored();
    return { directory: handles.at(-1), assertAnchored, close: async () => { for (const handle of handles.reverse()) await handle.close(); } };
  } catch (error) {
    for (const handle of handles.reverse()) await handle.close();
    throw error;
  }
}
