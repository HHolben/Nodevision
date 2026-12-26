# MIDI composition readiness — M1 interim report

## Virtual keyboard layout, 2026-12-20

The Note/Rest switch now sits in the duration strip immediately before Backspace and Delete. The piano fills the remaining vertical space in the keyboard panel, with no vertical padding inside the key area. The browser layout regression checks panel heights of 150, 230 and 500 CSS pixels, key proportions and mode switching; the graphical-editor composition regression also checks the real workspace panel and exercises mouse and emulated touch input.

## Meter, deletion and musical ranges, 2026-12-19

**Status: implemented with the restrictions below; the full original acceptance matrix is not yet complete.** This entry supersedes the earlier statements below that these features were unimplemented.

**Implemented:** The editor has numerator and denominator controls that set standard `FF 58` time signatures at the caret's current measure boundary. Changes preserve note, rest and lyric ticks and are undoable. Existing later meter changes are retained; an edit is rejected if it would put the next change between measure boundaries. Wrapped/editor and published layouts share measure boundaries and account for simple versus compound beat groups; the continuous axis also incorporates grouping. The standalone publication layout uses the same shared calculations.

Delete and Backspace erase selected notes or the next/previous caret event into authored silence without shifting later events. Existing rests are no-ops and surviving chord tones prevent an overlapping rest. Shift+Delete and Shift+Backspace remove an interval and close the gap in the active track; an explicit range can remove time across its selected tracks as one history transaction. Global tempo, meter and key-signature events remain at their original ticks. Notes, rests, slurs and eligible lyrics/melismas participate in undo and redo. All four commands and both MIDI tools are registered in the existing command registry and Control Mappings reference.

The contextual cursor dropdown offers Music Composition and Musical Range. A range stores start/end ticks and track identities even if it contains no notes. Clicking selects a measure; dragging selects sixteenth-note-grid boundaries across visible staffs and systems, or individual ticks when Shift is held. Range erase, structural deletion, copy, cut, paste and drag/move use canonical timeline positions. The range clipboard carries track offsets, notes, authored rests, lyrics, melismas and complete slurs; paste requires an empty destination and matching verse IDs and names. Move previews distinguish available and unavailable destinations, and overlapping source/destination ranges are rejected. Tool state belongs to the editor instance.

**Automatically verified:** The MIDI component, keyboard, command, Controls and contextual-tool suite passed 58 test files with the repository browser-import loader. Added coverage includes 2/4, 3/4, 4/4, 5/4 and 6/8, mixed meter and publication boundaries, chord erasure, all four shortcut directions, track-local time removal, lyric/melisma and slur handling, multitrack range clipboard, history, collision rejection and save/reparse. `git diff --check` passed.

**Browser verified:** Headless Chromium ran the real graphical editor using `scripts/test-midi-cursor.mjs` with `NODEVISION_MIDI_BROWSER_TEST` set to `./midi-meter-browser.mjs`, `./midi-deletion-browser.mjs`, `./midi-range-browser.mjs`, `./midi-range-multi-browser.mjs`, and `./midi-slur-controls-browser.mjs`. These cover mixed-meter save/reopen and the shared publication renderer, erase and ripple shortcuts, contextual tool activation, whole-measure, partial and single-tick selection, two-staff range erase/paste/ripple, range cut/copy/paste and drag/move, slurs, and undo/redo. Most events are script-dispatched; a real Chromium DevTools mouse click and Shift+Delete also exercised the range tool. The separately packaged standalone viewer was not opened for the new meter fixture.

**Restrictions and remaining acceptance:** The editor rejects a meter change that would misalign a later change, conflicting same-tick meter events, SMPTE/format-2 meter editing, and meter lengths not representable in the file's tick resolution. Erasure rejects note durations that cannot be represented exactly by the current authored-rest vocabulary. Structural deletion rejects notes/rests crossing its boundaries, unmatched notes, unsupported timed metadata, and individual event selections spanning tracks; use an explicit multitrack range for the latter. Range copy/cut rejects partial notes/rests, slurs or lyric extensions at its boundary. Range paste does not overwrite existing notes or authored rests, does not map unmatched verse definitions, and rejects unmatched notes in destination tracks. Overlapping range moves are rejected. Full mixed-meter visual/engraving acceptance, all requested boundary combinations, multi-system and multitrack drag/move, cross-file verse mapping, physical touch/audio and independent MIDI-software interoperability remain unverified or unsupported. These limits mean the full original request should not yet be considered complete.

## Score colors and duration-strip additions, 2026-12-19

**Implemented:** Spectrum and Custom colors also apply to the corresponding score noteheads, including individual chord tones, using the same absolute-pitch mapping as the keyboard. Preference changes recolor an open score immediately; Traditional restores its normal notation color. The duration strip includes a dot toggle and a slur action; Delete and Backspace are immediate actions fixed at its right edge. Dot and slur are also registered in the existing Control Mappings command registry. A slur connects exactly two selected, unambiguous notes at different times in the same visible track; invoking it again removes it. Slurs are stored as versioned Nodevision sequencer-specific MIDI metadata, with undo/redo and endpoint updates for ordinary note edits, deletion, and sequential insertion. The sounding note events are unchanged by adding a slur.

**Automatically verified:** Slur tests cover selection validation, serialization, undo/redo, movement, deletion and inserting time across a slur. Existing MIDI, appearance and Controls tests pass with the browser-import loader.

**Browser verified:** The actual graphical editor was exercised in headless Chromium with `NODEVISION_MIDI_BROWSER_TEST=./midi-slur-controls-browser.mjs node scripts/test-midi-cursor.mjs`: dot entry, selecting notes, visible slur, undo/redo, save and reopening, and the deletion buttons. The appearance browser test also checks that an open score notehead matches its keyboard pitch and changes live with the custom palette. Most interactions are scripted browser events.

**Limitations:** Slur metadata is Nodevision-specific: preservation and rendering by other MIDI software are not established. Slur support is limited to two endpoints on one track; cross-system curves and complex scores need further visual acceptance. Physical touch, listening, assistive technology, and independent MIDI interoperability have not been checked. The earlier requested time-signature editing, erase-versus-structural deletion, and contextual range tools remain unimplemented; the strip deletion buttons currently invoke the existing deletion behavior and do not satisfy those earlier semantics.

## Configurable virtual keyboard colors, 2026-12-19

**Implemented:** Settings → MIDI → Virtual Keyboard Appearance opens a nonmodal settings panel with Traditional, Spectrum, and Custom schemes, twelve color pickers, optional octave brightness, brightness limits, a live nonplaying keyboard preview, and reset. The appearance is stored under `midiVirtualKeyboardAppearance` in the existing `nodevision.userPreferences` browser record; saving merges unrelated preferences, broadcasts the existing preference-change event, and does not edit MIDI bytes. Normal User Preferences field saves refresh the current record first so an open preferences panel does not overwrite a more recent keyboard change. Storage is local to the browser profile, consistent with that existing preferences record.

Spectrum is a visual pitch-class convention, not a conversion from sound frequency to light. A is red and the palette progresses toward violet at G♯. Brightness is calculated from the absolute MIDI octave, with default HSL lightness ranging from 28% to 68%; Custom allows limits from 20% to 80% or disables register adjustment. The pitch-to-color model is separate from geometry and document editing. Natural and accidental keys retain their different dimensions, borders, and raised shading; text color is selected for contrast. Pointer or keyboard audition adds a sounding state, and an appearance change updates existing key elements so a held note is not interrupted. Rest mode temporarily uses gray keys and restores the saved colors on returning to Note mode.

**Automatically verified:** 53 MIDI, keyboard-layout, command, and Controls test files passed with the repository browser-import loader. Tests cover twelve pitch classes, octave brightness, custom colors and bounds, unrelated preference preservation, invalid stored data, and the existing editing model. `git diff --check` passed.

**Browser verified:** `NODEVISION_MIDI_BROWSER_TEST=./midi-keyboard-appearance-browser.mjs node scripts/test-midi-cursor.mjs` passed in headless Chromium against an open graphical MIDI editor. It exercises the Settings submenu, live preview and active keyboard, pitch colors after resizing, application semantic zoom and octave changes, held-note state during color changes, playback initiation, custom settings, Rest-mode override and restoration, reset, light/dark settings colors, and preservation of MIDI bytes apart from an explicit note insertion. DevTools native mouse and keyboard events exercised reset and scheme selection, and a page reload verified that the saved scheme reappears on a newly opened editor keyboard. The existing composition controls browser regression also passed, including native mouse and emulated touch interactions. A Chromium screenshot was visually inspected. Most appearance checks use scripted DOM events rather than physical input.

**Manually unverified:** physical audio output and touchscreen hardware, assistive technology, other browsers, all user themes and color combinations, and multiple simultaneous browser tabs changing preferences. Cross-tab storage notifications are implemented but were not exercised in the browser test. Earlier outstanding time-signature editing, deletion semantics, and dedicated contextual composition/range tools remain separate work.

## Virtual keyboard duration and composition controls, 2026-12-19

**Implemented:** The virtual keyboard uses one row of ten adjacent 48 px duration buttons, ordered by musical length and rendered with VexFlow note or rest glyphs. Buttons call the existing duration command, including edits of selected notes and authored or inferred rests. Entry duration and Note/Rest mode belong to the active MIDI editor instance; selecting a uniformly timed event synchronizes its duration, and mixed selections have no highlighted duration. The shared command registry exposes `midi.composition.toggleMode` to Control Mappings; no default shortcut was added. Rest mode disables piano keys and computer-key piano entry and releases active previews. Octave navigation remains available. An unmodified click on empty staff space in rest mode positions the caret and inserts an authored rest; dragging still creates a selection, and existing note and rest glyphs retain their selection behavior. Mode changes do not enter document history or modify the score. Each open editor retains its own mode while it remains open; mode is not written into the MIDI file.

The controls use the responsive piano layout from the preceding checkpoint. The duration row scrolls horizontally when the panel is narrower than its touch-sized buttons, and the panel can scroll vertically when too short to display every control. The prior time-signature, deletion, and dedicated contextual range-tool work remains outstanding. Rest entry is integrated with the existing score pointer handler; the separate Music Composition tool requested in the earlier task is not yet registered as a contextual tool.

**Automatically verified:** 52 test files passed with the repository browser-import loader, including the full MIDI component suite, piano geometry, Control Mappings metadata, the new mode command, and click versus drag/cancel rest-entry handling. `git diff --check` passed.

**Browser verified:** `NODEVISION_MIDI_BROWSER_TEST=./midi-composition-controls-browser.mjs node scripts/test-midi-cursor.mjs` passed against the actual graphical editor in headless Chromium. It covers all duration buttons, selected note and rest edits, mode changes, rest insertion and piano suppression, undo/redo, save and reopening the score in a second graphical-editor tab, independent editor modes, and application semantic zoom. Chromium DevTools native mouse input inserted a rest; emulated touchscreen input tested mode toggling, duration selection, a disabled piano key and note insertion. The separate `midi-keyboard-layout-browser.mjs` regression also passed at 500, 1360, and 2200 CSS pixels. The default-panel layout and both note and rest symbols were visually inspected in Chromium screenshots. Most browser assertions use scripted DOM events; native input is limited to the cases listed above.

**Manually unverified:** physical touchscreen and audio output, assistive technology, other browsers and themes, geometric application zoom, all possible small panel sizes, and a full dedicated composition-tool workflow. The earlier cursor browser regression remains blocked by its outdated assertion about editor selects, as documented below.

## Responsive keyboard and editing-model checkpoint, 2026-12-19

**Overall request: incomplete.** The virtual keyboard now sizes white keys from the panel's available width, adds keys as the panel grows, keeps the chosen starting pitch on resize, and caps white keys at 2.35 cm using the CSS reference of 96 pixels per inch. CSS reference pixels are an approximation and do not measure the physical display. Existing octave controls now occupy key-shaped positions at the ends, have accessible names and tooltips, and operate between MIDI 0 and 127. Black keys remain proportional and computer-key entry refuses pitches above 127. At the top of the MIDI range there can be unused width because there are no further keys to display.

**Automatically verified:** `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboardLayout.test.mjs` passed 50 test files. The layout tests cover width limits, expansion, black-key positions and pitch limits. The first invocation of a renderer test without the repository browser-import loader failed to resolve VexFlow; it passed with the loader.

**Browser verified:** `NODEVISION_MIDI_BROWSER_TEST=./midi-keyboard-layout-browser.mjs node scripts/test-midi-cursor.mjs` passed in headless Chromium using a disposable application and an open graphical MIDI editor. It checks live panel width changes at 500, 1360 and 2200 CSS pixels, black-key alignment, octave buttons, pitch limits, scripted pointer insertion into the editor, and undo. The script drives DOM events rather than physical hardware. The sandbox initially denied loopback binding; the successful run used permission to start the disposable local server. The existing `node scripts/test-midi-cursor.mjs` regression did **not** pass: it stopped at its `Redundant editor toolbar removed` assertion before reaching its later editor checks. That assertion rejects every select in the editor, but the editor has a note-and-lyrics editing-mode select. The remainder of that regression has not been verified.

**Manually unverified:** visual appearance and accessibility with assistive technology, real audio output, physical keyboard and pointer input, browser zoom, very narrow panels, panel splitters, and displays with different scaling. The automated browser test resizes a panel directly and does not establish splitter or zoom behavior.

**Remaining work:** implement the requested time-signature editing UI and undoable FF 58 changes, consistent viewer interpretation, grouping-aware layout, and full mixed-meter acceptance. Existing parser/serializer preserves untouched metadata and some editor measure calculations already read signatures; that is not certification of editing or complete geometry. Implement distinct erase and ripple deletion commands, their control mappings, track/range semantics, lyric/rest/chord handling and atomic history. Current delete behavior does not meet the requested semantics. Implement the contextual composition and musical-range tools, interval clipboard and drag/drop with collision validation. Add the requested integrated save/reopen, mixed-meter, deletion, multistaff, tool-switching and real-input browser regressions. This checkpoint does not claim those areas are implemented.

# Save regression investigation, 2026-12-02

The reported OpenSSL-related document-save failure remains unconfirmed in the affected deployment; see [the document save investigation](document-save-regression-investigation.md). Authenticated production Chromium on the available host saved and reopened MIDI through the toolbar, shortcut and switch guard, and tested failure preservation and revision conflicts. This evidence does not certify the separate reported runtime or isolation environment.

> M2.2 implemented for synchronous PPQN editing, viewing and publication: wrapped systems are the default, optional continuous layout is available subject to the key-change limitation, and long-score navigation and virtualized editing are verified through 1,024 measures. Production browser, publication and representative print checks passed. See [M2.2 results and remaining limits](midi-m2-2-checklist.md).

> M2.1 reconciliation: both presentation modes passed real rest, selection, insertion, lyric and history workflows; track-local atomic insertion and remaining verification limitations are documented in the [composition punch list](midi-m2-1-punch-list.md). Older entries below are historical.

Date: 2026-11-28. Status: **FAIL** for the requested December composition milestone; actual graphical acceptance is **BLOCKED** in this environment. This is an interim audit and safety change, not certification of the requested project.

## Baseline and changes

The working tree was clean at the start. The programming standards and previous MIDI and P7 reports were reviewed. No tracked master punch-list file was found by filename. Existing infrastructure includes a canonical event model with original-byte preservation, note editing and history, track add/rename/delete transactions, a playback engine, virtualized score layout, and a MIDI Layers adapter. These features have focused tests, but the tests do not establish the complete real-world workflow.

The graphical editor now rejects Format 2 and SMPTE timing explicitly instead of treating them as a synchronized PPQN score. The canonical parser still accepts them and preserves their original bytes when unmodified. Save now parses its serialized result before sending it to the server; this detects structural errors recognized by that parser, but does not prove semantic equivalence or atomic server-side writes. Save failure continues to propagate without marking the history revision clean.

## Acceptance status

| Area | Status | Evidence or remaining work |
| --- | --- | --- |
| MIDI data preservation | PARTIAL | Unmodified files return original bytes; existing tests cover notes, multiple tracks, tempo, channel events, SysEx and sequencer events in limited fixtures. Comprehensive semantic round trips, malformed output and save recovery need further coverage. |
| Track operations and Layers | PARTIAL | Existing track add, rename, delete, active selection and channel instrument controls. Layers currently removes its visibility control; clef, mute and solo controls are not established there. Track identity across structural edits and reopen requires further audit. |
| Clefs | FAIL | The score renderer has a clef setting, but persistent per-track selection, requested mapping and toolbar workflow are not established. No Nodevision notation metadata format was introduced. |
| Multitrack notation | FAIL | The editor builds its score from one selected track; aligned simultaneous staves are not implemented. |
| Lyrics | FAIL | The canonical parser retains meta-event payloads, including lyric events, but a lyric editor, rendering and encoding policy are not implemented or verified. Standard Text events must not be converted into lyrics. |
| HTML publication | NOT TESTED | The existing Play Score widget routes controls to the active MIDI editor. It does not by itself establish a deployable embedded score. Media insertion, offline rendering, resizing and save/reopen require implementation and acceptance. |
| Composition workflow | PARTIAL | Existing tests exercise note transactions and history; full rhythmic notation, signatures, clipboard, playback and save/reopen are not certified. Imported timing must not be silently changed. |
| Browser acceptance and project A–C | BLOCKED | No graphical project was created or exercised. The workspace test failed before assertions on loopback binding. |
| Performance | NOT TESTED | Previous P7 reports contain historical measurements; no new input-to-presentation or requested operation benchmarks were collected. |

