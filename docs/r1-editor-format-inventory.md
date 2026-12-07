# R1 registered graphical editor inventory

Generated from `ApplicationSystem/public/PanelInstances/ModuleMap.csv`. Registration does not establish that a format is writable, supports Save As, or uses the shared persistence route. Formats not explicitly verified have no R1 production acceptance claim. Virtual World is an HTML workflow and is tracked separately. User-defined mappings can differ.

| Graphical editor module | Registered extensions | R1 evidence / gap |
| --- | --- | --- |
| ArduinoBlocksEditor.mjs | `ino` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| BinaryFamilyEditor.mjs | `bam`, `bdf`, `bin`, `blend`, `bz2`, `dae`, `db`, `dcm`, `dem`, `der`, `dgn`, `dwg`, `ecg`, `edf`, `elf`, `fbx`, `fnt`, `gpkg`, `gz`, `hdf5`, `jar`, `kra`, `laz`, `mhd`, `mobi`, `nc`, `netcdf`, `nii.gz`, `ocrd.zip`, `ora`, `otf`, `parquet`, `pcf`, `pfa`, `pfb`, `raw`, `rds`, `sav`, `sf2`, `sfd`, `shp`, `sqlite`, `tar`, `tgz`, `wlf`, `woff`, `woff2`, `xz`, `zip` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| CSVeditor.mjs | `csv`, `tsv` | Production browser: conflict/copy/reload; **NOT IMPLEMENTED**: remaining acceptance matrix |
| CircuitEditor.mjs | `cir`, `nvcircuit.json`, `sp`, `spi` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| DocumentFamilyEditor.mjs | `ly`, `mei.xml`, `musicxml`, `odp`, `ods`, `odt`, `pgn`, `xls`, `xlsx` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| EPUBeditor.mjs | `epub` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| FontEditor.mjs | `tff`, `ttf` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| GIFeditor.mjs | `gif` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| GLBeditor.mjs | `glb` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| GOXeditor.mjs | `gox` | Authenticated production browser: toolbar and shortcut saves, reopen, dirty state, Save As collision/copy, failed save, concurrent edit and external conflict; 239 additional simulated-persistence checks. **NOT IMPLEMENTED**: actual pointer edit and complete lifecycle matrix |
| GeoFamilyEditor.mjs | `geojson`, `gpx`, `grib`, `kml`, `kmz`, `nmea`, `shp`, `terrain.json` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| GerberFamilyEditor.mjs | `drl`, `gbr`, `gtl` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| HTMLeditor.mjs | `htm`, `html` | Production-browser Full/Isolated coverage; **NOT IMPLEMENTED**: remaining acceptance matrix |
| JSONFamilyEditor.mjs | `avro`, `avsc`, `fhir`, `har`, `hypothesis.json`, `iiif.json`, `json`, `jsonl`, `jsonld`, `ndjson` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| LaTeXeditor.mjs | `latex`, `tex` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| MDeditor.mjs | `markdown`, `md` | Production browser: conflict and copy; **NOT IMPLEMENTED**: remaining acceptance matrix |
| MIDIeditor.mjs | `mid`, `midi` | Production browser: workspace, toolbar/shortcut save, conflict and copy exercised; **NOT IMPLEMENTED**: remaining acceptance matrix |
| MTLeditor.mjs | `mtl` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| MediaFamilyEditor.mjs | `bmp`, `exr`, `psd`, `tif`, `tiff`, `webp`, `xcf` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| ModelFamilyEditor.mjs | `3mf`, `amf`, `bullet`, `bvh`, `dxf`, `gcode`, `gltf`, `h5`, `ifc`, `las`, `mol`, `obj`, `pdb`, `ply`, `sdf`, `sdf`, `step`, `tscn`, `vtk`, `vtp` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| NBTEditor.mjs | `nbt` | Authenticated graphical/source conflict, copy, reload and gzip reopen exercised; **NOT IMPLEMENTED**: remaining acceptance matrix |
| NVMAPeditor.mjs | `nvmap` | Production browser: 37 checks including remapped Save and real persistence; **NOT IMPLEMENTED**: remaining acceptance matrix |
| PDFeditor.mjs | `pdf` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| PHPeditor.mjs | `php` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| PNGeditor.mjs | `ico`, `jpeg`, `jpg`, `png` | PNG/JPEG save/reopen; **NOT IMPLEMENTED**: remaining cases |
| SCADeditor.mjs | `scad`, `scad` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| STLeditor.mjs | `stl` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| SVGeditor.mjs | `svg` | Production browser: conflict, copy, failure and metadata; **NOT IMPLEMENTED**: remaining acceptance matrix |
| SessionEditor.mjs | `nodevisionsession` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| SoundFamilyEditor.mjs | `aiff`, `flac`, `mp3`, `ogg`, `opus`, `wav` | WAV authenticated browser and worker PCM tests cover specific cases; **NOT IMPLEMENTED**: remaining acceptance matrix |
| TDEditor.mjs | `td.json` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| TextFamilyEditor.mjs | `(default)`, `abc`, `adoc`, `afm`, `ann`, `asc`, `bat`, `bed`, `bib`, `brd`, `c`, `cfg`, `cha`, `ckin`, `cmake`, `conllu`, `coq`, `cpp`, `crt`, `css`, `cti`, `dat`, `dsn`, `dtd`, `excellon`, `fa`, `fasta`, `fastq`, `flextext`, `fountain`, `gff`, `go`, `gtf`, `h`, `hex`, `hl7`, `http`, `ics`, `iges`, `ini`, `inp`, `io`, `java`, `jdx`, `kern`, `key`, `kicad_pcb`, `kicad_sch`, `lammps`, `lean`, `log`, `mesh`, `mjs`, `nt`, `ops`, `org`, `owl`, `pem`, `pl`, `prolog`, `ps1`, `py`, `rdf`, `ris`, `rng`, `rs`, `rst`, `s`, `sam`, `sch`, `scss`, `sfm`, `sh`, `sif`, `sql`, `srec`, `srt`, `sv`, `textgrid`, `toml`, `trs`, `ttl`, `txt`, `unv`, `v`, `vcd`, `vcf`, `vhd`, `vhdl`, `vtt`, `xsd`, `xsl`, `xslt`, `xyz`, `yaml`, `yml` | **PASS** for the named `.txt` real-worker toolbar/shortcut, reopen, injected-failure and pending-edit cases. Other formats, `.ics` delegation, multi-owner operation and actual disposal remain unverified. |
| USDeditor.mjs | `usd`, `usda`, `usdc` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| VideoFamilyEditor.mjs | `avi`, `mkv`, `mov`, `mp4`, `ogv`, `webm` | **NOT IMPLEMENTED**: acceptance coverage; editability and operation applicability unverified |
| XMLFamilyEditor.mjs | `alto`, `atom`, `ccd`, `cda`, `cof`, `eaf`, `fb2`, `foxml`, `graphml`, `isoxml`, `landxml`, `lift`, `mets.xml`, `mods.xml`, `ncx`, `opf`, `rss`, `scxml`, `tei.xml`, `xigt.xml`, `xml`, `xmp` | **PASS** for the named `.xml` real-worker toolbar/shortcut, reopen, invalid XML, injected-failure and pending-edit cases. Other formats, multi-owner operation and actual disposal remain unverified. |

