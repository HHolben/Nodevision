# MIDI interval validation

Before this change, `editMidiNotes` compared each proposed note with every canonical note. History recorded and replayed constraints with another full-note scan for each affected note. Insertion also scanned all notes, scanned track events for the end marker and greatest event order, and membership checks searched the note array. For a group of m notes in a document of n notes these paths could take O(mn), even with no conflicts.

`MidiIntervalIndex.mjs` keeps AVL trees partitioned by track object, MIDI channel and pitch. Each tree is ordered by start tick and stable note ID and augmented with its subtree's maximum end tick. Queries use half-open intervals and prune subtrees whose maximum end cannot overlap. Building the index takes O(n log n), an insertion or removal O(log n), and an overlap query visits only candidate tree paths and reported overlaps (a conservative bound is O((k+1) log n) for k results). Dense overlapping intervals can still return many results. A note identity set and cached end-of-track and next-order values eliminate the other repeated scans. The events remain authoritative; observed event-field changes update the derived index. Group validation uses a temporary tree for all proposed states and excludes their old states, so simultaneous swaps are evaluated atomically. History uses the same indexed projection and retains its recorded pre-existing conflict sets and expected-state checks.

## Measurements

Run `node scripts/benchmark-midi-index.mjs`. The fixture is one track of sequential 24-tick notes with 24-tick gaps and 12 pitches; all sizes include the index. Values below are milliseconds from one local Node run, not browser frame timings. Parse includes index construction. Index build separately constructs a second tree over the already parsed notes. The scan comparison uses plain event-like objects and the prior full-collection predicate; it is not a full before-version editor benchmark. Query and operation columns are averages of repeated calls; insert/delete are separate averages, and undo/redo here replay ten-note edits. Startup, JIT and GC create noise, especially for small sizes.

| Notes | Parse | Index build | Scan query | Indexed query | Pitch | Duration | 10-note edit | Undo | Redo | Insert | Delete |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1.276 | 0.184 | 0.00310 | 0.00062 | 0.02201 | 0.01163 | 0.07434 | 0.05615 | 0.06953 | 0.01390 | 0.00752 |
| 1,000 | 5.105 | 0.644 | 0.01544 | 0.00015 | 0.03433 | 0.01702 | 0.11117 | 0.07335 | 0.08102 | 0.00625 | 0.01516 |
| 10,000 | 44.755 | 7.145 | 0.11182 | 0.00017 | 0.01174 | 0.00968 | 0.29235 | 0.15009 | 0.14427 | 0.00863 | 0.00639 |
| 50,000 | 114.679 | 40.252 | 1.25022 | 0.00019 | 0.01354 | 0.00949 | 0.08375 | 0.10044 | 0.14270 | 0.01297 | 0.00977 |

These measurements show scaling for this sparse fixture only; they do not establish worst-case latency or performance for dense, heavily overlapping MIDI. Each changed field currently updates the tree separately, and the event proxies and tree use additional memory. Parsing and index construction remain proportional to total file size; serialization still scans and sorts modified track events. `rebuildScoreView` still scans and sorts notes despite the 128-entry display cap. VexFlow rendering is unchanged, and graphical virtualization remains separate work.

Run `node --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.test.mjs` for regression tests, and `node scripts/test-midi-browser.mjs` for the headless Chromium integration check (requires permission to bind a loopback server). The latter stubs toolbar and save endpoints and is not an end-to-end server or tab-switching test.