## Compatibility and limitations

Standard MIDI carries sounding events, tempo, signatures and standard lyric events, but has no general standard clef event. External MIDI applications may interpret or discard application-specific metadata. No clef persistence scheme has yet been implemented, so no portable clef claim is made. Track and channel are distinct: a track may contain multiple channels and channels can be shared across tracks. The parser preserves raw event payloads, including text, without a declared lyric decoding policy; avoid claiming non-ASCII lyric editing is safe until encoding and byte preservation are tested.

Format 2 represents independent sequences and SMPTE division uses time-based timing. The score editor now refuses both; the viewer and other code paths have not been certified for these cases. The pre-save structural parse is not a complete MIDI validator and cannot guarantee protection from every invalid or semantically changed result.

## Verification

`node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`: **PASS**, 19 test files. The new fixture checks the two unsupported timing cases and unchanged-byte round trips. An initial Node run without the repository loader could not resolve the browser VexFlow import; two utility tests also require Deno and were not run in their proper harness. These are harness limitations, not passing results.

`NV_P7_HTML=1 timeout -k 3s 25s node scripts/p6-dropdown-workspace.mjs`: **BLOCKED**, `listen EPERM 127.0.0.1` before browser assertions. No browser or authentication protections were weakened. Existing P7 reports document separate Chromium sandbox restrictions. No fresh browser console evidence or score performance timings were obtained.

New application modules have the required path and description comments and are below the 200 nonblank, noncomment line limit. The broader existing editor and toolbar modules were not comprehensively re-audited or refactored. Run `git diff --check` after changes.

## Manual acceptance once implemented

On a normal authenticated Nodevision installation, use disposable MIDI and HTML files. Create a cello track, select bass clef, enter notes and lyrics, play, save and reopen; repeat with tenor and treble and compare sounding pitches and timing. Create violin, viola and cello tracks and verify aligned independent staves, selection, visibility, mute and solo. Embed both scores through Media in a disposable HTML document, resize, switch source and graphical views, save and reopen, then test a separately deployed offline Notebook. Capture browser console and server logs. These steps are currently **BLOCKED** by missing functionality as well as the local browser environment; they are not a claim that the workflow works.

## Next work

Prioritize semantic round-trip fixtures and safe save validation, then authoritative track operations and persistent versioned notation metadata, track-level clefs, Layers visibility and aligned multistaff layout. Follow with standard lyric editing and shared offline HTML rendering, and only then complete the three browser acceptance projects and performance matrix. In-track clef changes and grand staff remain later extensions.

## M1-A update — persistent track clefs

**PARTIAL**, 2026-11-28: per-track clef implementation is present and component-tested; actual graphical acceptance remains **BLOCKED**. The earlier matrix describes the pre-M1-A baseline. Automatic currently resolves to treble for compatibility with the previous editor; it does not infer instrument or pitch range.

The existing VexFlow renderer uses the selected track's resolved clef for its stave and notes. The score cursor maps a clicked staff position to a natural MIDI pitch using that clef. Accidentals use the existing sharp-oriented spelling policy; clicking selects a natural note and is not a key-signature-aware insertion system. Clef changes do not modify note events. Edit → Track → Change Clef and Track Properties open the same clef selector; the existing MIDI Layers panel also has a per-track selector. Both route to the same history transaction. Track Properties currently exposes only clef; name and instrument remain available through the existing Layers and mixer controls. Undo and redo refresh the current score and Layers. Existing Insert clef actions use the same operation.

The implementation adds `MidiClefs.mjs` and `MidiNotationMetadata.mjs`, plus `MidiClefs.test.mjs` and `MidiClefInteraction.test.mjs`. It changes `MIDIeditor.mjs`, `MidiEditorCommands.mjs`, `MidiEditorCursor.mjs`, `MidiEditorDocument.mjs`, `MidiEditorKeyboard.mjs`, `MidiEditorPanels.mjs`, `MidiEditorRenderer.mjs`, `MidiHistory.mjs`, `MidiLayersContext.mjs`, `MidiToolbarActions.mjs`, and `editToolbar.json`. The previous M1 compatibility and save changes remain.

### Metadata

A recognized track event is `FF 7F <length> 7D` followed by ASCII `Nodevision:notation:1:clef:` and one of `auto`, `treble`, `bass`, `alto`, or `tenor`. `7D` is the educational/noncommercial manufacturer identifier, followed by the explicit namespace and version. The payload is data only. Missing, invalid, malformed, and unknown-version metadata falls back to automatic and is preserved; unrelated sequencer events are retained. For multiple recognized events the last in track event order wins. A new assignment replaces recognized prior events, leaving unknown events untouched. Standard MIDI players can ignore these events; third-party MIDI editors may discard them on export. Clef is application-specific, while pitches, timing, velocity, program changes and other MIDI events remain standard MIDI data.

### Validation and open acceptance

`node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`: **PASS**, 21 test files. The added tests cover reference and ledger mappings, inverse natural mapping, format 0/1, two-track independence, undo/redo and dirty state, repeated serialization, note event preservation, unknown and malformed metadata, toolbar ownership, and staff-click pitch calculations. They do not prove the actual toolbar hierarchy, Layers interaction, VexFlow visual geometry, playback, saving through the server, or tab lifecycle in a browser. No full cello composition fixture was exercised through the application. MIDI Layers/toolbar synchronization is implemented but lacks a complete interaction test.

`node scripts/audit-dirty-standards.mjs --json`: **PASS** for 17 checked JavaScript files, zero mechanical violations; JSON is exempt. `git diff --check`: **PASS**. The workspace script again failed before assertions with `listen EPERM 127.0.0.1`; direct Chromium startup also failed with `setsockopt: Operation not permitted`. No authentication or browser protection was disabled. Visual correctness, editor switching, real playback and the requested cello acceptance workflow therefore remain **BLOCKED**, and M1-A is not fully accepted.

For manual acceptance in an authenticated installation, create a disposable MIDI file with a cello program and an original melody in the cello register. Select its track, choose Edit → Track → Change Clef → Bass, click the fourth staff line and insert a note, and confirm it sounds as F3. Use Layers to switch to tenor and back, checking notes move on the staff without pitch changes. Undo and redo and observe both controls. Save, close, reopen and confirm bass and playback. Repeat after switching between two MIDI tabs and verify changes stay with the active file. Record console and server errors. This procedure has not been performed here.

## M1-B interim update — track visibility

**FAIL** for the M1-B principal deliverable: simultaneous staves, shared musical time layout, and multitrack graphical composition are not implemented. This update does not certify an arrangement workflow. The existing score view still renders only the active track. Consequently showing several tracks in Layers does not display several staves, and the three-track acceptance project cannot yet be performed.

**PARTIAL:** MIDI Layers now uses the shared layer visibility button for each track. Visibility is transient per editor instance and defaults to visible; it is not stored in the MIDI file, does not mark the document dirty, and resets on close/reopen. Hiding the active track selects a visible track without stopping playback; hiding every track hides the score and displays an empty-view message. Insertion, deletion and duration commands reject edits while the active track is hidden. Selecting a hidden track reveals it. Visibility does not modify MIDI events or mixer mute/solo state. The existing track add, rename and delete operations and clef metadata remain in place. Because only the active staff is rendered, a visible inactive track has no staff until selected; the visibility controls are not yet the requested multistaff presentation.

Changed for M1-B: `MidiTrackVisibility.mjs` and `MidiTrackVisibility.test.mjs` were added; `MIDIeditor.mjs`, `MidiEditorState.mjs`, `MidiEditorRenderer.mjs`, `MidiEditorTracks.mjs`, `MidiEditorPanels.mjs`, `MidiLayersContext.mjs`, `MidiEditorCommands.mjs`, and `MidiEditorKeyboard.mjs` were updated. Visibility does not reparse MIDI or recreate playback resources. Switching the active score requires the existing score render. There are no new persistent listeners. No performance benchmark was collected.

**PASS:** `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs` reported 22 passing test files. The new tests exercise independent visibility and mixer state, active-track fallback, all-hidden restoration, and preservation of event data without stopping playback. These are component tests; actual sound and Layers interactions were not verified. The modified-source standards auditor reported 21 checked JavaScript files and zero mechanical violations. `git diff --check` passed.

**BLOCKED:** The documented workspace script again failed before browser assertions with `listen EPERM 127.0.0.1`. No authentication or browser protections were changed. Three-staff rendering, real graphical editing, switching files, playback and save/reopen acceptance were not tested. No representative three-track composition was created or played.

To complete M1-B, replace the single-track score layout with a shared tick-based system layout that accounts for density, empty intervals, chords and meter changes; render one clef-aware staff per visible musical track; associate note hit boxes and insertion positions with track identities; and adapt selection, cursor, drag, history replay, virtualization and playback highlighting to those shared systems. Add the requested three-track fixture and actual browser workflow, including hidden-but-audible and visible-but-muted checks. Do not treat the present single-track visibility switch as aligned multitrack notation.

Manual verification once the missing renderer exists: in an authenticated installation, open a disposable three-track violin/viola/cello MIDI file with differing rhythms and an empty measure, assign treble/alto/bass, check beat alignment and insert notes on cello and viola. Hide violin while playing, verify it remains audible, mute it in the mixer, reveal it and verify it remains muted. Change cello to tenor and back, save/reopen, switch MIDI files and confirm controls target the active file. Capture browser console and server logs. This procedure has not been executed.

## M1-B.1 update — composition caret

**PARTIAL**: the existing caret now navigates by simultaneous note onset rather than individual notes. Left and Right collapse an existing selection to its corresponding boundary. Delete with no selection deletes the following onset group; Backspace deletes the preceding group, and either key deletes selected notes. Both use existing non-ripple note transactions, preserving other events and subsequent timestamps. Backspace is consumed even at a boundary when the score owns keyboard focus. Insertion at an existing end-of-track marker can extend that marker, and sequential insertion advances the caret and requests scrolling to the inserted note. Switching to a track without a saved cursor retains the current tick where possible; a track's previously saved selection/cursor still takes precedence. Navigation is transient and does not add history entries.

Changed `MidiInsertionCursor.mjs`, `MidiEditorCursor.mjs`, `MidiEditorCommands.mjs`, `MidiEditorKeyboard.mjs`, `MidiEditorTracks.mjs`, `MidiDocument.mjs`, and `MIDIeditor.mjs`; added `MidiCaretEditing.test.mjs` and `MidiCaretKeyboard.test.mjs`. `MidiTrackVisibility.test.mjs` was updated for the track-switch mock. Existing clef, track and visibility work remains in the working tree.

**PASS:** 24 MIDI component test files using the repository browser-import loader; new production-module tests exercise onset-group navigation and deletion, unrelated-track byte preservation, undo/redo, selected-note deletion, end-of-track extension, successive insertion, focus guards and listener replacement. Modified-source standards audit reported 25 JavaScript files and zero mechanical violations. `git diff --check` passed. The final successive-insertion test and scroll adjustment were separately rerun after the full suite.

**BLOCKED:** actual browser acceptance: `NV_P7_HTML=1 timeout -k 3s 20s node scripts/p6-dropdown-workspace.mjs` failed before assertions with `listen EPERM 127.0.0.1`. No disposable composition was exercised in a real workspace. Visual caret placement, scrolling, zoom, playback and full file-switch lifecycle are not certified.

**Remaining limitations:** the current score renderer lays out only one active track and does not model empty measures or rests on a shared time axis. Arrow keys jump between note onset groups rather than visiting rhythmic positions in empty intervals; empty tracks have a single caret position. Chords can still be displayed as individual notes by the existing renderer, so visual chord grouping and wrapped-system behavior need browser verification and layout work. Shift+Arrow selection extension, Home/End measure navigation, Ctrl+Home/End and ripple deletion remain unimplemented. The existing insertion safety checks reject some overlapping or mixed-channel boundaries. Track switching retains the tick when no prior cursor is saved, but does not create a fully time-based empty-measure caret. Full M1-B multitrack requirements remain open.

Manual acceptance when browser access is available: create a disposable MIDI file with several measures and a chord; place the green caret, use Left and Right across the chord, Delete the next group and Backspace the previous group, undo and redo, select and delete several notes, and insert successive notes at the end. Switch tracks, change clef, hide and reveal tracks, save and reopen, and confirm surviving event times and pitches. Also check that text fields, modal dialogs, other editors and the console retain their own keyboard behavior. Capture console and server errors. This procedure has not been performed here.

## M1-B.2 update — multistaff score and composition caret

**PARTIAL:** The production score controller now renders visible musical tracks simultaneously when a Format 1 document has multiple tracks. Each staff has its track label and assigned clef; note X coordinates use one tick-based timeline. The renderer draws common measure lines from the time-signature map and keeps time-independent tempo events in the document. It excludes metadata-only tracks unless explicitly active, while an empty track with a channel event can be used for composition. Format 0 remains one track and is not split by channel. Staves use a horizontal scrolling score rather than wrapped systems.

Clicking a visible staff activates its track, then routes the pointer through the existing selection and editing handlers. A blank staff click chooses a sixteenth-note grid position and clef-relative natural pitch; the selected pitch and tick feed the existing insertion transaction. Pitch dragging uses diatonic staff positions and preserves the starting sharp spelling; ordinary dragging does not transfer notes between tracks. The active track's notes can be selected, edited and deleted with the existing history. Clef changes on an inactive visible track trigger score redraw. Track visibility now determines rendered staves and uses the existing Layers controls; hiding does not mute playback.

The existing green caret retains track, tick and note-boundary state. In the multistaff view Left/Right also step through quarter-note positions in empty intervals, including an empty track's first measure; Shift+Arrow extends or contracts active-track selection. Home/End target measure boundaries and Ctrl/Command+Home/End target track ends. Delete and Backspace use non-ripple onset-group deletion. Insertion can extend a genuinely final end-of-track marker into a later empty measure; it refuses this extension when unrelated events lie beyond the marker. Cross-track undo selects the affected visible track, while undo of a hidden-track edit leaves that track hidden and keeps redo available.

### Completion matrix

Implementation and component statuses describe the exercised source paths and fixtures; they are not a claim of graphical acceptance.

| Requirement | Implementation status | Component verification | Browser verification |
| --- | --- | --- | --- |
| Simultaneous staff rendering | PASS | PASS: production controller and renderer mount three fixture staves using VexFlow with a simulated drawing context | BLOCKED |
| Shared beat alignment | PARTIAL: shared tick axis and meter-derived lines; limited engraving and horizontal scrolling | PASS for fixture ticks and a time-signature change | BLOCKED |
| Independent clefs | PASS | PASS: treble, alto, bass, tenor mapping and metadata tests | BLOCKED |
| Staff-aware note insertion | PARTIAL: grid-based click insertion; ambiguous overlap and mixed-channel boundaries can be rejected | PASS: controller-to-pointer-to-transaction test and four clef mapping tests | BLOCKED |
| Track visibility | PASS | PASS: Layers dispatch, show/hide, all-hidden state and event preservation | BLOCKED |
| Active-track synchronization | PARTIAL: one active editing track; cross-track selection is unavailable | PASS for staff click, Layers fallback and hidden-track history cases | BLOCKED |
| Left/Right caret navigation | PARTIAL: onset groups and timed gaps in multistaff view; single-staff empty intervals remain limited | PASS for onset, gaps, empty track, selection extension and focus guards | BLOCKED |
| Delete without selection | PASS for active-track onset groups | PASS for non-ripple deletion and other-track preservation | BLOCKED |
| Backspace without selection | PASS for active-track onset groups | PASS for deletion, boundary no-op and undo | BLOCKED |
| Sequential note insertion | PARTIAL: safe track-end extension and grid insertion; overlapping/mixed-channel boundaries may be rejected | PASS for successive insertion and fixture composition | BLOCKED |
| Undo and redo | PARTIAL: existing note/track/clef history plus visibility; cross-track selection and clipboard are absent | PASS for tested note, track, clef, visibility and hidden-track cases | BLOCKED |
| Visibility persistence | PASS | PASS: Format 0/1, undo/redo, reopen, repeated changes and unrelated metadata | BLOCKED |
| Multitrack playback | PARTIAL: existing playback engine uses all track events and mixer state independent of visibility | PARTIAL: timeline and mixer tests; real sound not exercised | BLOCKED |

### Metadata and compatibility

The existing sequencer-specific format is extended with `FF 7F <length> 7D` followed by ASCII `Nodevision:notation:1:visibility:` and `visible` or `hidden`. Clef uses the existing `Nodevision:notation:1:clef:` property. Each property has at most one recognized live event after an edit; unknown versions, invalid payloads and unrelated sequencer-specific events are retained. Ordinary MIDI defaults to visible. Visibility is a persistent, undoable document presentation property; mute and solo remain transient mixer state and do not change when visibility changes. Third-party MIDI software may discard these application-specific events. They do not alter standard note, channel, program or timing data.

### Verification and remaining work

**PASS:** The MIDI component suite reported 28 passing test files with `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`. The modified-source standards audit checked 38 JavaScript files with zero mechanical violations; `git diff --check` passed. It includes real VexFlow note geometry with a simulated drawing context, a production controller/pointer/caret/insertion path, actual Layers control dispatch, cross-track history, metadata round trips and playback-timeline checks. The 9,000-note synthetic viewport test asserts that fewer than 100 notes are mounted around its initial viewport. This is a structural computational check, not an input-to-presentation measurement. The multistaff renderer avoids MIDI reparsing, toolbar reconstruction and playback-engine recreation on visibility or active-track changes; it re-renders visible score material on edits or when horizontal scrolling crosses its overscan region. Actual browser latency and long-session memory use remain **NOT TESTED**.