Code/source editor mappings and user overrides require separate inventory; this table covers the built-in graphical registry only.

## Coverage interpretation

The table records individual demonstrated workflows, not a pass for a format's complete acceptance matrix. For each editor, creation, edit/dirty publication, toolbar and configured shortcut saves, replacement, copy, reopen, failure recovery, conflicts, switching and disposal remain **NOT IMPLEMENTED** unless explicitly supported by the named test. The source, SVG, CSV, Markdown and NBT conflict fixture shares the same conditional save service where applicable; it does not establish coverage of every operation or every extension. PNG and JPEG have distinct encoders, and WAV has independent PCM verification. Applicability for other registered family formats remains unverified; no operation is marked NOT APPLICABLE merely because its test is missing.

Save mapping now persists in the browser profile and is exercised through reload, server restart and restoration. GOX and terrain use the shared route; HTML Properties retains an intentional contextual destination. See `r1-command-routing-audit.md` for the scoped command audit and unverified cases.


## Acceptance dimensions and status

The following matrix records evidence rather than certifying whole formats. P means PASS for the particular documented case; N means NOT IMPLEMENTED acceptance coverage; B means BLOCKED by an unavailable host; NA means NOT APPLICABLE only when established. No blanket FAIL or NA is inferred from absent tests. A successful synthetic or simulated fixture is labeled separately.

