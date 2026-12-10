// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/EPUBSession.mjs
// Save one EPUB owner's chapter snapshots against its loaded archive revision.
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { inspectFamilyTextBytes, encodeFamilyText } from './FamilyTextEncoding.mjs';
import { prepareXhtml, serializeXhtml, assertXhtmlProjection } from './EPUBXhtml.mjs';

export async function createEpubSession({ filePath, host, bytes, zip, chapters, JSZip, status }) {
  let revision = await documentRevision(bytes), disposed = false, saving = false, html, activePath = null, generation = 0;
  const text = new Map(), formats = new Map(), dirty = new Set();
  for (const chapter of chapters) {
    const entry = zip.file(chapter.path);
    if (!entry) throw Error(`EPUB chapter is missing: ${chapter.path}`);
    const chapterBytes = await entry.async('uint8array'), format = inspectFamilyTextBytes(chapterBytes);
    if (format.error) throw Error(`Cannot safely edit ${chapter.path}: ${format.error}`);
    const source = new TextDecoder().decode(chapterBytes), xhtml = chapter.isXhtml ? prepareXhtml(source) : null;
    formats.set(chapter.path, { ...format, xhtml }); text.set(chapter.path, xhtml ? xhtml.editorSource : source);
  }
  const active = () => !disposed && host.isConnected && html && window.__nvActiveHtmlEditorContext === html &&
    (!host.closest('.panel-cell') || window.activeCell === host.closest('.panel-cell')) && window.activePanel === 'GraphicalEditor' &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host));
  const publish = () => { if (active()) updateToolbarState({ fileIsDirty:dirty.size > 0 || Boolean(html.editorElement.__nvHtmlDirty) }); };
  const collect = () => {
    if (!html || !activePath) return;
    const content = html.getHTML(), format = formats.get(activePath);
    if (format.xhtml) format.xhtml.original = prepareXhtml(serializeXhtml(content, format.xhtml.declaration)).original;
    text.set(activePath, content);
    if (html.editorElement.__nvHtmlDirty) dirty.add(activePath);
  };
  const setChapter = path => { activePath = path; generation++; };
  const save = async (target = filePath) => {
    if (!active() || saving) return false;
    collect();
    if (!dirty.size && !html.editorElement.__nvHtmlDirty && sameDocumentPath(target, filePath)) return true;
    saving = true;
    try {
      const capturedPath = activePath, capturedGeneration = generation, capturedRevision = html.revision;
      const snapshot = new Map(text), pending = new Set(dirty), entries = Object.values(zip.files).slice();
      const encoded = new Map([...pending].map(path => { const format = formats.get(path);
        const content = format.xhtml ? serializeXhtml(snapshot.get(path), format.xhtml.declaration) : snapshot.get(path);
        return [path, encodeFamilyText(content, format).bytes];
      }));
      const archive = new JSZip();
      archive.comment = zip.comment;
      archive.file('mimetype', 'application/epub+zip', { compression:'STORE' });
      for (const entry of entries) {
        if (entry.name === 'mimetype') continue;
        const content = entry.dir ? null : pending.has(entry.name) ? encoded.get(entry.name) : await entry.async('uint8array');
        archive.file(entry.name, content, { dir:entry.dir, date:entry.date, comment:entry.comment, unixPermissions:entry.unixPermissions, dosPermissions:entry.dosPermissions });
      }
      const output = await archive.generateAsync({ type:'uint8array', compression:'DEFLATE', compressionOptions:{level:6} });
      if (output.byteLength > 50 * 1024 * 1024) throw Error('Edited EPUB archive exceeds the 50 MB limit.');
      const nextRevision = await documentRevision(output);
      if (!active()) return false;
      let binary = ''; for (let i=0; i<output.length; i+=8192) binary += String.fromCharCode(...output.subarray(i,i+8192));
      const same = sameDocumentPath(target, filePath);
      const result = await saveDocumentRevision({ path:target, ...(same ? { sourcePath:filePath } : {}), content:btoa(binary), encoding:'base64', mimeType:'application/epub+zip' }, same ? revision : null, { onReload:createGraphicalReload(filePath, () => host) });
      if (result.savedCopy || result.reloaded || result.notSaved || !same) return false;
      revision = nextRevision;
      for (const path of pending) zip.file(path, encoded.get(path));
      if (disposed) return false;
      for (const path of pending) if (text.get(path) === snapshot.get(path)) dirty.delete(path);
      if (generation === capturedGeneration && activePath === capturedPath && html.revision === capturedRevision) html.editorElement.__nvHtmlDirty = false;
      else if (activePath === capturedPath) dirty.add(activePath);
      const clean = dirty.size === 0 && !html.editorElement.__nvHtmlDirty;
      if (clean) status('EPUB saved');
      publish(); return clean;
    } finally { saving = false; }
  };
  return {
    text, dirty, collect, setChapter, save, noteViewReset() { generation++; },
    validateProjection(path, rendered) { const xhtml = formats.get(path)?.xhtml; if (xhtml) assertXhtmlProjection(xhtml.original, rendered); },
    attach(context) { html = context; },
    isActive:active, getZip:() => zip,
    isDirty:() => dirty.size > 0 || Boolean(html?.editorElement.__nvHtmlDirty),
    publish,
    destroy() { disposed = true; },
  };
}