**BLOCKED:** The documented workspace test was attempted once and failed before browser assertions with `listen EPERM: operation not permitted 127.0.0.1`. No browser sandbox, authentication or Notebook security settings were weakened. No browser console, screenshots, actual audio, live editor switching or save/reopen acceptance were obtained. The three-track fixture exists at `/tmp/nodevision-m1b2-three-track.mid` in this environment; the component tests use an in-memory copy. No user Notebook composition was modified.

**Remaining source-level limitations:** `MidiMultiRenderer.mjs` draws separate VexFlow notes for simultaneous onsets rather than a fully engraved chord voice; close rhythmic subdivisions, accidentals and extreme ledger lines may collide. Duration notation remains inferred by `MidiEditorDocument.mjs` from whole, half, quarter and eighth values; dotted rhythms, sixteenths, rests, ties across measures, key signatures and complete engraving are not represented accurately. `MidiMultiLayout.mjs` uses a linear horizontal axis and does not wrap systems; exceptionally long SVG widths and many visible staves need further performance work. `MidiEditorSelection.mjs` is active-track scoped; cross-track selection, horizontal note movement, clipboard operations and cross-track dragging are not implemented. Single-track rendering retains the earlier note-boundary layout and does not show all empty-measure caret positions. Inserting at some overlapping or mixed-channel boundaries remains deliberately rejected. Edits during active playback are not certified to update the already scheduled timeline until playback is restarted. These gaps and the blocked browser checks prevent declaring M1-B or December composition readiness complete.

The M1-B.2 source changes add `MidiMultiLayout.mjs`, `MidiMultiRenderer.mjs`, `MidiMultiPointer.mjs`, and `MidiMultiFixture.mjs`; they modify `MIDIeditor.mjs`, `MidiDocument.mjs`, `MidiClefs.mjs`, `MidiNotationMetadata.mjs`, `MidiTrackVisibility.mjs`, `MidiHistory.mjs`, `MidiInsertionCursor.mjs`, `MidiEditorCommands.mjs`, `MidiEditorCursor.mjs`, `MidiEditorDocument.mjs`, `MidiEditorKeyboard.mjs`, `MidiEditorLoad.mjs`, `MidiEditorPanels.mjs`, `MidiEditorRenderer.mjs`, `MidiEditorState.mjs`, `MidiEditorTracks.mjs`, `MidiLayersContext.mjs`, `MidiScoreController.mjs`, `MidiScorePointer.mjs`, `MidiScoreSystems.mjs`, and `MidiScoreViewport.mjs`. New tests are `MidiMultiRenderer.test.mjs`, `MidiMultiComposition.test.mjs`, `MidiMultiInteraction.test.mjs`, and `MidiMultiLayers.test.mjs`; existing caret, clef and visibility tests were extended. Earlier uncommitted M1 changes remain present.

### Manual acceptance procedure

In the repository root, regenerate the disposable fixture if `/tmp` has been cleared:

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {createThreeTrackFixture} from './ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs'; writeFileSync('/tmp/nodevision-m1b2-three-track.mid', new Uint8Array(createThreeTrackFixture()));"
```

In a normal authenticated installation, copy that disposable file to a temporary Notebook location without overwriting a composition. Open it in the MIDI graphical editor and display Layers. Confirm violin/viola/cello staves, clefs and aligned 4/4 bars; click an empty viola measure and a cello staff position, insert notes, select and drag pitches, and verify their tracks and sounding pitches. Hide violin, play and confirm it remains audible; mute it separately, reveal it and confirm it remains muted. Exercise arrow navigation, Shift+Arrow, Home/End, Delete, Backspace, undo/redo, and consecutive insertion. Change cello to tenor and back. Save, close and reopen; verify clefs, visibility, events and playback. Switch to another MIDI file and back, and check that controls and shortcuts target the active editor. Capture console and server errors. This procedure is **NOT TESTED** here.

## M1-B.3 update — composition usability

This phase remains **PARTIAL**. It does not meet the requested practical-composition acceptance criteria. The existing M1-A and M1-B changes remain in the working tree.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Horizontal note movement | PARTIAL: multistaff pointer drag uses a sixteenth-note grid; single-track renderer has no horizontal mapping, and movement past track end is rejected | PARTIAL: canonical transactions and serialization tested; pointer time-drag not exercised | BLOCKED |
| Multiple-note movement | PARTIAL: selected active-track notes move by one shared tick delta | PASS for transaction, preserved relative timing and history | BLOCKED |
| Shared beat alignment | PARTIAL: shared linear tick mapping and meter lines, without density-aware spacing | PASS for prior fixture and signature changes; engraving collisions remain | BLOCKED |
| Caret navigation | PARTIAL: onset groups and gaps in multistaff mode; single-track gaps limited | PASS for prior caret and selection tests | BLOCKED |
| Sequential insertion | PARTIAL: active-track insertion and advancement; ambiguous overlapping boundaries rejected | PASS for prior successive-insertion tests | BLOCKED |
| Rest insertion | PARTIAL: toolbar rest advances by last insertion duration within existing track end; does not extend trailing silence or move notes | NOT TESTED for command interaction | BLOCKED |
| Delete and Backspace | PASS for active-track selection or onset group, without ripple | PASS for prior deletion and history tests | BLOCKED |
| Dotted rhythm notation | PARTIAL: closest of whole, dotted half, half, dotted quarter, quarter, dotted eighth, eighth and sixteenth; no toolbar controls for new values | PARTIAL: duration interpretation tested; actual dot appearance not accepted | BLOCKED |
| Rest engraving | PARTIAL: derived single-voice silence in multistaff renderer, including empty measures; single-track renderer has no generated rests | PARTIAL: silence calculations tested; glyph placement unverified | BLOCKED |
| Chord engraving | FAIL: simultaneous notes still render as individual VexFlow notes | NOT TESTED | BLOCKED |
| Tied notation | FAIL: no written segments or ties across bar lines | NOT TESTED | BLOCKED |
| Clipboard operations | FAIL: musical copy, cut and paste are not implemented | NOT TESTED | BLOCKED |
| Cross-track selection | FAIL: selection remains active-track scoped | NOT TESTED | BLOCKED |
| Active-track synchronization | PARTIAL: prior staff/Layers/caret synchronization remains; cross-track selection unavailable | PASS for prior interaction and visibility cases | BLOCKED |
| Wrapped multistaff systems | FAIL: shared timeline scrolls horizontally rather than wrapping | NOT TESTED | BLOCKED |
| Undo and redo | PARTIAL: time movement now uses existing note history; other missing operations cannot be verified | PASS for multiple-note time transactions and previous note, clef and visibility tests | BLOCKED |
| Playback | PARTIAL: canonical note timestamps change; scheduled playback during editing is not certified | PARTIAL: previous timeline and visibility tests; no sound heard | BLOCKED |
| Save and reopen | PARTIAL: time moves serialize and reparse; application save workflow not exercised | PASS for moved-event serialization and prior metadata round trips | BLOCKED |

The added time transaction validates all proposed intervals before mutation, preserves note duration, velocity, channel and track, and updates the observed note indexes. A completed multistaff drag makes one history entry, with a transient visual preview; negative positions clamp to zero and moves extending beyond the existing end-of-track are refused. The grid is currently fixed at one sixteenth note because the score has no exposed quantization setting. Undo/redo restores onset and offset. Pitch and time can change together. No cross-track transfer occurs. Horizontal drag in the legacy single-track layout requires a tick-based layout and mapping; playback during an already running schedule requires explicit verification or rescheduling.

`MidiRhythm.mjs` chooses the nearest listed value in quarter-note units using the file PPQ; this is a display interpretation only and never changes imported note timing. Dots are passed to VexFlow. Rests are inferred from the union of sounding note intervals per measure, and wholly empty measures use a whole-rest glyph. This is a simple single-voice approximation: placement, subdivisions, meter conventions and polyphonic rests require engraving work, and the current rest computation scans track notes per visible measure. The rest command moves the caret through existing time and defaults to a quarter if no note-entry duration was selected; it cannot extend end-of-track. No MIDI event is invented. Chords require a shared VexFlow chord with per-note hit geometry; ties require measure-based duration decomposition and association of each graphical segment with its original MIDI note. Clipboard needs atomic multi-note insertion and history, and cross-track selection needs track-aware selection, hit testing, and transactions. Wrapped systems need a shared time-range layout across all staves.

This update changed `MidiDocument.mjs`, `MidiHistory.mjs`, `MidiScorePointer.mjs`, `MidiScoreController.mjs`, `MIDIeditor.mjs`, `MidiEditorDocument.mjs`, `MidiEditorCommands.mjs`, `MidiMultiRenderer.mjs`, and `MidiMultiFixture.mjs`; it added `MidiRhythm.mjs` and `MidiRhythmMovement.test.mjs`. Existing prior-phase changes are retained.

**Component verification:** the full MIDI component command documented above passed **29 test files, 0 failures**. The modified-source standards audit passed **40 JavaScript files, 0 violations**. `git diff --check` passed. The new test checks grouped timing movement, attributes, undo/redo and MIDI serialization, plus PPQ-relative rhythm interpretation and silence under sustained notes. It does not establish a complete drag-to-playback workflow, graphical accuracy, sound, or browser save/reopen.

**Browser verification: BLOCKED.** One attempt at `timeout -k 3s 20s env NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs` failed before assertions with `listen EPERM: operation not permitted 127.0.0.1`. No security controls were weakened. No audio or graphical acceptance was performed.

### M1-B.3 manual acceptance

Regenerate the original disposable eight-measure cello study with an accompaniment track:

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {createCelloStudyFixture} from './ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs'; writeFileSync('/tmp/nodevision-m1b3-cello.mid', new Uint8Array(createCelloStudyFixture()));"
```

In an authenticated installation, copy it to a disposable Notebook location, open it and verify bass and treble clefs and shared bars. On cello, drag a note across a bar and vertically, check undo/redo and save/reopen; navigate and select by keyboard, delete and undo, insert consecutive notes and use the rest command. Inspect dotted notes, empty measures, double stops, bar-crossing sustains, accidentals and ledger lines; the known chord and tie deficiencies should be recorded rather than accepted as complete. Switch tracks, test mute versus visibility, play and listen, then close and reopen the disposable file. Test single-track behavior separately. Copy/paste, cross-track selection and wrapping remain unavailable. Capture browser console and server errors; this procedure has not been run here.

## M1-B.3 continuation — clipboard, rests and duration controls

This continuation is **PARTIAL** and does not certify practical score composition. The previous matrix remains applicable except where superseded below. Browser statuses are **BLOCKED**: the previous attempt in this environment failed at loopback binding before assertions; no repeated identical startup attempt or actual audio acceptance was performed during this continuation.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Horizontal note movement | PARTIAL: multistaff drag; legacy single-track path has no time mapping | PASS for production pointer drag across a bar, playback timeline and history | BLOCKED |
| Multiple-note movement | PARTIAL: active track only, fixed sixteenth grid, bounded by track end | PASS for canonical grouped move and history | BLOCKED |
| Shared beat alignment | PARTIAL: common linear axis; density and accidentals can collide | PASS for prior layout cases | BLOCKED |
| Caret navigation | PARTIAL: multistaff onset groups and gaps; legacy single-track gaps limited | PASS for existing component cases | BLOCKED |
| Sequential insertion | PARTIAL: caret advances and requests scrolling; overlapping boundaries may be rejected | PASS for existing command tests | BLOCKED |
| Rest insertion | PARTIAL: silent intervals only; can extend final end marker with history and scroll caret | PASS for overlap rejection, end-marker history and serialization | BLOCKED |
| Delete and Backspace | PASS for active-track selection and onset groups | PASS for existing command tests | BLOCKED |
| Dotted rhythm notation | PARTIAL: nearest-value display and toolbar choices for dotted half, quarter, eighth and sixteenth | PARTIAL: PPQ interpretation tested; glyph appearance not accepted | BLOCKED |
| Rest engraving | PARTIAL: multistaff single-voice derived rests; legacy single-track path lacks rests | PARTIAL: silence generation tested | BLOCKED |
| Chord engraving | FAIL: separate notes rather than shared stems and individual chord-head geometry | NOT TESTED | BLOCKED |
| Tied notation | FAIL: no segmentation or ties | NOT TESTED | BLOCKED |
| Clipboard operations | PARTIAL: native copy, cut and paste for active-track selection; paste within existing track end only | PASS for event routing, cut failure, cross-track destination, timing, velocity, undo/redo and unrelated source bytes | BLOCKED |
| Cross-track selection | FAIL: selection remains active-track scoped | NOT TESTED | BLOCKED |
| Active-track synchronization | PARTIAL: existing staff/Layers/caret integration; no cross-track selection | PASS for previous interaction tests | BLOCKED |
| Wrapped multistaff systems | FAIL: horizontal shared axis only | NOT TESTED | BLOCKED |
| Undo and redo | PARTIAL: includes grouped time moves, clipboard paste and end-marker extension | PASS for tested transactions; other unimplemented features excluded | BLOCKED |
| Playback | PARTIAL: rebuilt timeline observes moved events; edits during scheduled playback remain unverified | PASS for pointer-to-timeline move and undo, prior visibility tests | BLOCKED |
| Save and reopen | PARTIAL: canonical serialization preserves moved events and extended silence; server workflow not exercised | PASS for document round trips | BLOCKED |

Clipboard uses native browser `copy`, `cut`, and `paste` events scoped to the active MIDI editor, with a versioned text payload. Pasting targets the active track and its caret channel, preserves relative pitch, timing and note-on velocity, converts PPQ exactly when possible, and rejects invalid values, unmatched conflicting note events, same-pitch overlaps, and material past the destination track end. The whole paste is one history transaction; cut uses the existing deletion transaction only after clipboard data is set. The clipboard cannot represent a multitrack selection, and browser clipboard permission and cross-application behavior have not been accepted. To support trailing paste, add an end-marker transition to the grouped history entry with the same conflict checks as note insertion.

Rest insertion now rejects an interval containing sounding notes on the active track. When a rest advances past a genuinely final end marker, the marker is extended as an undoable track transaction, preserving trailing silence on serialization; undo refuses to shorten the marker over subsequently added events. The score rerenders when the marker extends. Existing duration menu entries insert notes immediately, and the most recently chosen insertion duration determines the rest value; a dedicated independent duration selector remains absent.

This continuation added `MidiClipboard.mjs`, `MidiPaste.mjs`, and `MidiClipboard.test.mjs`; changed `MIDIeditor.mjs`, `MidiEditorRenderer.mjs`, `MidiEditorCommands.mjs`, `MidiEditorCursor.mjs`, `MidiEditorKeyboard.mjs`, `MidiHistory.mjs`, `MidiToolbarActions.mjs`, `insertToolbar.json`, `MidiCaretEditing.test.mjs`, and `MidiMultiComposition.test.mjs`. Earlier changes remain uncommitted. The full MIDI component suite passed **30 test files, 0 failures**; the modified-source standards audit passed **43 JavaScript files, 0 violations**. `git diff --check` passed. No actual graphical, audio or browser clipboard acceptance was performed.

For manual acceptance, use the disposable cello fixture and procedure immediately above, additionally copy and cut a passage with the normal keyboard shortcuts, switch to the accompaniment track, paste into an unoccupied interval and verify timing, velocity, undo/redo and preservation of the source. Enter a rest at the end, save and reopen to check the trailing silence. Try each new duration menu item and inspect its printed glyph. Exercise shortcuts while a text input or modal is focused to confirm they remain untouched. Record failures and keep all work in a disposable Notebook file. Chord/tie engraving, cross-track selection, legacy single-track horizontal movement, and wrapped multistaff systems still require the source-level work described in the preceding update.

## M1-B.4 — shared timeline and written notation