| Editor / representative cases | Open, render, edit | Create | Dirty | Toolbar Save / configured shortcut | Replace / reopen | Save As or conflict copy | Failure / conflict | Concurrent edits | Switching / disposal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HTML Full and Isolated | P | N | P | P / P (browser fixture) | P | N | P (injected failure and conflict) | P (focused delayed cases) | P (covered mode and tab cases); N exhaustive |
| MIDI | P | N | P | P / P (browser fixture) | P | P (conflict copy) | P (focused cases) | P (component revision test) | N exhaustive |
| Source (Monaco) | P | N | N | N / P (trusted configured shortcut) | P (shortcut write) | P (conflict copy) | P (conflict) / N (failure) | N | N |
| SVG, CSV, Markdown | P | N | N | N / N | P (conflict fixture) | P (conflict copy) | P (conflict; SVG failure) | N | N |
| PNG, JPEG | P | N | N | P / N | P | N | N | N | N |
| Graphical NBT | P | N | N | N / N | P (gzip reopen) | P (conflict copy) | P (conflict) / N (failure) | N | N |
| WAV | P | N | N | P / N | P (authenticated production fixture) | N | N | N | N |
| GOX | P (production; edit invoked through editor API) | N | P | P / P (synthetic event) | P (real worker) | P (unique copy and existing-destination rejection) | P (injected failure and real conflict) | P (held real write) | P (detachment disposal); N exhaustive |
| NVMAP terrain | P | P | P | N / P (runtime override) | P (real persistence) | P (Save As retarget) | N | N | P (two documents); N exhaustive |
| Text family `.txt`, XML family `.xml` | P (synthetic input) | N | P | P / P (synthetic shortcut) | P (real worker) | N | P (injected response) / N (conflict) | P (held save) | N (host detachment only) |
| Other registered families above | N | N | N | N / N | N | N | N | N | N |
| Reported installation / enforcing SELinux | B | B | B | B | B | B | B | B | B |

The Monaco source editor can be selected independently of the graphical extension registry and is the common source path exercised for a `.txt` fixture; this does not prove that every syntax or encoding is handled identically. User-selected editor overrides and serialization for other encodings remain N. The two extensional entries for `shp` and duplicate `scad`/`sdf` registrations require loader-specific precedence verification before claiming all aliases are equivalent.


## Serialization and routing traces

These traces identify the covered representative implementation, not all formats or all operations. Unlisted graphical families above have **NOT IMPLEMENTED** serialization/persistence/command traces until their actual editability and code paths are checked; registration is not proof of support.

| Implementation | Serialization and persistence | Save command / known limits |
| --- | --- | --- |
| GOX | `GoxCodec` encodes binary voxel layers and `GoxPanel` submits a revision-conditional base64 save. | Toolbar and configured shared Save route to the active GOX API. Unique Save As retargets; existing destinations use the conflict path. The real worker test edits through the API. |
| HTML Full and Isolated | HTML editor context serializes document HTML and uses revision-aware save; Isolated keeps a canonical document separately from its sandboxed frame. | Shared toolbar/shortcut and frame forwarding are tested in named cases; Properties intentionally has its own destination. |
| MIDI | MIDI document serializer produces standard binary and `MidiEditorSave` captures history and disk revisions. | Shared toolbar and shortcut call the MIDI save bridge; focused conflict/copy and concurrent-edit cases are covered. |
| Monaco source | The source buffer and its encoding/BOM use `SaveSourceDocument` and conditional persistence. | Shared Save is captured before Monaco's local key handling; the configured shortcut is tested with trusted DevTools events. |
| WAV | WAV recording document produces PCM bytes; production save uses revision-aware persistence and independent decode checks. | Editor-specific save and failure tests pass; complete toolbar and shortcut acceptance is not established. |
| PNG/JPEG | Raster canvas uses format-specific encoding and the shared save route. | Toolbar and reopen cases are covered; complete failure, shortcut and Save As acceptance remains open. |
| SVG, CSV, Markdown, NBT | Editor-specific serialization uses the conditional save service in the named conflict fixtures. NBT also has compressed-binary reopen coverage. | Conflict and copy paths have partial coverage; full toolbar, shortcut and disposal coverage remains open. |
| NVMAP | Terrain editor persists its map and assets through its dedicated persistence code and real save service. | Runtime-remapped shared Save and Save As are covered; complete conflict and toolbar UI coverage remains open. |

