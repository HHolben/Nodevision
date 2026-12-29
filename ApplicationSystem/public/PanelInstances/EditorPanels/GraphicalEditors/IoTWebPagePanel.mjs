// Source-backed webpage editing using the HTML editor's confined parser and script-disabled projection.
import { createHtmlEditingSurface } from './HTMLeditorComponents/HtmlEditingSurface.mjs';
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { createHtmlControlledProjection } from './HTMLeditorComponents/HtmlControlledProjection.mjs';
import { DEFAULT_IOT_PAGE, readIoTPage, writeIoTPage } from './IoTPageSource.mjs';
import { recognizeArduinoWebpages, writeArduinoWebpage, replaceStaticArduinoRange } from './ArduinoWebResources.mjs';
import { readIoTDocument, writeIoTDocument, validateIoTDocument } from './IoTDocument.mjs';
import { upgradeIoTDocument, upgradeIoTTypedDocument, validateLogicShape } from './IoTLogic.mjs';
import { randomId } from '/utils/randomId.mjs';
import { recognizeDynamicArduinoPages, renderDynamicArduinoPage, replaceDynamicArduinoText, replaceDynamicArduinoRange, minimizeDynamicArduinoEdit } from './ArduinoDynamicWebpage.mjs';
import { dynamicStyles, safeDynamicCssValue, patchArduinoInlineStyle } from './ArduinoDynamicStyles.mjs';
import { insertionPoint, attributeEdit, labelEdit, htmlElementPath, htmlElementPathAtOffset, htmlElementPathsForAttribute, findArduinoHtmlElement, resolveHtmlElementPath, arduinoHtmlTextRange } from './ArduinoHtmlMapping.mjs';
import { sourceOffsetToVirtualHtml } from './ArduinoHtmlNavigation.mjs';
import { buildFormElementHtml } from '/ToolbarCallbacks/insert/formElementInsertTools.mjs';
import { createHtmlEditorSelection } from './HTMLeditorComponents/HtmlEditorSelection.mjs';
import { createHtmlFrameLayers } from './HTMLeditorComponents/HtmlFrameLayers.mjs';
import { mountHtmlProperties } from '/PanelInstances/Common/HtmlProperties/PropertiesController.mjs';
import { activateHtmlPropertiesContext, removeHtmlPropertiesContext } from '/PanelInstances/Common/HtmlProperties/HtmlPropertiesContexts.mjs';