**PARTIAL:** ordinary cello composition is not yet accepted. The default single-track view now uses the same shared timeline, pointer, caret, rest and history path as a multitrack score. Edit → Wrapped Single-track Score retains the earlier wrapped presentation for single-track files; Edit → Score Timeline returns to the shared editor. Multitrack scores continue using the timeline. The wrapped legacy presentation still has its earlier editing and engraving limitations.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Unified single/multistaff editing | PARTIAL: default timeline shared; optional legacy wrapped view remains separate | PASS for production controller routing of a single track and existing multistaff tests | NOT TESTED in application |
| Horizontal dragging | PARTIAL: shared timeline including single track; fixed sixteenth grid and track-end bound | PARTIAL: multistaff pointer-to-playback test; single-file controller routing tested separately | NOT TESTED in application |
| Sixteenth-note engraving | PARTIAL: VexFlow written duration and menu commands | PARTIAL: classification and renderer tests | PARTIAL: standalone renderer screenshot; individual sixteenth glyphs not inspected |
| Dotted-note engraving | PARTIAL: VexFlow dots, including dotted whole and sixteenth choices | PARTIAL: classification and rendering path | PARTIAL: standalone screenshot shows a dotted note; no systematic placement acceptance |
| Rest engraving | PARTIAL: occupied-interval single-voice rests, clef-relative staff positioning | PASS for silence generation and existing rest commands | PARTIAL: standalone Chromium screenshot confirms bass-clef rests appear on staff |
| Whole-measure rests | PARTIAL: whole-rest glyph centered in each empty meter-derived measure | PASS for empty cello measure and midpoint | PARTIAL: standalone screenshot; meter variants not visually verified |
| Trailing silence | PASS for final end-marker extension and serialization | PASS for command/history/reparse tests | NOT TESTED in application |
| Double-stop engraving | PARTIAL: equal onset and written duration share one VexFlow note with individual heads | PARTIAL: grouping and real VexFlow drawing tests | NOT TESTED visually |
| Chord engraving | PARTIAL: equal-duration groups share stems and VexFlow head displacement; different durations draw separately | PARTIAL: real VexFlow three-head rendering and identity | NOT TESTED visually |
| Individual chord-note editing | PARTIAL: per-head hit rectangles map to source note IDs; drag preview moves individual head | PARTIAL: per-head geometry verified; end-to-end click/delete not yet tested | NOT TESTED |
| Tie engraving | PARTIAL: derived segments and VexFlow ties across bars and decomposed values | PARTIAL: segment associations and real VexFlow renderer tests | PARTIAL: standalone Chromium screenshot shows one cross-bar tie |
| Sustained-note preservation | PASS: rendering uses existing source notes without writing note events | PASS for original bytes, note-on/off ticks, history and viewport-intersecting segments | PARTIAL: standalone renderer only; no audio acceptance |
| Cross-track selection | FAIL: selection and operations remain active-track scoped | NOT TESTED | NOT TESTED |
| Caret navigation | PARTIAL: shared timeline supports onset groups, timed gaps and scrolling; optional wrapped view remains limited | PASS for previous caret tests | NOT TESTED in application |
| Sequential insertion | PARTIAL: shared timeline advances caret; ambiguous overlapping boundaries can be rejected | PASS for prior command tests | NOT TESTED in application |
| Clipboard operations | PARTIAL: active-track native clipboard; paste bounded by track end | PASS for component event and history tests | NOT TESTED in application |
| Undo and redo | PARTIAL: authoritative note, metadata, paste and end-marker history; cross-track operation unavailable | PASS for existing tests and deletion of a sustained source note | NOT TESTED in application |
| Playback | PARTIAL: timeline uses original MIDI events; behavior during an already scheduled edit remains unverified | PARTIAL: timeline tests, no audio | NOT TESTED audibly |
| Save and reopen | PARTIAL: source events and trailing silence serialize; server workflow not exercised | PASS for canonical round trips | NOT TESTED in application |

`MidiWrittenNotes.mjs` derives segments from each source note using the current meter map and PPQ, splitting at measure boundaries and into supported values. A residual interval smaller than the smallest representable value gets a nearest-value display approximation; this never changes source timing. `MidiWrittenRenderer.mjs` groups simultaneous equal-duration segments into one VexFlow chord, retains each source note identity and per-head hit rectangle, and connects successive segments from the same note with VexFlow ties. Independently articulated notes have different identities and are not tied. Without an explicit selection Delete and Backspace still delete the following or preceding complete onset group. Different-duration simultaneous notes remain separate stems and can collide. Head-only drag previews do not move an entire stem or all tied segments until the committed rerender, and selected/playing highlight may cover only one segment. Ties crossing the overscan edge may be truncated; the display model is not an explicit notation-tie interchange format. Dense passages, accidentals and extreme ledger lines can collide because spacing is still linear. The renderer scans source notes for each visible track when rebuilding; large-score presentation latency has not been measured for this new path. Cross-track selection needs track-aware selection, marquee and atomic edit/history operations; wrapped multistaff systems remain absent.

Changed in this phase: `MidiScoreController.mjs`, `MidiEditorState.mjs`, `MidiToolbarActions.mjs`, `MIDIeditor.mjs`, `MidiScorePointer.mjs`, `MidiMultiRenderer.mjs`, `MidiRhythm.mjs`, `MidiEditorCommands.mjs`, `MidiMultiFixture.mjs`, both MIDI toolbar JSON files, and `MidiMultiRenderer.test.mjs`; added `MidiWrittenNotes.mjs`, `MidiWrittenRenderer.mjs`, and `MidiWrittenNotes.test.mjs`. Earlier uncommitted changes remain. The complete MIDI component suite passed **31 test files, 0 failures**; modified-source standards audit passed **46 JavaScript files, 0 violations**; both toolbar files parsed as JSON and `git diff --check` passed. New tests cover derived ties, repeated articulations, chord groups, real VexFlow head identity, viewport-intersecting segments, retained source events, empty-measure rest position, trailing silence, and single-track renderer routing. They do not establish full GUI interaction.

Browser evidence: sandboxed loopback previously failed with EPERM. An approved execution context allowed the documented workspace server to bind, but the workspace test timed out after 30 seconds without assertions. A separate disposable loopback-only static fixture loaded the actual production score controller and VexFlow in sandboxed headless Chromium: it reported two staves, 22 noteheads, one tie and 14 hit boxes in the initial viewport. The screenshot `/tmp/nodevision-m1b4-score.png` was inspected; it showed the bass rest placement defect, which was fixed and visually rechecked, and a cross-bar tie. This standalone renderer check did not launch the full authenticated editor, test clipboard, operate hit targets, play audio or save/reopen. No authentication or browser sandbox protections were disabled. The temporary screenshot and harness are disposable, and no existing composition was modified.

Regenerate the expanded original cello fixture, which includes an empty measure, double stop, adjacent-pitch three-note chord, sixteenth notes, repeated articulations, a bar-crossing sustain and trailing silence:

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {createCelloStudyFixture} from './ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs'; writeFileSync('/tmp/nodevision-m1b4-cello.mid', new Uint8Array(createCelloStudyFixture()));"
```

In an authenticated installation, copy the generated fixture into a disposable Notebook location and open it. Inspect bass-clef noteheads, flags, dots, rests, the empty measure, double stop, adjacent three-note chord, the tie across the bar and separate repeated notes. Click and delete one chord head and undo; click a later tied segment and move its source note, then undo and redo. Scroll horizontally over the sustain, exercise caret navigation, sequential entry, rest entry, Delete, Backspace and native clipboard, then switch tracks and test visibility independently from mute. Play and listen, save, close and reopen; verify notes, bass clef and trailing silence. Repeat with a single-track file in both timeline and wrapped modes. Record console errors, visual collisions and any differences; this full workflow remains unperformed.

## M1-B.5 — stabilization and application acceptance

**Phase status: PARTIAL.** Cross-track operations are implemented at component level, but the complete authenticated application workflow, audible playback, editing of dense notation, and lifecycle acceptance remain unverified. Do not treat this phase as certified.

| Feature | Readiness | Evidence and limits |
|---|---|---|
| Authenticated workspace and MIDI opening | Implemented and application-verified | A disposable runtime logged in through the normal workspace and opened the two-track cello fixture; `/tmp/nodevision-m1b5-failure.png` captured that application state. The screenshot was inspected. |
| Cross-track selection | Implemented and component-verified | Modifier staff switching preserves selected note IDs, modifier selection toggles, and a marquee collects visible-staff notehead identities. Full application interaction and hidden/stale-selection lifecycle remain unverified. |
| Cross-track deletion | Implemented and component-verified | A single canonical history transaction deletes selected notes on visible tracks; hidden selected tracks cause rejection. Tests cover undo and redo. |
| Cross-track movement | Implemented and component-verified | One drag applies a common tick and pitch delta to selected notes, preserves track identity, and records one history entry. Active-staff heads preview movement; other staffs update on commit. Tests cover timing, pitch intervals, identity, undo and redo. Browser drag remains unverified. |
| Cross-track clipboard | Implemented and component-verified | Versioned native text payload retains track offsets, channels, velocity, pitch, duration and relative timing. The first selected source track maps to the active destination track; missing or hidden destination tracks and conflicts reject the complete paste. Cut uses the group deletion transaction. Paste cannot extend track ends. Browser clipboard behavior remains unverified. |
| Chord engraving and editing | Partially implemented | VexFlow groups equal-duration chords and supplies per-head hit geometry; independent selection and dense/mixed-duration engraving have not been accepted in the application. Different-duration voices may collide. |
| Tie engraving and editing | Partially implemented | Source-note segments remain associated and selected/playing highlight and drag preview now update all mounted segments. Chord stems and tie curves do not move with a head-only preview; cross-system and dense tied chords remain unverified. |
| Rests and trailing silence | Partially implemented | Clef-relative track-level silence and whole-measure rests remain; no independent-voice rests. End-of-track silence is covered by document round-trip tests, not application acceptance. |
| Primary single/multitrack timeline | Implemented and component-verified | Same controller and history paths; application opened the multitrack fixture, but single-track drag and complete workflows remain unverified. |
| Legacy wrapped single-track view | Deferred | It remains available for presentation but lacks timeline-equivalent horizontal movement and generated rests. Migrate it to shared tick-based system ranges and hit geometry before claiming parity. |
| Undo, redo and playback | Partially implemented | Group note transactions and canonical playback timeline are component-tested. During-playback edits and actual sound were not accepted. |
| Application save/reopen | Blocked by environment | Canonical serialization and reparse tests pass. The new workspace harness has not reached its save assertion reliably, so the authenticated application save/reopen workflow is not certified. |
| Visual and performance acceptance | Partially implemented | One production workspace screenshot was inspected, showing two staves, bass rests and a tie. Piano, dense chords, mixed voices, cross-track highlighting and dragging screenshots were not obtained. Measurements below exclude painting and input latency. |

Application infrastructure: the earlier loopback EPERM can be avoided using the approved execution context. `scripts/test-midi-m1b5.mjs` creates an isolated temporary Notebook and launches Chromium **without** `--no-sandbox`; it uses the normal login form and workspace. Initial runs reached the actual editor, but the first attempted click targeted a rest SVG group, so its duration assertion failed and does not prove a product defect. After correcting the target, later attempts intermittently stalled connecting the Node DevTools WebSocket even though Chromium printed its endpoint; the harness now has an explicit 10-second WebSocket timeout, stage logging, bounded evaluation and cleanup. The previous broad workspace script also timed out before assertions. No authentication or browser protections were changed. Reproduce in an approved loopback-capable environment with `node scripts/test-midi-m1b5.mjs`; capture Chromium stderr, the reported stage, and `/tmp/nodevision-m1b5-failure.png` when it fails. The test is partial and does not cover the requested full composition workflow.

Performance: written-note grouping previously rescanned every MIDI event for time signatures for each segment. `createMeasureBoundary` now builds the meter lookup once per grouping/rest pass; rest generation also performs one ordered scan rather than rescanning all notes per measure. `node scripts/benchmark-midi-m1b5.mjs` on this environment, with 25,000 synthetic notes and 83 notes in the tested viewport, produced grouping times of 3.18, 1.49 and 1.95 ms and rest-pass times of 3.49, 2.18 and 0.70 ms. These are three Node process samples, not browser frame, drag, playback, memory or full-score timings. Further large-file, repeated-tab, listener and audio-resource measurements remain required.

Verification: the full MIDI component suite passed **31 test files, 0 failures**; three targeted SVG editor regression files passed; the dirty-source standards audit passed **48 JavaScript files, 0 violations**. Syntax checks for the new scripts and `git diff --check` passed. The tests exercise staff-spanning marquee identity, modifier track switching, hidden-track deletion guard, grouped movement/history, multi-track clipboard destination policy and event data, tie visual associations, meter calculation and existing MIDI round trips. They are not substitutes for an end-to-end workspace workflow.

This continuation changed `MidiEditorSelection.mjs`, `MidiMultiPointer.mjs`, `MidiScorePointer.mjs`, `MidiScoreController.mjs`, `MidiWrittenRenderer.mjs`, `MidiMultiLayout.mjs`, `MidiWrittenNotes.mjs`, `MidiRhythm.mjs`, `MidiEditorCommands.mjs`, `MidiEditorKeyboard.mjs`, `MidiHistory.mjs`, `MidiClipboard.mjs`, `MidiPaste.mjs`, `MIDIeditor.mjs`, and associated caret, selection, clipboard, multistaff and written-note tests. It added `scripts/test-midi-m1b5.mjs`, `scripts/midi-m1b5-browser.mjs`, and `scripts/benchmark-midi-m1b5.mjs`. All earlier uncommitted work remains.

Manual acceptance: regenerate `/tmp/nodevision-m1b4-cello.mid` using the M1-B.4 command above, copy it to a disposable authenticated Notebook, and open it through the workspace. Ctrl/Cmd-click individual notes on both staves, toggle one off, and drag a marquee across staves; check highlights and active-track indicators. Move the group horizontally and vertically, undo and redo, copy/cut and paste to a position with enough visible destination tracks, and verify insufficient destination tracks reject without modifications. Exercise individual chord heads and tied segments, duration changes, note and rest insertion, navigation, and deletion. Capture representative single-staff, grand-staff, dense-chord, mixed-duration and drag screenshots. Play, save, close, reopen and play again, then independently parse the saved MIDI to compare event timing, channel, velocity and track identity. Repeat appropriate cases with a single-track file and tab switching. Record whether audio was actually heard; this complete procedure has not been performed here.

## M1-C — MIDI lyrics and text composition

**Status: PARTIAL.** The minimum single-row lyric workflow is implemented and exercised in an authenticated disposable workspace. Advanced verse formatting, melismas, note association and lyric-aware clipboard operations remain incomplete; the existing composition and engraving limitations above still apply.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| FF 05 lyric parsing | PASS: existing canonical meta-events exposed with track, event ID, tick and decoded text | PASS: format 0/1, empty and multiple events, uncertain encoding, FF 01 separation | PASS: existing fixture lyrics rendered in workspace |
| FF 05 lyric serialization | PASS: UTF-8 standard events and VLQ lengths use existing serializer | PASS: long payload, Unicode, simultaneous events and unchanged metadata | PASS: edited text found in saved MIDI |
| Lyric persistence | PASS for canonical standard events | PASS: repeated serialize/reparse and undo/redo | PASS: authenticated save and forced editor reopen |
| Lyric rendering | PARTIAL: timeline staves, centered text, shared spacing and extra vertical room | PASS for tick placement, plain text and spacing calculations | PASS for inspected two-staff cello screenshot; dense cases unverified |
| Insert Lyrics command | PASS: Insert → Lyrics routes to active editor | PASS through production handler integration | PARTIAL: command invoked through active toolbar action; menu click not exercised |
| Inline lyric editing | PASS for one row at selected note or musical caret | PASS for entry, correction and deletion | PASS for editing successive lyrics |
| Keyboard lyric advancement | PASS: Space and hyphen commit and advance by distinct note onset; Tab and Shift+Tab navigate | PASS for Space, hyphen and Tab | PASS for Space and hyphen; reverse navigation unverified |
| Hyphenation | PARTIAL: a typed hyphen is stored as a trailing literal in the standard lyric text | PASS for saved syllable | PASS for entered hyphenated syllable |
| Note skipping | PASS: Tab advances without creating an empty event at a blank position | PASS for Tab | NOT TESTED |
| Independent lyric timing | PARTIAL: position comes from selected note or clicked timeline caret; event API supports moving a lyric | PASS for timed event movement and serialization | NOT TESTED for independent position |
| Lyric visibility | PARTIAL: per-track Layers checkbox is transient per editor instance | PARTIAL: visibility-independent layout calculations | PASS for hide/show in Layers; persistence is not implemented |
| Multiple verses | FAIL: one display row; simultaneous events can overlap | NOT TESTED | NOT TESTED |
| Melismas | FAIL: no extension-line metadata or editing | NOT TESTED | NOT TESTED |
| Note-and-lyric movement | FAIL: all lyric events remain independently timed when notes move or delete | PARTIAL: unrelated note edits preserve lyric data | NOT TESTED |
| Clipboard operations | PARTIAL: native text editing in the input; existing note clipboard does not include lyrics | NOT TESTED for combined passages | NOT TESTED |
| Undo and redo | PASS for create, edit, move and delete through canonical history | PASS for event transactions and original bytes | NOT TESTED in workspace |
| Playback highlighting | FAIL: no lyric highlighting | NOT TESTED | NOT TESTED |
| Save and reopen | PASS through existing MIDI save path | PASS for canonical reparse and unrelated note semantics | PASS for saved file read and forced editor reopen |
| Future HTML renderer compatibility | PARTIAL: lyric event decoding and static rendering are separate from inline editor | PASS for plain-text drawing and shared coordinates | NOT TESTED in Play Score widget |

### Behavior and interoperability

New or explicitly edited text is encoded as UTF-8 in standard `FF 05` events. Existing valid UTF-8 is decoded as UTF-8; invalid UTF-8 uses a Windows-1252 display fallback without changing its original bytes unless edited. This fallback cannot identify all legacy encodings, and external applications may interpret UTF-8 differently. `FF 01` text events and unknown sequencer-specific events are left alone. SVG drawing uses VexFlow's text renderer, which assigns text through `textContent`; the field uses an input value, so markup-like lyric text is not treated as HTML.

Lyrics are independently timed track events: they are not automatically attached to notes, moved with notes, deleted with notes or copied with selected notes. This deliberately avoids destructive guesses for simultaneous notes and independent lyric events. A direct history transaction can move an existing event, but there is no separate graphical move command. Adding/editing is limited to the track's existing end marker; extend the score first for later lyrics. Multiple existing events at one tick are retained, but the inline editor edits the first one at that tick and the renderer has only one row.

Choose a note or click a timeline position, then use Insert → Lyrics. Space commits and advances to the next distinct note onset; hyphen appends `-`, commits and advances; Tab/Shift+Tab commit and navigate; Enter commits and closes; Escape discards the current uncommitted field. Alt+Space and Alt+Hyphen insert literal characters. To remove an existing lyric, clear the field and press Enter. Each committed syllable is one history entry; navigation without changes is not an edit. The field is removed on score reconstruction, so commit before changing tracks or presentation. The Layers checkbox affects only lyric display, defaults to visible in each editor instance, and is not persisted or undoable. Hiding the track also hides its lyrics.

The shared tick axis expands uniformly when nearby visible lyrics need additional space, capped at three times the original scale; very long or simultaneous text can still collide. Extra staff height is calculated from the lowest note on a track with lyrics. This improves ordinary ledger clearance but does not guarantee collision-free extreme engraving. Only lyrics near the horizontal viewport are drawn, though lyric discovery, shared-spacing calculation and lowest-note calculation scan track events or notes on a redraw. The optional legacy wrapped view does not render lyrics; opening the lyric editor switches it to the timeline. No playback highlighting, explicit verse metadata, melisma lines or note-and-lyric clipboard behavior was added.

Changed production files include `MIDIeditor.mjs`, `MidiHistory.mjs`, `MidiEditorKeyboard.mjs`, `MidiMultiLayout.mjs`, `MidiMultiRenderer.mjs`, `MidiEditorState.mjs`, `MidiLayersContext.mjs`, `MidiEditorPanels.mjs`, `MidiEditorRenderer.mjs`, `MidiToolbarActions.mjs`, and `insertToolbar.json`. Added `MidiLyrics.mjs`, `MidiLyricRendering.mjs`, `MidiLyricEditor.mjs`, `MidiCarolFixture.mjs` and `MidiLyrics.test.mjs`. Browser harness files are `scripts/test-midi-m1c.mjs` and `scripts/midi-m1c-browser.mjs`. Prior uncommitted work is retained.

Verification: the full MIDI component command passed **32 test files, 0 failures**. The modified-source standards audit passed **53 JavaScript files, 0 violations**. Script syntax checks, toolbar JSON parsing and `git diff --check` passed. New production-module tests cover UTF-8 and fallback bytes, variable-length lyric payloads, format 0 and 1, FF 01 preservation, nonzero and simultaneous timing, note semantic preservation, history, keyboard entry, deletion, markup-like strings and shared spacing. The existing synthetic 25,000-note benchmark reported written-group samples of 6.65, 2.41 and 8.62 ms and rest-pass samples of 15.04, 2.78 and 1.57 ms; it contains no lyric workload and is not a browser input-to-presentation measurement.

Browser acceptance: `timeout -k 3s 55s node scripts/test-midi-m1c.mjs` ran in an approved loopback-capable context with Chromium sandboxing enabled, a temporary Notebook and the normal authentication flow. It verified opening the two-track fixture, rendering an existing lyric, independent Layers hide/show, opening the inline field through the active action, entering and advancing syllables, saving, reading standard lyric data from the saved MIDI and reopening the editor with the text retained. `/tmp/nodevision-m1c-workspace.png` was inspected. The first screenshot revealed a collision with low cello ledger lines; vertical spacing was corrected, the test rerun and the new screenshot inspected. This does not establish audible playback, physical keyboard behavior, every toolbar interaction, multiple files or long-score performance. No audio was heard.

Regenerate the original disposable score and lyrics:

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {createCarolFixture} from './ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs'; writeFileSync('/tmp/nodevision-m1c-carol.mid', new Uint8Array(createCarolFixture()));"
```