### Additional family-editor source traces

These are source inspections, not production acceptance results. `FamilyEditorCommon.mjs` posts UTF-8 text or base64 bytes to `/api/save` without including an expected revision. Its consumers below install global save hooks; active-owner isolation, dirty publication, failure recovery and external-change handling require separate browser verification. The shared helper does not make the different editor implementations equivalent.

| Implementation | Inspected edit and serialization path | Command and outstanding acceptance |
| --- | --- | --- |
| Text family, excluding `.ics` | Textarea content is sent as UTF-8 through `saveText`. `.ics` delegates to a separate calendar editor and cannot be grouped with the textarea. | Installs `getEditorMarkdown` and `saveMDFile`; `.txt` toolbar, shortcut, dirty, reopen, injected failure and delayed-save cases pass. Conflict, other formats and disposal remain unverified. |
| XML family | Textarea is validated as XML, then sent as UTF-8 through `saveText`. | Installs the Markdown-compatible hooks; `.xml` toolbar, shortcut, dirty, reopen, invalid input, injected failure and delayed-save cases pass. Conflicts, other formats and disposal remain unverified. |
| Document family | Selected text extensions use a UTF-8 textarea; other files expose binary replacement upload. | Text uses `saveMDFile`; replacement uses `saveWYSIWYGFile` and `saveBase64`. Both branches and their ownership remain unverified. |
| Geographic family | Supported text branches use UTF-8; GeoJSON is parsed before saving. Other branches expose a replacement upload serialized as base64. | Text and replacement install different global hooks; format-specific validation and production acceptance remain unverified. |
| Binary family | The inline hex view is read-only; a file upload supplies base64 replacement bytes. | `saveWYSIWYGFile` writes the replacement. This is replacement editing, not an inline hex editor; production acceptance remains unverified. |
| Media and video families | Their inspected save hooks write an uploaded replacement as base64. | Both expose `saveWYSIWYGFile`; playback, replacement, toolbar, shortcut and disposal behavior remain unverified. |

Additional registered editors still need equivalent per-implementation source and production traces. In particular, this inspection does not establish correct owner selection between simultaneously open family editors or safe concurrent writes.

## Document-integrity development queue (2026-12-05)

This queue supersedes the older text/XML unconditional-write observations above. Each row describes the named branch only; it does not certify every extension or operation. All identified `/api/save` requests use the shared persistence service, which supplies atomic replacement and metadata handling when the real worker is used. Those properties do **not** make a request revision-conditional. `expectedSha256` equal to the loaded byte digest protects an ordinary replacement; `null` requires an absent destination. An omitted precondition permits replacement and is not equivalent.

