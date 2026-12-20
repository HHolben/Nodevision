// Source-backed webpage editing using the HTML editor's confined parser and script-disabled projection.
import { createHtmlEditingSurface } from './HTMLeditorComponents/HtmlEditingSurface.mjs';
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { createHtmlControlledProjection } from './HTMLeditorComponents/HtmlControlledProjection.mjs';
import { DEFAULT_IOT_PAGE, readIoTPage, writeIoTPage } from './IoTPageSource.mjs';

export function mountIoTWebPagePanel({ before, source, updateSource }) {
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Web page editor');
  section.style.cssText = 'display:grid;gap:8px;margin-bottom:12px';
  const title = document.createElement('h3'); title.textContent = 'Web page editor';
  const note = document.createElement('p');
  note.textContent = 'One page is stored as a C++ source resource. Visual insertion normalizes its HTML; scripts, external resources and interactive controls are inactive in this preview.';
  const create = document.createElement('button'); create.type = 'button'; create.textContent = 'Create page';
  const label = document.createElement('label'); label.textContent = 'Text to insert ';
  const text = document.createElement('input'); text.maxLength = 1000; label.append(text);
  const heading = document.createElement('button'); heading.type = 'button'; heading.textContent = 'Add heading';
  const paragraph = document.createElement('button'); paragraph.type = 'button'; paragraph.textContent = 'Add paragraph';
  const status = document.createElement('div'); status.setAttribute('role', 'status');
  const preview = document.createElement('div'); preview.style.cssText = 'height:240px;min-height:200px';
  section.append(title, note, create, label, heading, paragraph, status, preview);
  before.before(section);
  let disposed = false, generation = 0, current = null, projection = null;
  const surface = createHtmlEditingSurface(preview, { onInvalidated() { status.textContent = 'Webpage preview was closed or navigated. Reopen the document to restore it.'; } });
  const ready = surface.ready.then(() => {
    if (disposed) return;
    surface.root().contentEditable = 'false';
    surface.listen(surface.document(), 'click', event => { if (event.target?.closest?.('a, area')) event.preventDefault(); }, true);
    surface.listen(surface.document(), 'submit', event => event.preventDefault(), true);
  });
  ready.catch(() => {});
  function refresh() {
    let page;
    try {
      page = readIoTPage(source.value);
      create.disabled = page.present;
      heading.disabled = paragraph.disabled = !page.present;
      status.textContent = page.present ? 'Preview is isolated; this page is not yet served by firmware.' : 'No webpage resource yet.';
    } catch (error) {
      create.disabled = heading.disabled = paragraph.disabled = true;
      status.textContent = error.message; page = null;
    }
    const revision = ++generation;
    ready.then(() => {
      if (disposed || revision !== generation) return;
      projection?.dispose(); projection = null; current?.dispose(); current = null;
      surface.root().replaceChildren();
      if (!page?.present) return;
      try {
        current = createConfinedHtmlCanonical(page.html);
        projection = createHtmlControlledProjection({ head: surface.head(), body: surface.root(), hidden: surface.hidden() });
        projection.load(page.html, current);
      } catch (error) { status.textContent = `Cannot preview this page: ${error.message}`; }
    }).catch(error => { if (!disposed && revision === generation) status.textContent = `Cannot open webpage preview: ${error.message}`; });
  }
  create.addEventListener('click', () => {
    try { updateSource(writeIoTPage(source.value, DEFAULT_IOT_PAGE)); }
    catch (error) { status.textContent = error.message; }
  });
  function insert(tag) {
    let parsed;
    try {
      const value = text.value;
      if (!value.trim()) throw Error('Enter text to insert.');
      const page = readIoTPage(source.value);
      if (!page.present) throw Error('Create a page first.');
      parsed = createConfinedHtmlCanonical(page.html);
      const canonical = parsed.canonical, parentId = canonical.idForNode(parsed.body);
      const element = canonical.prepareStructure({ type:'insert-element', name:tag });
      canonical.transact({ type:'attach', token:element, parentId, beforeId:null }, () => {});
      const child = canonical.prepareStructure({ type:'insert-text', value });
      canonical.transact({ type:'attach', token:child, parentId:element.id, beforeId:null }, () => {});
      updateSource(writeIoTPage(source.value, canonical.html()));
    } catch (error) { status.textContent = error.message; }
    finally { parsed?.dispose(); }
  }
  heading.addEventListener('click', () => insert('h1'));
  paragraph.addEventListener('click', () => insert('p'));
  refresh();
  return { refresh, destroy() { disposed = true; generation++; projection?.dispose(); current?.dispose(); surface.dispose(); } };
}
