// Witness a direct ALSA capture device without opening it. A busy PortAudio
// listing is usable only while the exact pinned device is held by our worker.
import { realpath, readdir, stat } from 'node:fs/promises';

export async function pinAlsaBusyInput(selection, fs = { realpath, readdir, stat }) {
  if (selection?.host_api !== 'ALSA' || typeof selection.name !== 'string') return null;
  const match = /\(hw:(\d{1,3}),(\d{1,3})\)$/.exec(selection.name);
  if (!match) return null;
  const card = Number(match[1]), device = Number(match[2]);
  const node = `/dev/snd/pcmC${card}D${device}c`, sys = `/sys/class/sound/pcmC${card}D${device}c`;
  try {
    const [path, nodeStat, sysStat] = await Promise.all([fs.realpath(sys), fs.stat(node), fs.stat(sys)]);
    if (!nodeStat.isCharacterDevice()) return null;
    const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
    return Object.freeze({ async verify(child) {
      try {
        if (!child || !Number.isSafeInteger(child.pid) || child.pid <= 0 || child.exitCode !== null || child.signalCode != null || child.killed) return false;
        const [currentPath, currentNode, currentSys, entries] = await Promise.all([fs.realpath(sys), fs.stat(node), fs.stat(sys), fs.readdir(`/proc/${child.pid}/fd`)]);
        if (path !== currentPath || !same(nodeStat, currentNode) || nodeStat.rdev !== currentNode.rdev || !same(sysStat, currentSys) || entries.length > 4096) return false;
        let held = false;
        for (const fd of entries) {
          if (!/^\d+$/.test(fd)) continue;
          try { const s = await fs.stat(`/proc/${child.pid}/fd/${fd}`); if (s.isCharacterDevice() && same(nodeStat, s) && nodeStat.rdev === s.rdev) { held = true; break; } } catch { /* FDs can close while inspected. */ }
        }
        if (!held || child.exitCode !== null || child.signalCode != null || child.killed) return false;
        // Recheck after the FD scan to fail closed on removal or replacement.
        const [againPath, againNode, againSys] = await Promise.all([fs.realpath(sys), fs.stat(node), fs.stat(sys)]);
        return againPath === path && same(nodeStat, againNode) && nodeStat.rdev === againNode.rdev && same(sysStat, againSys);
      } catch { return false; }
    } });
  } catch { return null; }
}