| Editor or branch | Current trace and verification | Remaining queue |
| --- | --- | --- |
| Text family (except delegated ICS) and XML family | Loaded response bytes are hashed; the owning `FamilyTextSession` submits a conditional UTF-8 save. Authenticated real-worker cases cover `.txt` and `.xml`, toolbar/shortcut, failed save, later edits, lost response, stale external writer, copy, simultaneous same-file tabs, inactive ownership and disposal. | Other encodings/extensions, create/Save As UI, multi-panel and wider lifecycle coverage remain unverified. |
| Document family text (`.pgn`) and geographic text (`.geojson`) | The same per-host session hashes loaded bytes and conditionally saves; the production cases cover toolbar/shortcut, reopen and stale external write/copy. GeoJSON validation remains editor-specific. | Other extensions, simultaneous owners, failures, pending edits, and disposal for these implementations remain unverified. Document-family text mode still installs a separate replacement-upload hook using `saveBase64`; its invocation and integrity are **unverified**. |
| Binary family (`.bin`); document binary (`.odt`); geographic binary (`.kmz`) | `FamilyBinarySession` hashes the loaded bytes and submits conditional base64 saves. The `.bin` production case covers toolbar/shortcut, failure, pending selection, reopen, stale conflict/copy and mode preservation. The `.odt` and `.kmz` fixtures use arbitrary bytes and cover stale replacement/copy only; they are not format-validity tests. | Valid-format serialization, creation, other extensions, simultaneous owners, full disposal, and document/geographic binary toolbar and failure cases remain open. |
| WAV and GOX | Separate authenticated real-worker fixtures cover stale conflict and copy. WAV also covers explicit overwrite, ACL/mode/xattr preservation and independent PCM decoding; GOX has its own real-worker case. Other fixtures intentionally simulate persistence. | Physical input, genuine installed hosts and full UI/format coverage remain separate. |
| Arduino blocks, circuit, delegated ICS, Gerber, JSON family, LaTeX, model family, sound-family non-WAV paths, Thing Description, USD, media and video families | Inspected save calls use `FamilyEditorCommon.saveText` or `saveBase64`, which POST to `/api/save` without `expectedSha256`; ordinary replacement is therefore **not protected by a loaded revision** on those paths. Some branches may intentionally create a new file or represent separate destinations; classify each before changing it. | **P1 OPEN:** add session-owned loaded revisions and conditional writes for ordinary replacements; preserve explicit creation/copy semantics, then exercise real-worker conflict, dirty state, ownership, serialization and disposal per implementation. |
| MTL, EPUB, GIF, STL and `UniversalFileEditor` | Inspected direct `/api/save` payloads omit `expectedSha256` in their ordinary save helpers. Their serializers and ownership differ; a passing family-text fixture does not cover them. | **P1 OPEN:** reproduce and correct each replacement path, retain format-specific serialization and save/copy semantics, and verify independent sessions. Some existing modules exceed the project line limit and need safe decomposition when modified. |
| HTML, source, SVG, CSV, Markdown, NBT, raster, MIDI, terrain and other registered implementations | See the existing per-editor rows, production fixtures and command audit. Some covered paths use revision-aware saves, but no blanket claim is made for all variants. | Complete operation-by-operation acceptance and investigate every remaining direct or indirect write route, including PHP, SCAD, GLB, font, PDF, session and editor-specific exports. |

The list above is an explicit queue, not a completed per-path audit. In particular, initial revision acquisition, all menu/Save As routes, lifecycle behavior and applicability for the remaining registrations have not been established. Do not use a generic latest-disk hash at save time as a substitute for the editor's loaded revision.

### Continuation: replacement and equation editors

This section supersedes the media, video and LaTeX entries in the queue above. Media and video replacement uploads use `FamilyBinarySession`, which binds the loaded bytes to the owning editor and rejects a stale replacement. The LaTeX equation editor uses `FamilyTextSession`; its input, preview and action callback are instance-owned rather than shared module variables. Its missing-file case uses an absent-destination precondition, which has not been separately exercised. A production-worker browser fixture invokes these three editor modules directly on synthetic `.bin` fixtures: it verifies dirty publication, real external conflict, conflict copy and rejected commands after disposal; the equation case additionally saves text and reads the persisted content. These cases do not establish registry selection for all extensions, physical shortcuts, simultaneous instances, format validity, or all failure/pending-save operations for these implementations. The existing binary and text sessions have broader representative pending/failure and ownership coverage in the same fixture.

The other P1 rows above remain open, including Arduino, circuit, calendar, Gerber, JSON, model, sound non-WAV, Thing Description, USD, MTL, EPUB, GIF, STL and universal-editor paths. The editor matrix is not complete.

### Document replacement continuation

This section supersedes the document-family text replacement warning above. Text-mode document uploads share the same owner and loaded revision as the textarea. A selected replacement is staged without discarding the text buffer, can be cancelled, and requires confirmation if text is already dirty. The real-worker `.pgn` fixture verifies conflict/copy, two-tab ownership and disposal, failed and held saves, a later selection, cancellation during an in-flight save, toolbar/shortcut routing, exact non-UTF-8 bytes, and empty files. It also verifies that a repeat clean save does not re-encode the uploaded bytes and that an inactive save completion does not change the active owner's word count or dirty state. These are synthetic uploads and key events, not a complete format or physical-input matrix. The shared binary session now distinguishes an empty selected replacement from no selection; `.bin` save, repeat save and reopen are covered. Other document variants and the remaining P1 paths still require their own acceptance.

