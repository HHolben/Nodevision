// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/EPUBeditor.mjs
// Edit EPUB chapters through an archive-owned revision and HTML editor session.
import { renderEditor as renderHTMLEditor } from './HTMLeditor.mjs';
import { fetchArrayBuffer } from './FamilyEditorCommon.mjs';
import { openEpubArchive } from './EPUBArchive.mjs';
import { createEpubSession } from './EPUBSession.mjs';

export async function renderEditor(filePath, container) {
  if (!container) throw Error('Container required');
  container.innerHTML = '';
  const wrapper = document.createElement('div'); wrapper.style.cssText = 'display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;';
  const top = document.createElement('div'); top.style.cssText = 'display:flex;gap:8px;padding:8px;border-bottom:1px solid #d7d7d7;background:#f5f5f5;font:12px monospace;';
  const title = document.createElement('div'); title.textContent = `EPUB Editor (HTML engine) — ${filePath}`;
  const status = document.createElement('div'); status.style.marginLeft = 'auto'; status.textContent = 'Loading EPUB...'; top.append(title, status);
  const body = document.createElement('div'); body.style.cssText = 'display:flex;flex:1;min-height:0;overflow:hidden;';
  const sidebar = document.createElement('div'); sidebar.style.cssText = 'width:280px;min-width:220px;max-width:340px;border-right:1px solid #ddd;background:#fafafa;overflow:auto;padding:8px;box-sizing:border-box;';
  const editorHost = document.createElement('div'); editorHost.style.cssText = 'flex:1;min-width:0;min-height:0;overflow:hidden;'; body.append(sidebar, editorHost); wrapper.append(top, body); container.appendChild(wrapper);
  let session, htmlCleanup, html, disposed = false, selected = null, switching = false, zip, chapters, JSZip;
  const setStatus = value => { status.textContent = value; };
  container.__nvActiveEditorCleanup = () => {
    disposed = true; session?.destroy(); htmlCleanup?.();
    if (container.__nvHtmlEditorContext === html) delete container.__nvHtmlEditorContext;
    if (window.NodevisionState?.epubImageContext?.owner === session) window.NodevisionState.epubImageContext = null;
  };
  function renderChapters() {
    sidebar.replaceChildren(); const head = document.createElement('div'); head.textContent = 'Spine / Chapters'; head.style.cssText = 'font:700 13px monospace;margin-bottom:8px;'; sidebar.appendChild(head);
    chapters.forEach((chapter, index) => {
      const row = document.createElement('button'); row.type = 'button'; row.title = chapter.path;
      row.textContent = `${index + 1}. ${chapter.label}${session.dirty.has(chapter.path) ? ' *' : ''}`;
      row.style.cssText = 'display:block;width:100%;text-align:left;padding:6px;margin-bottom:6px;border:1px solid #d0d0d0;background:#fff;cursor:pointer;font:12px monospace;';
      if (chapter.path === selected) row.style.background = '#eef5ff';
      row.addEventListener('click', () => { openChapter(chapter.path).catch(error => setStatus(`Unable to open chapter: ${error.message}`)); }); sidebar.appendChild(row);
    });
  }
  async function openChapter(path) {
    if (disposed || switching || (html && !session.isActive()) || (selected === path && html)) return;
    switching = true;
    try {
      const previousPath = selected, previousDirty = Boolean(html?.editorElement.__nvHtmlDirty);
      if (html) { session.collect(); session.noteViewReset(); }
      const chapter = session.text.get(path); if (typeof chapter !== 'string') throw Error('Chapter is unavailable.');
      window.NodevisionState.epubImageContext = { owner:session, zip, chapterDir:path.includes('/') ? path.slice(0,path.lastIndexOf('/')+1) : '' };
      if (!html) {
        htmlCleanup = await renderHTMLEditor('__epub_virtual__/chapter.html', editorHost, { mode:'EPUBediting', embeddedOwner:{ filePath, initialHtml:chapter, save:(target = filePath) => session.save(target), onActivate:() => { if (!session.isActive()) return; window.NodevisionState.epubImageContext = { owner:session, zip:session.getZip(), chapterDir:selected?.includes('/') ? selected.slice(0, selected.lastIndexOf('/') + 1) : '' }; session.publish(); } } });
        if (disposed) { htmlCleanup?.(); return; }
        html = editorHost.__nvHtmlEditorContext; if (!html) throw Error('HTML editor context unavailable.');
        session.attach(html); container.__nvHtmlEditorContext = html;
        html.switchEditingSurface = async () => { throw Error('Changing the HTML editing surface is unavailable for EPUB chapters.'); };
        Object.defineProperty(html, 'isDirty', { configurable:true, get:() => session.isDirty() });
      } else {
        try { window.setEditorHTML(chapter); session.validateProjection(path, html.getHTML()); }
        catch (error) {
          window.setEditorHTML(session.text.get(previousPath)); html.editorElement.__nvHtmlDirty = previousDirty;
          html.activate(); session.publish(); throw error;
        }
      }
      if (!selected) session.validateProjection(path, html.getHTML());
      selected = path; session.setChapter(path); html.editorElement.__nvHtmlDirty = session.dirty.has(path);
      html.activate(); session.publish(); renderChapters(); setStatus(`Editing chapter: ${path}`);
    } finally { switching = false; }
  }
  try {
    const bytes = await fetchArrayBuffer(filePath); if (disposed) return;
    ({ zip, chapters, JSZip } = await openEpubArchive(bytes)); if (disposed) return;
    session = await createEpubSession({ filePath, host:container, bytes, zip, chapters, JSZip, status:setStatus }); if (disposed) { session.destroy(); return; }
    await openChapter(chapters[0].path); if (!disposed) setStatus(`Loaded EPUB (${chapters.length} chapters)`);
  } catch (error) {
    if (disposed) return;
    htmlCleanup?.(); session?.destroy(); if (container.__nvHtmlEditorContext === html) delete container.__nvHtmlEditorContext; editorHost.textContent = `Failed to load EPUB editor: ${error.message}`; setStatus('Load failed');
  }
}
