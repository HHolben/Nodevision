// Nodevision/scripts/dms43-browser-acceptance.mjs
// This manual acceptance helper prepares disposable probe files and a retained, explicitly unverified checklist for a selected local instance.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cases = [
  'HTML File View: parent DOM, globals, panel API and DMS administration inaccessible',
  'PHP File View: parent DOM, globals, panel API and DMS administration inaccessible',
  'PHP editor preview: parent DOM, globals, panel API and DMS administration inaccessible',
  'SVG File View: scripts and event handlers do not run; Layers, selection and zoom work',
  'Graphical HTML editor: active content cannot execute in the application realm',
  'Select isolated basic editor: authored markup is in a no-script iframe, not the application document',
  'Isolated basic editor: type, save with its own button, reopen, and compare scripts, handlers and embedded content',
  'Isolated basic editor: toolbar Save and frame Ctrl/Cmd+S use the active revision-checked document session',
  'Isolated basic editor: edits during Save stay dirty; an uncommitted projection change is not silently saved',
  'Isolated basic editor: navigation invalidates the frame; verify committed Save is allowed only when no uncommitted projection changes remain, and disposal rejects later operations',
  'Isolated basic editor: type and delete within one existing text node; verify Save, reopen, scripts, handlers, objects, embeds and metadata',
  'Isolated basic editor: undo and redo supported typing and title edits with frame shortcuts, buttons and the desktop menu; check caret and dirty state',
  'Isolated basic editor: use the shared Layers panel to reorder ordinary siblings and object/embed placeholders, undo and redo, save and reopen; verify complete retained subtrees and selection',
  'Isolated basic editor: insert and delete the last body element, duplicate a retained object, move it between parents, undo and redo, then save and reopen',
  'Isolated basic editor: inspect canonical attributes and edit title, aria-label and alt through the shared Properties panel; verify history and safe display of authored values',
  'Isolated basic editor: set font-weight and text-align through Properties, undo and redo, save and reopen; verify existing CSS and retained content, and confirm unsupported values and overriding !important declarations are refused',
  'Isolated basic editor: attempt an invalid cyclic move and a move into an incompatible parent; confirm source, selection and history remain coherent',
  'Isolated basic editor: rebuild from canonical content, verify history targets after rebuilding, and verify failed or corrupted projections cannot overwrite committed content',
  'Isolated basic editor: after frame navigation, use Replace unavailable frame; verify committed unsaved edits and undo/redo survive, selection clears, old listeners and nodes are invalid, and pending saves or uncommitted frame edits block replacement',
  'Isolated basic editor: document replacement with rollback is not implemented; leave this case NOT_RUN until implemented, then check unsaved edits, pending saves, stale references and history invalidation',
  'Isolated basic editor: inspect browser network logs for image, stylesheet, CSS import, font, media, SVG and nested-frame requests during parsing and projection; compare saved authored resource references',
  'Controlled projection: preserve the network log, clear cache, open projection-network-probe.html in the opt-in editor and verify no __nv_projection_probe__ requests or authored script execution during opening, structural edits, undo/redo and reconstruction; compare saved source',
  'Controlled projection: register harmless frame-local autonomous and customized-built-in probe constructors where supported, rebuild, and verify no constructor runs; original names, is attribute and subtree survive save and reopen',
  'Isolated basic editor: paste single-line plain text including markup characters into one text node; verify literal text, caret, undo/redo and save/reopen',
  'Isolated basic editor: test HTML-plus-plain clipboard data, HTML-only and multiline paste, composition, paragraph breaks and cross-node edits; verify plain-only insertion or explicit refusal',
  'Isolated basic editor: edit, save and reopen a disposable document containing character-reference carriage returns and leading newlines in pre, listing and textarea elements; compare parsed values',
  'Isolated basic editor: introduce an unexpected projection change, confirm Save refuses it, and recover the last committed HTML without treating it as the visible unsynchronized edit',
  'HTML editor: object/embed placeholders are inert and save/reopen restores authored subtrees and attributes',
  'HTML editor: ordinary text edits, undo/redo and replacement preserve unaffected embedded content',
  'Graphical SVG editor: active content cannot execute in the application realm',
  'Direct Notebook HTML: cannot obtain trusted application authority',
  'Direct Notebook SVG: scripts and event handlers do not run',
  'Mock hardware request: unauthorized requests do not reach the instrumented handler',
  'Cross-context messages: unregistered, malformed and stale messages are rejected',
  'Ordinary HTML renders and interactive document controls work as intended',
  'HTML editing, selection, Layers, property editing and undo/redo work',
  'Published MIDI: runtime integrity, score, lyrics, visible/audible tracks and playback',
  'Authenticated relative image, stylesheet, font, WAV, MIDI and video resources load',
  'Nested HTML, SVG and resource references resolve without broader authority',
  'HTML and SVG save and reopen preserve authored content',
  'Unbound DMS discovery remains unavailable and no startup media prompt occurs'
];
const args = process.argv.slice(2);
const usage = 'Usage: node scripts/dms43-browser-acceptance.mjs --url http://127.0.0.1:PORT --report /absolute/path/report.json';
if (args.length === 1 && args[0] === '--help') { console.log(usage); process.exit(0); }
if (args.length !== 4 || args[0] !== '--url' || args[2] !== '--report' || !args[3].startsWith('/')) {
  console.error(usage); process.exit(2);
}
let url;
try { url = new URL(args[1]); } catch { console.error('Invalid development instance URL.'); process.exit(2); }
if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
  console.error('Choose a local development origin without credentials, path, query or fragment.'); process.exit(2);
}
const report = resolve(args[3]);
const dir = await mkdtemp(join(tmpdir(), 'nodevision-dms43-'));
try {
  const html = await readFile(new URL('../docs/fixtures/dms42-frame-probe.html.txt', import.meta.url));
  await writeFile(join(dir, 'frame-probe.html'), html, { flag: 'wx' });
  const projectionProbe = await readFile(new URL('../docs/fixtures/dms44c4-projection-network-probe.html.txt', import.meta.url));
  await writeFile(join(dir, 'projection-network-probe.html'), projectionProbe, { flag: 'wx' });
  await writeFile(join(dir, 'active-probe.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="100" onload="document.getElementById('result').textContent='FAIL: onload executed'">
<rect width="360" height="100" fill="#eee"/><text id="result" x="10" y="50">Expected: script did not execute</text>
<script>document.getElementById('result').textContent='FAIL: script executed';</script></svg>\n`, { flag: 'wx' });
  const data = { version: 1, instance: url.origin, createdAt: new Date().toISOString(), fixtureDirectory: dir,
    instructions: 'Manual observations only. Record PASS, FAIL, BLOCKED or NOT_RUN and evidence for each case. Do not activate real hardware. See docs/application-trust-boundaries.md.',
    cases: cases.map((name, index) => ({ id: index + 1, name, status: 'NOT_RUN', evidence: '' })) };
  await writeFile(report, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  console.log(`Manual checklist: ${report}\nDisposable fixture source: ${dir}\nCopy fixtures only into a disposable Notebook, record observations in the JSON report, then remove the Notebook copies and fixture directory.`);
} catch (error) {
  await rm(dir, { recursive: true, force: true });
  console.error(`Could not prepare acceptance files: ${error.message}`); process.exitCode = 1;
}