export function mountIoTWebPagePanel({ before, source, updateSource, applyGraph, session, filePath, revealSource = () => {}, revealButtonEvent = () => {}, initialView = null, hideWhenEmpty = false }) {
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Web page editor');
  section.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-bottom:12px;min-width:0;width:100%';
  const title = document.createElement('h3'); title.textContent = 'Graphical Editor';
  const pageSelector = document.createElement('select'); pageSelector.setAttribute('aria-label', 'Webpage resource');
  const note = document.createElement('p');
  note.textContent = 'Scripts, external resources and submissions are inactive. Preview form controls use local state.';
  const create = document.createElement('button'); create.type = 'button'; create.textContent = 'Create page';
  const label = document.createElement('label'); label.textContent = 'Text to insert ';
  const text = document.createElement('input'); text.maxLength = 1000; label.append(text);
  const heading = document.createElement('button'); heading.type = 'button'; heading.textContent = 'Add heading';
  const paragraph = document.createElement('button'); paragraph.type = 'button'; paragraph.textContent = 'Add paragraph';
  const container = document.createElement('button'); container.type = 'button'; container.textContent = 'Add container';
  const selection = document.createElement('div'); selection.setAttribute('aria-label', 'Selected webpage element');
  const selectedName = document.createElement('span'); selectedName.textContent = 'Select an element in the page.';
  const selectedCondition = document.createElement('p'); selectedCondition.setAttribute('aria-label','Selected element condition');
  const selectedText = document.createElement('input'); selectedText.setAttribute('aria-label', 'Selected element text');
  const setText = document.createElement('button'); setText.type = 'button'; setText.textContent = 'Update selected text';
  const titleInput = document.createElement('input'); titleInput.setAttribute('aria-label', 'Selected element title');
  const setTitle = document.createElement('button'); setTitle.type = 'button'; setTitle.textContent = 'Update title';
  const removeElement = document.createElement('button'); removeElement.type = 'button'; removeElement.textContent = 'Remove selected element';
  const removeLink = document.createElement('button'); removeLink.type = 'button'; removeLink.textContent = 'Remove hyperlink';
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
  selection.append(selectedName, selectedCondition, selectedText, setText, titleInput, setTitle, propId, propLabel, propTrue, propFalse, propInterval, propMin, propMax, propStep, propUnits, propStyle, applyProperties, removeElement, removeLink);
  const revealSelected = document.createElement('button'); revealSelected.type='button'; revealSelected.textContent='Reveal selected element in source';
  const revealEvent = document.createElement('button'); revealEvent.type='button'; revealEvent.textContent='Reveal associated event logic';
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
  const dynamicControls = document.createElement('div'); dynamicControls.setAttribute('aria-label','Dynamic webpage preview values');
  const cssControls=document.createElement('div');cssControls.setAttribute('aria-label','Dynamic stylesheet');
  const cssChoice=document.createElement('select');cssChoice.setAttribute('aria-label','Stylesheet declaration');
  const cssValue=document.createElement('input');cssValue.setAttribute('aria-label','Stylesheet value');
  const cssApply=document.createElement('button');cssApply.type='button';cssApply.textContent='Apply stylesheet value';cssControls.append(Object.assign(document.createElement('p'),{textContent:'Stylesheet edits affect every element matched by the selected rule. Properties edits apply only to the selected element.'}),cssChoice,cssValue,cssApply);
  const status = document.createElement('div'); status.setAttribute('role', 'status');
  const preview = document.createElement('div'); preview.style.cssText = 'height: min(50vh, 480px); min-height:240px; width:100%';
  const modeBar=document.createElement('div');modeBar.style.cssText='display:flex;gap:6px;flex-wrap:wrap';modeBar.append(designMode,previewMode);
  const tools=document.createElement('details');tools.append(Object.assign(document.createElement('summary'),{textContent:'Page tools'}),create,label,heading,paragraph,container,selection,revealSelected,revealEvent,componentLabel,componentId,addButton,addDisplay,addNumber,addSlider,addToggle,addStatus,components,cssControls);
  tools.style.cssText='min-width:0';
  const states=document.createElement('details');states.append(Object.assign(document.createElement('summary'),{textContent:'Preview values'}),dynamicControls,simulated);
  section.append(title, pageSelector, modeBar, status, preview, states, tools, note);
  before.before(section);
  let disposed = false, generation = 0, current = null, projection = null, requestedPage = null;
  let restoredView=initialView?.filePath===filePath ? initialView : null;
  let selectedPage = restoredView?.resource || '', availablePages = [], selectedId = null, selectedTextId = null, selectedOriginalText = '', selectedSourceSnapshot = '';
  let cssDeclarations=[],cssSourceSnapshot='';
  let htmlSelection = null, htmlLayers = null, htmlContext = null, pendingSelection = null, pendingCaret = null;
  const dynamicValues=new Map();
  let mode = 'design', simSnapshot = null, simModel = null, simRuntime = null;
  function showMode() {
    const editing = mode === 'design';
    if (surface.frame?.isConnected) try { surface.root().contentEditable=editing?'true':'false'; } catch {}
    for (const node of [pageSelector, create, label, heading, paragraph, container, selection, componentLabel, componentId, addButton, addDisplay, addNumber, addSlider, addToggle, addStatus, components]) node.hidden = !editing;
    simulated.hidden = editing;
    designMode.setAttribute('aria-pressed', String(editing)); previewMode.setAttribute('aria-pressed', String(!editing));
    renderSimulation();
  }
  designMode.addEventListener('click', () => { mode = 'design'; showMode(); });
  previewMode.addEventListener('click', () => { mode = 'preview'; showMode(); });
  function renderSimulation() {
    if (current && surface.frame?.isConnected) {
      for (const element of surface.root().querySelectorAll('button,input,select,textarea')) {
        const id = current.canonical.idForProjection(element);
        const authored = id && current.canonical.inspect(id).attributes.some(attr => attr.name === 'disabled');
        element.disabled = Boolean(authored || element.matches('input[type=file]'));
      }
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
    surface.root().contentEditable = mode === 'design' ? 'true' : 'false';
    surface.root().__nvEmbeddedHtmlAdapter = { insertElement(node, label) { return insertHtmlMarkup(node.outerHTML, null, label); }, insertBlock(tag, text) {
      if (!/^(?:h[1-6]|p)$/.test(tag)) return false;
      const node=surface.document().createElement(tag); node.textContent=text;
      return insertHtmlMarkup(node.outerHTML, null, tag === 'p' ? 'Paragraph' : 'Heading');
    }, insertLink(details) { return insertLinkAtSelection(details); }, getLinkContext() { return selectedLinkContext(); }, editLink(context, details) { return editSelectedLink(context, details); } };
    surface.listen(surface.document(),'pointerdown',()=>{const owner=before.closest('[data-nv-graphical-editor-root]');if(owner)window.__nvActivateGraphicalEditorHost?.(owner);},true);
    htmlSelection = createHtmlEditorSelection(surface.root());
    surface.root().__nvHtmlSelection = htmlSelection;
    htmlLayers = createHtmlFrameLayers(surface.root(), htmlSelection, surface.assertCurrent, {onError:error => {status.textContent=error.message;}});
    const styles = ['width','height','border','color','background-color','font-family','font-size','font-weight','text-align','margin','margin-top','margin-right','margin-bottom','margin-left','padding','padding-top','padding-right','padding-bottom','padding-left','border-width','border-style','border-color','border-radius','display','flex-direction','flex-wrap','justify-content','align-items','gap','row-gap','column-gap'];
    htmlContext = {
      kind:'html', filePath, editorElement:surface.root(), isolatedProperties:true, selection:htmlSelection,
      propertyNames:['id','name','label','title','aria-label','value','placeholder','min','max','step','disabled','required','src','alt','href',...styles], styleProperties:styles,
      history:{canUndo:session.canUndo,canRedo:session.canRedo,undo:session.undoFromInspector,redo:session.redoFromInspector},
      save:async () => ({success:await session.saveFromInspector()}),
      inspect(element) {
        const id=current?.canonical.idForProjection(element); if(!id) throw Error('Select the element again.');
        const info=current.canonical.inspect(id); let mapped=false;
        try {
          const page=selected(), node=findArduinoHtmlElement(page.html, htmlElementPath(surface.root(),element));
          const start=node.sourceCodeLocation.startTag.startOffset;
          mapped=!page.dynamic || canMapDynamic(page,start,start+1);
        } catch {}
        return {...info,editable:Boolean((selected()?.editable || selected()?.dynamic && selected()?.mappingSafe) && mapped)};
      },
      inspectProperty(element,name) {
        const page=selected();if(!page?.dynamic)return null;
        try {
          const path=htmlElementPath(surface.root(),element);
          if(name==='label') {
            const edit=labelEdit(page.html,path,element.textContent);
            const pieces=page.fragments.filter(fragment=>fragment.virtualStart<edit.end && fragment.virtualEnd>edit.start);
            const mapped=pieces.some(fragment=>{const at=Math.max(edit.start,fragment.virtualStart);return canMapDynamic(page,at,at+1);});
            return {editable:mapped,reason:mapped?'Only mapped literal text can be changed; simulated values remain protected.':'This text has no uniquely mapped literal region.'};
          }
          const edit=attributeEdit(page.html,path,styles.includes(name)?'style':name,'');
          const mapped=edit && canMapDynamic(page,edit.start,edit.end,edit.anchor || '');
          return mapped?null:{editable:false,reason:'This property crosses a dynamic or ambiguous source region and is protected.'};
        } catch(error) {return {editable:false,reason:error.message};}
      },
      getLabel(element) { return element.localName === 'input' && element.parentElement?.localName === 'label' ? [...element.parentElement.childNodes].filter(node=>node.nodeType===3).map(node=>node.data).join('').trim() : element.textContent; },
      setLabel(element,value) { const path=htmlElementPath(surface.root(),element); commitMapped({...labelEdit(selected().html,path,value),minimize:true},path); },
      setAttribute(element,name,value) {
        if (name === 'id' && value && value !== element.id) {
          const escaped=value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
          const elsewhere=new RegExp(`\\bid\\s*=\\s*\\\\?["']${escaped}\\\\?["']`,'i').test(source.value);
          if (elsewhere || [...surface.root().querySelectorAll('[id]')].some(node => node !== element && node.id === value)) throw Error('The element ID is already in use.');
        }
        const path=htmlElementPath(surface.root(),element);
        commitMapped(attributeEdit(selected().html,path,name,value),path);
      },
      setStyle(element,name,value) {
        if(value && !safeDynamicCssValue(name,value)) throw Error('Enter a supported literal CSS value.');
        if(!value) throw Error('Removing an embedded CSS declaration is not supported; edit it in source.');
        const id=current.canonical.idForProjection(element), info=current.canonical.inspect(id), existing=info.attributes.find(attr=>attr.name==='style')?.value || '';
        const path=htmlElementPath(surface.root(),element);
        commitMapped(attributeEdit(selected().html,path,'style',patchArduinoInlineStyle(existing,name,value)),path);
      },
    };
    htmlSelection.subscribe(() => { if (session.isActive()) activateHtmlPropertiesContext(htmlContext); });
    surface.listen(surface.document(), 'click', event => { if (event.target?.closest?.('a, area')) event.preventDefault(); }, true);
    surface.listen(surface.document(), 'submit', event => event.preventDefault(), true);
    surface.listen(surface.root(),'keydown',event=>{if(mode==='design' && event.target?.matches?.('input,select,textarea,button')) event.preventDefault();},true);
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
      if (event.target?.closest?.('button,input,select,textarea,form')) event.preventDefault();
      if (!current || !(selected()?.editable || selected()?.dynamic)) return;
      const node = event.target?.closest?.('*');
      if (!node || node === surface.root()) { selectedId = selectedTextId = null; htmlSelection.clear(); selectedName.textContent = 'Select an element in the page.'; return; }
      const id = current.canonical.idForProjection(node);
      if (!id) return;
      selectedId = id; htmlSelection.selectElement(node);
      const info = current.canonical.inspect(id);
      selectedName.textContent = `Selected: ${info.localName}`;
      selectedTextId = node.childNodes.length === 1 && node.firstChild.nodeType === 3 ? current.canonical.idForProjection(node.firstChild) : null;
      selectedOriginalText=selectedTextId ? node.firstChild.data : '';
      selectedSourceSnapshot=source.value;
      selectedText.value = selectedOriginalText;
      const page=selected();
      selectedCondition.textContent='';
      if(page.dynamic && selectedTextId) {
        const encoded=selectedOriginalText.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),at=page.html.indexOf(encoded);
        const fragment=encoded && at>=0 && at===page.html.lastIndexOf(encoded) && page.fragments.find(item=>at>=item.virtualStart&&at+encoded.length<=item.virtualEnd);
        selectedCondition.textContent=fragment?.conditions.length ? 'Condition: '+fragment.conditions.map(item=>`${item.name} = ${item.value}`).join(' and ') : '';
        setText.disabled=!(encoded && at>=0 && at===page.html.lastIndexOf(encoded) && page.mappingSafe && page.fragments.some(item=>item.virtualStart<at+encoded.length && item.virtualEnd>at));
      } else setText.disabled = !selectedTextId;
      const attribute = name => info.attributes.find(item => item.name === name)?.value;
      titleInput.value = attribute('title') || '';
      propId.value = attribute('id') || ''; propTrue.value = attribute('data-nv-iot-true') ?? 'ON'; propFalse.value = attribute('data-nv-iot-false') ?? 'OFF';
      propInterval.value = attribute('data-nv-iot-interval') || '1000'; propStyle.value = attribute('style') || '';
      const widget = upgradeIoTDocument(readIoTDocument(source.value).model).widgets.find(item => item.id === attribute('data-nv-iot-widget'));
      const numeric=['numberInput','slider'].includes(widget?.type);propMin.value=String(widget?.min ?? '');propMax.value=String(widget?.max ?? '');propStep.value=String(widget?.step ?? '');propUnits.value=widget?.units || '';
      for(const input of [propMin,propMax,propStep,propUnits])input.disabled=!numeric;
      propLabel.value = widget?.label || ''; propLabel.disabled = widget?.type !== 'display' && !numeric;
      propTrue.disabled = propFalse.disabled = propInterval.disabled = widget?.type !== 'display';
      setTitle.disabled = removeElement.disabled = applyProperties.disabled = Boolean(page.dynamic);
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
      availablePages = recognized.resources.filter(item => !(legacy.present && item.name === 'nodevision_iot_page_main'))
        .map(item => ({ ...item, key:'resource:' + item.name, present:true, sourceSnapshot:source.value }));
      for(const dynamic of recognizeDynamicArduinoPages(source.value)) {
        const values=dynamicValues.get(dynamic.id) || {};dynamicValues.set(dynamic.id,values);
        availablePages.push({...dynamic,...renderDynamicArduinoPage(dynamic,values),key:'dynamic:'+dynamic.id,dynamic:true,present:true,editable:false,routes:[],sourceSnapshot:source.value});
      }
      if (legacy.present) availablePages.unshift({ key:'legacy', legacy:true, present:true, html:legacy.html, editable:true, name:'nodevision_iot_page_main', routes:[] });
      if (!availablePages.some(item => item.key === selectedPage)) { selectedPage = availablePages[0]?.key || ''; restoredView=null; }
      pageSelector.replaceChildren();
      for (const item of availablePages) {
        const option = document.createElement('option'); option.value = item.key;
        option.textContent = (item.dynamic?'Dynamic preview':item.routes.map(route => route.route || '(dynamic route)').join(', ') || 'Page') + ' — ' + item.name;
        pageSelector.append(option);
      }
      pageSelector.hidden = availablePages.length < 2;
      pageSelector.value = selectedPage;
      page = selected();
      dynamicControls.replaceChildren();
      const priorCss=cssChoice.value;cssChoice.replaceChildren();cssDeclarations=page && !page.legacy ? dynamicStyles(page.html).declarations : [];cssSourceSnapshot=source.value;
      for(const [index,item] of cssDeclarations.entries()){const option=document.createElement('option');option.value=String(index);option.textContent=`${item.selector} — ${item.name}`;cssChoice.append(option);}
      if([...cssChoice.options].some(option=>option.value===priorCss))cssChoice.value=priorCss;
      cssValue.value=cssDeclarations[Number(cssChoice.value)]?.value || '';
      cssControls.hidden=!cssDeclarations.length;cssApply.disabled=!(page?.editable || page?.dynamic && page.mappingSafe);
      if(page?.dynamic) {
        const description=document.createElement('p');description.textContent='Preview values are simulated and are not saved to the sketch.';dynamicControls.append(description);
        const values=dynamicValues.get(page.id);
        for(const variable of page.variables) {
          const label=document.createElement('label');label.textContent=variable.name+' ';const input=document.createElement('input');input.setAttribute('aria-label',`Preview ${variable.name}`);
          if(variable.type==='boolean'){input.type='checkbox';input.checked=Boolean(values[variable.name]);}else {input.type='text';input.maxLength=1024;input.value=values[variable.name]??'';input.placeholder=`{{${variable.name}}}`;}
          input.addEventListener('change',()=>{values[variable.name]=variable.type==='boolean'?input.checked:input.value;refresh();});label.append(input);dynamicControls.append(label);
        }
      }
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
      heading.disabled = paragraph.disabled = container.disabled = !(page?.editable || page?.dynamic && page.mappingSafe);
      addToggle.disabled = addStatus.disabled = !page;
      addButton.disabled = addDisplay.disabled = addNumber.disabled = addSlider.disabled = !page?.editable;
      status.textContent = page ? (page.dynamic ? (page.complete?'Dynamic preview uses simulated values. Changes must map unambiguously to one source literal.':(page.mappingSafe?'Partial preview: mapped literal regions can be edited; dynamic and ambiguous regions are protected.':'Partial preview: source mutations or preprocessing prevent safe graphical edits.')) : page.editable ? (page.legacy ? 'Preview is isolated; this page is not yet served by firmware.' : 'Preview is isolated; edits update the selected source resource.') : 'This resource cannot be safely edited; its source is preserved.') : (recognized.warnings.join(' ') || 'No served webpage resource recognized.');
    } catch (error) {
      create.disabled = heading.disabled = paragraph.disabled = container.disabled = addToggle.disabled = addStatus.disabled = addButton.disabled = addDisplay.disabled = addNumber.disabled = addSlider.disabled = true;
      status.textContent = error.message; page = null;
    }
    const pageKey = page?.present ? page.key + '\0' + page.html : '';
    if (pageKey === requestedPage) { renderSimulation(); return; }
    requestedPage = pageKey;
    selectedId = selectedTextId = null; selectedName.textContent = 'Select an element in the page.';selectedCondition.textContent='';
    setText.disabled = setTitle.disabled = removeElement.disabled = applyProperties.disabled = true;
    const revision = ++generation;
    ready.then(() => {
      if (disposed || revision !== generation) return;
      projection?.dispose(); projection = null; current?.dispose(); current = null;
      surface.root().replaceChildren();
      if (!page?.present) return;
      try {
        current = createConfinedHtmlCanonical(page.html);
        projection = createHtmlControlledProjection({ head: surface.head(), body: surface.root(), hidden: surface.hidden(), iotControls:true, iotForms:true, resources:{ display:src=>/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src || '') && src.length<=262144 ? src : null, resolveSrcset:()=>'' } });
        projection.load(page.html, current);
        if (pendingSelection) { const node=typeof pendingSelection === 'string' ? surface.document().getElementById(pendingSelection) : resolveHtmlElementPath(surface.root(),pendingSelection); pendingSelection=null; if(node && surface.root().contains(node)) htmlSelection.selectElement(node); }
        else htmlSelection.clear();
        if(restoredView && restoredView.resource===page.key) {
          const saved=restoredView;restoredView=null;
          const node=saved.selection && resolveHtmlElementPath(surface.root(),saved.selection);
          if(node)node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
          requestAnimationFrame(()=>{if(!disposed && revision===generation)surface.document().defaultView?.scrollTo(saved.scrollX,saved.scrollY);});
        }
        if (pendingCaret) {
          const saved=pendingCaret; pendingCaret=null;
          if(saved.kind) {
            const root=surface.root(),parent=saved.path.path.length?resolveHtmlElementPath(root,saved.path):root;
            const target=parent?.childNodes?.[saved.index], caret=surface.document().createRange();
            if(saved.kind==='afterBreak' && target?.localName==='br') caret.setStartAfter(target);
            else if(saved.kind==='paragraph' && target?.localName==='p') caret.setStart(target,0);
            else throw Error('The new caret location could not be restored.');
            caret.collapse(true);root.focus();const native=surface.selection();native.removeAllRanges();native.addRange(caret);htmlSelection.capture();
          } else htmlSelection.restore(saved);
        }
        {const css=dynamicStyles(page.html).css;if(css){const style=surface.document().createElement('style');style.textContent=css;surface.head().append(style);}}
        renderSimulation();
      } catch (error) { status.textContent = `Cannot preview this page: ${error.message}`; }
    }).catch(error => { if (!disposed && revision === generation) status.textContent = `Cannot open webpage preview: ${error.message}`; });
  }
  function editCaretText(range, replacement) {
    const page=selected(), root=surface.root();let node=range?.startContainer;
    if(mode!=='design'||!page||!current||!node||!root.contains(node))throw Error('Place the caret in editable webpage text.');
    if(typeof replacement!=='string'||/[\x00-\x1f\x7f]/.test(replacement))throw Error('Only single-line text can be inserted here.');
    if(node.nodeType===1 && range.collapsed) {
      const parent=node,offset=range.startOffset,right=parent.childNodes[offset],left=parent.childNodes[offset-1];
      if(right?.nodeType===3){node=right;range.setStart(node,0);range.collapse(true);}
      else if(left?.nodeType===3){node=left;range.setStart(node,node.length);range.collapse(true);}
      else if(offset===parent.childNodes.length && replacement) {
        const path=htmlElementPath(root,parent), place=insertionPoint(page.html,parent===root?null:path);
        htmlSelection.capture();const bookmark=htmlSelection.bookmark();
        if(bookmark.range){const child=bookmark.range.start.concat(offset);bookmark.range.start=child;bookmark.range.end=child.slice();bookmark.range.startOffset=bookmark.range.endOffset=replacement.length;bookmark.range.backward=false;}
        pendingCaret=bookmark;commitMapped({start:place.start,end:place.start,previous:'',next:replacement.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),anchor:place.anchor},path);return;
      } else throw Error('Place the caret within a mapped text node.');
    }
    if(node.nodeType!==3 || range.endContainer!==node || node.parentElement?.closest('[contenteditable="false"]'))throw Error('Select text within one editable text node.');
    const parent=node.parentElement, path=htmlElementPath(root,parent), index=Array.prototype.indexOf.call(parent.childNodes,node);
    const edit=arduinoHtmlTextRange(page.html,path,index,node.data,range.startOffset,range.endOffset);
    edit.next=replacement.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    if(!edit.previous && !edit.next)return;
    const native=surface.selection();native.removeAllRanges();native.addRange(range.cloneRange());
    htmlSelection.capture();const bookmark=htmlSelection.bookmark();
    if(bookmark.range) { const offset=range.startOffset+replacement.length; bookmark.range.startOffset=bookmark.range.endOffset=offset; bookmark.range.end=bookmark.range.start.slice(); bookmark.range.backward=false; }
    pendingCaret=bookmark;commitMapped(edit,path);
  }
  function insertCaretBreak(range,paragraph) {
    const root=surface.root(),page=selected(),node=range?.startContainer;
    if(!page || node?.nodeType!==3 || range.endContainer!==node || !root.contains(node) || node.parentElement?.closest('[contenteditable="false"]'))throw Error('Place the caret inside one editable text node.');
    const parent=node.parentElement,path=htmlElementPath(root,parent),index=Array.prototype.indexOf.call(parent.childNodes,node);
    const edit=arduinoHtmlTextRange(page.html,path,index,node.data,range.startOffset,range.endOffset);
    if(paragraph) {
      if(parent.localName!=='p'||parent.childNodes.length!==1)throw Error('Paragraph splitting requires a paragraph containing one text node.');
      const container=parent.parentElement,containerPath=htmlElementPath(root,container),paragraphIndex=Array.prototype.indexOf.call(container.childNodes,parent);
      edit.next='</p><p>';pendingCaret={kind:'paragraph',path:containerPath,index:paragraphIndex+1};
    } else {edit.next='<br>';pendingCaret={kind:'afterBreak',path,index:index+(range.startOffset>0?1:0)};}
    commitMapped(edit,path);
  }
  function insertMarkupAtRange(markup, range=htmlSelection?.getRange(), selectId=null) {
    const page=selected(), root=surface.root(), node=range?.startContainer;
    if(!page || !current || mode!=='design')throw Error('Open the webpage in design mode.');
    if(!range || node?.nodeType!==3 || range.endContainer!==node || !root.contains(node)) throw Error('Place the caret or select text within one editable text node.');
    const path=htmlElementPath(root,node.parentElement),index=Array.prototype.indexOf.call(node.parentElement.childNodes,node);
    const edit=arduinoHtmlTextRange(page.html,path,index,node.data,range.startOffset,range.endOffset);
    edit.next=markup;commitMapped(edit,selectId || path);return true;
  }
  function insertLinkAtSelection({href,text,range}) {
    try {
      const root=surface.root(), selection=range || htmlSelection?.getRange();
      if(!selection || !root.contains(selection.startContainer) || !root.contains(selection.endContainer))throw Error('The original link selection is no longer available.');
      const node=selection.startContainer;
      if(node.nodeType!==3 || selection.endContainer!==node)throw Error('Select text within one webpage text node.');
      const page=selected(),path=htmlElementPath(root,node.parentElement),index=Array.prototype.indexOf.call(node.parentElement.childNodes,node);
      const edit=arduinoHtmlTextRange(page.html,path,index,node.data,selection.startOffset,selection.endOffset);
      const label=text ? String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') : edit.previous || String(href).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      const safeHref=String(href).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
      edit.next=`<a href="${safeHref}">${label}</a>`;commitMapped(edit,path);return true;
    } catch(error){status.textContent=error.message;return false;}
  }
  function selectedLinkContext() {
    try {
      const root=surface.root(),page=selected(),range=currentRange() || htmlSelection?.getRange();
      const node=range?.startContainer, fromRange=(node?.nodeType===1 ? node : node?.parentElement)?.closest('a');
      const selectedElement=htmlSelection?.getElement(), link=fromRange || selectedElement?.closest('a');
      if(!page || !link || !root.contains(link))return null;
      if(source.value!==page.sourceSnapshot)throw Error('The source changed; select the hyperlink again.');
      const identity=htmlElementPath(root,link),canonical=findArduinoHtmlElement(page.html,identity);
      return {kind:'embedded',element:link,identity,snapshot:source.value,href:canonical.attrs?.find(attr=>attr.name==='href')?.value || '',text:link.textContent || '',filePath,fallbacks:[]};
    } catch(error){status.textContent=error.message;return null;}
  }
  function editSelectedLink(context,{href,text}) {
    try {
      const page=selected(),root=surface.root();
      if(!page || mode!=='design' || !session.isActive() || source.value!==context.snapshot || !root.contains(context.element))throw Error('The selected link or source changed; select it again.');
      const identity=htmlElementPath(root,context.element);
      if(JSON.stringify(identity)!==JSON.stringify(context.identity))throw Error('The selected link moved; select it again.');
      const edits=[];
      if(href!==context.href)edits.push(attributeEdit(page.html,identity,'href',href));
      if(text!==null && text!==context.text) {
        const child=context.element.childNodes;
        if(child.length!==1 || child[0].nodeType!==3)throw Error('Edit text inside the link directly to preserve nested formatting.');
        const edit=arduinoHtmlTextRange(page.html,identity,0,child[0].data,0,child[0].length);
        edit.next=String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');edits.push(edit);
      }
      if(!edits.length)return true;
      let next=source.value;
      for(const edit of edits.sort((a,b)=>b.start-a.start)) {
        next=page.dynamic ? replaceDynamicArduinoRange(next,page.id,dynamicValues.get(page.id),edit.start,edit.end,edit.previous,edit.next,edit.anchor || '') : replaceStaticArduinoRange(next,page.name,edit.start,edit.end,edit.previous,edit.next,edit.anchor || '');
      }
      pendingSelection=identity;updateSource(next);status.textContent='Link updated. Save the sketch to keep it.';return true;
    } catch(error){status.textContent=error.message;return false;}
  }
  removeLink.addEventListener('click',()=>{
    try {
      const context=selectedLinkContext(),page=selected();
      if(!context || !page || mode!=='design' || !session.isActive())throw Error('Select a hyperlink in the webpage first.');
      if(source.value!==context.snapshot)throw Error('The source changed; select the hyperlink again.');
      const canonical=findArduinoHtmlElement(page.html,context.identity),location=canonical.sourceCodeLocation;
      if(!location.startTag || !location.endTag)throw Error('This hyperlink has no explicit opening and closing tags.');
      let next=source.value;
      for(const part of [location.endTag,location.startTag]) {
        const previous=page.html.slice(part.startOffset,part.endOffset);
        next=page.dynamic ? replaceDynamicArduinoRange(next,page.id,dynamicValues.get(page.id),part.startOffset,part.endOffset,previous,'') : replaceStaticArduinoRange(next,page.name,part.startOffset,part.endOffset,previous,'');
      }
      updateSource(next);status.textContent='Hyperlink removed; its contents were preserved.';
    } catch(error){status.textContent=error.message;}
  });
  async function openImageDialog() {
    if(!current || mode!=='design')return false;
    const root=surface.root(),range=currentRange() || htmlSelection?.getRange(),snapshot=source.value;
    const {openInsertImageForm}=await import('./HTMLeditorComponents/HTMLeditorImplParts/OpenInsertImageForm.mjs');
    if(!session.isActive() || source.value!==snapshot)return false;
    await openInsertImageForm(root,filePath,range,{embeddedNoExternalFetch:true,applyInsertion:async insertion=>{
      if(!root.isConnected || source.value!==snapshot || session.getContent()!==snapshot || (window.__nvActiveFamilyTextContext && window.__nvActiveFamilyTextContext!==session))throw Error('The editor or source changed while the image dialog was open.');
      const host=before.closest('[data-nv-graphical-editor-root]'),cell=host?.closest('.panel-cell'),tab=cell?.__nvPanelTabs?.tabs?.find(item=>item.contentElement?.contains(host));
      if(cell && tab && window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host)) {const {activatePanelTab}=await import('/panels/panelTabs.mjs');activatePanelTab(cell,tab.tabId);}
      window.__nvActivateGraphicalEditorHost?.(host);
      if(!session.isActive() || source.value!==snapshot)throw Error('The original webpage editor is no longer active.');
      const img=surface.document().createElement('img');img.setAttribute('src',insertion.src);img.setAttribute('alt','Inserted image');
      const ok=range ? insertMarkupAtRange(img.outerHTML,range) : insertHtmlMarkup(img.outerHTML,null,'Image');
      if(ok && !/^data:image\//i.test(insertion.src)) status.textContent='Image reference inserted. Relative and external images are not loaded in design mode; check availability in the deployed document.';
      return ok;
    }});
    return true;
  }
  function formatSelection(tag) {
    try {
      if(!['b','i','u','s'].includes(tag))throw Error('Unsupported text formatting.');
      const page=selected(), root=surface.root(), range=htmlSelection?.getRange(), node=range?.startContainer;
      if(mode!=='design'||!page||!range||range.collapsed||node?.nodeType!==3||range.endContainer!==node||!root.contains(node))throw Error('Select text within one webpage text node.');
      const parent=node.parentElement,path=htmlElementPath(root,parent),index=Array.prototype.indexOf.call(parent.childNodes,node);
      const edit=arduinoHtmlTextRange(page.html,path,index,node.data,range.startOffset,range.endOffset);
      edit.next=`<${tag}>${edit.previous}</${tag}>`;
      const bookmark=htmlSelection.bookmark();
      if(bookmark.range) {
        const target=bookmark.range.start.slice();target[target.length-1]=index+(range.startOffset>0?1:0);target.push(0);
        bookmark.range.start=target;bookmark.range.end=target.slice();bookmark.range.startOffset=0;bookmark.range.endOffset=range.endOffset-range.startOffset;bookmark.range.backward=false;
      }
      pendingCaret=bookmark;commitMapped(edit,path);return true;
    } catch(error) {pendingCaret=null;status.textContent=error.message;return false;}
  }
  function currentRange() {
    const selection=surface.selection();return selection?.rangeCount===1?selection.getRangeAt(0).cloneRange():null;
  }
  function performCaretInput(type,data,range) {
    if(!range)throw Error('Place the caret inside webpage text first.');
    if(['deleteContentBackward','deleteContentForward'].includes(type) && range.collapsed && range.startContainer?.nodeType===3) {
      const node=range.startContainer, offset=range.startOffset;
      if(type==='deleteContentBackward' && offset>0) range.setStart(node,offset-[...node.data.slice(0,offset)].at(-1).length);
      if(type==='deleteContentForward' && offset<node.data.length) range.setEnd(node,offset+[...node.data.slice(offset)][0].length);
    }
    editCaretText(range,type==='insertText'||type==='insertReplacementText'?data:'');
  }
  ready.then(()=>{
    const root=surface.root();
    surface.listen(root,'beforeinput',event=>{
      if(mode!=='design'||event.target?.closest?.('input,textarea,select'))return;
      if(!event.cancelable){status.textContent='This input could not be safely cancelled; reopen the webpage.';root.contentEditable='false';return;}
      event.preventDefault();
      try {
        if(!event.isTrusted)throw Error('Synthetic editing input is not supported.');
        if(['formatBold','formatItalic','formatUnderline','formatStrikeThrough'].includes(event.inputType)){htmlSelection.capture();formatSelection({formatBold:'b',formatItalic:'i',formatUnderline:'u',formatStrikeThrough:'s'}[event.inputType]);return;}
        if(/^history(Undo|Redo)$/.test(event.inputType)){session[event.inputType==='historyRedo'?'redo':'undo']();return;}
        if(event.isComposing || !['insertText','insertReplacementText','deleteContentBackward','deleteContentForward','deleteByCut','insertParagraph','insertLineBreak'].includes(event.inputType)) throw Error('This editing operation is not yet supported in the embedded page.');
        const native=event.getTargetRanges?.(), target=(event.inputType==='insertReplacementText' && native?.length===1 ? native[0] : currentRange()) || (native?.length===1 ? native[0] : null);
        if(!target)throw Error('Place the caret inside webpage text first.');
        const range=surface.document().createRange();range.setStart(target.startContainer,target.startOffset);range.setEnd(target.endContainer,target.endOffset);
        if(event.inputType==='insertParagraph'||event.inputType==='insertLineBreak') insertCaretBreak(range,event.inputType==='insertParagraph');
        else performCaretInput(event.inputType,event.data,range);
      } catch(error){pendingCaret=null;status.textContent=error.message;}
    },true);
    surface.listen(root,'paste',event=>{
      if(mode!=='design'||event.target?.closest?.('input,textarea,select'))return;
      event.preventDefault();
      try {if(!event.isTrusted || !event.clipboardData?.types?.includes('text/plain'))throw Error('A plain-text clipboard is required.');performCaretInput('insertText',event.clipboardData.getData('text/plain'),currentRange());}
      catch(error){pendingCaret=null;status.textContent=error.message;}
    },true);
    surface.listen(root,'keydown',event=>{
      if(mode!=='design'||!(event.ctrlKey||event.metaKey)||event.altKey||!['z','y'].includes(event.key.toLowerCase()))return;
      event.preventDefault();event.stopPropagation();session[event.shiftKey||event.key.toLowerCase()==='y'?'redo':'undo']();
    },true);
  }).catch(()=>{});
  revealSelected.addEventListener('click', async () => {
    try {
      const page=selected(),element=htmlSelection?.getElement();
      if(!page || !element) throw Error('Select an element in the webpage first.');
      if(source.value!==page.sourceSnapshot) throw Error('The source changed; select the element again.');
      const node=findArduinoHtmlElement(page.html,htmlElementPath(surface.root(),element));
      const at=node.sourceCodeLocation.startTag.startOffset;
      let fragment;
      if(page.dynamic) {
        fragment=page.fragments.find(item=>at>=item.virtualStart&&at<item.virtualEnd);
        if(fragment && page.fragments.filter(item=>item.start===fragment.start&&item.end===fragment.end).length!==1) fragment=null;
      } else if(page.literals) {
        let offset=0;for(const literal of page.literals){const end=offset+literal.value.length;if(at>=offset&&at<end){fragment=literal;break;}offset=end;}
      }
      if(!fragment) throw Error('The selected element has no unique source literal.');
      await revealSource(fragment.start,fragment.end);
    } catch(error) {status.textContent=error.message;}
  });
  revealEvent.addEventListener('click',async()=>{
    try {const node=htmlSelection?.getElement(),id=node?.getAttribute('data-nv-iot-widget');
      if(node?.localName!=='button' || !id)throw Error('Select a bound webpage button first.');
      await revealButtonEvent(id);
    } catch(error){status.textContent=error.message;}
  });
  async function selectMappedElement(page,identity,snapshot) {
    selectedPage=page.key;mode='design';showMode();refresh();await ready;await Promise.resolve();
    if(disposed || source.value!==snapshot || selected()?.key!==page.key || !current)throw Error('The webpage changed during navigation; try again.');
    const node=resolveHtmlElementPath(surface.root(),identity);
    if(!node)throw Error('The mapped webpage element is not visible in the current preview.');
    node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));node.scrollIntoView({block:'center',inline:'nearest'});
    node.animate?.([{outline:'3px solid #ffb000'},{outline:'3px solid transparent'}],{duration:1400});
    return true;
  }
  function canMapDynamic(page,start,end,anchor='') {
    try { const previous=page.html.slice(start,end);replaceDynamicArduinoRange(source.value,page.id,dynamicValues.get(page.id),start,end,previous,previous,anchor);return true; }
    catch { return false; }
  }
  function commitMapped(edit, selectId = null) {
    if (!edit) return;
    const page=selected();
    if (!page || page.legacy) throw Error('This webpage does not have a supported source mapping. Edit it in source.');
    if (source.value !== page.sourceSnapshot) throw Error('The source changed; select the element again.');
    if (page.dynamic && edit.minimize) { edit=minimizeDynamicArduinoEdit(edit); if (!edit) return; if (!edit.previous) edit.anchor=page.html.slice(edit.start,edit.start+16); }
    const next=page.dynamic
      ? replaceDynamicArduinoRange(source.value,page.id,dynamicValues.get(page.id),edit.start,edit.end,edit.previous,edit.next,edit.anchor || '')
      : replaceStaticArduinoRange(source.value,page.name,edit.start,edit.end,edit.previous,edit.next,edit.anchor || '');
    pendingSelection=selectId;
    if (session.isActive()) updateSource(next);
    else if (window.__nvActiveFamilyTextContext === session && window.NodevisionState?.currentMode === 'IoTFirmwareEditing' && window.NodevisionIoTContext?.canInsert) session.replaceFromInspector(next);
    else throw Error('The owning Arduino editor is no longer active.');
  }
  function insertHtmlMarkup(markup, selectId = null, label = 'HTML element') {
    try {
      if (mode !== 'design' || !current) throw Error('Open the webpage in design mode.');
      const page=selected();
      if (!(page?.editable || page?.dynamic && page.mappingSafe)) throw Error('This webpage is not safely editable.');
      const range=htmlSelection?.getRange(), parent=range?.startContainer?.parentElement;
      if (/^<(?:input|button|label|select|textarea)\b/i.test(markup) && range?.startContainer?.nodeType===3 && range.endContainer===range.startContainer && surface.root().contains(range.startContainer)) {
        if(parent?.closest('button,label,select,textarea,option,a'))throw Error('Select a location outside an existing interactive element.');
        insertMarkupAtRange(markup,range,selectId);status.textContent=`${label} inserted. Save the sketch to keep it.`;return true;
      }
      const target=htmlSelection?.getElement();
      const container=target && ['div','section','article','main','form','fieldset'].includes(target.localName) ? target : null;
      const {start,anchor}=insertionPoint(page.html,container ? htmlElementPath(surface.root(),container) : null);
      commitMapped({start,end:start,previous:'',next:markup,anchor},selectId);
      status.textContent=`${label} inserted. Save the sketch to keep it.`;
      return true;
    } catch(error) { status.textContent=error.message; return false; }
  }
  function insertHtmlForm(kind) {
    try {
      if (!current) throw Error('Open the webpage in design mode.');
      const insertion=buildFormElementHtml(kind,surface.root(), candidate => {
        const escaped=candidate.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        return new RegExp(`\\bid\\s*=\\s*\\\\?["']${escaped}\\\\?["']`,'i').test(source.value);
      });
      if (!insertion) throw Error('Unknown form element.');
      return insertHtmlMarkup(insertion.html,insertion.id,insertion.label);
    } catch(error) { status.textContent=error.message; return false; }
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
      if(page?.dynamic) {
        if(!page.mappingSafe)throw Error('The dynamic page has ambiguous source mutations; insert this element in source.');
        if(source.value!==page.sourceSnapshot)throw Error('The source changed; select the page again.');
        const closings=[...page.html.matchAll(/<\/body\s*>/gi)];if(closings.length!==1)throw Error('A unique closing body tag is required to insert into this dynamic page.');
        const escaped=value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),at=closings[0].index;
        updateSource(replaceDynamicArduinoRange(source.value,page.id,dynamicValues.get(page.id),at,at,'',`<${tag}>${escaped}</${tag}>`,closings[0][0]));return;
      }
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
      if(selected()?.dynamic) {
        const page=selected();if(operation!=='text'||!selectedTextId||!page.mappingSafe)throw Error('This dynamic edit cannot be mapped safely; edit it in source.');
        if(source.value!==selectedSourceSnapshot)throw Error('The source changed; select the element again.');
        updateSource(replaceDynamicArduinoText(source.value,page.id,dynamicValues.get(page.id),selectedOriginalText,selectedText.value));return;
      }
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
  cssChoice.addEventListener('change',()=>{cssValue.value=cssDeclarations[Number(cssChoice.value)]?.value || '';});
  cssApply.addEventListener('click',()=>{
    try {
      const page=selected(),item=cssDeclarations[Number(cssChoice.value)],value=cssValue.value.trim();
      if(!(page?.editable || page?.dynamic && page.mappingSafe)||page?.legacy||!item)throw Error('Select an editable stylesheet declaration.');
      if(source.value!==cssSourceSnapshot)throw Error('The source changed; select the stylesheet declaration again.');
      if(!safeDynamicCssValue(item.name,value))throw Error('Enter a supported literal CSS value.');
      commitMapped({start:item.start,end:item.end,previous:item.value,next:value});
    } catch(error){status.textContent=error.message;}
  });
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
  section.__nvGetArduinoWebViewState=()=>{
    if(!current || !selectedPage)return null;
    try {const node=htmlSelection?.getElement(),view=surface.document().defaultView;
      return {resource:selectedPage,scrollX:Math.max(0,view?.scrollX || 0),scrollY:Math.max(0,view?.scrollY || 0),...(node?{selection:htmlElementPath(surface.root(),node)}:{})};
    } catch {return null;}
  };
  return { refresh, insertHtmlForm, formatSelection, openImageDialog, getHtmlEditorRoot:() => current ? surface.root() : null,
    async revealSourceOffset(offset) {
      const snapshot=source.value,matches=[];
      for(const page of availablePages) {
        let fragments=page.fragments;
        if (!fragments && page.literals) {let start=0;fragments=page.literals.map(token=>{const item={...token,text:token.value,rawString:token.raw,raw:source.value.slice(token.start,token.end),virtualStart:start};start+=token.value.length;return item;});}
        if(!fragments?.some(item=>offset>=item.start && offset<item.end))continue;
        const virtual=sourceOffsetToVirtualHtml(snapshot,fragments,offset);
        matches.push({page,identity:htmlElementPathAtOffset(page.html,virtual)});
      }
      if(matches.length!==1)throw Error('The source position does not identify one visible webpage element.');
      const {page,identity}=matches[0];return selectMappedElement(page,identity,snapshot);
    },
    async revealWidget(id) {
      const snapshot=source.value,matches=availablePages.flatMap(page=>htmlElementPathsForAttribute(page.html,'data-nv-iot-widget',id).map(identity=>({page,identity})));
      if(matches.length!==1)throw Error('The event does not identify one unique webpage element.');
      return selectMappedElement(matches[0].page,matches[0].identity,snapshot);
    },
    activate() { if(htmlContext) activateHtmlPropertiesContext(htmlContext); },
    layers:{id:'arduino-html',title:'HTML Layers',attachHost(host) { let cleanup=null, cancelled=false; ready.then(()=>{if(!cancelled && htmlLayers) cleanup=htmlLayers.attachHost(host);}); return ()=>{cancelled=true;cleanup?.();}; }},
    properties:{title:'HTML Properties',attachHost(host) { let controller=null, cancelled=false; ready.then(()=>{if(!cancelled && htmlContext){activateHtmlPropertiesContext(htmlContext);controller=mountHtmlProperties(host);}}); return ()=>{cancelled=true;controller?.dispose();}; }},
    preview() { mode = 'preview'; showMode(); section.scrollIntoView({ block:'nearest' }); return true; },
    insertButton() { return addBoundElement('button'); }, insertDisplay() { return addBoundElement('display'); }, insertNumberInput(){return addBoundElement('numberInput');}, insertSlider(){return addBoundElement('slider');},
    setSimulation(snapshot, model, runtime) {
      const previous = simSnapshot?.state; simSnapshot = snapshot; simModel = model; simRuntime = runtime;
      if (snapshot?.state === 'running' || snapshot?.state === 'paused') { mode = 'preview'; showMode(); }
      else if (previous === 'running' || previous === 'paused') { mode = 'design'; showMode(); requestedPage = null; refresh(); }
      else renderSimulation();
    },
    destroy() { disposed = true; generation++; delete section.__nvGetArduinoWebViewState; htmlLayers?.dispose(); htmlSelection?.dispose(); if(htmlContext) removeHtmlPropertiesContext(htmlContext); projection?.dispose(); current?.dispose(); surface.dispose(); } };
}
