// Source-backed webpage editing using the HTML editor's confined parser and script-disabled projection.
import { createHtmlEditingSurface } from './HTMLeditorComponents/HtmlEditingSurface.mjs';
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { createHtmlControlledProjection } from './HTMLeditorComponents/HtmlControlledProjection.mjs';
import { DEFAULT_IOT_PAGE, readIoTPage, writeIoTPage } from './IoTPageSource.mjs';
import { readIoTDocument } from './IoTDocument.mjs';
import { upgradeIoTDocument } from './IoTLogic.mjs';
import { randomId } from '/utils/randomId.mjs';

export function mountIoTWebPagePanel({ before, source, updateSource, applyGraph }) {
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Web page editor');
  section.style.cssText = 'display:grid;gap:8px;margin-bottom:12px;min-width:320px;flex:1 1 400px';
  const title = document.createElement('h3'); title.textContent = 'Web page editor';
  const note = document.createElement('p');
  note.textContent = 'One page is stored as a C++ source resource. Visual insertion normalizes its HTML; scripts, external resources and interactive controls are inactive in this preview.';
  const create = document.createElement('button'); create.type = 'button'; create.textContent = 'Create page';
  const label = document.createElement('label'); label.textContent = 'Text to insert ';
  const text = document.createElement('input'); text.maxLength = 1000; label.append(text);
  const heading = document.createElement('button'); heading.type = 'button'; heading.textContent = 'Add heading';
  const paragraph = document.createElement('button'); paragraph.type = 'button'; paragraph.textContent = 'Add paragraph';
  const componentLabel = document.createElement('input'); componentLabel.placeholder = 'LED'; componentLabel.setAttribute('aria-label', 'Component label');
  const addToggle = document.createElement('button'); addToggle.type = 'button'; addToggle.textContent = 'Add toggle switch';
  const addStatus = document.createElement('button'); addStatus.type = 'button'; addStatus.textContent = 'Add status indicator';
  const components = document.createElement('div'); components.setAttribute('aria-label', 'Webpage components');
  const designMode = document.createElement('button'); designMode.type = 'button'; designMode.textContent = 'Design mode';
  const previewMode = document.createElement('button'); previewMode.type = 'button'; previewMode.textContent = 'Preview mode';
  const simulated = document.createElement('div'); simulated.setAttribute('aria-label', 'Interactive simulated webpage'); simulated.hidden = true;
  const status = document.createElement('div'); status.setAttribute('role', 'status');
  const preview = document.createElement('div'); preview.style.cssText = 'height:240px;min-height:200px';
  section.append(title, note, designMode, previewMode, create, label, heading, paragraph, componentLabel, addToggle, addStatus, components, simulated, status, preview);
  before.before(section);
  let disposed = false, generation = 0, current = null, projection = null;
  let mode = 'design', simSnapshot = null, simModel = null, simRuntime = null;
  function showMode() {
    const editing = mode === 'design';
    for (const node of [create, label, heading, paragraph, componentLabel, addToggle, addStatus, components]) node.hidden = !editing;
    simulated.hidden = editing;
    designMode.setAttribute('aria-pressed', String(editing)); previewMode.setAttribute('aria-pressed', String(!editing));
    renderSimulation();
  }
  designMode.addEventListener('click', () => { mode = 'design'; showMode(); });
  previewMode.addEventListener('click', () => { mode = 'preview'; showMode(); });
  function renderSimulation() {
    simulated.replaceChildren();
    const heading = document.createElement('strong'); heading.textContent = 'Simulated device interface'; simulated.append(heading);
    if (!simSnapshot || !simModel) { const note = document.createElement('p'); note.textContent = 'Start simulation in the Logic editor to use these controls.'; simulated.append(note); return; }
    for (const widget of simModel.widgets) {
      const value = simSnapshot.values[widget.variable];
      if (widget.type === 'toggle') {
        const label = document.createElement('label'); label.textContent = widget.label + ' ';
        const input = document.createElement('input'); input.type = 'checkbox'; input.checked = Boolean(value); input.disabled = simSnapshot.state !== 'running';
        input.addEventListener('change', () => { try { simRuntime.set(widget.variable, input.checked); } catch (error) { status.textContent = error.message; } });
        label.append(input); simulated.append(label);
      } else {
        const item = document.createElement('div'); item.textContent = `${widget.label}: ${value ? 'ON ●' : 'OFF ○'}`; simulated.append(item);
      }
    }
  }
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
      const model = upgradeIoTDocument(readIoTDocument(source.value).model);
      components.replaceChildren();
      for (const widget of model.widgets) {
        const row = document.createElement('div');
        row.textContent = `${widget.type === 'toggle' ? 'Switch' : 'Status'}: ${widget.label} `;
        const select = document.createElement('select'); select.setAttribute('aria-label', `Variable for ${widget.label}`);
        const blank = document.createElement('option'); blank.value = ''; blank.textContent = 'Select variable'; select.append(blank);
        for (const variable of model.variables.filter(item => item.access !== 'private' && (widget.type !== 'toggle' || item.access === 'readwrite'))) {
          const item = document.createElement('option'); item.value = variable.id; item.textContent = variable.name; select.append(item);
        }
        select.value = widget.variable || '';
        select.addEventListener('change', () => editGraph(next => { next.widgets.find(item => item.id === widget.id).variable = select.value || null; }));
        const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = `Remove ${widget.label}`;
        remove.addEventListener('click', () => editGraph(next => { next.widgets = next.widgets.filter(item => item.id !== widget.id); }));
        row.append(select, remove); components.append(row);
      }
      create.disabled = page.present;
      heading.disabled = paragraph.disabled = addToggle.disabled = addStatus.disabled = !page.present;
      status.textContent = page.present ? 'Preview is isolated; this page is not yet served by firmware.' : 'No webpage resource yet.';
    } catch (error) {
      create.disabled = heading.disabled = paragraph.disabled = addToggle.disabled = addStatus.disabled = true;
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
  function editGraph(change) { try { applyGraph(change); } catch (error) { status.textContent = error.message; } }
  function addWidget(type) {
    const label = componentLabel.value.trim();
    if (!label) { status.textContent = 'Enter a component label.'; return; }
    editGraph(model => { model.widgets.push({ id:'i' + randomId().replaceAll('-', ''), type, label, variable:null }); });
  }
  addToggle.addEventListener('click', () => addWidget('toggle'));
  addStatus.addEventListener('click', () => addWidget('status'));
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
  showMode();
  return { refresh, preview() { mode = 'preview'; showMode(); section.scrollIntoView({ block:'nearest' }); return true; },
    setSimulation(snapshot, model, runtime) { simSnapshot = snapshot; simModel = model; simRuntime = runtime; renderSimulation(); },
    destroy() { disposed = true; generation++; projection?.dispose(); current?.dispose(); surface.dispose(); } };
}