For manual acceptance, open a copy in an authenticated Notebook, select a cello note and choose Insert → Lyrics. Enter a syllable, use Space and hyphen to advance, Tab to skip and Shift+Tab to return, edit a lyric, clear one and undo. Check literal spaces/hyphens, independent track visibility and lyrics on the second staff. Move and delete notes and verify their independently timed lyrics remain, then play, save, close and reopen. Inspect long words, empty intervals and low ledger notes, and verify imported legacy encodings before editing. Exercise mode and tab switching with no uncommitted field text. Record console errors and whether audio was actually heard.

## M1-D — Playable HTML sheet music

**Status: PARTIAL; the minimum HTML publication workflow is not implemented.** The new publication layout derives contiguous, measure-aligned systems from the existing common MIDI timeline and keeps all visible staves together. A read-only renderer uses the existing written-note, rest and lyric primitives, but is not connected to the HTML editor or a standalone Notebook runtime and has not been exercised in a browser. The existing Play Score toolbar controls the active MIDI editor; it is not an embeddable HTML score player.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Shared published score renderer | PARTIAL | NOT TESTED | NOT TESTED |
| HTML MIDI insertion | FAIL | NOT TESTED | NOT TESTED |
| Notebook-relative source linking | FAIL | NOT TESTED | NOT TESTED |
| Persistent clefs in HTML | PARTIAL: renderer uses saved clefs | PASS: layout fixture | NOT TESTED |
| Lyrics in HTML | PARTIAL: renderer calls existing lyric drawing | NOT TESTED | NOT TESTED |
| Multistaff notation | PARTIAL: shared systems and renderer | PASS: layout fixture | NOT TESTED |
| Responsive resizing | PARTIAL: width is a layout input; no observer | PASS: layout recalculation | NOT TESTED |
| Automatic score wrapping | PARTIAL: measure boundaries; not integrated | PASS: layout ordering | NOT TESTED |
| Play and Stop | FAIL | NOT TESTED | NOT TESTED |
| Audible playback | FAIL | NOT TESTED | NOT TESTED |
| Playback cursor | FAIL | NOT TESTED | NOT TESTED |
| Multiple score widgets | FAIL | NOT TESTED | NOT TESTED |
| Graphical/source transitions | FAIL | NOT TESTED | NOT TESTED |
| HTML save and reopen | FAIL | NOT TESTED | NOT TESTED |
| Standalone Notebook operation | FAIL | NOT TESTED | NOT TESTED |
| Offline operation | FAIL for published scores | NOT TESTED | NOT TESTED |
| Print styling | PARTIAL: system break hint only | NOT TESTED | NOT TESTED |
| Error handling | PARTIAL: renderer builds before replacing host content | NOT TESTED | NOT TESTED |
| Lifecycle cleanup | FAIL | NOT TESTED | NOT TESTED |

M1-D adds `MidiPublishedLayout.mjs`, `MidiPublishedRenderer.mjs`, and `MidiPublishedLayout.test.mjs`, and updates `MidiWrittenRenderer.mjs` and `MidiLyricRendering.mjs` to restrict written segments and lyrics to their owning publication system. No HTML serialization representation or source linking has been introduced. The renderer still imports application-hosted VexFlow, has no loading, playback, resize or lifecycle controller, and does not draw ties across systems. A measure wider than the available width overflows instead of shrinking. The required three-score HTML fixture and browser acceptance have not been created or performed; no audible playback is claimed. The existing M1-C fixture generation command above remains available.

The MIDI suite passed 33 test files and the two relevant Insert Media toolbar/lifecycle test files passed. The publication layout tests cover width-dependent breaks, measure ordering, shared staff clefs, visibility and preservation of note data; they do not verify the VexFlow renderer. Browser, standalone, print and playback verification remain outstanding.

## M1-D.1 — HTML MIDI score integration

**Status: PARTIAL.** The HTML graphical editor now inserts and rehydrates linked notation, and a disposable authenticated browser test saved and reopened it. The same HTML does not yet initialize scores in a standalone Notebook or ordinary viewer: the integration entry point is `HTMLeditorComponents/HtmlMidiScores.mjs`, installed by `HTMLeditorImplParts/InitializeHtmlEditorTools.mjs`, and there is no Notebook-local runtime or dependency packaging. Consequently this is not yet a complete publication workflow.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Publication renderer connected to widget | PASS in HTML editor | PARTIAL | PASS: SVG rendered |
| HTML insertion command | PASS: Insert → Media → Insert MIDI Score | PARTIAL: existing toolbar regressions | PASS: button and form |
| Linked MIDI loading | PASS in editor | PARTIAL | PASS: fixture and missing source |
| Relative source paths | PASS | PASS: Unicode, nested paths and traversal rejection | PASS: same-directory reference |
| Saved clefs displayed | PASS through shared renderer | PASS: layout | PARTIAL: bass glyph present in rendered fixture |
| Lyrics displayed | PASS | PARTIAL | PASS: fixture lyric text |
| Multistaff notation | PASS through shared renderer | PASS: layout | PASS: two fixture staves rendered |
| Playback initialization | PARTIAL: existing engine connected to Play | PASS: existing engine tests | PARTIAL: control clicked; audio initialization not independently verified |
| Stop and cleanup | PARTIAL: Stop, removal and editor cleanup dispose engine | PASS: existing engine tests | PARTIAL: Stop clicked; resource release not measured |
| Audible playback | PARTIAL: existing synthesized fallback or selected local samples | NOT TESTED | NOT TESTED |
| Responsive resizing | PASS: ResizeObserver rerenders without reloading MIDI | PASS: width-dependent layout | PARTIAL: width changed programmatically, graphical handle not exercised |
| Automatic wrapping | PASS for measure-based layout | PASS: layout boundaries | PARTIAL: systems rendered; reflow quality not visually assessed |
| Multiple independent widgets | PARTIAL: isolated engine and source state, previous player stopped on Play | NOT TESTED | PARTIAL: three cloned references rendered; distinct sources and playback not tested |
| Graphical/source transitions | PARTIAL: declarative source survives serialization | NOT TESTED | NOT TESTED |
| HTML save and reopen | PASS in graphical editor | PASS: existing save safety regression | PASS: saved, reloaded and rendered |
| Standalone notation | FAIL: no Notebook runtime | NOT TESTED | NOT TESTED |
| Standalone playback | FAIL: no Notebook runtime | NOT TESTED | NOT TESTED |
| Offline operation | PARTIAL: local application dependencies | NOT TESTED | NOT TESTED |
| Print styling | PARTIAL: hides controls within editor shadow root | NOT TESTED | NOT TESTED |

`insertMediaWidget.mjs` exposes the command, `insertMediaMidiScore.mjs` uses the existing Notebook picker and media insertion path, `HtmlMidiScoreSource.mjs` resolves document-relative paths, and `HtmlMidiScores.mjs` loads the source, hydrates notation in a shadow root, attaches the existing MIDI playback engine and observes removal/resize. Cleanup is wired into `InitializeHtmlEditorTools.mjs` and `CreateSetEditorHtmlForPathHandler.mjs`. HTML saves a concise `<div data-nv-midi-score="Music/Carol.mid" contenteditable="false" style="width:100%;max-width:800px"></div>`; generated SVG, audio state and controls live in the shadow root and are not serialized. The source is fetched from the authenticated Notebook route, validated as MIDI and is never modified. Cross-system tie continuation and unusually wide measures retain M1-D limitations.

The existing Play Score toolbar is bound to the active MIDI editor and does not accept embedded sources; the HTML widget uses the same playback engine directly. Local samples use the existing browser-local library with the existing synthesized fallback. Notebook-local VexFlow, music fonts, runtime initialization and playback dependencies still need packaging and a publication entry point; no file:// or independent HTTP hosting claim is made.

Verification: 33 MIDI component test files, the score-source test, HTML save-safety test and two Insert Media tests passed (37 files total). The dirty-source standards audit passed 63 files; `git diff --check` passed. `timeout -k 3s 55s node scripts/test-midi-m1d1.mjs` used a temporary Notebook, normal authentication and sandboxed Chromium. It exercised the HTML toolbar and form, linked fixture rendering, lyrics, Play/Stop clicks, programmatic resize, missing-file isolation, three cloned widgets, save and forced reopen. It did not establish audible output, actual mouse resizing, picker selection, distinct MIDI sources, source-mode transitions, standalone operation or print output. Evidence: `/tmp/nodevision-m1d1-workspace.png` when generated by the harness.

To reproduce, run the browser command above in an environment allowing local loopback and sandboxed Chromium. For manual verification, open a disposable HTML document, select Insert → Media → Insert MIDI Score, use Browse Notebook to choose a MIDI file, insert it, and check notation and controls. Save and reopen, try multiple different files, source-mode transitions and playback with audible output. The fixture is generated automatically in the harness from `MidiCarolFixture.mjs`; no user manuscript is modified.

## M1-D.2 — Standalone musical score publication

**Status: PARTIAL.** A saved score document now installs and references a Notebook-local runtime and can render and play from a relocated Notebook served over HTTP. The authenticated insertion/save workflow and an independent local server were exercised, including a measured non-silent audio signal. Actual graphical/source mode transitions and drag-resize handles remain unverified; some printing and lifecycle cases still need acceptance.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Standalone runtime | PASS: shared score widget entry point | PARTIAL | PASS: three scores without the application |
| Notebook-local dependencies | PASS: content-addressed bundle in `NodevisionDependencies` | PARTIAL: bundle built from production imports | PASS: local requests only observed |
| Standalone notation | PASS | PARTIAL | PASS: SVG notes visible |
| Standalone clefs | PASS | PASS: layout fixture | PASS: bass, alto and treble glyphs |
| Standalone lyrics | PASS | PASS: existing lyric tests | PASS: original fixture and inspected PDF |
| Standalone playback | PASS: existing playback engine and synthesized fallback | PASS: existing engine tests | PASS: user-gesture Play produced measured signal |
| Audible output | PARTIAL | NOT TESTED | PARTIAL: nonzero signal measured; no human listening |
| Offline operation | PASS: bundled local runtime and fallback synthesis | PARTIAL | PARTIAL: all observed resource entries local; network was not forcibly disabled |
| Notebook relocation | PASS | NOT TESTED | PASS: copied Notebook served by separate local HTTP server |
| Graphical/source transitions | PARTIAL | NOT TESTED | NOT TESTED |
| Graphical resize handles | PARTIAL: CSS resize and observer | NOT TESTED | NOT TESTED: only programmatic width changes |
| Responsive wrapping | PASS with wide-measure overflow fallback | PASS: layout and per-system origin regression | PASS: 400, 600, 800 and 1000 CSS pixels; system counts 9, 9, 9 and 5 |
| Multiple independent scores | PASS: separate state and one-playing policy | PARTIAL | PARTIAL: three different sources rendered; simultaneous playback not exercised |
| Linked source refresh | PARTIAL: no-store fetch on reinitialization | NOT TESTED | NOT TESTED after editing source MIDI |
| HTML save and reopen | PASS | PASS: existing save safety tests | PASS: authenticated editor save and reopen |
| Print styling | PARTIAL: controls hidden and 700px print layout target | NOT TESTED | PASS: print emulation hid controls |
| Actual print output | PARTIAL: browser PDF, not a physical printer | NOT TESTED | PARTIAL: first page inspected, notation and lyrics visible; full pagination not audited |
| Failure isolation | PARTIAL | PASS: source traversal test | PARTIAL: missing source isolated; malformed and unsupported files not exercised here |
| Resource cleanup | PARTIAL: abort, resize observer, playback and page lifecycle cleanup | PASS: existing engine tests | NOT TESTED independently for all removal and mode-switch paths |

The production runtime starts in `PublishedMidiEntry.mjs`, bundled on demand by authenticated `publishedMidiRoutes.mjs` with esbuild. The bundle contains the shared parser, notation metadata, layout, VexFlow code and embedded music fonts, lyrics, playback scheduler and synthesized fallback, plus their transitive imports. `installPublishedMidi.mjs` installs it as `NodevisionDependencies/score-<SHA-256>.mjs` through the existing authenticated Notebook save service and checks an existing file for identical content. The HTML contains a relative dynamic-import bootstrap and the original relative MIDI references. Graphical saves upgrade older score-bearing documents that lack that bootstrap. Copy the complete Notebook, including `NodevisionDependencies`, and serve its root over HTTP; direct `file://` use is not verified. Installed bundles are shared across documents, and the editor and published runtime use `HtmlMidiScores.mjs` and the same renderer. Runtime bundles are not automatically removed when no longer referenced.

Changes include `PublishedMidiEntry.mjs`, `publishedMidiRoutes.mjs`, `installPublishedMidi.mjs`, `HtmlMidiScores.mjs`, `insertMediaMidiScore.mjs`, `CreateSaveHtmlForPathHandler.mjs`, `server.mjs`, and the existing `MidiPublishedLayout.mjs` and test. A captured-loop-variable defect had placed system notes and lyrics far off canvas; the per-system tick mapping now captures the correct start tick, with a regression assertion. The standalone fixture uses original `MidiCarolFixture.mjs`, `createCelloStudyFixture()` and `createThreeTrackFixture()` material. The existing test harness creates a disposable authenticated Notebook, inserts the score, adds two other linked fixtures, saves it, copies the complete Notebook to another temporary directory, and serves the copy separately. Reproduce with `timeout -k 3s 60s node scripts/test-midi-m1d2.mjs` in a loopback-capable environment with sandboxed Chromium.

The standalone browser check found no nonlocal entries in the resource timing list, clicked Play with a browser input event, and measured a peak Web Audio signal of approximately 0.0123 using an analyser connected to the existing engine output. This establishes signal generation, not human listening or speaker output. `/tmp/nodevision-m1d2-standalone.png` and `/tmp/nodevision-m1d2-print.pdf` were generated; the first PDF page was rasterized and inspected after correcting the layout bug. Print layout uses a bounded width before printing, but exceptionally wide measures may still overflow, system page breaks and all pages need further review, and ties crossing systems are not drawn. The PDF contained 14 pages for this compact test fixture.