### Shared text byte preservation

The shared text session now retains a UTF-8 BOM and uniform LF, CRLF or CR line endings on edits and conflict copies. A clean repeat save does not rewrite uploaded bytes. It rejects serialization of invalid UTF-8, NUL, mixed line endings and XML declarations of non-UTF-8 encodings, warns the user and retains the dirty buffer. A real-worker fixture covers BOM/CRLF edits, a second save, conflict and copy, invalid UTF-8 and mixed endings; component tests also exercise the other named cases. Undeclared legacy encodings that happen to be valid UTF-8 cannot always be identified. This is not a general encoding or registered-format acceptance result.

### USD continuation

This supersedes the USD unconditional-write entry in the queue above. USD source and binary replacement now use the shared owner-bound text and binary sessions. A direct-module fixture using synthetic `.bin` files and the real worker covers text dirty state, an injected failure, an edit during a held save, subsequent persisted content, conflict/copy and disposal; binary replacement covers dirty state, conflict/copy and disposal. These do not establish registry selection, valid USD serialization, actual rendering correctness, simultaneous USD owners or physical shortcuts. The remaining P1 queue is still open.

### Gerber continuation

This supersedes the Gerber unconditional-write entry in the queue above. The source editor and its internal Save button now use the shared owner-bound text session and loaded revision. A direct-module real-worker fixture with synthetic board source covers dirty state, internal Save, injected failure, an edit during a held save, subsequent persisted content, external conflict/copy and disposal. It does not establish format-validity acceptance, registry selection, simultaneous Gerber owners, the complete toolbar/shortcut matrix or physical input. The other P1 paths remain open.

### Further audit notes

The Thing Description editor stores its document in a module-wide `currentTd`, installs an unconditional text save hook and substitutes a template after a read or parse failure. Its migration must give each editor its own document state and distinguish a failed load from an intentional new document before allowing replacement. The model editor also saves OBJ material sidecars through a separate unconditional helper; protecting only its main text or binary document would leave those associated writes unprotected. These are source observations, not passing acceptance tests.

### Non-WAV sound continuation

This supersedes the non-WAV sound unconditional-write entry in the queue above. Uploaded replacements and automatically saved recordings use the shared loaded-revision binary session. An isolated authenticated production-worker fixture with synthetic `.bin` inputs and a simulated microphone covers dirty state, failed save, later selection during a held save, a zero-byte save cleared while in flight, conflict/copy, disposal, recording conflict/copy and simulated track release. Save As rejects an unvalidated replacement for a WAV destination. A conflicting recording remains staged and its status says it was captured but not saved. The existing WAV production browser regression also passes; WAV retains its separate recording implementation. These tests do not establish physical microphone acquisition, valid audio encodings, registry selection for all extensions, simultaneous sound owners, or complete toolbar and lifecycle coverage.

### Thing Description continuation

This supersedes the Thing Description warning in the queue and further audit notes above. Each registered `.td.json` editor now owns its document state and the loaded revision. The session conditionally saves its collected form or raw JSON, preserves later edits during a pending write, and creates a missing file only if the destination is still absent. A malformed file or non-404 read error does not install a replacement save; the template action asks before discarding dirty work. The authenticated real-worker fixture passes 25 named checks for registry selection, toolbar and synthetic shortcut, persisted content, dirty state, injected failure, pending and invalid edits, conflict/copy, simultaneous owners and disposal, malformed/read failures, creation and a creation race. Physical input and exhaustive schema/format and lifecycle coverage remain open. Other identified P1 editor paths remain open.

The JSON graphical editor still uses an unconditional `saveText` after serializing its graph state. Its source pane separately tracks unapplied edits, its toolbar updates are not scoped to an active instance, and its cleanup unconditionally clears a global save hook. A correct migration must preserve invalid source buffers and later edits while isolating toolbar, metadata, save and cleanup ownership; the shared Thing Description fixture does not cover these paths.

### JSON graphical editor continuation

