// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerParsing.mjs
// This module parses MIDI preview metadata and supplies the viewer with readable note labels and summary information.
import { extractNoteOnEventsFromMIDI } from "/utils/midiPreview.mjs";

/* ------------------------------- MIDI PARSER ------------------------------- */

export function parseMIDI(buffer) {
  const view = new DataView(buffer);
  let offset = 0;
  const total = view.byteLength;

  const ensure = (n) => {
    if (offset + n > total) {
      throw new Error("Unexpected end of MIDI data.");
    }
  };

  const readFourCC = () => {
    ensure(4);
    return String.fromCharCode(
      view.getUint8(offset++),
      view.getUint8(offset++),
      view.getUint8(offset++),
      view.getUint8(offset++)
    );
  };
  const readUint32 = () => {
    ensure(4);
    const value = view.getUint32(offset, false);
    offset += 4;
    return value;
  };
  const readUint16 = () => {
    ensure(2);
    const value = view.getUint16(offset, false);
    offset += 2;
    return value;
  };

  if (readFourCC() !== 'MThd') throw new Error('Invalid MIDI: missing MThd');
  const hdrLen = readUint32();
  const format = readUint16();
  const numTracks = readUint16();
  const division = readUint16();
  if (format > 2 || !numTracks || !division) throw new Error("Unsupported or invalid MIDI header fields.");
  offset += Math.max(0, hdrLen - 6);
  if (offset > total) {
    throw new Error("Invalid MIDI: header length exceeds file size.");
  }

  const tracks = [];
  while (tracks.length < numTracks) {
    if (offset + 8 > total) throw new Error("Truncated MIDI track header.");
    const chunkType = readFourCC();
    const length = readUint32();
    if (offset + length > total) {
      throw new Error("Truncated MIDI chunk.");
    }
    if (chunkType === 'MTrk') tracks.push({ index: tracks.length + 1, offset, length });
    offset += length;
  }
  return { header: { format, tracks: numTracks, division }, tracks };
}

/* ------------------------------ INFO TABLE -------------------------------- */

export function renderInfoTable(header, tracks, container) {
  const divisionLabel = header.division & 0x8000
    ? `SMPTE (${header.division}); preview uses approximate quarter-note timing`
    : `${header.division} ticks/quarter`;
  let html = `
    <h3>MIDI File Information</h3>
    <p><strong>Format:</strong> ${header.format}</p>
    <p><strong>Tracks:</strong> ${header.tracks}</p>
    <p><strong>Division:</strong> ${divisionLabel}</p>
    <table style="border-collapse:collapse;">
      <thead>
        <tr>
          <th style="border:1px solid #ccc;padding:5px">Track #</th>
          <th style="border:1px solid #ccc;padding:5px">Offset</th>
          <th style="border:1px solid #ccc;padding:5px">Length</th>
        </tr>
      </thead>
      <tbody>
  `;

  tracks.forEach(t => {
    html += `
      <tr>
        <td style="border:1px solid #ccc;padding:5px">${t.index}</td>
        <td style="border:1px solid #ccc;padding:5px">${t.offset}</td>
        <td style="border:1px solid #ccc;padding:5px">${t.length}</td>
      </tr>`;
  });

  html += `</tbody></table>`;

  container.insertAdjacentHTML('beforeend', html);
}

/* --------------------------- NOTE EXTRACTION ------------------------------- */

export function extractNotes(buffer) {
  try {
    const parsed = extractNoteOnEventsFromMIDI(buffer, { maxEvents: 100000 });
    const events = parsed?.events || [];
    if (!events.length) return [{ keys: ['c/4'], duration: 'q' }];

    const chords = [];
    let currentTick = null;
    let current = [];

    const flush = () => {
      if (!current.length) return;
      const uniq = Array.from(new Set(current)).sort((a, b) => a - b);
      chords.push({
        keys: uniq.map(midiToVexKey),
        duration: "8",
      });
      current = [];
    };

    for (const e of events) {
      if (currentTick === null) {
        currentTick = e.tick;
      }
      if (e.tick !== currentTick) {
        flush();
        currentTick = e.tick;
      }
      current.push(e.midi);
    }
    flush();

    return chords.length ? chords : [{ keys: ['c/4'], duration: 'q' }];
  } catch (err) {
    console.warn('extractNotes error:', err);
    return [{ keys: ['c/4'], duration: 'q' }];
  }
}

export function midiToVexKey(n) {
  const names = [
    'c','c#','d','d#','e','f','f#','g','g#','a','a#','b'
  ];
  const oct = Math.floor(n / 12) - 1;
  return `${names[n % 12]}/${oct}`;
}

export function midiToName(n) {
  const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const oct = Math.floor(n / 12) - 1;
  return `${names[n % 12]}${oct}`;
}