The full MIDI suite, HTML graphical editor tests and selected media insertion/lifecycle tests passed 45 test files. The dirty-source standards audit passed 68 files and `git diff --check` passed. Verify manually by creating a disposable HTML document, inserting a MIDI score through Insert → Media, saving it, copying the full Notebook to another location, serving that directory with `python3 -m http.server` and opening the HTML page. Check actual source-mode transitions, drag the resize handle narrower and wider, hear playback through speakers, edit and resave the linked MIDI, reload, and inspect every printed page. Do not treat this as verified direct file access or full engraving acceptance.

## M1-D.3 — practical acceptance review

**Status: PARTIALLY VERIFIED; M1-D remains open.** This review preserved the existing implementation and documented its publication boundary in [Standalone MIDI score publication](nodevision-standalone-publication-architecture.md). The content-addressed runtime allows old and new bundles to coexist, but existing bootstrap references are not checked or repaired on subsequent saves. Per-widget display, track, lyric and instrument configuration controls are not established by the current insertion interface.

The normal sandboxed browser harness could not start acceptance: binding `127.0.0.1` failed with `EPERM` before Chromium launch. Graphical/source transitions, actual resize dragging, expanded relocation and complete print inspection are therefore blocked or unperformed, not passed. Direct `file://` is unsupported and was not experimentally characterized here. Human listening remains manual. See the architecture document for the detailed classification, recovery caveats, guide and reproduction instructions.

Independent regression checks using the browser import resolver passed all 43 MIDI and HTML component test files and all four Insert Media test files. The dirty-source standards audit passed 68 files; the repository-wide line audit reported 256 existing violations among 2,959 files. `git diff --check` passed. The existing synchronous 25,000-note benchmark produced the timings recorded in the architecture document; it is not a browser or publication performance measurement. No conclusion of full pagination, playback accuracy, memory-leak freedom or phase completion is warranted from these checks.

## M1-D.4 — dependency integrity and configurable scores

**Status: PARTIALLY IMPLEMENTED.** Graphical saves verify hash-named runtime references, reuse valid files and repair missing or damaged files only when the current bundle has exactly the required hash. An unavailable older bundle produces a recovery error instead of a silent substitution. Deterministic tests exercise these cases and interrupted writes, but actual save integration remains browser-blocked. Configurable widgets, independent track and lyric controls, instrument overrides, configuration persistence and undo/redo are not implemented; M1-D.4 is not complete. See [the publication architecture](nodevision-standalone-publication-architecture.md) for constraints and results.

The bounded browser harness again failed at loopback bind with `EPERM`. The MIDI/HTML component suite passed 43 test files and media/integrity tests passed five; the dirty audit passed 70 files, the repository-wide audit found 256 existing length violations among 2,961 files, and `git diff --check` passed. These checks do not establish browser acceptance.

## M1-D.5 — configurable published score widgets

**Status: PARTIALLY VERIFIED.** The graphical score widget now provides Score Properties for per-track display and audio selection, lyrics, playback controls and supported instrument overrides. Configuration is serialized on the individual widget and interpreted by the shared standalone runtime. Source events remain unchanged; track event fingerprints prevent silently applying stale overrides to a changed track. Applying uses HTML history and explicitly prompts before upgrading an older document bootstrap. See [the publication architecture](nodevision-standalone-publication-architecture.md) for schema, defaults, limitations and user instructions.

A disposable authenticated Chromium run with sandboxing enabled passed script-driven properties, configuration serialization, independent other widgets, undo/redo, save/reopen and relocated standalone rendering. A deterministic production playback-engine test covered track gain and instrument selection on a shared channel. This is not human listening or complete acceptance: configured audio output, source-mode transitions, three differently configured widgets sharing one MIDI source, and Save As remain unverified. The graphical save hook rejects different destination paths; safe rebasing remains outstanding.

## M1-E.1 — multiple lyric verses

**Status: PARTIAL.** Multiple independently edited lyric verses now share one track and musical timeline. The MIDI Layers panel offers Add Verse, an active-verse radio control, rename, individual visibility and deletion. Select a verse in Layers, then use Insert → Lyrics to edit it inline. Space and hyphen advance, Tab and Shift+Tab move among note onsets, Enter commits, Escape cancels, and Alt+Space/Alt+Hyphen insert literal characters. Verse changes and lyric edits use MIDI history; deleting a verse removes only its associated lyric events and undo restores them. Verse 1 cannot be deleted. Up and down controls reorder verses; vertical keyboard navigation and melisma extension lines are not implemented.

Standard FF 05 events remain the text and timing source. A versioned FF 7F Nodevision definitions event stores verse IDs, names, order and visibility; an adjacent same-tick FF 7F marker identifies each non-default lyric event. Untagged lyrics remain Verse 1 and opening a legacy file does not rewrite it. The marker immediately precedes its lyric in event order, distinguishing simultaneous lyrics without using the timestamp as an identifier. Other MIDI programs may ignore or rearrange these markers and may display simultaneous lyrics as a single stream; verse formatting is not an interoperability promise. Unsupported metadata is retained, and unrecognized verse associations fall back to Verse 1. Lyrics remain independently timed when notes move.

The shared renderer lays out visible verses in rows and expands staff spacing; HTML Score Properties supplies independent per-widget verse selection. The current content-addressed runtime understands the new representation. Existing published documents retain their old runtime and require the existing explicit properties upgrade to obtain new rendering; old bundles are not overwritten. See [standalone publication architecture](nodevision-standalone-publication-architecture.md) for details.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Multiple verse representation | PASS | PASS: three verses at one tick | PARTIAL: three verses created in disposable editor |
| Standard FF 05 preservation | PASS | PASS: text, timing and notes checked after serialization | PARTIAL: saved fixture reopened |
| Verse creation and selection | PASS | PARTIAL | PASS: script-driven Layers controls |
| Independent inline editing | PASS | PARTIAL | PASS: three verse entries rendered |
| Verse visibility | PASS | PARTIAL | PASS: hide and reveal |
| Verse deletion | PASS | PASS: delete and history restore | PASS: delete and undo |
| Verse ordering | PASS: Layers up/down controls | PARTIAL | NOT TESTED |
| Multiple-row rendering | PASS | PASS: row baselines and selected verse | PARTIAL: browser render; no comprehensive bounds audit |
| Hyphenation | PARTIAL: existing typed hyphen workflow | PASS: existing tests | PASS: existing workflow |
| Melisma lines | FAIL: not implemented | NOT TESTED | NOT TESTED |
| Undo and redo | PARTIAL | PASS: deletion undo/redo | PARTIAL: deletion undo, not full operation matrix |
| MIDI save and reopen | PASS | PASS: Unicode and associations | PASS: two verse contents verified after reopen |
| HTML multiple-verse rendering | PASS | PARTIAL | PASS: script-driven three-row fixture |
| Per-widget verse selection | PASS | PARTIAL | PARTIAL: one widget selecting one verse; three widgets sharing one source not tested |
| Standalone publication | PASS | PARTIAL | PARTIAL: relocated HTTP document retained selected verse |
| Print rendering | PARTIAL: same renderer and system break rule | NOT TESTED | NOT TESTED: full PDF not inspected |
| Runtime integrity | PASS: existing content-addressed installation | PASS: existing integrity tests | PARTIAL: new bundle installed; older bundle migration not exercised |

The deterministic fixture is generated by `node scripts/test-midi-m1d2.mjs` in a disposable Notebook using `MidiCarolFixture.mjs` and three verse entries; it is not the full requested eight-measure original fixture or a three-widget same-source fixture. Authenticated browser checks were run with sandboxed Chromium and loopback access using `timeout -k 3s 65s node scripts/test-midi-m1c.mjs` and `timeout -k 3s 65s node scripts/test-midi-m1d2.mjs`. Their UI events were script-driven. The MIDI/HTML component suite passed 45 files, the media/runtime-integrity suite passed five, and the dirty-source audit passed 81 files. The repository inventory found 256 existing oversized files among 2,968 examined. Syntax checks and `git diff --check` passed. A synchronous 25,000-note notation benchmark reported written/rest computation times of 20.14/22.24, 5.31/7.84 and 8.48/2.79 ms; it does not measure verse editing or browser presentation.

For manual acceptance, use a disposable MIDI file, open its Layers panel, add verses on a visible musical track and select each before using Insert → Lyrics. Enter distinct syllables at the same notes, hide and reveal verses, delete one and undo, save and reopen. Insert the same MIDI into multiple disposable HTML score widgets, choose different verse sets in Score Properties, save, serve a copied Notebook over HTTP and compare the results. Inspect all printed pages and listen separately. Do not use a personal composition for this check until it has a backup. Remaining work includes melismas, browser verification of verse reordering, a full same-source three-widget fixture, complete print inspection and wider source-compatibility testing.

Changed implementation modules are `MidiVerses.mjs`, `MidiVerseLayers.mjs`, `MidiLyrics.mjs`, `MidiLyricEditor.mjs`, `MidiLyricRendering.mjs`, `MidiHistory.mjs`, `MidiEditorKeyboard.mjs`, `MidiEditorPanels.mjs`, `MidiLayersContext.mjs`, `MidiMultiLayout.mjs`, `MidiMultiRenderer.mjs`, `MidiPublishedRenderer.mjs`, `MIDIeditor.mjs`, `HtmlMidiScoreConfig.mjs`, `HtmlMidiScoreProperties.mjs` and `HtmlMidiScores.mjs`. Reproducible tests are in `MidiVerses.test.mjs` and the MIDI and publication browser harnesses.

## M1-D.5 follow-up — shared-source acceptance

**Status: PARTIAL; Save As is still outstanding.** The existing Score Properties implementation is retained. In addition, the playback engine now skips note voices on inaudible tracks instead of allocating muted voices that could consume the voice limit and displace audible notes. Tempo and controller events remain in the timeline. The deterministic shared-channel regression verifies selected pitch, override, timeline position and voice-limit behavior without modifying MIDI data.

The new `scripts/test-midi-m1d5.mjs` and `scripts/midi-m1d5-browser.mjs` use a disposable original violin, viola and cello fixture with a cello FF 05 lyric. Three widgets reference that same file: cello-only display and audio; cello display with all tracks audible and lyrics hidden; and all staves with an audible subset and cello override. The authenticated browser test saves and reopens the document, changes surrounding text in the actual source editor, returns to the graphical editor, serves a relocated Notebook, and verifies all three configurations. It compares the source MIDI bytes before and after. A separate disposable older bootstrap fixture verifies insertion and save preserve the old reference and bundle. The old bundle fixture is intentionally inert and does not establish compatibility of every historic runtime.

Sandboxed Chromium was run with loopback access using `timeout -k 3s 85s node scripts/test-midi-m1d5.mjs`. Standalone Web Audio instrumentation observed a cello-only initial fundamental of approximately 130.81 Hz and, for the alternative arrangement, approximately 659.26 Hz and 130.81 Hz using the expected sawtooth fallback while the muted viola fundamental was absent. The cello-only widget also produced a nonzero analyser peak of approximately 0.0087. These checks cover scheduled oscillator characteristics and signal generation, not physical speaker output or human judgment.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Score Properties interface | PASS | PARTIAL | PASS: script-driven interface |
| Display-track selection | PASS | PARTIAL | PASS: three shared-source widgets |
| Audible-track selection | PASS | PASS: voice filtering | PARTIAL: two configured standalone cases |
| Independent display/playback behavior | PASS | PASS: shared channel and voice limit | PARTIAL: configured oscillator measurements |
| Lyric visibility | PASS | PARTIAL | PASS: independent widget rendering |
| Instrument overrides | PASS | PASS: program selection | PARTIAL: synthesized oscillator type measured |
| Configuration undo and redo | PASS | PARTIAL | PASS: earlier M1-D.5 browser harness |
| HTML serialization | PASS | PARTIAL | PASS: three configurations retained |
| Save and reopen | PASS | PARTIAL | PASS: authenticated workspace |
| Standalone configuration behavior | PASS | PARTIAL | PASS: relocated HTTP Notebook |
| Multiple independent configurations | PASS | PARTIAL | PASS: three widgets, one unchanged MIDI source |
| Runtime integrity | PASS | PASS: deterministic integrity tests | PARTIAL: authenticated save and existing bundle |
| Older runtime preservation | PASS | PARTIAL | PARTIAL: inert hash-named fixture preserved |
| Bootstrap preservation | PASS | PARTIAL | PASS: insertion and save preserve fixture reference |
| Save As path handling | FAIL | NOT TESTED | NOT TESTED: graphical save hook rejects another path |
| Audio verification | PARTIAL | PASS: simulated scheduler | PARTIAL: browser signal and oscillators; human listening not performed |
| Atomic save verification | PARTIAL | NOT TESTED | NOT TESTED: existing server save is not established as atomic |

The complete MIDI/HTML component suite passed 45 files and media/runtime tests passed five. The dirty-source mechanical audit passed 81 files; the repository-wide inventory reports 256 existing oversized files among 2,968 examined. `git diff --check` passed. The follow-up changes `MidiPlaybackEngine.mjs`, its test, `HtmlMidiScores.mjs`, and the two M1-D.5 browser fixture scripts; the existing authored configuration and M1-E.1 lyric work are preserved.

Save As remains unimplemented: `HTMLeditorImplParts/IsSvgEditorSavePath.mjs` and the server's `fileSaveRoutes/saveSourceGuard.js` deliberately reject saving an editor buffer to another path. A safe explicit copy workflow must rebase score and runtime references, handle other relative document resources, preserve the source and prevent accidental overwrite; the ordinary Save guard was not weakened. To verify manually, open a disposable HTML document, insert the same multitrack MIDI three times, use each widget's Score Properties to select displayed and audible tracks, lyrics and instrument, save, reopen, and compare the result after copying the complete Notebook and serving it over HTTP. Listen on speakers or headphones and compare each part against the source. Save As and physical audio remain separate acceptance work.

## M1-E.2 — melismas, publication ties and score-document copies

**Status: PARTIAL.** New work in this session adds an **Extend syllable…** control beside the MIDI inline lyric field. It asks for a later note-onset tick; enter another listed onset to lengthen or shorten the line, or leave it blank to remove it. The existing MIDI history records the extension independently of the FF 05 lyric text. A versioned FF 7F `0x7d Nodevision:melisma:1:<end-tick>` event immediately follows its lyric event at the same tick. This associates extensions with individual simultaneous lyrics and verses. Moving a lyric beyond its endpoint is rejected. The shared renderer draws continuation segments across wrapped publication systems; deleting a verse or lyric also removes its associated marker and undo restores it. Existing documents and untagged lyrics are unchanged until edited. The editor and standalone publication share these modules; older hash-named runtime bundles remain in place and require the established explicit upgrade before they render the new feature.

The written-note renderer now draws partial VexFlow ties at both sides of a wrapped publication boundary when a single sounding MIDI note continues across systems. It does not add ties between separate MIDI notes. Existing rhythm, rest, chord and selection behavior is preserved; this is not complete engraving acceptance.

A separate **File → Save Score HTML Copy** command creates a new same-Notebook HTML file without replacing the active document. It rebases MIDI and exact hash-named runtime references and common HTML URL attributes, retaining widget configuration and dimensions. It checks MIDI source availability and runtime integrity first. The destination directory must exist and the destination must not already exist. It refuses traversal and unsupported ambiguous rebasing cases, including a base URL and, across directories, inline or external scripts, CSS URLs/imports, templates, srcset and srcdoc. Other custom resource conventions are not comprehensively supported; use ordinary Save for the original document. The server validates HTML against the source, checks Notebook containment and uses an exclusive destination link after writing a temporary file; this is not a claim of crash durability or atomicity of the ordinary Save route.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Melisma editing | PASS | PASS: endpoint changes, removal and history | PASS: script-driven extend, shorten, remove and undo |
| Melisma persistence | PASS | PASS: separate simultaneous verses and MIDI round trip | PASS: saved and reopened MIDI |
| Melisma publication | PASS | PASS: continuation across two systems | PARTIAL: real renderer and standalone fixture; full bounds audit outstanding |
| Rhythmic engraving | PARTIAL: existing written durations and dots | PASS: existing regression suite | PARTIAL: fixture rendered; not exhaustive |
| Rest engraving | PARTIAL: existing interval-derived rests | PASS: existing regression suite | PARTIAL: PDF inspected; not exhaustive |
| Chord engraving | PARTIAL: existing chord groups and hit targets | PASS: existing regression suite | NOT TESTED: complete chord interaction matrix |
| Tie engraving | PARTIAL: added cross-system continuation | PASS: adjacent-system partial ties and unchanged MIDI | PARTIAL: browser publication renders; detailed visual tie audit outstanding |
| Same-Notebook Save As | PARTIAL: explicit new-file score copy, not generic Save As | PASS: real filesystem, overwrite and traversal checks | PASS: dialog and nested destination |
| Runtime resource rebasing | PARTIAL: recognized bootstraps and supported HTML URL attributes | PASS: path validation and filesystem checks | PASS: current and older runtime identities; relocated copy |
| Graphical/source transitions | PARTIAL | PARTIAL | PASS: three configured scores, surrounding source edit, return and copy |
| Combined note-and-lyric editing | FAIL: not implemented | NOT TESTED | NOT TESTED |
| Three independent score widgets | PASS | PARTIAL | PASS: shared MIDI with three verses and melisma, independent settings, reopen and relocation |
| Configured audio | PARTIAL | PASS: existing shared-channel scheduler tests | PARTIAL: selected oscillator fundamentals, instrument waveform and nonzero signal; no human listening |
| Actual print inspection | PARTIAL | NOT TESTED | PARTIAL: all eight Letter pages inspected as rasterized contact sheet; substantial blank areas remain |
| Third-party MIDI compatibility | NOT TESTED | PARTIAL: system `file` identified format 1, three tracks, 1/96 division; this is not event parsing | NOT TESTED: no independent sequencer or parser available |
| Remaining composition usability | PARTIAL: prior caret and editing behavior retained | PASS: existing tests | NOT TESTED in this phase |

