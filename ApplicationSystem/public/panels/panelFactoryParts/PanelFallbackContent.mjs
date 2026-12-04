// Nodevision/ApplicationSystem/public/panels/panelFactoryParts/PanelFallbackContent.mjs
// Render panel loading and fallback messages as text rather than interpreting panel data as HTML.

export function showPanelLoading(content, name) {
  const message = content.ownerDocument.createElement('div');
  message.className = 'panel-loading'; message.textContent = `Loading ${name}...`;
  content.replaceChildren(message);
}

export function showPanelFallback(content, panelClass, name, vars, missingInitializer = false) {
  const doc = content.ownerDocument, kind = String(panelClass || '').toLowerCase();
  if (!missingInitializer && kind === 'editorpanel') {
    const editor = doc.createElement('textarea'); editor.className = 'code-editor'; editor.spellcheck = false;
    editor.value = `// ${vars.displayName || name}`; content.replaceChildren(editor); return;
  }
  const panel = doc.createElement('div');
  panel.className = missingInitializer ? 'generic-panel' : kind === 'infopanel' ? 'info-panel' : kind === 'viewpanel' ? 'file-view' : 'generic-panel';
  if (!missingInitializer && kind === 'viewpanel') {
    const message = doc.createElement('p'); message.textContent = `Unable to load ${name}. See console for details.`; panel.append(message);
  } else {
    const title = doc.createElement(missingInitializer || kind === 'infopanel' ? 'h3' : 'p');
    title.textContent = missingInitializer || kind === 'infopanel' ? String(vars.displayName || name) : `Panel type: ${panelClass}`;
    const details = doc.createElement('pre'); details.textContent = JSON.stringify(vars, null, 2);
    panel.append(title, details);
    if (missingInitializer) {
      const message = doc.createElement('p'); message.style.color = '#999'; message.textContent = 'Module loaded but no init function exported.'; panel.append(message);
    }
  }
  content.replaceChildren(panel);
}
