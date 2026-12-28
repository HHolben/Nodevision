// Source-backed webpage editing using the HTML editor's confined parser and script-disabled projection.
import { createHtmlEditingSurface } from './HTMLeditorComponents/HtmlEditingSurface.mjs';
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { createHtmlControlledProjection } from './HTMLeditorComponents/HtmlControlledProjection.mjs';
import { DEFAULT_IOT_PAGE, readIoTPage, writeIoTPage } from './IoTPageSource.mjs';
import { recognizeArduinoWebpages, writeArduinoWebpage } from './ArduinoWebResources.mjs';
import { readIoTDocument, writeIoTDocument, validateIoTDocument } from './IoTDocument.mjs';
import { upgradeIoTDocument, upgradeIoTTypedDocument, validateLogicShape } from './IoTLogic.mjs';
import { randomId } from '/utils/randomId.mjs';

export function mountIoTWebPagePanel({ before, source, updateSource, applyGraph, hideWhenEmpty = false }) {
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Web page editor');
  section.style.cssText = 'display:grid;gap:8px;margin-bottom:12px;min-width:320px;flex:1 1 400px';
  const title = document.createElement('h3'); title.textContent = 'Graphical Editor';
  const pageSelector = document.createElement('select'); pageSelector.setAttribute('aria-label', 'Webpage resource');
  const note = document.createElement('p');
  note.textContent = 'Visual insertion normalizes the selected HTML. Scripts, external resources and interactive controls are inactive in this preview.';
  const create = document.createElement('button'); create.type = 'button'; create.textContent = 'Create page';
  const label = document.createElement('label'); label.textContent = 'Text to insert ';
  const text = document.createElement('input'); text.maxLength = 1000; label.append(text);
  const heading = document.createElement('button'); heading.type = 'button'; heading.textContent = 'Add heading';
  const paragraph = document.createElement('button'); paragraph.type = 'button'; paragraph.textContent = 'Add paragraph';
  const container = document.createElement('button'); container.type = 'button'; container.textContent = 'Add container';
  const selection = document.createElement('div'); selection.setAttribute('aria-label', 'Selected webpage element');
  const selectedName = document.createElement('span'); selectedName.textContent = 'Select an element in the page.';
  const selectedText = document.createElement('input'); selectedText.setAttribute('aria-label', 'Selected element text');
  const setText = document.createElement('button'); setText.type = 'button'; setText.textContent = 'Update selected text';
  const titleInput = document.createElement('input'); titleInput.setAttribute('aria-label', 'Selected element title');
  const setTitle = document.createElement('button'); setTitle.type = 'button'; setTitle.textContent = 'Update title';
  const removeElement = document.createElement('button'); removeElement.type = 'button'; removeElement.textContent = 'Remove selected element';
  const propId = document.createElement('input'); propId.setAttribute('aria-label', 'Selected element ID');
  const propLabel = document.createElement('input'); propLabel.setAttribute('aria-label', 'Display label');
  const propTrue = document.createElement('input'); propTrue.setAttribute('aria-label', 'Boolean true text');
  const propFalse = document.createElement('input'); propFalse.setAttribute('aria-label', 'Boolean false text');
  const propInterval = document.createElement('input'); propInterval.setAttribute('aria-label', 'Update interval milliseconds'); propInterval.type = 'number'; propInterval.min = '100'; propInterval.max = '600000';
  const propStyle = document.createElement('input'); propStyle.setAttribute('aria-label', 'Selected element styling'); propStyle.placeholder = 'font-weight: bold';
  const propMin=document.createElement('input'),propMax=document.createElement('input'),propStep=document.createElement('input'),propUnits=document.createElement('input');
  for(const [input,label] of [[propMin,'Minimum value'],[propMax,'Maximum value'],[propStep,'Step size'],[propUnits,'Units']]) { input.setAttribute('aria-label',label);input.placeholder=label; }
  const applyProperties = document.createElement('button'); applyProperties.type = 'button'; applyProperties.textContent = 'Apply element properties'; applyProperties.disabled = true;
  setText.disabled = setTitle.disabled = removeElement.disabled = true;
  selection.append(selectedName, selectedText, setText, titleInput, setTitle, propId, propLabel, propTrue, propFalse, propInterval, propMin, propMax, propStep, propUnits, propStyle, applyProperties, removeElement);
  const componentLabel = document.createElement('input'); componentLabel.placeholder = 'LED'; componentLabel.setAttribute('aria-label', 'Component label');
  const componentId = document.createElement('input'); componentId.placeholder = 'toggleButton'; componentId.setAttribute('aria-label', 'Element ID');
  const addButton = document.createElement('button'); addButton.type = 'button'; addButton.textContent = 'Add button';
  const addDisplay = document.createElement('button'); addDisplay.type = 'button'; addDisplay.textContent = 'Add variable display';
  const addNumber=document.createElement('button');addNumber.type='button';addNumber.textContent='Add number input';
  const addSlider=document.createElement('button');addSlider.type='button';addSlider.textContent='Add slider';
  const addToggle = document.createElement('button'); addToggle.type = 'button'; addToggle.textContent = 'Add toggle switch';
  const addStatus = document.createElement('button'); addStatus.type = 'button'; addStatus.textContent = 'Add status indicator';
  const components = document.createElement('div'); components.setAttribute('aria-label', 'Webpage components');
  const designMode = document.createElement('button'); designMode.type = 'button'; designMode.textContent = 'Design mode';
  const previewMode = document.createElement('button'); previewMode.type = 'button'; previewMode.textContent = 'Preview mode';
  const simulated = document.createElement('div'); simulated.setAttribute('aria-label', 'Interactive simulated webpage'); simulated.hidden = true;
  const status = document.createElement('div'); status.setAttribute('role', 'status');
  const preview = document.createElement('div'); preview.style.cssText = 'height:240px;min-height:200px';
  section.append(title, note, pageSelector, designMode, previewMode, create, label, heading, paragraph, container, selection, componentLabel, componentId, addButton, addDisplay, addNumber, addSlider, addToggle, addStatus, components, simulated, status, preview);
  before.before(section);
  let disposed = false, generation = 0, current = null, projection = null, requestedPage = null;
  let selectedPage = '', availablePages = [], selectedId = null, selectedTextId = null;
  let mode = 'design', simSnapshot = null, simModel = null, simRuntime = null;
  function showMode() {
    const editing = mode === 'design';
    for (const node of [pageSelector, create, label, heading, paragraph, container, selection, componentLabel, componentId, addButton, addDisplay, addNumber, addSlider, addToggle, addStatus, components]) node.hidden = !editing;
    simulated.hidden = editing;
    designMode.setAttribute('aria-pressed', String(editing)); previewMode.setAttribute('aria-pressed', String(!editing));
    renderSimulation();
  }
  designMode.addEventListener('click', () => { mode = 'design'; showMode(); });
  previewMode.addEventListener('click', () => { mode = 'preview'; showMode(); });
  function renderSimulation() {
    if (current && surface.frame?.isConnected) {
      for (const button of surface.root().querySelectorAll('button')) button.disabled = mode !== 'design';
      const projected = [...surface.root().querySelectorAll('[data-nv-iot-widget]')];
      for (const widget of simModel?.widgets || []) {
        const matches = projected.filter(node => node.getAttribute('data-nv-iot-widget') === widget.id);
        if (matches.length !== 1) { if (['button','display','numberInput','slider'].includes(widget.type)) status.textContent = `${widget.label}: webpage element is missing or duplicated.`; continue; }
        const node = matches[0];
        if (widget.type === 'button' && node.localName === 'button') node.disabled = mode !== 'design' && simSnapshot?.state !== 'running';
        if (widget.type === 'display' && node.localName === 'span' && simSnapshot) { const value=simSnapshot.values[widget.variable];node.textContent=typeof value==='number'?String(value):value?(node.getAttribute('data-nv-iot-true') ?? 'ON'):(node.getAttribute('data-nv-iot-false') ?? 'OFF'); }
        if (['numberInput','slider'].includes(widget.type) && node.localName==='input') { node.disabled=mode!=='design' && simSnapshot?.state!=='running';if(simSnapshot && surface.document().activeElement!==node && Number.isInteger(simSnapshot.values[widget.variable])) node.value=String(simSnapshot.values[widget.variable]); }
      }
    }
    simulated.replaceChildren();
    const heading = document.createElement('strong'); heading.textContent = 'Simulated device interface'; simulated.append(heading);
    if (!simSnapshot || !simModel) { const note = document.createElement('p'); note.textContent = 'Start simulation in the Logic editor to use these controls.'; simulated.append(note); return; }
    for (const widget of simModel.widgets) {
      if (['button','numberInput','slider'].includes(widget.type)) continue;
      const value = simSnapshot.values[widget.variable];
      if (widget.type === 'toggle') {
        const label = document.createElement('label'); label.textContent = widget.label + ' ';
        const input = document.createElement('input'); input.type = 'checkbox'; input.checked = Boolean(value); input.disabled = simSnapshot.state !== 'running';
        input.addEventListener('change', () => { try { simRuntime.set(widget.variable, input.checked); } catch (error) { status.textContent = error.message; } });
        label.append(input); simulated.append(label);
      } else {
        const item = document.createElement('div'); item.textContent = `${widget.label}: ${typeof value==='number'?String(value):value?'ON ●':'OFF ○'}`; simulated.append(item);
      }
    }
  }
  const surface = createHtmlEditingSurface(preview, { onInvalidated() { status.textContent = 'Webpage preview was closed or navigated. Reopen the document to restore it.'; } });
  const ready = surface.ready.then(() => {
    if (disposed) return;
    surface.root().contentEditable = 'false';
    surface.listen(surface.document(), 'click', event => { if (event.target?.closest?.('a, area')) event.preventDefault(); }, true);
    surface.listen(surface.document(), 'submit', event => event.preventDefault(), true);
    surface.listen(surface.root(),'keydown',event=>{if(mode!=='design' && event.key==='Enter' && event.target?.matches?.('input[type="number"][data-nv-iot-widget]')) {event.preventDefault();event.target.blur();}},true);
    surface.listen(surface.root(),'change',event=>{if(mode==='design' || simSnapshot?.state!=='running')return;const node=event.target?.closest?.('input[data-nv-iot-widget]');if(!node)return;const id=node.getAttribute('data-nv-iot-widget');try { const raw=node.value;if(!/^(?:0|[1-9][0-9]{0,9})$/.test(raw))throw Error('Enter an unsigned integer.');simRuntime.setNumeric(id,Number(raw)); } catch(error) {status.textContent=error.message;const widget=simModel?.widgets.find(item=>item.id===id);if(widget && simSnapshot)node.value=String(simSnapshot.values[widget.variable]);renderSimulation();} },true);
    surface.listen(surface.root(), 'click', event => {
      if (mode !== 'design') {
        const node = event.target?.closest?.('button[data-nv-iot-widget]');
        if (node && simSnapshot?.state === 'running') {
          event.preventDefault();
          const id = node.getAttribute('data-nv-iot-widget');
          const matches = [...surface.root().querySelectorAll('[data-nv-iot-widget]')].filter(item => item.getAttribute('data-nv-iot-widget') === id);
          if (matches.length !== 1 || !simModel?.widgets.some(widget => widget.type === 'button' && widget.id === id)) { status.textContent = 'Button binding is missing or duplicated.'; return; }
          try { simRuntime.click(id); } catch (error) { status.textContent = error.message; }
        }
        return;
      }
      if (!current || !selected()?.editable) return;
      const node = event.target?.closest?.('*');
      if (!node || node === surface.root()) return;
      const id = current.canonical.idForProjection(node);
      if (!id) return;
      event.preventDefault(); selectedId = id;
      const info = current.canonical.inspect(id);
      selectedName.textContent = `Selected: ${info.localName}`;
      selectedTextId = node.childNodes.length === 1 && node.firstChild.nodeType === 3 ? current.canonical.idForProjection(node.firstChild) : null;
      selectedText.value = selectedTextId ? node.firstChild.data : '';
      setText.disabled = !selectedTextId;
      const attribute = name => info.attributes.find(item => item.name === name)?.value;
      titleInput.value = attribute('title') || '';
      propId.value = attribute('id') || ''; propTrue.value = attribute('data-nv-iot-true') ?? 'ON'; propFalse.value = attribute('data-nv-iot-false') ?? 'OFF';
      propInterval.value = attribute('data-nv-iot-interval') || '1000'; propStyle.value = attribute('style') || '';
      const widget = upgradeIoTDocument(readIoTDocument(source.value).model).widgets.find(item => item.id === attribute('data-nv-iot-widget'));
      const numeric=['numberInput','slider'].includes(widget?.type);propMin.value=String(widget?.min ?? '');propMax.value=String(widget?.max ?? '');propStep.value=String(widget?.step ?? '');propUnits.value=widget?.units || '';
      for(const input of [propMin,propMax,propStep,propUnits])input.disabled=!numeric;
      propLabel.value = widget?.label || ''; propLabel.disabled = widget?.type !== 'display' && !numeric;
      propTrue.disabled = propFalse.disabled = propInterval.disabled = widget?.type !== 'display';
      setTitle.disabled = removeElement.disabled = applyProperties.disabled = false;
    }, true);
  });
  ready.catch(() => {});
  function selected() { return availablePages.find(item => item.key === selectedPage); }
  function writeSelected(html) {
    const page = selected();
    if (!page) throw Error('Select a webpage first.');
    return page.legacy ? writeIoTPage(source.value, html) : writeArduinoWebpage(source.value, page.name, html);
  }
  pageSelector.addEventListener('change', () => { selectedPage = pageSelector.value; refresh(); });
  function refresh() {
    let page;
    try {
      const legacy = readIoTPage(source.value);
      const recognized = recognizeArduinoWebpages(source.value);
      availablePages = recognized.resources.filter(item => item.routes.length && !(legacy.present && item.name === 'nodevision_iot_page_main'))
        .map(item => ({ ...item, key:'resource:' + item.name, present:true }));
      if (legacy.present) availablePages.unshift({ key:'legacy', legacy:true, present:true, html:legacy.html, editable:true, name:'nodevision_iot_page_main', routes:[] });
      if (!availablePages.some(item => item.key === selectedPage)) selectedPage = availablePages[0]?.key || '';
      pageSelector.replaceChildren();
      for (const item of availablePages) {
        const option = document.createElement('option'); option.value = item.key;
        option.textContent = (item.routes.map(route => route.route || '(dynamic route)').join(', ') || 'Page') + ' — ' + item.name;
        pageSelector.append(option);
      }
      pageSelector.hidden = availablePages.length < 2;
      pageSelector.value = selectedPage;
      page = selected();
      section.hidden = hideWhenEmpty && !page;
      section.parentElement.hidden = section.hidden;
      const model = upgradeIoTDocument(readIoTDocument(source.value).model);
      components.replaceChildren();
      for (const widget of model.widgets) {
        const row = document.createElement('div');
        const numeric=['numberInput','slider'].includes(widget.type);
        row.textContent = `${widget.type === 'toggle' ? 'Switch' : widget.type === 'status' ? 'Status' : widget.type === 'button' ? 'Button' : widget.type==='slider'?'Slider':widget.type==='numberInput'?'Number input':'Variable display'}: ${widget.label} `;
        const select = document.createElement('select'); select.setAttribute('aria-label', `Variable for ${widget.label}`);
        const blank = document.createElement('option'); blank.value = ''; blank.textContent = 'Select variable'; select.append(blank);
        for (const variable of model.variables.filter(item => numeric ? item.type==='uint32' && item.access==='readwrite' : item.access !== 'private' && (widget.type === 'display' || (item.type || 'bool') === 'bool') && (widget.type !== 'toggle' || item.access === 'readwrite'))) {
          const item = document.createElement('option'); item.value = variable.id; item.textContent = variable.name; select.append(item);
        }
        select.value = widget.variable || '';
        select.addEventListener('change', () => editGraph(next => { next.widgets.find(item => item.id === widget.id).variable = select.value || null; }));
        const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = `Remove ${widget.label}`;
        remove.addEventListener('click', () => { if (['button','display','numberInput','slider'].includes(widget.type)) removeBoundElement(widget); else editGraph(next => { next.widgets = next.widgets.filter(item => item.id !== widget.id); }); });
        if (widget.type !== 'button') row.append(select);
        row.append(remove); components.append(row);
      }
      create.disabled = Boolean(page);
      heading.disabled = paragraph.disabled = container.disabled = !page?.editable;
      addToggle.disabled = addStatus.disabled = !page;
      addButton.disabled = addDisplay.disabled = addNumber.disabled = addSlider.disabled = !page?.editable;
      status.textContent = page ? (page.editable ? (page.legacy ? 'Preview is isolated; this page is not yet served by firmware.' : 'Preview is isolated; edits update the selected source resource.') : 'This resource cannot be safely edited; its source is preserved.') : (recognized.warnings.join(' ') || 'No served webpage resource recognized.');
    } catch (error) {
      create.disabled = heading.disabled = paragraph.disabled = container.disabled = addToggle.disabled = addStatus.disabled = addButton.disabled = addDisplay.disabled = addNumber.disabled = addSlider.disabled = true;
      status.textContent = error.message; page = null;
    }
    const pageKey = page?.present ? page.key + '\0' + page.html : '';
    if (pageKey === requestedPage) { renderSimulation(); return; }
    requestedPage = pageKey;
    selectedId = selectedTextId = null; selectedName.textContent = 'Select an element in the page.';
    setText.disabled = setTitle.disabled = removeElement.disabled = applyProperties.disabled = true;
    const revision = ++generation;
    ready.then(() => {
      if (disposed || revision !== generation) return;
      projection?.dispose(); projection = null; current?.dispose(); current = null;
      surface.root().replaceChildren();
      if (!page?.present) return;
      try {
        current = createConfinedHtmlCanonical(page.html);
        projection = createHtmlControlledProjection({ head: surface.head(), body: surface.root(), hidden: surface.hidden(), iotControls:true });
        projection.load(page.html, current);
        renderSimulation();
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
  function removeBoundElement(widget) {
    let parsed;
    try {
      const model = upgradeIoTDocument(readIoTDocument(source.value).model);
      if (widget.type === 'button' && (model.version===4?model.entryPoints.some(event=>event.kind==='buttonClicked' && event.bindingId===widget.id):model.blocks.some(block => block.type === 'buttonClicked' && block.pin === widget.id))) throw Error('Remove the Button Clicked block reference first.');
      const page = selected(); if (!page?.editable) throw Error('Select an editable webpage first.');
      parsed = createConfinedHtmlCanonical(page.html);
      const pending = [parsed.body], matches = [];
      while (pending.length) { const node = pending.pop(); if (node.getAttribute?.('data-nv-iot-widget') === widget.id) matches.push(node); pending.push(...(node.childNodes || [])); }
      if (matches.length !== 1) throw Error('The webpage element is missing or duplicated; repair the source first.');
      const canonical = parsed.canonical, node = matches[0], parent = node.parentNode;
      const expectedLabel=widget.label+(widget.units?' ('+widget.units+')':'')+': ';
      const wrapper = ['display','numberInput','slider'].includes(widget.type) && parent?.localName === 'p' && parent.childNodes.length === 2 && parent.childNodes[0].nodeType === 3 && parent.childNodes[0].data === expectedLabel ? parent : node;
      const id = canonical.idForNode(wrapper);
      const token = canonical.prepareStructure({ type:'delete', id });
      canonical.transact({ type:'detach', token, expected:canonical.placement(id) }, () => {});
      model.widgets = model.widgets.filter(item => item.id !== widget.id);
      updateSource(writeIoTDocument(writeSelected(canonical.html()), model));
    } catch (error) { status.textContent = error.message; }
    finally { parsed?.dispose(); }
  }
  function addBoundElement(type) {
    let parsed;
    try {
      const label = componentLabel.value.trim(), elementId = componentId.value.trim();
      if (!label) throw Error('Enter a component label.');
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(elementId)) throw Error('Enter an element ID beginning with a letter.');
      const page = selected(); if (!page?.editable) throw Error('Select an editable webpage first.');
      parsed = createConfinedHtmlCanonical(page.html);
      const find = [parsed.body];
      while (find.length) { const node = find.pop(); if (node.getAttribute?.('id') === elementId) throw Error('The element ID is already in use.'); find.push(...(node.childNodes || [])); }
      const id = 'i' + randomId().replaceAll('-', ''), canonical = parsed.canonical;
      let parentId = canonical.idForNode(parsed.body);
      const numeric=['numberInput','slider'].includes(type);
      if (type === 'display' || numeric) {
        const wrapper = canonical.prepareStructure({ type:'insert-element', name:'p' });
        canonical.transact({ type:'attach', token:wrapper, parentId, beforeId:null }, () => {});
        const prefix = canonical.prepareStructure({ type:'insert-text', value:label + ': ' });
        canonical.transact({ type:'attach', token:prefix, parentId:wrapper.id, beforeId:null }, () => {});
        parentId = wrapper.id;
      }
      const element = canonical.prepareStructure({ type:'insert-element', name:type === 'button' ? 'button' : numeric?'input':'span' });
      canonical.transact({ type:'attach', token:element, parentId, beforeId:null }, () => {});
      canonical.transact({ type:'attribute', id:element.id, name:'id', value:elementId }, () => {});
      canonical.transact({ type:'attribute', id:element.id, name:'data-nv-iot-widget', value:id }, () => {});
      if(numeric) for(const [name,value] of [['type',type==='slider'?'range':'number'],['min','0'],['max','100'],['step','1'],['value','0']]) canonical.transact({type:'attribute',id:element.id,name,value},()=>{});
      else { const child = canonical.prepareStructure({ type:'insert-text', value:type === 'button' ? label : 'OFF' }); canonical.transact({ type:'attach', token:child, parentId:element.id, beforeId:null }, () => {}); }
      const model = numeric?upgradeIoTTypedDocument(readIoTDocument(source.value).model):upgradeIoTDocument(readIoTDocument(source.value).model);
      model.widgets.push({ id, type, label, variable:null,...(numeric?{min:0,max:100,step:1,units:''}:{}) });
      updateSource(writeIoTDocument(writeSelected(canonical.html()), model));
      return true;
    } catch (error) { status.textContent = error.message; return false; }
    finally { parsed?.dispose(); }
  }
  addButton.addEventListener('click', () => addBoundElement('button'));
  addDisplay.addEventListener('click', () => addBoundElement('display'));
  addNumber.addEventListener('click',()=>addBoundElement('numberInput'));addSlider.addEventListener('click',()=>addBoundElement('slider'));
  addToggle.addEventListener('click', () => addWidget('toggle'));
  addStatus.addEventListener('click', () => addWidget('status'));
  function insert(tag) {
    let parsed;
    try {
      const value = text.value;
      if (!value.trim()) throw Error('Enter text to insert.');
      const page = selected();
      if (!page?.editable) throw Error('Select an editable webpage first.');
      parsed = createConfinedHtmlCanonical(page.html);
      const canonical = parsed.canonical, parentId = canonical.idForNode(parsed.body);
      const element = canonical.prepareStructure({ type:'insert-element', name:tag });
      canonical.transact({ type:'attach', token:element, parentId, beforeId:null }, () => {});
      const child = canonical.prepareStructure({ type:'insert-text', value });
      canonical.transact({ type:'attach', token:child, parentId:element.id, beforeId:null }, () => {});
      updateSource(writeSelected(canonical.html()));
    } catch (error) { status.textContent = error.message; }
    finally { parsed?.dispose(); }
  }
  heading.addEventListener('click', () => insert('h1'));
  paragraph.addEventListener('click', () => insert('p'));
  container.addEventListener('click', () => insert('div'));
  function changeSelection(operation) {
    try {
      if (!current || !selectedId || !selected()?.editable) throw Error('Select an editable element first.');
      const canonical = current.canonical;
      if (operation === 'text') canonical.transact({ type:'text', id:selectedTextId, value:selectedText.value }, html => {
        const widgetId = canonical.inspect(selectedId).attributes.find(attribute => attribute.name === 'data-nv-iot-widget')?.value;
        const model = upgradeIoTDocument(readIoTDocument(source.value).model), widget = model.widgets.find(item => item.id === widgetId && item.type === 'button');
        if (widget) { widget.label = selectedText.value; updateSource(writeIoTDocument(writeSelected(html), model)); }
        else updateSource(writeSelected(html));
      });
      if (operation === 'title') canonical.transact({ type:'title', id:selectedId, value:titleInput.value || null }, html => updateSource(writeSelected(html)));
      if (operation === 'remove') {
        const widgetId = canonical.inspect(selectedId).attributes.find(attribute => attribute.name === 'data-nv-iot-widget')?.value;
        if (widgetId) { const widget = upgradeIoTDocument(readIoTDocument(source.value).model).widgets.find(item => item.id === widgetId); if (!widget) throw Error('This element has a broken component binding.'); removeBoundElement(widget); return; }
        const token = canonical.prepareStructure({ type:'delete', id:selectedId });
        canonical.transact({ type:'detach', token, expected:canonical.placement(selectedId) }, html => updateSource(writeSelected(html)));
      }
    } catch (error) { status.textContent = error.message; }
  }
  applyProperties.addEventListener('click', () => {
    try {
      if (!current || !selectedId || !selected()?.editable) throw Error('Select an editable element first.');
      const canonical = current.canonical, info = canonical.inspect(selectedId), node = canonical.projectionForId(selectedId);
      const existing = info.attributes.find(item => item.name === 'data-nv-iot-widget')?.value;
      const model = upgradeIoTDocument(readIoTDocument(source.value).model), widget = model.widgets.find(item => item.id === existing);
      const id = propId.value.trim();
      if (id && !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)) throw Error('Element ID must begin with a letter and use letters, digits, underscores or hyphens.');
      if (id && [...surface.root().querySelectorAll('[id]')].some(item => item !== node && item.id === id)) throw Error('The element ID is already in use.');
      if (propStyle.value) projection.projectStyle(propStyle.value);
      const interval = Number(propInterval.value);
      if (widget?.type === 'display' && (!Number.isInteger(interval) || interval < 100 || interval > 600000 || propTrue.value.length > 100 || propFalse.value.length > 100 || !propLabel.value.trim() || propLabel.value.length > 100)) throw Error('Enter a label, Boolean text and an update interval between 100 and 600000 ms.');
      let prefixId = null;
      const numeric=['numberInput','slider'].includes(widget?.type);
      if (widget?.type === 'display' || numeric) {
        const prefix = node.parentNode?.firstChild;
        prefixId = prefix?.nodeType === 3 ? canonical.idForProjection(prefix) : null;
        if (!prefixId) throw Error('The display label is not editable; repair its HTML first.');
      }
      const set = (name, value) => canonical.transact({ type:'attribute', id:selectedId, name, value }, () => {});
      if(numeric) { widget.min=Number(propMin.value);widget.max=Number(propMax.value);widget.step=Number(propStep.value);widget.units=propUnits.value;widget.label=propLabel.value.trim();if(!widget.label || [propMin,propMax,propStep].some(input=>! /^(?:0|[1-9][0-9]{0,9})$/.test(input.value)))throw Error('Enter a label and unsigned integer minimum, maximum and step.');if(model.version===4)validateIoTDocument(model);else validateLogicShape(model); }
      set('id', id || null); set('style', propStyle.value || null);
      if (widget?.type === 'display') {
        set('data-nv-iot-true', propTrue.value); set('data-nv-iot-false', propFalse.value); set('data-nv-iot-interval', String(interval));
        canonical.transact({ type:'text', id:prefixId, value:propLabel.value.trim() + ': ' }, () => {}); widget.label = propLabel.value.trim();
      }
      if(numeric) { for(const name of ['min','max','step'])set(name,String(widget[name]));canonical.transact({type:'text',id:prefixId,value:widget.label+(widget.units?' ('+widget.units+')':'')+': '},()=>{}); }
      const next = writeSelected(canonical.html()); updateSource(widget ? writeIoTDocument(next, model) : next);
    } catch (error) { status.textContent = error.message; }
  });
  setText.addEventListener('click', () => changeSelection('text'));
  setTitle.addEventListener('click', () => changeSelection('title'));
  removeElement.addEventListener('click', () => changeSelection('remove'));
  refresh();
  showMode();
  return { refresh, preview() { mode = 'preview'; showMode(); section.scrollIntoView({ block:'nearest' }); return true; },
    insertButton() { return addBoundElement('button'); }, insertDisplay() { return addBoundElement('display'); }, insertNumberInput(){return addBoundElement('numberInput');}, insertSlider(){return addBoundElement('slider');},
    setSimulation(snapshot, model, runtime) {
      const previous = simSnapshot?.state; simSnapshot = snapshot; simModel = model; simRuntime = runtime;
      if (snapshot?.state === 'running' || snapshot?.state === 'paused') { mode = 'preview'; showMode(); }
      else if (previous === 'running' || previous === 'paused') { mode = 'design'; showMode(); requestedPage = null; refresh(); }
      else renderSimulation();
    },
    destroy() { disposed = true; generation++; projection?.dispose(); current?.dispose(); surface.dispose(); } };
}