The disposable browser commands were `timeout -k 3s 70s node scripts/test-midi-m1c.mjs` and `timeout -k 3s 95s node scripts/test-midi-m1d5.mjs` with sandboxed Chromium and loopback access. The second fixture creates three differently configured widgets from one original MIDI source, three verses, an extension and separate violin/viola/cello tracks, checks the MIDI bytes remain unchanged, switches to the source editor and back, saves a copy in a nested path with spaces, checks a representative image reference, rejects an existing destination, traversal, missing MIDI and an ambiguous script, and renders the relocated copy. The old-runtime copy fixture preserves the original hash but uses an inert old test bundle rather than a real historic release.

The generated Letter PDF [midi-m1e2-letter.pdf](artifacts/midi-m1e2-letter.pdf) has eight pages; pages 1–8 were inspected at contact-sheet scale and page 2 individually. Lyrics and an extension were visible, controls were hidden, and no fully blank page was seen. The last five multistaff pages have substantial blank regions, the commentary is a placeholder, and detailed note-by-note continuity and A4/landscape output were not inspected; full print acceptance is not claimed. A human did not listen to audio.

The complete MIDI/HTML component suite passed 48 files; five media/runtime-integrity files and three save/filesystem test files passed. The dirty-source audit passed 89 files. The repository-wide line inventory found 256 existing oversized modules among 2,976 examined. Relevant syntax checks and `git diff --check` passed. The system `file` command identified a disposable fixture as Standard MIDI format 1, but no independent MIDI event parser was available.

Remaining source work: combined note/lyric movement, deletion and clipboard transactions belong in `MidiEditorCommands.mjs`, `MidiScorePointer.mjs`, `MidiClipboard.mjs` and `MidiHistory.mjs`, including unambiguous verse and melisma mapping. Complete engraving and print work remains in `MidiWrittenNotes.mjs`, `MidiWrittenRenderer.mjs`, `MidiRhythm.mjs`, `MidiPublishedLayout.mjs` and `MidiPublishedRenderer.mjs`. Broader Save As handling for CSS URLs, templates, scripts and custom resource references remains in `HtmlScoreSaveCopy.mjs`; the ordinary mismatched-save guards remain unchanged. Independent MIDI parser round trips, physical audio and the remaining caret interaction matrix remain unperformed.

New or changed production modules in this phase include `MidiMelisma.mjs`, `MidiLyricEditor.mjs`, `MidiLyricRendering.mjs`, `MidiVerses.mjs`, `MidiHistory.mjs`, `MidiEditorKeyboard.mjs`, `MidiWrittenRenderer.mjs`, `HtmlScoreSaveCopy.mjs`, `SaveScoreHtmlAs.mjs`, `htmlScoreCopyRoutes.mjs`, `server.mjs`, and `fileToolbar.json`. Focused regressions are `MidiMelisma.test.mjs`, `MidiPublicationTies.test.mjs`, `HtmlScoreSaveCopy.test.mjs` and `htmlScoreCopyRoutes.test.mjs`; the disposable MIDI and publication browser harnesses were extended.

## M1-E.3 — combined editing and print investigation

**Status: PARTIAL; the requested phase is not complete.** The MIDI editor now exposes **Note editing** with Notes only (default), Notes and all verses, and Notes and active verse. For a combined move or deletion, associations are exact same-track note onsets; all sounding notes at that onset must be selected before its lyrics are included. This conservatively preserves a lyric when one pitch of a chord remains. Moving an entire onset moves each associated lyric once, along with its adjacent verse marker and melisma marker; the melisma endpoint moves by the same tick offset, preserving duration. Moving beyond the track end or creating ambiguous adjacent metadata is rejected. A mixed move/delete or different offsets at one associated onset is rejected. One MIDI history entry holds the notes and lyrics; undo/redo checks the event state before replay. The policy does not infer associations from nearby timing. Combined copy/cut is intentionally rejected with an explanation until a lyric-aware clipboard exists, so cut cannot silently discard lyrics. Notes-only clipboard remains available.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Combined note-and-lyric movement | PARTIAL | PASS: exact onset and history | NOT TESTED |
| Combined deletion | PARTIAL | PARTIAL: active verse and undo | NOT TESTED |
| Combined clipboard operations | FAIL: explicitly rejected | NOT TESTED | NOT TESTED |
| Multiple-verse association | PARTIAL: all or active verse | PASS: two verses | NOT TESTED |
| Melisma movement | PARTIAL | PASS: duration and MIDI round trip | NOT TESTED |
| Caret navigation | PARTIAL: existing implementation | PARTIAL: existing tests | NOT TESTED in this phase |
| Sequential composition | PARTIAL: existing implementation | PARTIAL: existing tests | NOT TESTED in this phase |
| Keyboard pitch entry | FAIL | NOT TESTED | NOT TESTED |
| Single-track/multistaff consistency | PARTIAL | PARTIAL: existing tests | NOT TESTED in this phase |
| Rhythmic engraving | PARTIAL | PARTIAL: existing tests | NOT TESTED comprehensively |
| Compound-meter beaming | FAIL | NOT TESTED | NOT TESTED |
| Rest engraving | PARTIAL | PARTIAL: existing tests | PARTIAL: print fixture |
| Chord engraving | PARTIAL | PARTIAL: existing tests | NOT TESTED comprehensively |
| Tie engraving | PARTIAL | PARTIAL: existing tests | NOT TESTED comprehensively |
| Print pagination | PARTIAL | NOT TESTED | PARTIAL: large blank areas remain |
| Letter print inspection | PARTIAL | NOT TESTED | PARTIAL: all pages contact sheet, page 4 individually |
| A4 print inspection | PARTIAL | NOT TESTED | PARTIAL: all pages contact sheet, page 4 individually |
| General Save As | PARTIAL: existing score-copy command | PARTIAL: existing tests | PARTIAL: existing copy fixture |
| Additional resource rebasing | FAIL: unchanged | NOT TESTED | NOT TESTED |
| Third-party MIDI compatibility | NOT TESTED | NOT TESTED | NOT TESTED |
| Lyric playback highlighting | FAIL | NOT TESTED | NOT TESTED |
| Configured audio | PARTIAL | PASS: existing scheduler tests | PARTIAL: instrumented oscillator signal, no listening |
| Human listening | NOT TESTED | NOT TESTED | NOT TESTED |
| Runtime integrity | PASS: existing hash mechanism | PASS: integrity test | PARTIAL: current and inert older fixture |

Print CSS now removes interactive host height/minimum height, resize affordance, controls and status from print and uses available parent width for print reflow. Systems remain individually protected from breaks. The previous [Letter PDF](artifacts/midi-m1e2-letter.pdf) and current [Letter](artifacts/midi-m1e3-letter.pdf) and [A4](artifacts/midi-m1e3-a4.pdf) are retained. Both Letter PDFs have eight pages (612 × 792 pt); A4 has seven (595.92 × 841.92 pt). All pages were inspected at contact-sheet scale and page 4 of each current output individually. The fixture has five systems per widget at its narrow widths; the last multistaff widget uses a tall three-staff system with `timeline.height` for each system and `break-inside: avoid`, so two such systems do not fit on a Letter page. Substantial blank space remains; neither system continuity nor small notation on every page has been accepted. The fixture's commentary is placeholder text. Full print acceptance and a 16-measure composition fixture remain outstanding.

The complete MIDI/HTML component suite passed 49 files. The runtime integrity and copy-route tests passed two files; the authenticated disposable publication browser fixture passed, including relocated rendering, source hash preservation, configured oscillator observations and print-control hiding. It did not exercise the new combined editor mode. The browser produced a nonzero audio analyser signal; nobody listened. The dirty-source standards audit passed 91 files. The 25,000-note synchronous benchmark reported written/rest times of 131.42/223.04, 1.83/2.36 and 72.23/1.10 ms; variability and cold execution prevent a useful browser-performance conclusion. `git diff --check` passed. No independent MIDI event parser was tested.

New production code is `MidiCombinedEdit.mjs`; integration changes are `MidiHistory.mjs`, `MidiMelisma.mjs`, `MidiEditorCommands.mjs`, `MidiScorePointer.mjs`, `MidiEditorPanels.mjs`, `MidiClipboard.mjs` and `HtmlMidiScores.mjs`. `MidiCombinedEdit.test.mjs` tests the new transaction; `scripts/test-midi-m1d5.mjs` now also generates A4. No new MIDI metadata format is introduced. The changed publication code is included only in a newly installed content-addressed runtime; old references are not automatically upgraded.

Remaining source work includes a validated lyric-aware clipboard and verse mapping in `MidiClipboard.mjs`/`MidiHistory.mjs`, full graphical combined-edit acceptance, caret and sequential-entry interaction coverage, shared meter-aware beams and engraving, print-specific system geometry and complete per-page inspection, general Save As and safe CSS resource handling, third-party MIDI round trip, and the requested creative composition and publication workflow. To audition manually, open a disposable score, configure each widget's audible tracks and instrument, press Play on working speakers or headphones, compare notes and timing with the source, and stop/restart and seek; record any discrepancy. Do not treat signal instrumentation as a listening result.

## M1-E.4 — same-track lyric clipboard and publication geometry

**Status: PARTIAL; M1 is not complete.** Combined copy, cut and paste now work within the same open track. The new `Nodevision MIDI passage v3` payload carries note offsets, durations, pitches, velocities and channels plus exact-onset lyric text, verse definitions and melisma duration. A complete chord onset is required to include its lyrics; active-verse mode includes only that track's active verse. Copy does not change history; Cut writes the clipboard first and then uses the existing combined deletion transaction. Paste checks note collisions, rejects an existing lyric at the same destination verse and tick, creates new MIDI event identities and records the notes and lyrics together in history. The previous v1/v2 notes-only payloads remain supported.

Verse mapping is deliberately restricted: a random in-memory source-track token and matching verse IDs and names are required. Pasting into another track, another document, or the same file after closing/reopening is rejected with an explanation; it never guesses a mapping or creates verses. Combined cross-track copy is likewise rejected. Payload size, tick, duration, channel, lyric, verse and extension checks run before insertion. Plain text inputs retain native clipboard handling. This is a supported same-open-track workflow, not general cross-file clipboard support.

| Requirement | Implementation | Component verification | Browser verification |
|---|---|---|---|
| Combined Copy | PARTIAL: one open track | PASS | PARTIAL: synthetic native clipboard event |
| Combined Cut | PARTIAL: one open track | PASS: active verse and undo; existing write-failure test | PARTIAL: cut and undo |
| Combined Paste | PARTIAL: original open track | PASS: history and MIDI round trip | PARTIAL: paste and undo |
| Active-verse clipboard | PARTIAL | PASS | NOT TESTED |
| All-verse clipboard | PARTIAL | PASS: three verses | PARTIAL: associated lyric checked, not all three independently |
| Destination verse mapping | PARTIAL: exact same open track and matching definitions only | PASS: different track rejected | NOT TESTED |
| Melisma preservation | PARTIAL | PASS: duration and serialized MIDI | NOT TESTED for pasted extension |
| Cross-track combined clipboard | FAIL: safely rejected | PARTIAL: destination rejected | NOT TESTED |
| Combined movement | PARTIAL | PASS: prior transaction tests | PARTIAL: pointer drag and undo |
| Combined deletion | PARTIAL | PARTIAL: prior transaction tests | PARTIAL: cut and undo |
| Undo and redo | PARTIAL | PASS: paste, cut and redo | PARTIAL: undo only for new clipboard work |
| Caret navigation | PARTIAL | PARTIAL: existing tests | PARTIAL: Home and Right to empty tick |
| Sequential composition | PARTIAL | PARTIAL: existing tests | NOT TESTED in this phase |
| Rhythmic engraving | PARTIAL | PARTIAL: existing tests | PARTIAL: fixture, no comprehensive audit |
| Rest engraving | PARTIAL | PARTIAL: existing tests | PARTIAL: visible in print fixture |
| Chord engraving | PARTIAL | PARTIAL: existing tests | NOT TESTED visually in new print fixture |
| Tie engraving | PARTIAL | PARTIAL: existing tests | NOT TESTED visually in new print fixture |
| Print pagination | PARTIAL | PASS: compact layout and boundary regression | PARTIAL: representative fixture improved |
| Letter print inspection | PARTIAL | NOT TESTED | PARTIAL: all five pages inspected individually; fixture lacks representative chords and ties |
| A4 print inspection | PARTIAL | NOT TESTED | PARTIAL: all four pages inspected individually; fixture lacks representative chords and ties |
| Independent MIDI compatibility | NOT TESTED | NOT TESTED | NOT TESTED |
| Configured audio | PARTIAL | PASS: existing scheduler tests | PARTIAL: oscillator and nonzero analyser signal |
| Human listening | NOT TESTED | NOT TESTED | NOT TESTED |
| End-to-end composition | PARTIAL | PARTIAL | PARTIAL: editor fixture, not requested full composition workflow |
| End-to-end publication | PARTIAL | PARTIAL | PARTIAL: existing separate publication fixture, not edited acceptance composition |

The publication layout had reused the interactive 180-pixel-per-staff allocation, including space for editing interactions, and protected each whole system from splitting. The shared publication layout now derives a smaller staff height from ledger and visible lyric-row clearance; a representative three-staff system with lyrics hidden measures 420 px (140 each) instead of the interactive 540 px. Separately, the shared timeline no longer invents a full extra empty measure when the end of track is exactly on a measure boundary; genuine trailing silence within the end-of-track interval remains. The same publication fixture now has four systems per widget at 400–800 px, rather than five. Its [Letter PDF](artifacts/midi-m1e4-letter.pdf) has five pages (previously eight), and its [A4 PDF](artifacts/midi-m1e4-a4.pdf) has four (previously seven). The old M1-E.3 PDFs remain for comparison. All new pages were individually rasterized at 100 dpi and inspected; no obvious clipping was seen in this limited fixture, and controls are hidden. A Letter page accommodates two three-staff systems where previously only one fit; the final Letter page still has unused room because only one system remains. The fixture contains placeholder commentary, sparse notes and one melisma, so this is not full symbol, chord, tie, measure-by-measure, or oversized-system acceptance. Very high ledger notes and unusually many verses need further bounds testing.

The authenticated disposable `scripts/test-midi-m1c.mjs` fixture exercised the actual mode control and script-dispatched pointer and native clipboard events: combined drag/undo, copy, caret navigation, paste/undo, cut/undo, save and reopen. It did not perform the full requested three-verse/melisma clipboard matrix or a 12–16 measure creative workflow. `scripts/test-midi-m1d5.mjs` exercised three independently configured widgets, source hash preservation, nested copy and relocated standalone rendering; it did not publish the edited composition. Its audio analyser peak was approximately 0.0087, with expected instrumented oscillator frequencies. Nobody listened.

The MIDI/HTML suite passed 50 test files; six media, runtime and filesystem test files passed. Dirty-source audit passed 93 files; syntax checks and `git diff --check` passed. The 25,000-note synchronous benchmark reported written/rest times of 10.86/18.81, 2.54/2.89 and 7.02/1.02 ms; it is not a browser interaction benchmark. No `midicsv`, `timidity`, MuseScore, Python `mido`, or suitable installed Node MIDI parser was found; independent event-level interoperability remains NOT TESTED.

New modules and tests are `MidiLyricClipboard.mjs` and `MidiLyricClipboard.test.mjs`. Production integration changes are `MidiClipboard.mjs`, `MidiHistory.mjs`, `MidiVerses.mjs`, `MidiMultiLayout.mjs` and `MidiPublishedLayout.mjs`; `MidiPublishedLayout.test.mjs` and the authenticated editor fixture gained regressions. The publication change enters newly built content-addressed runtimes; existing references and bundles are not silently upgraded.

Remaining source work: implement an explicit cross-track/cross-file verse mapping and atomic multitrack combined paste in `MidiLyricClipboard.mjs`/`MidiClipboard.mjs`/`MidiHistory.mjs`; cover the full browser editing matrix and sequential entry; implement and visually validate meter-aware beams, richer chords, ties, accidentals and key signatures in the shared notation renderer; test bounds and oversized-system fallback; create and publish the requested 12–16 measure composition; perform an independent parser round trip and actual listening. For manual acceptance, back up a disposable MIDI file, select the desired Note editing mode, copy a complete onset, move the green caret to a free position in the same open track, paste and undo/redo; verify every verse and extension, then save and reopen. For listening, use headphones or speakers, play each configured widget, compare pitches, timing and tracks against the editor, and test stop/restart and seeking.

## M1-F — disposable composition and publication study