This supersedes the JSON unconditional-write warning above. The registered `.json` editor now uses a per-owner text session and loaded revision for graph, metadata, source and internal Save actions. Unapplied source is saved only after successful JSON parsing; invalid and empty source remain in the editor, including edits made during a pending save. Toolbar, metadata, save and cleanup hooks are scoped to the active owner. The authenticated production-worker fixture passes 22 checks covering registration, toolbar and synthetic shortcut, persisted content, dirty publication, invalid input, failed and pending writes, stale conflict and copy, graph and metadata edits, two owners, disposal and malformed input. It does not qualify every JSON-derived registration, actual physical input or exhaustive lifecycle and format behavior. Other P1 paths remain open.

### MTL continuation

This supersedes the MTL unconditional-write entry above. The registered `.mtl` editor now uses an owner-bound loaded revision for raw and material-form saves, including its internal Save control. It retains later raw edits during an in-flight write and blocks save-hook installation when loading fails. The authenticated production-worker fixture passes 19 checks covering the registered editor, toolbar and synthetic shortcut, persisted raw and form content, dirty state, failed and pending writes, stale conflict/copy, internal Save, two owners and disposal. Complete MTL parser/serializer, physical input and broader lifecycle coverage remain open. OBJ material-sidecar writes are a distinct unresolved path.

### Universal editor continuation

This supersedes the universal-editor unconditional-write entry above. Its text and replacement modes now use the corresponding owner-bound loaded-revision sessions; obsolete unconditional save helpers were removed. Twenty-seven authenticated production-worker checks invoke the module directly and cover text and binary toolbar/synthetic shortcut, dirty state, failed and pending saves, conflict/copy, zero-byte replacement, two text owners and disposal. The module was not found in the current graphical-editor registry; these synthetic direct-module checks do not establish registry selection, all formats, binary multi-owner behavior, physical input or comprehensive lifecycle coverage. Remaining P1 paths stay open.

Repository-wide source search found no production import, registry mapping, or fallback reference to `UniversalFileEditor`; it appears unused by the current application and is retained as a callable module, rather than classified as a proven development-only or obsolete component. The direct production-worker fixture now passes 31 checks, including two binary owners, inactive Save rejection, stale conflict retention and closure without clearing the active binary Save hook. This does not establish any registered-workspace route to the module.

### EPUB archive investigation

`ModuleMap.csv` registers `EPUBeditor.mjs` for `.epub`. A browser reproduction found that its default JSZip import fails because the vendored bundle does not export a default. In an isolated checkout only, loading the existing bundle through the application's AMD loader exposed a second failure: the virtual chapter fetch interceptor rejects the HTML editor's fetch options. After correcting both solely in that checkout, a representative two-chapter archive opened. Its nested HTML editor subsequently reclaimed the global Save hook for the virtual chapter path, while selecting another chapter exposed the EPUB archive hook; a real-worker external archive replacement followed by that captured hook overwrote the external bytes. These are confirmed open defects, not a completed EPUB migration. The complete archive must be the revision boundary; chapter identity, active-owner routing, ZIP resource preservation, pending edits, metadata, conflict/copy/overwrite, Save As, independent chapter sessions and disposal require a coordinated implementation and acceptance. The experimental import/fetch changes have not been integrated.

### Editor-facing revision contract

`saveDocumentRevision` now rejects an absent or malformed revision before issuing a request, accepts a lowercase SHA-256 for conditional replacement, and uses explicit `null` for absent-destination creation. Focused tests also verify that explicitly confirmed conflict replacement uses the newly observed disk revision rather than an unconditional write. Existing `/api/save` and the production worker still accept omitted `expectedSha256` for legacy and non-editor operations; therefore this helper-level guard does not prevent an editor from bypassing the helper. Remaining direct writers must be inventoried and migrated before the application can claim all replacements are protected.

### Shared family Save As correction

The family text and binary sessions previously sent the original `sourcePath` to a different Save As destination; the server rejected that mismatched path. They now omit `sourcePath` only for a distinct, absent-destination conditional save, retaining the original path guard for ordinary replacement. Four additional direct Universal real-worker checks verify text and binary copies, retained original dirty state, and refusal to overwrite existing destinations. The Universal fixture now has 35 named checks; registry status remains as described above.
