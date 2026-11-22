// Lightweight notation estimates mirror the editor's current staff partitioning.
export const STAFF_GAP = 132;
export const STAFF_TOP = 20;
export function notationWidth(entry) {
  return ({ w: 112, h: 76, '8': 38 })[entry?.duration] || 52;
}
export function createScoreLayout(entries, formatWidth) {
  const width = Math.max(160, Number(formatWidth) || 160);
  const systems = []; let start = 0, used = 0;
  for (let i = 0; i < entries.length; i++) {
    const next = notationWidth(entries[i]);
    if (i > start && used + next > width) { systems.push({ start, end: i }); start = i; used = 0; }
    used += next;
  }
  if (start < entries.length || !systems.length) systems.push({ start, end: entries.length });
  return { systems, height: Math.max(220, STAFF_TOP + systems.length * STAFF_GAP + 30) };
}
export function visibleSystemRange(layout, top, height, overscan = 1) {
  const last = layout.systems.length - 1;
  const first = Math.max(0, Math.min(last, Math.floor((Math.max(0, top) - STAFF_TOP) / STAFF_GAP) - overscan));
  const end = Math.max(first, Math.min(last, Math.floor((Math.max(0, top) + Math.max(0, height) - STAFF_TOP) / STAFF_GAP) + overscan));
  return { first, end };
}
export function systemForNote(layout, index) {
  let low = 0, high = layout.systems.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1, row = layout.systems[mid];
    if (index < row.start) high = mid - 1;
    else if (index >= row.end) low = mid + 1;
    else return mid;
  }
  return -1;
}

// Reflow from the first changed system until a boundary rejoins the old
// layout after the last changed entry. Earlier and rejoined systems retain
// their objects; this path applies when entry count/order is unchanged.
export function updateScoreLayoutDurations(layout, entries, formatWidth, indices) {
  if (!indices.length) return { first: -1, last: -1 };
  let minIndex = Infinity, maxIndex = -Infinity;
  for (const index of indices) { minIndex = Math.min(minIndex, index); maxIndex = Math.max(maxIndex, index); }
  const containing = systemForNote(layout, minIndex);
  if (containing < 0) throw new Error('Changed note is outside the score layout');
  const first = Math.max(0, containing - 1);
  const width = Math.max(160, Number(formatWidth) || 160), systems = layout.systems;
  const firstSystem = systems[first];
  let rowIndex = first, start = systems[first].start, last = first;
  while (start < entries.length) {
    let end = start, used = 0;
    while (end < entries.length) {
      const next = notationWidth(entries[end]);
      if (end > start && used + next > width) break;
      used += next; end += 1;
    }
    const previous = systems[rowIndex];
    const same = previous && previous.start === start && previous.end === end;
    if (!same) systems[rowIndex] = { start, end };
    last = rowIndex;
    rowIndex += 1; start = end;
    if (same && end > maxIndex) break;
  }
  if (start >= entries.length) systems.length = rowIndex;
  layout.height = Math.max(220, STAFF_TOP + systems.length * STAFF_GAP + 30);
  const affectedFirst = first < last && systems[first] === firstSystem && firstSystem.end <= minIndex ? first + 1 : first;
  return { first: affectedFirst, last, systemsReflowed: last - first + 1 };
}

// Reflow a contiguous insertion/deletion. Systems after a matching boundary
// retain identity; their numeric note offsets are adjusted by the edit delta.
export function updateScoreLayoutStructure(layout, entries, formatWidth, at, removed, added) {
  const systems = layout.systems, oldLength = entries.length - added + removed;
  if (at < 0 || at > oldLength || removed < 0 || added < 0 || at + removed > oldLength) throw new Error('Invalid score edit range');
  const location = oldLength ? systemForNote(layout, Math.min(at, oldLength - 1)) : 0;
  let first = Math.max(0, location - 1);
  const startIndex = systems[first]?.start || 0;
  const delta = added - removed, width = Math.max(160, Number(formatWidth) || 160);
  const replacement = []; let start = startIndex, oldResume = systems.length, recalculated = 0;
  while (start < entries.length) {
    recalculated += 1;
    let end = start, used = 0;
    while (end < entries.length) {
      const next = notationWidth(entries[end]);
      if (end > start && used + next > width) break;
      used += next; end += 1;
    }
    if (start >= at + added) {
      const oldStart = start - delta;
      let low = first, high = systems.length - 1;
      while (low <= high) {
        const mid = (low + high) >> 1, row = systems[mid];
        if (row.start < oldStart) low = mid + 1;
        else if (row.start > oldStart) high = mid - 1;
        else {
          if (row.start >= at + removed && row.end + delta === end) oldResume = mid;
          break;
        }
      }
      if (oldResume < systems.length) break;
    }
    replacement.push({ start, end }); start = end;
  }
  if (!entries.length) replacement.push({ start: 0, end: 0 });
  let stablePrefix = 0;
  while (stablePrefix < replacement.length && first + stablePrefix < oldResume) {
    const old = systems[first + stablePrefix], next = replacement[stablePrefix];
    if (old.end > at || old.start !== next.start || old.end !== next.end) break;
    stablePrefix += 1;
  }
  if (stablePrefix) { replacement.splice(0, stablePrefix); first += stablePrefix; }
  const newResume = first + replacement.length;
  for (let i = oldResume; i < systems.length; i++) { systems[i].start += delta; systems[i].end += delta; }
  systems.splice(first, oldResume - first);
  // Avoid argument limits for large propagation regions.
  for (let i = 0; i < replacement.length; i += 512) systems.splice(first + i, 0, ...replacement.slice(i, i + 512));
  layout.height = Math.max(220, STAFF_TOP + systems.length * STAFF_GAP + 30);
  return { first, oldResume, newResume, delta, systemsReflowed: recalculated };
}