**Status: PARTIAL; practical readiness is not yet established.** The retained [acceptance Notebook](artifacts/m1f/Notebook/carols.html) links the [12-measure MIDI study](artifacts/m1f/Notebook/carol.mid), and its intended notes, meter, lyrics, limitations and reproduction instructions are in [REFERENCE.md](artifacts/m1f/REFERENCE.md). It is an original test study, not a finished carol: it has two tracks, bass and treble clefs, 3/4, a double stop, repeated pitches, rests, trailing silence, three short lyric entries and one melisma. Two verses contain only one test syllable each, and the requested independent melismas and complete lyrical text are not present.

A real composition defect was reproduced: after entering eighth notes, changing the virtual keyboard duration to quarter and inserting a rest still advanced by an eighth. The virtual keyboard selector now updates the active editor's entry duration, and successful note insertion updates the selector; the selector also offers supported sixteenth and dotted values. The authenticated browser fixture first failed on that specific check, then passed after the fix. `MidiEditorRenderer.mjs`, `MidiEditorCommands.mjs` and `VirtualMidiKeyboard.mjs` contain the production change; `scripts/midi-m1f-browser.mjs` is the focused browser regression. A minimal-window test failure caused by the new duration notification was corrected with a guarded dispatch.

The disposable authenticated editor exercised lyric entry and advancement, three verse entries, visibility, deletion and undo, melisma creation/change/removal and undo, combined drag/copy/paste/cut and undo, caret navigation to tick 1920, three sequential eighth notes, the quarter rest, save and reopen. Browser events were script-dispatched. A deterministic comparison of the saved file against the reference passed for all 25 cello note start/end/pitch triples, 3/4 division and both track ends; this is not a complete semantic comparison of tempo, programs, velocities, all lyric metadata or every user interaction. The fixture begins from generated material; the three-note phrase and lyric changes were made through the application. [Editor screenshot](artifacts/m1f/editor.png).

The separate `scripts/test-midi-m1f-publication.mjs` opens the resulting composition in the graphical HTML editor, inserts two score widgets, configures different track and verse visibility, saves, reopens, makes a nested score copy, checks the source MIDI hash, and renders a relocated Notebook using a local HTTP server. The [Letter PDF](artifacts/m1f/letter.pdf) and [A4 PDF](artifacts/m1f/a4.pdf) contain nine pages each. All pages were reviewed as contact sheets; selected pages were inspected individually at 100 dpi. They show bass clef, accidentals, double stops, ties, multiple lyric rows and the extension, but the dense chord/accidental area is crowded, eighth notes are not conventionally beamed, and full symbol-by-symbol and measure continuity acceptance was not completed. Text and headings print, although this fixture places its placeholder prose before the widgets. No new publication runtime behavior was introduced.

| Requirement | Implementation | Deterministic verification | Browser verification |
|---|---|---|---|
| Practical 12–16 measure composition | PARTIAL: test study | PARTIAL: 25 cello triples and meter | PARTIAL: generated starting material plus edited phrase |
| Green caret navigation | PARTIAL | PARTIAL: existing tests | PARTIAL: Home and Right to tick 1920 |
| Sequential note entry | PARTIAL | PARTIAL: existing tests | PASS: three eighth notes |
| Sequential rest entry | PARTIAL | PARTIAL: existing tests | PASS: selected quarter rest advances 96 ticks |
| Graphical note movement | PARTIAL | PARTIAL | PARTIAL: combined horizontal drag and undo |
| Note selection and deletion | PARTIAL | PARTIAL | PARTIAL: combined cut and undo |
| Conventional rhythmic engraving | PARTIAL | PARTIAL | PARTIAL: visual fixture |
| Rhythmic grouping | FAIL: beaming remains incomplete | NOT TESTED | PARTIAL: ungrouped eighths visible |
| Rest engraving | PARTIAL | PARTIAL | PARTIAL: print review |
| Chord and double-stop engraving | PARTIAL | PARTIAL | PARTIAL: chord displayed, dense accidentals crowded |
| Tie engraving | PARTIAL | PARTIAL | PARTIAL: ties visible, not fully audited |
| Clefs and accidentals | PARTIAL | PARTIAL | PARTIAL: bass/treble and sharps visible |
| Multiple lyric verses | PARTIAL | PARTIAL | PARTIAL: three short entries and visibility |
| Melismas | PARTIAL | PARTIAL | PARTIAL: one extension and undo |
| Combined movement | PARTIAL | PARTIAL | PARTIAL: drag and undo |
| Combined clipboard operations | PARTIAL: same open track | PARTIAL | PARTIAL: copy/cut/paste and undo |
| MIDI save and reopen | PASS | PARTIAL | PASS: save and reopen twice |
| Semantic musical preservation | PARTIAL | PARTIAL: cello notes, meter and ends checked | PARTIAL: selected lyrics and extension |
| HTML publication | PARTIAL | PARTIAL | PARTIAL: graphical insertion, save and nested copy |
| Independent widget configurations | PASS | PARTIAL | PARTIAL: two widgets with different settings |
| Standalone Notebook rendering | PARTIAL | NOT TESTED | PASS: relocated local HTTP server |
| Letter print acceptance | PARTIAL | NOT TESTED | PARTIAL: contact sheet and selected pages |
| A4 print acceptance | PARTIAL | NOT TESTED | PARTIAL: contact sheet and selected pages |
| Configured audio generation | PARTIAL | PARTIAL: existing scheduler tests | NOT TESTED on this study; prior fixture instrumented |
| Human listening | NOT TESTED | NOT TESTED | NOT TESTED |
| Independent MIDI interoperability | NOT TESTED | NOT TESTED | NOT TESTED |

The current evidence supports cautious experimentation with backups, not an unqualified readiness decision for the Christmas collection. Potential blockers to readable printing are ungrouped rhythms and crowded chords/accidentals; the full composition and persistence matrix has not been exercised sufficiently to rule out ordinary editing or save blockers. Same-open-track-only lyric clipboard limits convenience; advanced independent voices and cross-file verse mapping remain separate limitations. Human listening and external MIDI interoperability require manual acceptance. Exact procedures and artifact paths are in the reference file.

Final regression: 50 MIDI/HTML test files and six media/runtime/filesystem files passed; the dirty-source audit passed 94 files. The benchmark reported written/rest times 6.97/5.89, 2.71/3.16 and 8.15/1.13 ms for 25,000 notes; it is not a browser performance test. Syntax checks and `git diff --check` passed. Browser commands are `node scripts/test-midi-m1f.mjs` and `node scripts/test-midi-m1f-publication.mjs`, using authenticated disposable workspaces and sandboxed Chromium with local loopback.

## Lyrics Editor mouse tool

The MIDI contextual cursor menu includes a Lyrics Editor tool. Clicking a syllable places a text caret at the corresponding character; clicking an empty visible lyric row opens an entry at the nearest note onset on that track and verse. Text selection, syllable advancement, melisma controls, undo history and MIDI lyric serialization use the existing inline lyric editor. An unfinished field is committed when focus leaves it, the tool changes, the score redraws, or the file is saved. The older wrapped score presentation switches back to composition mode because it does not render lyric rows; activating the lyric tool from that presentation opens the timeline.

The focused lyric and verse unit tests pass. `NODEVISION_MIDI_BROWSER_TEST=./midi-lyrics-tool-browser.mjs node scripts/test-midi-cursor.mjs` exercised the actual contextual menu, existing and empty syllables, a second verse, tool and presentation changes, focus loss and saving in a disposable Chromium workspace. Native Chromium input additionally verified caret placement, insertion and text selection. The existing MIDI range browser regression also passed. The older `scripts/test-midi-m1c.mjs` regression did not pass: it checks asynchronous melisma dialogs synchronously; after locally awaiting those operations, it reached a failing combined note-drag assertion. That broader interaction remains unresolved. These checks do not constitute a full multitrack, multi-verse or accessibility acceptance study.

## Range clipboard destination correction

The Musical Range tool now pastes a copied interval at the start of the selected destination range, using its first staff as the base for copied track offsets. Explicit keyboard caret navigation continues to select the caret as the paste destination; the status line identifies that choice. Collision checks still reject occupied destinations without overwriting events. While the range tool is active, the interactive score displays a trailing empty measure so that a copied measure can be appended. This is presentation-only and does not add events or alter published score layouts.

Focused unit tests cover destination staff and tick, caret navigation behavior, collision handling, history, and the extra interactive measure. In authenticated disposable Chromium workspaces, native Ctrl+C and Ctrl+V copied a complete measure into a selected empty measure and the trailing measure, rejected an occupied destination, undid and redid the append, and retained it after save and reopen. Browser regressions also exercised single-staff, cross-staff and multistaff range operations. These checks are not a complete manual acceptance of every meter, clipboard implementation, or lyric/metadata combination.

## Keyboard duration, tempo, and appearance update

The keyboard now has an inner flex surface that remains flexible when the workspace tab host changes its own display style. Natural keys and octave buttons fill the remaining panel height, and accidentals retain their proportional length. Rest mode replaces the playable surface with a same-sized silent rest button. Pressed notes and rests use gold until release, with cancellation on pointer cancellation, focus loss, editor deactivation, and cleanup.

The duration strip offers standard, custom and timed entry as one selection group; dot and slur remain separate modifiers. Custom durations use the active meter's beat unit (three denominator notes in compound meters such as the dotted-quarter beat in 6/8), round only to the nearest MIDI tick, and use tied notes or consecutive authored rests. Sub-symbol tick remainders use explicitly labeled tuplets; authored rest metadata preserves their exact tick length across save, reopen, undo and range clipboard scaling. The implementation caps an exceptionally long custom duration at 10,000 notation segments. Timed entry uses the monotonic clock and the explicit score tempo at the caret, selects the nearest supported toolbar duration, resolves exact ties toward the longer value, and clamps long holds to the largest supported value. Missing explicit tempo or meter disables timed entry. Tempo edits write standard FF 51 events through undoable history and do not shift musical ticks. Format 2 and SMPTE timing remain outside the existing shared-timeline meter/tempo editing model.

Spectrum colors now blend each pitch-class fill toward a light base in lower registers, with an application setting to turn octave fading on or off. Existing custom brightness and color settings remain intact. Keyboard labels and borders retain full opacity; the score uses the same pitch-color calculation.

Verification: 54 MIDI/appearance test files passed using the browser-import test loader. Authenticated disposable Chromium checks covered the actual workspace, panel sizes from 150 to 500 pixels high and 500 to 2,200 pixels wide, mode-switch geometry, standard/custom/timed entry, 1.25- and 1.3-beat entries, one-tick tuplets, compound 6/8 beats, tempo changes and history, rest selection and serialization, save/reopen, color preferences, computer-keyboard held states, and cancellation. Native Chromium mouse and touch checks exercised held notes, held rests, gold feedback and touch cancellation. Existing composition, lyric, range clipboard, and publication browser regressions passed; the publication check included relocated standalone rendering and instrumented audio generation. No human listening or physical touchscreen acceptance was performed. Concurrent held pitches keep independent gold and audio feedback; timed releases are separate sequential note insertions and do not introduce a new chord-capture transaction.

The targeted large-score caret check retained its mounted score and did not rebuild the main toolbar while moving 1,000 times. In this headless run, synchronous median/p95 handler times were 4.6/6.7 ms with 1,000 notes and 20.2/30.7 ms with 10,000 notes. The existing caret path still constructs ordered note and inferred-rest lists, so large-score responsiveness remains a limitation; the timing metadata lookup itself is cached by history revision. The older general cursor fixture currently stops earlier on an obsolete assertion that the editor contains no select controls, which conflicts with the existing meter and layout controls. These numbers are not an FPS or physical-device measurement.

## Selected-note timing and rest deletion

Shift+Delete and Shift+Backspace remove selected notes or authored or inferred rest intervals from the active track, including separate selected intervals, while retaining events between them. An unselected chord tone remains sounding at its original duration when another tone is removed; later notes move back by the removed time. Up and Down move selected notes by one diatonic staff position, subject to the MIDI pitch range and collision checks. These shortcuts work from the score and the virtual keyboard panel. A duration button applied to a selected note, or to a same-duration chord selection, resizes it and shifts subsequent track-local notes, rests, lyrics and notation markers by the duration difference. These operations have undo and redo history; global tempo and meter and other tracks stay at their original ticks. Existing mixed and cross-track selection duration edits retain their previous non-ripple behavior. A boundary crossing another sustained note or rest, or unsupported timed MIDI metadata, can prevent the ripple edit; inferred display padding beyond the track end is not removable track time.

Verification: the MIDI tests cover separate note and rest intervals, unselected chord tones, inferred silence, lyric endpoints, other-track isolation, and history. The disposable Chromium editor test `NODEVISION_MIDI_BROWSER_TEST=./midi-ripple-duration-browser.mjs node scripts/test-midi-cursor.mjs` exercised both note and rest deletion shortcuts, octave changes from the score and keyboard panel, increasing and decreasing note durations, shifted rests and notes, undo/redo, and saving the resulting score. The existing composition-controls browser regression also passed, including native mouse and touch probes.

## Virtual keyboard vertical resize regression

Chromium inspection traced one reproducible collapsed-key path to the interaction between the resize observer and held notes. The flex ancestors correctly gave the piano region the panel's remaining height, but `renderMidiPiano` stored each key's height as pixels. While a note was sounding, the observer intentionally deferred rebuilding the keys to preserve the active pointer and audio state. A real workspace-divider drag from a 168-pixel to a 401-pixel panel therefore grew the piano's inner region from 84 to 317 pixels while the held natural key stayed 84 pixels high; the old sizing caught up only on release. The matching pre-fix capture is `artifacts/midi-keyboard-sizing/before-held-resize.png`. The previously reported screenshot's exact runtime state was not available, so this identifies the reproduced cause rather than claiming to establish its history.

The piano row, natural keys and octave buttons now use the region's full CSS height; accidental keys use 62%. Horizontal key calculations remain width-based, and a held note can keep its gold and audio state without preventing vertical resizing. In the same held-note drag, the natural key now grows with the region from 84.3 to 317.1 pixels and remains gold until release. Rest mode continues to fill the identical area.

Authenticated Chromium used the actual workspace divider and sampled intermediate drag positions. Measured panel / available inner region / natural key / accidental key heights, in pixels, were 151.7 / 67.7 / 67.7 / 42.0, 251.5 / 167.5 / 167.5 / 103.8, 400.9 / 316.9 / 316.9 / 196.5, and 600.4 / 516.4 / 516.4 / 320.2. Rest buttons matched the inner region at each size; panel bottom alignment and custom-duration state were preserved. Captures for Note and Rest modes at all four sizes and the held-note before/after comparison are in `artifacts/midi-keyboard-sizing/`. Run the geometry regression with `NODEVISION_MIDI_BROWSER_TEST=./midi-keyboard-geometry-browser.mjs node scripts/test-midi-cursor.mjs`; it saves screenshots under `/tmp/nv-midi-keyboard-sizing` unless `NODEVISION_MIDI_GEOMETRY_DIR` is set.

The 56 MIDI and appearance test files passed. Existing Chromium regressions passed for appearance and octave controls, custom and timed durations, note/rest composition, application zoom, and native mouse and touch interactions. The drag check inspects geometry during the workspace's placeholder-based resize and after release; it is not a physical-device acceptance test.


## Lyric synchronization and diatonic navigation

Structural time removal formerly applied lyric movement only to verses selected by the direct lyric editing mode. It now moves the standard lyric event and its verse marker whenever their surviving note onset moves, regardless of verse visibility or active editing mode; melisma endpoints follow the same original-timeline transformation. Direct removal of lyrics remains governed by the editing mode. Selected rest intervals are merged and removed as one history transaction, with cumulative shifts based on original ticks. The existing scope is unchanged: individual note/rest selections operate on the active track; the Musical Range tool can operate on explicitly selected tracks. Display-only padding beyond a track end is not stored MIDI time and cannot be structurally removed.

Insert → Lyrics now activates the existing contextual Lyrics tool before opening the lyric editor. Up and Down use the score's current key signature to move one diatonic staff position and are listed in Control Mappings. Because MIDI stores pitch rather than note spelling, source accidentals follow the renderer's existing sharp/flat spelling convention and the destination uses the key-signature accidental for its new letter. Text fields and other controls retain their arrow-key behavior; the operation preserves selection, auditions the resulting primary note through the existing preview, and is a single undoable edit.

The 57 MIDI and control test files passed; deterministic coverage includes hidden and inactive verses, melismas, serialization, multi-track range deletion, chord and mixed selections, MIDI pitch bounds, key signatures and accidentals, unequal selected rests, and an inferred whole silent measure. The production Chromium test `NODEVISION_MIDI_BROWSER_TEST=./midi-lyric-sync-browser.mjs node scripts/test-midi-cursor.mjs` selects two nonconsecutive unequal rests, checks both structural shortcuts and cumulative note and visible/hidden lyric ticks, validates a melisma across a measure boundary and an unaffected track, and exercises undo, redo, saving, reopening, HTML score insertion and saving, File View rendering, G-major staff movement, and Control Mappings. The `midi-lyrics-tool-browser.mjs` and `midi-ripple-duration-browser.mjs` regressions verify automatic contextual-tool activation, tool switching, input focus, staff movement, and save/history behavior. The existing HTML publication regression also passed after its sandbox assertion was updated for both the opaque executable and script-disabled passive viewer modes. The browser checks are automated; no human listening or physical-device acceptance was performed.
