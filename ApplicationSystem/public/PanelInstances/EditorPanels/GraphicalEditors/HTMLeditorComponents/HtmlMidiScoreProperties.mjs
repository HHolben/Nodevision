// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreProperties.mjs
// This file builds an editor-only properties form for one linked score. Temporary changes stay in the form until the owning editor commits them as one transaction.
import { versesForTrack } from '../MIDIeditorComponents/MidiVerses.mjs';
import { MIDI_INSTRUMENTS } from '../MIDIeditorComponents/MidiInstruments.mjs';
import { mixerTrackInfo, mixerChannelInfo } from '../MIDIeditorComponents/MidiMixerTracks.mjs';
import { resolvedClef } from '../MIDIeditorComponents/MidiClefs.mjs';
import { scoreTrackReference, parseScoreConfig, resolveScoreConfig } from './HtmlMidiScoreConfig.mjs';

export function openScoreProperties({ shadow, element, doc, sourceVisibility, apply }) {
  shadow.querySelector('.nv-score-properties')?.remove();
  const config = parseScoreConfig(element.getAttribute('data-nv-midi-config'));
  const resolved = resolveScoreConfig(config, doc, sourceVisibility);
  const form = document.createElement('form'); form.className = 'nv-score-properties';
  const heading = document.createElement('strong'); heading.textContent = `Score Properties: ${element.getAttribute('data-nv-midi-score')}`;
  const note = document.createElement('p'); note.textContent = 'Display and sound are independent. Instrument overrides use the available synthesized or local sample instruments.';
  const warning = document.createElement('p'); warning.setAttribute('role', 'status'); warning.textContent = resolved.warnings.join(' ');
  const table = document.createElement('table');
  const head = document.createElement('tr'); for (const label of ['Track', 'Display', 'Audible', 'Instrument']) { const th = document.createElement('th'); th.textContent = label; head.append(th); } table.append(head);
  const rows = [];
  for (const track of doc.tracks) {
    if (!doc.noteOrder.count(track) && !track.events.some(event => !event.deleted && event.data[0] === 255 && event.data[1] === 5)) continue;
    const row = document.createElement('tr'), label = document.createElement('td');
    const info = mixerTrackInfo(doc, track); label.textContent = `${track.index + 1}: ${info.name || 'Unnamed'} (${resolvedClef(track)}, channels ${info.channels.map(channel => channel + 1).join(', ') || 'none'}; source programs ${info.channels.filter(channel => channel !== 9).map(channel => mixerChannelInfo(doc, track, channel).program + 1).join(', ') || 'none'})`;
    const display = document.createElement('input'), audible = document.createElement('input'); display.type = audible.type = 'checkbox'; display.setAttribute('aria-label', `Display track ${track.index + 1}`); audible.setAttribute('aria-label', `Play track ${track.index + 1}`);
    display.checked = resolved.visible(track); audible.checked = resolved.audible(track.index);
    const select = document.createElement('select'); select.setAttribute('aria-label', `Instrument for track ${track.index + 1}`);
    for (const [value, text] of [['', 'Use Source Instrument'], ...MIDI_INSTRUMENTS.map(item => [String(item.programByte), item.name])]) { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); }
    if (info.channels.includes(9)) { select.disabled = true; select.title = 'Percussion channel overrides are not supported.'; }
    select.value = resolved.program(track.index) === null ? '' : String(resolved.program(track.index));
    for (const control of [display, audible, select]) { const cell = document.createElement('td'); cell.append(control); row.append(cell); }
    row.prepend(label); table.append(row); rows.push({ track, display, audible, select });
  }
  const verseGroup = document.createElement('fieldset'), verseLegend = document.createElement('legend'); verseLegend.textContent = 'Displayed lyric verses'; verseGroup.append(verseLegend);
  const verseRows = [];
  for (const track of doc.tracks) {
    const verses = versesForTrack(track); if (verses.length < 2) continue;
    const chosen = resolved.versesFor(track);
    for (const verse of verses) {
      const label = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox';
      input.checked = chosen ? chosen.has(verse.id) : verse.visible; label.append(input, document.createTextNode(`Track ${track.index + 1}: ${verse.name}`)); verseGroup.append(label);
      verseRows.push({ track, verse, input });
    }
  }
  const checkbox = (label, checked) => { const wrap = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.checked = checked; wrap.append(input, document.createTextNode(label)); return { wrap, input }; };
  const lyrics = checkbox('Display lyrics', config.lyrics), controls = checkbox('Display playback controls', config.controls);
  const button = (text, type = 'button') => { const node = document.createElement('button'); node.type = type; node.textContent = text; return node; };
  let inherit = config.tracks === null, inheritVerses = config.verses == null;
  verseGroup.addEventListener('change', () => { inheritVerses = false; });
  table.addEventListener('change', () => { inherit = false; });
  const save = button('Apply', 'submit'), cancel = button('Cancel'), defaults = button('Restore source defaults');
  cancel.onclick = () => form.remove();
  defaults.onclick = () => { inherit = true; inheritVerses = true; for (const row of verseRows) row.input.checked = row.verse.visible; lyrics.input.checked = controls.input.checked = true; for (const row of rows) { row.display.checked = sourceVisibility.isVisible(row.track); row.audible.checked = true; row.select.value = ''; } };
  form.onsubmit = async event => {
    event.preventDefault(); save.disabled = true;
    const next = { version: 1, lyrics: lyrics.input.checked, controls: controls.input.checked, tracks: inherit ? null : rows.map(({ track, display, audible, select }) => ({ ...scoreTrackReference(track), display: display.checked, audible: audible.checked, program: select.value === '' ? null : Number(select.value) })), verses: inheritVerses ? null : [...new Set(verseRows.map(row => row.track))].map(track => ({ ...scoreTrackReference(track), ids: verseRows.filter(row => row.track === track && row.input.checked).map(row => row.verse.id) })) };
    try { if (await apply(JSON.stringify(next))) form.remove(); } catch (error) { warning.textContent = error.message; } finally { save.disabled = false; }
  };
  form.append(heading, note, warning, table, verseGroup, lyrics.wrap, controls.wrap, document.createElement('br'), save, cancel, defaults); shadow.prepend(form);
}
